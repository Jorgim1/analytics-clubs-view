import { test } from "node:test";
import assert from "node:assert/strict";
import { equipeDoEmbed, grantDoClubeVale, linhaAccessVale } from "@/lib/oauth/acesso-core";
import { classificarVinculo } from "@/lib/oauth/vinculo-core";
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
  client_id: "acmcli_AAAAAAAAAAAAAAAAAAAAAA",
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

test("grant sem token_hash (cliente do clube): as regras de data, revogacao, rotacao e escopo valem igual", () => {
  const sem = (extra = {}) => linha({ token_hash: null, ...extra });
  assert.equal(linhaAccessVale(sem(), HASH, AGORA), true);
  assert.equal(linhaAccessVale(sem({ revogado_em: new Date(AGORA - 1000).toISOString() }), HASH, AGORA), false);
  assert.equal(linhaAccessVale(sem({ refresh_usado_em: new Date(AGORA - 1000).toISOString() }), HASH, AGORA), false);
  assert.equal(linhaAccessVale(sem({ access_expira_em: new Date(AGORA).toISOString() }), HASH, AGORA), false);
  assert.equal(linhaAccessVale(sem({ escopo: "offline_access" }), HASH, AGORA), false);
});

const EQUIPE_A = "11111111-1111-4111-8111-111111111111";
const EQUIPE_B = "22222222-2222-4222-8222-222222222222";
const DONO = "33333333-3333-4333-8333-333333333333";
const equipe = (extra = {}) => ({
  club_id: 10185,
  nome_oficial: "Clube A",
  nome_cadastro: null,
  excluida: false,
  dono_id: DONO,
  ...extra,
});
const cliente = (extra = {}) => ({
  client_id: "acmcli_AAAAAAAAAAAAAAAAAAAAAA",
  equipe_id: EQUIPE_A,
  dono_id_emissao: DONO,
  equipes: equipe(),
  ...extra,
});

test("grantDoClubeVale: cliente do clube ativo, mesmo dono da emissao", () => {
  assert.equal(grantDoClubeVale(cliente(), EQUIPE_A), true);
  // O PostgREST pode devolver o clube embutido como lista de um item.
  assert.equal(grantDoClubeVale(cliente({ equipes: [equipe()] }), EQUIPE_A), true);
});

test("grantDoClubeVale: cliente removido, de outro clube, sem clube (DCR) ou clube ausente nao valem", () => {
  assert.equal(grantDoClubeVale(null, EQUIPE_A), false);
  assert.equal(grantDoClubeVale(undefined, EQUIPE_A), false);
  // Grant do clube A com cliente cadastrado para o clube B.
  assert.equal(grantDoClubeVale(cliente({ equipe_id: EQUIPE_B }), EQUIPE_A), false);
  // Cliente DCR (equipe_id nulo) nunca sustenta grant sem token.
  assert.equal(grantDoClubeVale(cliente({ equipe_id: null, equipes: null }), EQUIPE_A), false);
  assert.equal(grantDoClubeVale(cliente({ equipes: null }), EQUIPE_A), false);
  assert.equal(grantDoClubeVale(cliente({ equipes: [] }), EQUIPE_A), false);
});

test("grantDoClubeVale: clube excluido e dono diferente da emissao nao valem; NULL so casa com NULL", () => {
  assert.equal(grantDoClubeVale(cliente({ equipes: equipe({ excluida: true }) }), EQUIPE_A), false);
  const OUTRO_DONO = "44444444-4444-4444-8444-444444444444";
  assert.equal(grantDoClubeVale(cliente({ equipes: equipe({ dono_id: OUTRO_DONO }) }), EQUIPE_A), false);
  // Dono removido (perfil apagado): dono atual NULL, emissao preenchida.
  assert.equal(grantDoClubeVale(cliente({ equipes: equipe({ dono_id: null }) }), EQUIPE_A), false);
  // Emissao NULL com dono atual preenchido.
  assert.equal(grantDoClubeVale(cliente({ dono_id_emissao: null }), EQUIPE_A), false);
  // Os dois NULL (clube admin-only): vale, como mcp_tokens.dono_id_emissao.
  assert.equal(grantDoClubeVale(cliente({ dono_id_emissao: null, equipes: equipe({ dono_id: null }) }), EQUIPE_A), true);
});

test("equipeDoEmbed normaliza objeto, lista e vazio", () => {
  assert.equal(equipeDoEmbed(null), null);
  assert.equal(equipeDoEmbed([]), null);
  assert.deepEqual(equipeDoEmbed([equipe()]), equipe());
  assert.deepEqual(equipeDoEmbed(equipe()), equipe());
});

test("classificarVinculo: DCR, clube ativo, clube indisponivel", () => {
  const linhaVinc = (extra = {}) => ({ equipe_id: EQUIPE_A, dono_id_emissao: DONO, equipes: equipe(), ...extra });
  assert.deepEqual(classificarVinculo(null), { tipo: "dcr" });
  assert.deepEqual(classificarVinculo(linhaVinc({ equipe_id: null, equipes: null })), { tipo: "dcr" });
  assert.deepEqual(classificarVinculo(linhaVinc()), { tipo: "clube", equipeId: EQUIPE_A, nomeClube: "Clube A" });
  // O clube vem da linha do cliente.
  assert.equal(classificarVinculo(linhaVinc({ equipe_id: EQUIPE_B })).equipeId, EQUIPE_B);
  assert.equal(classificarVinculo(linhaVinc({ equipes: equipe({ nome_oficial: null, nome_cadastro: "Cadastro" }) })).nomeClube, "Cadastro");
  assert.deepEqual(classificarVinculo(linhaVinc({ equipes: equipe({ excluida: true }) })), { tipo: "clube_indisponivel" });
  assert.deepEqual(classificarVinculo(linhaVinc({ equipes: null })), { tipo: "clube_indisponivel" });
  assert.deepEqual(classificarVinculo(linhaVinc({ equipes: equipe({ dono_id: EQUIPE_B }) })), { tipo: "clube_indisponivel" });
  assert.deepEqual(classificarVinculo(linhaVinc({ dono_id_emissao: null })), { tipo: "clube_indisponivel" });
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
