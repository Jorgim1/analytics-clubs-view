import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Leitura do TEXTO da migration (sem banco): rede contra regressoes. Nao
// substitui aplicar a 0008 e rodar o fluxo de verdade.
const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SQL = readFileSync(resolve(RAIZ, "supabase", "migrations", "0008_oauth_conexao_sem_token.sql"), "utf8");
const SQL_0006 = readFileSync(resolve(RAIZ, "supabase", "migrations", "0006_mcp_oauth.sql"), "utf8");
// Sem os comentarios de linha ("-- ...") para nao casar com texto explicativo.
const semComentarios = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const CODIGO = semComentarios(SQL);
const CODIGO_0006 = semComentarios(SQL_0006);

/** Corpo de uma funcao: do `create or replace function <nome>` ate o `$$;` seguinte. */
function corpoDaFuncao(nome, codigo = CODIGO) {
  const ini = codigo.indexOf(`create or replace function public.${nome}(`);
  assert.ok(ini >= 0, `funcao ${nome} nao encontrada`);
  const fim = codigo.indexOf("$$;", codigo.indexOf("as $$", ini) + 5);
  assert.ok(fim > ini, `fim da funcao ${nome} nao encontrado`);
  return codigo.slice(ini, fim + 3);
}

test("tudo dentro de uma unica transacao", () => {
  assert.equal((CODIGO.match(/^\s*begin;\s*$/gm) ?? []).length, 1);
  assert.equal((CODIGO.match(/^\s*commit;\s*$/gm) ?? []).length, 1);
  assert.ok(CODIGO.indexOf("begin;") < CODIGO.indexOf("create or replace function"));
  assert.ok(CODIGO.lastIndexOf("commit;") > CODIGO.lastIndexOf("notify pgrst"));
});

test("token_hash fica nullable em oauth_codigos e oauth_tokens, sem trocar o check de formato", () => {
  assert.match(CODIGO, /alter table public\.oauth_codigos\s+alter column token_hash drop not null;/);
  assert.match(CODIGO, /alter table public\.oauth_tokens\s+alter column token_hash drop not null;/);
  // O check da 0006 ja aceita NULL; a 0008 nao o recria nem o remove.
  assert.equal(/drop constraint/i.test(CODIGO), false);
  assert.equal(/add constraint/i.test(CODIGO), false);
  assert.match(CODIGO_0006, /token_hash\s+text not null check \(token_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/);
});

test("dono_id_emissao so e criado (e preenchido) quando a coluna ainda nao existe, sem FK", () => {
  const bloco = CODIGO.slice(CODIGO.indexOf("do $$"), CODIGO.indexOf("$$;", CODIGO.indexOf("do $$")) + 3);
  assert.match(bloco, /if not exists \(\s*select 1\s+from information_schema\.columns/);
  assert.match(bloco, /column_name = 'dono_id_emissao'/);
  assert.match(bloco, /alter table public\.oauth_clientes add column dono_id_emissao uuid;/);
  assert.match(bloco, /update public\.oauth_clientes c\s+set dono_id_emissao = e\.dono_id\s+from public\.equipes e\s+where e\.id = c\.equipe_id;/);
  // O backfill fica DENTRO do if: reexecutar nao regrava.
  assert.ok(bloco.indexOf("add column") < bloco.indexOf("update public.oauth_clientes"));
  assert.ok(bloco.indexOf("update public.oauth_clientes") < bloco.indexOf("end if;"));
  assert.equal(/dono_id_emissao uuid\s+references/i.test(CODIGO), false);
  assert.equal(/\breferences\b/i.test(CODIGO), false);
});

test("oauth_grant_valido: com token usa a regra da geracao; sem token exige cliente do clube ativo e dono da emissao", () => {
  const f = corpoDaFuncao("oauth_grant_valido");
  assert.match(f, /p_equipe_id uuid,\s+p_client_id text,\s+p_token_hash text/);
  assert.match(f, /returns boolean\s+language sql\s+stable\s+security invoker/);
  assert.match(f, /set search_path = public, pg_temp/);
  assert.match(f, /when p_token_hash is not null then\s+public\.oauth_geracao_valida\(p_equipe_id, p_token_hash\)/);
  assert.match(f, /from public\.oauth_clientes c\s+join public\.equipes e on e\.id = c\.equipe_id/);
  assert.match(f, /c\.client_id = p_client_id/);
  assert.match(f, /c\.equipe_id = p_equipe_id/);
  assert.match(f, /e\.excluida = false/);
  assert.match(f, /c\.dono_id_emissao is not distinct from e\.dono_id/);
});

test("consumir e rotar: so trocam a chamada para oauth_grant_valido, mantendo atomicidade e reuso", () => {
  const consumir = corpoDaFuncao("oauth_consumir_codigo");
  assert.match(consumir, /public\.oauth_grant_valido\(oc\.equipe_id, oc\.client_id, oc\.token_hash\)/);
  assert.equal(/oauth_geracao_valida/.test(consumir), false);
  assert.match(consumir, /update public\.oauth_codigos oc\s+set usado_em = now\(\)/);
  assert.match(consumir, /and oc\.usado_em is null/);
  assert.match(consumir, /and oc\.expira_em > now\(\)/);
  assert.match(consumir, /'resultado', 'reuso'/);
  assert.match(consumir, /c\.token_hash, p_access_hash, p_refresh_hash/);

  const rotar = corpoDaFuncao("oauth_rotar_refresh");
  assert.match(rotar, /public\.oauth_grant_valido\(t\.equipe_id, t\.client_id, t\.token_hash\)/);
  assert.equal(/oauth_geracao_valida/.test(rotar), false);
  assert.match(rotar, /for update;/);
  assert.match(rotar, /t\.refresh_usado_em is not null/);
  assert.match(rotar, /'resultado', 'reuso'/);
  assert.match(rotar, /t\.token_hash, p_novo_access_hash, p_novo_refresh_hash/);
});

test("consumir e rotar sao a copia da 0006 com a unica troca da chamada de validade", () => {
  for (const nome of ["oauth_consumir_codigo", "oauth_rotar_refresh"]) {
    const nova = corpoDaFuncao(nome)
      .replace("public.oauth_grant_valido(oc.equipe_id, oc.client_id, oc.token_hash)", "public.oauth_geracao_valida(oc.equipe_id, oc.token_hash)")
      .replace("public.oauth_grant_valido(t.equipe_id, t.client_id, t.token_hash)", "public.oauth_geracao_valida(t.equipe_id, t.token_hash)");
    assert.equal(nova.replace(/\s+/g, " "), corpoDaFuncao(nome, CODIGO_0006).replace(/\s+/g, " "), nome);
  }
});

test("oauth_revogar_equipe so toca grants presos ao token, nos tres comandos", () => {
  const f = corpoDaFuncao("oauth_revogar_equipe");
  assert.match(f, /delete from public\.oauth_codigos\s+where equipe_id = p_equipe_id and token_hash is not null;/);
  const updates = f.match(/update public\.oauth_tokens[\s\S]*?;/g) ?? [];
  assert.equal(updates.length, 2, "o UPDATE repetido da corrida com a rotacao continua");
  for (const u of updates) {
    assert.match(u, /where equipe_id = p_equipe_id and token_hash is not null and revogado_em is null;/);
  }
  assert.match(f, /returns void/);
});

test("criar cliente do clube grava dono_id_emissao com o dono lido sob o lock; o resto e a copia da 0007", () => {
  const f = corpoDaFuncao("oauth_criar_cliente_equipe");
  assert.match(f, /redirect_uris, equipe_id, criado_por, dono_id_emissao/);
  assert.match(f, /\(select p\.id from public\.perfis p where p\.id = p_criado_por\),\s+v_dono\s+\)/);
  assert.match(f, /for no key update/);
  assert.ok(f.indexOf("for no key update") < f.indexOf("count(*)"));
  assert.match(f, /p_dono_esperado is not null and v_dono is distinct from p_dono_esperado/);
  assert.match(f, /v_total >= p_limite/);
  assert.match(f, /'client_secret_post'/);
  const sql0007 = semComentarios(
    readFileSync(resolve(RAIZ, "supabase", "migrations", "0007_oauth_clientes_equipe.sql"), "utf8"),
  );
  const norm = (s) => s.replace(/\s+/g, " ").replace(/ \)/g, ")");
  const antiga = norm(corpoDaFuncao("oauth_criar_cliente_equipe", sql0007));
  const nova = f
    .replace("redirect_uris, equipe_id, criado_por, dono_id_emissao", "redirect_uris, equipe_id, criado_por")
    .replace(/,\s+v_dono\s+\);/, ");");
  assert.equal(norm(nova), antiga);
});

test("funcoes: revoke de public/anon/authenticated e grant so para service_role", () => {
  for (const assinatura of [
    "oauth_grant_valido\\(uuid, text, text\\)",
    "oauth_consumir_codigo\\(text, text, text, timestamptz, timestamptz\\)",
    "oauth_rotar_refresh\\(text, text, text, text, timestamptz, timestamptz\\)",
    "oauth_revogar_equipe\\(uuid\\)",
    "oauth_criar_cliente_equipe\\(uuid, uuid, uuid, text, text, text, text, integer\\)",
  ]) {
    assert.match(CODIGO, new RegExp(`revoke all on function public\\.${assinatura} from public, anon, authenticated;`));
    assert.match(CODIGO, new RegExp(`grant execute on function public\\.${assinatura} to service_role;`));
  }
  assert.equal(/grant execute[^;]*to (public|anon|authenticated)/i.test(CODIGO), false);
});

test("RLS sem policies, tabela sem privilegios para anon/authenticated e reload do schema", () => {
  assert.match(CODIGO, /alter table public\.oauth_clientes enable row level security;/);
  assert.match(CODIGO, /revoke all on table public\.oauth_clientes from anon, authenticated;/);
  assert.match(CODIGO, /notify pgrst, 'reload schema';/);
  assert.equal(/create policy/i.test(CODIGO), false);
  assert.equal(/disable row level security/i.test(CODIGO), false);
});

test("nao apaga nada existente: sem drop de objeto, sem truncate e sem delete fora de oauth_revogar_equipe", () => {
  // `drop not null` e a unica forma de "drop" permitida.
  assert.equal(/\bdrop\b(?!\s+not\s+null)/i.test(CODIGO), false);
  assert.equal(/\btruncate\b/i.test(CODIGO), false);
  const fora = CODIGO.replace(corpoDaFuncao("oauth_revogar_equipe"), "");
  assert.equal(/\bdelete from\b/i.test(fora), false);
});

test("as funcoes de limpeza e a geracao do token nao sao redefinidas (0006/0007 continuam valendo)", () => {
  for (const nome of ["oauth_limpar_expirados", "oauth_limpar_clientes_expirados", "oauth_geracao_valida", "oauth_apagar_clientes_equipe", "oauth_registrar_tentativa"]) {
    assert.equal(CODIGO.includes(`create or replace function public.${nome}(`), false, nome);
  }
});

test("o cabecalho avisa a ordem: reexecutar a 0006 pede a 0007 e a 0008; a 0007 pede a 0008", () => {
  // Une as linhas de comentario do cabecalho para casar frases quebradas.
  const cabecalho = SQL.split("\n").filter((l) => l.startsWith("--")).map((l) => l.replace(/^--\s?/, "")).join(" ").replace(/\s+/g, " ");
  assert.match(cabecalho, /Se reexecutar a 0006, reexecute a 0007 e a 0008 em seguida/);
  assert.match(cabecalho, /Se reexecutar a 0007, reexecute a 0008 em seguida/);
  assert.match(cabecalho, /ANTES do deploy/);
});
