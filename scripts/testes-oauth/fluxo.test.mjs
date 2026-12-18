import { test } from "node:test";
import assert from "node:assert/strict";
import { renovarTokens, trocarCodigoPorTokens } from "@/lib/oauth/fluxo";
import { calcularDesafioS256 } from "@/lib/oauth/pkce";
import { gerarCodigo, gerarRefreshToken, gerarAccessToken, hashSegredo } from "@/lib/oauth/tokens";
import { TTL_ACCESS_SEG } from "@/lib/oauth/expiracao";

const T0 = Date.UTC(2026, 11, 18, 12, 0, 0);
const VERIFICADOR = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const CLIENTE = "acmcli_AAAAAAAAAAAAAAAAAAAAAA";
const OUTRO_CLIENTE = "acmcli_BBBBBBBBBBBBBBBBBBBBBB";
const EQUIPE = "11111111-1111-1111-1111-111111111111";
const GERACAO = "a".repeat(64);
const OUTRA_EQUIPE = "22222222-2222-2222-2222-222222222222";
const DONO = "33333333-3333-3333-3333-333333333333";
/** Cliente criado no painel do clube EQUIPE (grant sem token_hash). */
const CLIENTE_CLUBE = "acmcli_CCCCCCCCCCCCCCCCCCCCCC";

/**
 * Armazenamento em memoria com a MESMA semantica das funcoes SQL da 0006
 * (oauth_consumir_codigo e oauth_rotar_refresh): uso unico do code, familia,
 * reuso derruba a familia, geracao do token do clube invalida o grant.
 * Da 0008: grant com token_hash NULL vale pelo CLIENTE e pelo clube
 * (oauth_grant_valido): cliente existe com equipe_id = equipe do grant, clube
 * nao excluido e dono atual = dono da emissao.
 */
function criarArmazenamento() {
  const s = {
    agora: T0,
    codigos: new Map(),
    tokens: [],
    geracoesValidas: new Set([`${EQUIPE}|${GERACAO}`]),
    // Clientes do clube (os demais, como CLIENTE, sao DCR: sem equipe_id).
    clientes: new Map([[CLIENTE_CLUBE, { equipeId: EQUIPE, donoEmissao: DONO }]]),
    equipes: new Map([
      [EQUIPE, { excluida: false, donoId: DONO }],
      [OUTRA_EQUIPE, { excluida: false, donoId: DONO }],
    ]),
    nextId: 1,
  };
  const iso = () => new Date(s.agora).toISOString();
  const geracaoValida = (equipe, hash) => s.geracoesValidas.has(`${equipe}|${hash}`);
  /** Espelha oauth_grant_valido(equipe, client_id, token_hash). */
  const grantValido = (equipe, clientId, hash) => {
    if (hash !== null) return geracaoValida(equipe, hash);
    const cli = s.clientes.get(clientId);
    const eq = s.equipes.get(equipe);
    return !!cli && !!eq && cli.equipeId === equipe && !eq.excluida && cli.donoEmissao === eq.donoId;
  };
  const revogarFamilia = (familiaId) => {
    for (const t of s.tokens) if (t.familiaId === familiaId && !t.revogadoEm) t.revogadoEm = iso();
  };
  s.arm = {
    async buscarCodigo(codeHash) {
      const c = s.codigos.get(codeHash);
      return c
        ? { codeHash, clientId: c.clientId, redirectUri: c.redirectUri, codeChallenge: c.codeChallenge, expiraEm: c.expiraEm, usadoEm: c.usadoEm }
        : null;
    },
    async consumirCodigo(a) {
      const c = s.codigos.get(a.codeHash);
      if (c && c.usadoEm === null && Date.parse(c.expiraEm) > s.agora && grantValido(c.equipeId, c.clientId, c.tokenHash)) {
        c.usadoEm = iso();
        s.tokens.push({
          id: s.nextId++, familiaId: c.familiaId, clientId: c.clientId, equipeId: c.equipeId, tokenHash: c.tokenHash,
          accessHash: a.accessHash, refreshHash: a.refreshHash, escopo: c.escopo, recurso: c.recurso,
          accessExpiraEm: a.accessExpira, refreshExpiraEm: a.refreshExpira, refreshUsadoEm: null, revogadoEm: null,
        });
        return { resultado: "ok", equipeId: c.equipeId, clientId: c.clientId, familiaId: c.familiaId, escopo: c.escopo, recurso: c.recurso };
      }
      if (c && c.usadoEm !== null) {
        revogarFamilia(c.familiaId);
        return { resultado: "reuso", familiaId: c.familiaId };
      }
      return { resultado: "invalido" };
    },
    async rotarRefresh(a) {
      const t = s.tokens.find((x) => x.refreshHash === a.refreshHash);
      if (!t || t.clientId !== a.clientId || t.revogadoEm) return { resultado: "invalido" };
      if (t.refreshUsadoEm) {
        revogarFamilia(t.familiaId);
        return { resultado: "reuso", familiaId: t.familiaId };
      }
      if (Date.parse(t.refreshExpiraEm) <= s.agora) return { resultado: "invalido" };
      if (!grantValido(t.equipeId, t.clientId, t.tokenHash)) {
        revogarFamilia(t.familiaId);
        return { resultado: "invalido" };
      }
      t.refreshUsadoEm = iso();
      s.tokens.push({
        ...t, id: s.nextId++, accessHash: a.novoAccessHash, refreshHash: a.novoRefreshHash,
        accessExpiraEm: a.accessExpira, refreshExpiraEm: a.refreshExpira, refreshUsadoEm: null, revogadoEm: null,
      });
      return { resultado: "ok", equipeId: t.equipeId, clientId: t.clientId, familiaId: t.familiaId, escopo: t.escopo, recurso: t.recurso };
    },
  };
  /** Equivalente a oauth_revogar_equipe + validacao do access em tempo de requisicao. */
  s.criarCodigo = (extra = {}) => {
    const c = gerarCodigo();
    s.codigos.set(c.hash, {
      clientId: CLIENTE, equipeId: EQUIPE, tokenHash: GERACAO, familiaId: `fam-${s.nextId++}`,
      redirectUri: REDIRECT, codeChallenge: calcularDesafioS256(VERIFICADOR), escopo: "mcp:read offline_access",
      recurso: "https://site.example/api/mcp", expiraEm: new Date(s.agora + 300_000).toISOString(), usadoEm: null, ...extra,
    });
    return c.valor;
  };
  /** Equivalente ao delete de oauth_clientes: as FKs on delete cascade apagam codigos e tokens. */
  s.apagarCliente = (clientId) => {
    s.clientes.delete(clientId);
    for (const [hash, c] of s.codigos) if (c.clientId === clientId) s.codigos.delete(hash);
    s.tokens = s.tokens.filter((t) => t.clientId !== clientId);
  };
  /** Espelha oauth_revogar_equipe (0008): so os grants presos ao token (token_hash nao nulo). */
  s.revogarEquipe = (equipeId) => {
    for (const [hash, c] of s.codigos) if (c.equipeId === equipeId && c.tokenHash !== null) s.codigos.delete(hash);
    for (const t of s.tokens) if (t.equipeId === equipeId && t.tokenHash !== null && !t.revogadoEm) t.revogadoEm = iso();
  };
  s.accessValido = (accessBruto) => {
    const t = s.tokens.find((x) => x.accessHash === hashSegredo(accessBruto));
    return !!t && !t.revogadoEm && !t.refreshUsadoEm && Date.parse(t.accessExpiraEm) > s.agora && grantValido(t.equipeId, t.clientId, t.tokenHash);
  };
  return s;
}

const troca = (s, code, extra = {}) =>
  trocarCodigoPorTokens({ clientId: CLIENTE, code, redirectUri: REDIRECT, codeVerifier: VERIFICADOR, ...extra }, s.arm, s.agora);

test("troca feliz devolve par de tokens e o access passa a valer", async () => {
  const s = criarArmazenamento();
  const r = await troca(s, s.criarCodigo());
  assert.equal(r.ok, true);
  assert.match(r.resposta.access_token, /^acmo_[A-Za-z0-9_-]{43}$/);
  assert.match(r.resposta.refresh_token, /^acmr_[A-Za-z0-9_-]{43}$/);
  assert.equal(r.resposta.token_type, "Bearer");
  assert.equal(r.resposta.expires_in, TTL_ACCESS_SEG);
  assert.equal(r.resposta.scope, "mcp:read offline_access");
  assert.equal(s.accessValido(r.resposta.access_token), true);
  // Guardou so hashes.
  assert.equal(s.tokens[0].accessHash, hashSegredo(r.resposta.access_token));
  assert.equal(s.tokens[0].refreshHash, hashSegredo(r.resposta.refresh_token));
});

const invalidGrant = (r) => {
  assert.equal(r.ok, false);
  assert.equal(r.erro.error, "invalid_grant");
  assert.equal(r.erro.status, 400);
};

test("code inexistente, malformado ou do clube (acm_) e invalid_grant", async () => {
  const s = criarArmazenamento();
  invalidGrant(await troca(s, gerarCodigo().valor));
  invalidGrant(await troca(s, "acm_" + "A".repeat(43)));
  invalidGrant(await troca(s, "lixo"));
});

test("client_id diferente do code e invalid_grant e nao consome o code", async () => {
  const s = criarArmazenamento();
  const code = s.criarCodigo();
  invalidGrant(await troca(s, code, { clientId: OUTRO_CLIENTE }));
  assert.equal((await troca(s, code)).ok, true);
});

test("redirect_uri diferente e invalid_grant", async () => {
  const s = criarArmazenamento();
  const code = s.criarCodigo();
  invalidGrant(await troca(s, code, { redirectUri: REDIRECT + "/" }));
  invalidGrant(await troca(s, code, { redirectUri: "https://evil.example/cb" }));
});

test("code expirado e invalid_grant (borda exata ja expirou)", async () => {
  const s = criarArmazenamento();
  const code = s.criarCodigo();
  s.agora = T0 + 299_999;
  assert.equal((await troca(s, code)).ok, true);
  const s2 = criarArmazenamento();
  const code2 = s2.criarCodigo();
  s2.agora = T0 + 300_000;
  invalidGrant(await troca(s2, code2));
});

test("PKCE errado e invalid_grant e o code NAO e consumido", async () => {
  const s = criarArmazenamento();
  const code = s.criarCodigo();
  invalidGrant(await troca(s, code, { codeVerifier: "x".repeat(43) }));
  invalidGrant(await troca(s, code, { codeVerifier: "curto" }));
  assert.equal(s.codigos.values().next().value.usadoEm, null);
  assert.equal((await troca(s, code)).ok, true);
});

test("code reutilizado: invalid_grant e os tokens emitidos a partir dele sao revogados", async () => {
  const s = criarArmazenamento();
  const code = s.criarCodigo();
  const primeira = await troca(s, code);
  assert.equal(primeira.ok, true);
  assert.equal(s.accessValido(primeira.resposta.access_token), true);
  const segunda = await troca(s, code);
  invalidGrant(segunda);
  assert.ok(segunda.reuso);
  assert.equal(s.accessValido(primeira.resposta.access_token), false);
  // O refresh da primeira troca tambem morreu.
  invalidGrant(await renovarTokens({ clientId: CLIENTE, refreshToken: primeira.resposta.refresh_token }, s.arm, s.agora));
});

test("geracao do token do clube morta: a troca falha", async () => {
  const s = criarArmazenamento();
  const code = s.criarCodigo();
  s.geracoesValidas.clear();
  invalidGrant(await troca(s, code));
  assert.equal(s.tokens.length, 0);
});

test("refresh feliz: par novo, o antigo deixa de valer", async () => {
  const s = criarArmazenamento();
  const inicial = (await troca(s, s.criarCodigo())).resposta;
  s.agora += 1000;
  const r = await renovarTokens({ clientId: CLIENTE, refreshToken: inicial.refresh_token }, s.arm, s.agora);
  assert.equal(r.ok, true);
  assert.notEqual(r.resposta.access_token, inicial.access_token);
  assert.notEqual(r.resposta.refresh_token, inicial.refresh_token);
  assert.equal(r.resposta.scope, "mcp:read offline_access");
  assert.equal(s.accessValido(inicial.access_token), false);
  assert.equal(s.accessValido(r.resposta.access_token), true);
  // Mesma familia, conectado_em e sem teto absoluto: a rotacao emite 60 dias novos.
  assert.equal(s.tokens[1].familiaId, s.tokens[0].familiaId);
  assert.equal(Date.parse(s.tokens[1].refreshExpiraEm) - s.agora, 60 * 24 * 3600 * 1000);
});

test("refresh reapresentado derruba a familia, inclusive o par novo", async () => {
  const s = criarArmazenamento();
  const inicial = (await troca(s, s.criarCodigo())).resposta;
  const novo = (await renovarTokens({ clientId: CLIENTE, refreshToken: inicial.refresh_token }, s.arm, s.agora)).resposta;
  const reuso = await renovarTokens({ clientId: CLIENTE, refreshToken: inicial.refresh_token }, s.arm, s.agora);
  invalidGrant(reuso);
  assert.ok(reuso.reuso);
  assert.equal(s.accessValido(novo.access_token), false);
  invalidGrant(await renovarTokens({ clientId: CLIENTE, refreshToken: novo.refresh_token }, s.arm, s.agora));
});

test("refresh de outro cliente e invalid_grant e nao rotaciona", async () => {
  const s = criarArmazenamento();
  const inicial = (await troca(s, s.criarCodigo())).resposta;
  invalidGrant(await renovarTokens({ clientId: OUTRO_CLIENTE, refreshToken: inicial.refresh_token }, s.arm, s.agora));
  assert.equal((await renovarTokens({ clientId: CLIENTE, refreshToken: inicial.refresh_token }, s.arm, s.agora)).ok, true);
});

test("refresh expirado e invalid_grant", async () => {
  const s = criarArmazenamento();
  const inicial = (await troca(s, s.criarCodigo())).resposta;
  s.agora += 60 * 24 * 3600 * 1000;
  invalidGrant(await renovarTokens({ clientId: CLIENTE, refreshToken: inicial.refresh_token }, s.arm, s.agora));
});

test("refresh inexistente, access, code e token do clube (acm_) sao recusados por formato", async () => {
  const s = criarArmazenamento();
  invalidGrant(await renovarTokens({ clientId: CLIENTE, refreshToken: gerarRefreshToken().valor }, s.arm, s.agora));
  invalidGrant(await renovarTokens({ clientId: CLIENTE, refreshToken: gerarAccessToken().valor }, s.arm, s.agora));
  invalidGrant(await renovarTokens({ clientId: CLIENTE, refreshToken: gerarCodigo().valor }, s.arm, s.agora));
  invalidGrant(await renovarTokens({ clientId: CLIENTE, refreshToken: "acm_" + "A".repeat(43) }, s.arm, s.agora));
});

test("token do clube regenerado: o access morre na hora e o refresh falha e derruba a familia", async () => {
  const s = criarArmazenamento();
  const inicial = (await troca(s, s.criarCodigo())).resposta;
  s.geracoesValidas.clear();
  assert.equal(s.accessValido(inicial.access_token), false);
  invalidGrant(await renovarTokens({ clientId: CLIENTE, refreshToken: inicial.refresh_token }, s.arm, s.agora));
  assert.ok(s.tokens.every((t) => t.revogadoEm));
});

test("access expirado nao vale; um erro nunca devolve tokens", async () => {
  const s = criarArmazenamento();
  const inicial = (await troca(s, s.criarCodigo())).resposta;
  s.agora += 3600 * 1000;
  assert.equal(s.accessValido(inicial.access_token), false);
  const r = await troca(s, gerarCodigo().valor);
  assert.equal(r.resposta, undefined);
});

test("cliente removido (cascata): o access deixa de valer, o refresh e o code falham", async () => {
  const s = criarArmazenamento();
  const inicial = (await troca(s, s.criarCodigo())).resposta;
  const codePendente = s.criarCodigo();
  assert.equal(s.accessValido(inicial.access_token), true);
  s.apagarCliente(CLIENTE);
  assert.equal(s.accessValido(inicial.access_token), false);
  invalidGrant(await renovarTokens({ clientId: CLIENTE, refreshToken: inicial.refresh_token }, s.arm, s.agora));
  invalidGrant(await troca(s, codePendente));
  assert.equal(s.tokens.length, 0);
});

test("remover um cliente nao derruba os tokens de outro cliente", async () => {
  const s = criarArmazenamento();
  const inicial = (await troca(s, s.criarCodigo())).resposta;
  s.apagarCliente(OUTRO_CLIENTE);
  assert.equal(s.accessValido(inicial.access_token), true);
});

// ---- Da 0008: grants SEM token_hash (cliente do clube criado no painel) ----

const codeClube = (s, extra = {}) => s.criarCodigo({ clientId: CLIENTE_CLUBE, tokenHash: null, ...extra });
const trocaClube = (s, code, extra = {}) => troca(s, code, { clientId: CLIENTE_CLUBE, ...extra });
const renovarClube = (s, refreshToken) => renovarTokens({ clientId: CLIENTE_CLUBE, refreshToken }, s.arm, s.agora);

test("code sem token_hash: a troca emite o par de tokens e o grant fica sem token_hash", async () => {
  const s = criarArmazenamento();
  // O clube nao tem nenhuma geracao de token: so o cliente sustenta o grant.
  s.geracoesValidas.clear();
  const r = await trocaClube(s, codeClube(s));
  assert.equal(r.ok, true);
  assert.match(r.resposta.access_token, /^acmo_[A-Za-z0-9_-]{43}$/);
  assert.equal(s.tokens[0].tokenHash, null);
  assert.equal(s.tokens[0].equipeId, EQUIPE);
  assert.equal(s.accessValido(r.resposta.access_token), true);
});

test("refresh de grant sem token_hash: rotaciona, mantem token_hash nulo e o par antigo morre", async () => {
  const s = criarArmazenamento();
  s.geracoesValidas.clear();
  const inicial = (await trocaClube(s, codeClube(s))).resposta;
  s.agora += 1000;
  const r = await renovarClube(s, inicial.refresh_token);
  assert.equal(r.ok, true);
  assert.equal(s.tokens[1].tokenHash, null);
  assert.equal(s.tokens[1].familiaId, s.tokens[0].familiaId);
  assert.equal(s.accessValido(inicial.access_token), false);
  assert.equal(s.accessValido(r.resposta.access_token), true);
  // Reapresentar o refresh antigo e reuso: derruba a familia.
  const reuso = await renovarClube(s, inicial.refresh_token);
  invalidGrant(reuso);
  assert.ok(reuso.reuso);
  assert.equal(s.accessValido(r.resposta.access_token), false);
});

test("code sem token_hash e de uso unico: a segunda troca e reuso e revoga a familia", async () => {
  const s = criarArmazenamento();
  const code = codeClube(s);
  const primeira = await trocaClube(s, code);
  assert.equal(primeira.ok, true);
  const segunda = await trocaClube(s, code);
  invalidGrant(segunda);
  assert.ok(segunda.reuso);
  assert.equal(s.accessValido(primeira.resposta.access_token), false);
});

test("token do clube trocado, revogado ou oauth_revogar_equipe NAO derrubam o grant do cliente do clube", async () => {
  const s = criarArmazenamento();
  const inicial = (await trocaClube(s, codeClube(s))).resposta;
  // Gerar outro token / revogar o token: a geracao antiga morre.
  s.geracoesValidas.clear();
  s.revogarEquipe(EQUIPE);
  assert.equal(s.accessValido(inicial.access_token), true);
  s.agora += 1000;
  const r = await renovarClube(s, inicial.refresh_token);
  assert.equal(r.ok, true);
  assert.equal(s.accessValido(r.resposta.access_token), true);
  // Um code pendente tambem sobrevive.
  const pendente = codeClube(s);
  s.revogarEquipe(EQUIPE);
  assert.equal((await trocaClube(s, pendente)).ok, true);
});

test("o mesmo evento derruba o grant DCR (preso a geracao do token) e poupa o do clube", async () => {
  const s = criarArmazenamento();
  const dcr = (await troca(s, s.criarCodigo())).resposta;
  const clube = (await trocaClube(s, codeClube(s))).resposta;
  s.geracoesValidas.clear();
  s.revogarEquipe(EQUIPE);
  assert.equal(s.accessValido(dcr.access_token), false);
  assert.equal(s.accessValido(clube.access_token), true);
  invalidGrant(await renovarTokens({ clientId: CLIENTE, refreshToken: dcr.refresh_token }, s.arm, s.agora));
  assert.equal((await renovarClube(s, clube.refresh_token)).ok, true);
});

test("DCR continua preso a geracao: code com token_hash nulo de cliente DCR e invalido", async () => {
  const s = criarArmazenamento();
  // Alguem gravou NULL na mao para um cliente que nao e do clube.
  const code = s.criarCodigo({ clientId: CLIENTE, tokenHash: null });
  invalidGrant(await troca(s, code));
  assert.equal(s.tokens.length, 0);
  // Com token_hash, a regra de sempre.
  s.geracoesValidas.clear();
  invalidGrant(await troca(s, s.criarCodigo()));
});

test("cliente do clube removido (cascata): access, refresh e code pendente deixam de valer", async () => {
  const s = criarArmazenamento();
  const inicial = (await trocaClube(s, codeClube(s))).resposta;
  const pendente = codeClube(s);
  assert.equal(s.accessValido(inicial.access_token), true);
  s.apagarCliente(CLIENTE_CLUBE);
  assert.equal(s.accessValido(inicial.access_token), false);
  invalidGrant(await renovarClube(s, inicial.refresh_token));
  invalidGrant(await trocaClube(s, pendente));
});

test("clube excluido invalida o grant sem token: access na hora, refresh e code falham", async () => {
  const s = criarArmazenamento();
  const inicial = (await trocaClube(s, codeClube(s))).resposta;
  const pendente = codeClube(s);
  s.equipes.get(EQUIPE).excluida = true;
  assert.equal(s.accessValido(inicial.access_token), false);
  invalidGrant(await renovarClube(s, inicial.refresh_token));
  assert.ok(s.tokens.every((t) => t.revogadoEm), "o refresh falho derruba a familia");
  invalidGrant(await trocaClube(s, pendente));
});

test("dono do clube mudou (dono_id_emissao): o grant sem token deixa de valer, inclusive com dono nulo", async () => {
  for (const novoDono of ["44444444-4444-4444-4444-444444444444", null]) {
    const s = criarArmazenamento();
    const inicial = (await trocaClube(s, codeClube(s))).resposta;
    const pendente = codeClube(s);
    s.equipes.get(EQUIPE).donoId = novoDono;
    assert.equal(s.accessValido(inicial.access_token), false);
    invalidGrant(await renovarClube(s, inicial.refresh_token));
    invalidGrant(await trocaClube(s, pendente));
  }
});

test("cliente de um clube nao sustenta grant de outro clube", async () => {
  const s = criarArmazenamento();
  // Code do cliente do clube EQUIPE gravado para OUTRA_EQUIPE (nao deveria existir): nao troca.
  invalidGrant(await trocaClube(s, codeClube(s, { equipeId: OUTRA_EQUIPE })));
  assert.equal(s.tokens.length, 0);
  // Idem para um grant ja emitido que passe a apontar para outro clube.
  const inicial = (await trocaClube(s, codeClube(s))).resposta;
  s.tokens[0].equipeId = OUTRA_EQUIPE;
  assert.equal(s.accessValido(inicial.access_token), false);
});

test("remover o cliente do clube nao derruba grants de outros clientes nem do DCR", async () => {
  const s = criarArmazenamento();
  const dcr = (await troca(s, s.criarCodigo())).resposta;
  const clube = (await trocaClube(s, codeClube(s))).resposta;
  s.apagarCliente(CLIENTE_CLUBE);
  assert.equal(s.accessValido(dcr.access_token), true);
  assert.equal(s.accessValido(clube.access_token), false);
});
