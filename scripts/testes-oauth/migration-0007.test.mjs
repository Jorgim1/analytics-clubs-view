import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Leitura do TEXTO da migration (sem banco): rede contra regressoes. Nao
// substitui aplicar a 0007 e rodar o fluxo de verdade.
const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SQL = readFileSync(resolve(RAIZ, "supabase", "migrations", "0007_oauth_clientes_equipe.sql"), "utf8");
// Sem os comentarios de linha ("-- ...") para nao casar com texto explicativo.
const CODIGO = SQL.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");

/** Corpo de uma funcao: do `create or replace function <nome>` ate o `$$;` seguinte. */
function corpoDaFuncao(nome) {
  const ini = CODIGO.indexOf(`create or replace function public.${nome}`);
  assert.ok(ini >= 0, `funcao ${nome} nao encontrada`);
  const fim = CODIGO.indexOf("$$;", CODIGO.indexOf("as $$", ini) + 5);
  assert.ok(fim > ini, `fim da funcao ${nome} nao encontrado`);
  return CODIGO.slice(ini, fim + 3);
}

test("acrescenta equipe_id e criado_por de forma idempotente, com cascata no clube", () => {
  assert.match(CODIGO, /add column if not exists equipe_id uuid references public\.equipes \(id\) on delete cascade/);
  assert.match(CODIGO, /add column if not exists criado_por uuid references public\.perfis \(id\) on delete set null/);
});

test("check do cliente do clube: confidencial e um unico redirect, criado so se ainda nao existir", () => {
  assert.match(CODIGO, /oauth_clientes_equipe_check/);
  assert.match(CODIGO, /if not exists \(\s*select 1 from pg_constraint/);
  assert.match(CODIGO, /equipe_id is null\s+or \(metodo_auth <> 'none' and cardinality\(redirect_uris\) = 1\)/);
});

test("indice parcial por equipe_id, idempotente", () => {
  assert.match(CODIGO, /create index if not exists oauth_clientes_equipe_idx\s+on public\.oauth_clientes \(equipe_id\) where equipe_id is not null/);
});

test("a limpeza de clientes expirados so apaga clientes DCR (equipe_id is null) nos dois criterios", () => {
  const f = corpoDaFuncao("oauth_limpar_clientes_expirados");
  assert.match(f, /where equipe_id is null\s+and \(/);
  assert.match(f, /ultimo_uso_em is null and criado_em < now\(\) - interval '24 hours'/);
  assert.match(f, /ultimo_uso_em < now\(\) - interval '180 days'/);
  assert.match(f, /limit 500/);
  // O filtro vem antes dos criterios de tempo e os dois ficam entre parenteses.
  assert.ok(f.indexOf("equipe_id is null") < f.indexOf("interval '24 hours'"));
  assert.ok(f.indexOf("equipe_id is null") < f.indexOf("interval '180 days'"));
});

test("a criacao trava a linha do clube antes de contar e fixa o metodo client_secret_post", () => {
  const f = corpoDaFuncao("oauth_criar_cliente_equipe");
  assert.match(f, /for no key update/);
  assert.ok(f.indexOf("for no key update") < f.indexOf("count(*)"));
  assert.ok(f.indexOf("count(*)") < f.indexOf("insert into public.oauth_clientes"));
  assert.match(f, /'client_secret_post'/);
  assert.match(f, /v_total >= p_limite/);
  assert.match(f, /equipe_id = p_equipe_id/);
  assert.match(f, /p_dono_esperado is not null and v_dono is distinct from p_dono_esperado/);
  assert.match(f, /e\.excluida/);
  assert.match(f, /language plpgsql\s+security invoker/);
  for (const r of ["ok", "limite", "equipe_invalida", "sem_permissao"]) {
    assert.match(f, new RegExp(`'resultado', '${r}'`));
  }
});

test("a exclusao por clube trava o clube e apaga so os clientes dele", () => {
  const f = corpoDaFuncao("oauth_apagar_clientes_equipe");
  assert.match(f, /for no key update/);
  assert.match(f, /delete from public\.oauth_clientes where equipe_id = p_equipe_id/);
  assert.match(f, /security invoker/);
});

test("funcoes novas: revoke de public/anon/authenticated e grant so para service_role", () => {
  for (const assinatura of [
    "oauth_criar_cliente_equipe\\(uuid, uuid, uuid, text, text, text, text, integer\\)",
    "oauth_apagar_clientes_equipe\\(uuid\\)",
    "oauth_limpar_clientes_expirados\\(\\)",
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
});

test("nao apaga nada existente: sem drop e sem delete fora das funcoes", () => {
  assert.equal(/\bdrop\b/i.test(CODIGO), false);
  assert.equal(/\btruncate\b/i.test(CODIGO), false);
  const fora = CODIGO
    .replace(corpoDaFuncao("oauth_limpar_clientes_expirados"), "")
    .replace(corpoDaFuncao("oauth_apagar_clientes_equipe"), "");
  assert.equal(/\bdelete from\b/i.test(fora), false);
});

test("o cabecalho avisa para reexecutar a 0007 se a 0006 for reexecutada", () => {
  assert.match(SQL, /reexecutar a 0006[\s\S]*?reexecute a 0007/);
});
