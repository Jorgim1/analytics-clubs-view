import { test } from "node:test";
import assert from "node:assert/strict";
import { linhaAccessVale } from "@/lib/oauth/acesso-core";
import { hashSegredo, classificarBearer, ACCESS_REGEX } from "@/lib/oauth/tokens";
import {
  APLICATIVOS_INDISPONIVEIS,
  montarAplicativos,
} from "@/lib/oauth/aplicativos-core";
import { responder401 } from "@/lib/mcp/http";

// Valores fixos e ficticios: nao ha segredo real aqui.
const AGORA = Date.UTC(2026, 11, 18, 12, 0, 0);
const ACCESS = "acmo_" + "A".repeat(43);
const HASH = hashSegredo(ACCESS);

const linha = (extra = {}) => ({
  equipe_id: "11111111-1111-4111-8111-111111111111",
  token_hash: "b".repeat(64),
  access_hash: HASH,
  access_expira_em: new Date(AGORA + 60_000).toISOString(),
  refresh_usado_em: null,
  revogado_em: null,
  escopo: "mcp:read offline_access",
  ...extra,
});

test("access token vigente e valido", () => {
  assert.equal(ACCESS_REGEX.test(ACCESS), true);
  assert.equal(linhaAccessVale(linha(), HASH, AGORA), true);
});

test("expirado (inclusive no instante exato), revogado e par substituido por rotacao sao recusados", () => {
  assert.equal(linhaAccessVale(linha({ access_expira_em: new Date(AGORA).toISOString() }), HASH, AGORA), false);
  assert.equal(linhaAccessVale(linha({ access_expira_em: "lixo" }), HASH, AGORA), false);
  assert.equal(linhaAccessVale(linha({ revogado_em: new Date(AGORA - 1000).toISOString() }), HASH, AGORA), false);
  assert.equal(linhaAccessVale(linha({ refresh_usado_em: new Date(AGORA - 1000).toISOString() }), HASH, AGORA), false);
});

test("escopo sem mcp:read e hash diferente sao recusados", () => {
  assert.equal(linhaAccessVale(linha({ escopo: "offline_access" }), HASH, AGORA), false);
  assert.equal(linhaAccessVale(linha(), hashSegredo("acmo_" + "B".repeat(43)), AGORA), false);
  assert.equal(linhaAccessVale(linha({ access_hash: "nao-e-hash" }), HASH, AGORA), false);
});

test("classificarBearer separa o token do clube do access token OAuth", () => {
  assert.deepEqual(classificarBearer(`Bearer ${ACCESS}`), { tipo: "oauth", token: ACCESS });
  const clube = "acm_" + "A".repeat(43);
  assert.deepEqual(classificarBearer(`Bearer ${clube}`), { tipo: "clube", token: clube });
  assert.equal(classificarBearer(`Bearer acmr_${"A".repeat(43)}`), null);
  assert.equal(classificarBearer(`Bearer acmk_${"A".repeat(43)}`), null);
});

test("401 do MCP: desafio com resource_metadata e scope, corpo generico e no-store", async () => {
  const url = "https://site.example/.well-known/oauth-protected-resource";
  const r = responder401(url);
  assert.equal(r.status, 401);
  assert.equal(r.headers.get("www-authenticate"), `Bearer resource_metadata="${url}", scope="mcp:read"`);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(await r.json(), { error: "Não autorizado." });
});

test("401 do MCP sem issuer confiavel mantem o Bearer simples de sempre", async () => {
  const r = responder401();
  assert.equal(r.headers.get("www-authenticate"), "Bearer");
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(await r.json(), { error: "Não autorizado." });
});

test("aplicativos conectados: nome, data, limite de 20 e 'mais de vinte'", () => {
  const nomes = new Map([["c1", "Claude"]]);
  const vazio = montarAplicativos([], nomes);
  assert.deepEqual(vazio, { disponivel: true, itens: [], maisDeVinte: false });

  const uma = montarAplicativos([{ client_id: "c1", conectado_em: "2026-12-18T12:00:00Z" }], nomes);
  assert.deepEqual(uma.itens, [{ clientId: "c1", nome: "Claude", conectadoEm: "2026-12-18T12:00:00Z" }]);
  assert.equal(uma.maisDeVinte, false);

  const semNome = montarAplicativos([{ client_id: "c9", conectado_em: "2026-12-18T12:00:00Z" }], nomes);
  assert.equal(semNome.itens[0].nome, "Aplicativo");

  const muitas = Array.from({ length: 21 }, (_, i) => ({ client_id: "c1", conectado_em: `2026-12-${String(i + 1).padStart(2, "0")}T00:00:00Z` }));
  const lista = montarAplicativos(muitas, nomes);
  assert.equal(lista.itens.length, 20);
  assert.equal(lista.maisDeVinte, true);
  assert.equal(montarAplicativos(muitas.slice(0, 20), nomes).maisDeVinte, false);

  assert.deepEqual(APLICATIVOS_INDISPONIVEIS, { disponivel: false, itens: [], maisDeVinte: false });
});
