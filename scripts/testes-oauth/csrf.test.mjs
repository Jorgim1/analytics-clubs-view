import { test } from "node:test";
import assert from "node:assert/strict";
import { derivarChaveCsrf, gerarTokenFormulario, verificarTokenFormulario } from "@/lib/oauth/csrf";
import { avaliarPedido } from "@/lib/oauth/autorizacao-core";

// Valores fixos e ficticios: nao ha segredo real aqui.
const CHAVE = derivarChaveCsrf("segredo-ficticio-de-teste-1");
const OUTRA = derivarChaveCsrf("segredo-ficticio-de-teste-2");
const AGORA = Date.UTC(2026, 11, 18, 12, 0, 0);
const P = {
  clientId: "acmcli_AAAAAAAAAAAAAAAAAAAAAA",
  redirectUri: "https://claude.ai/api/mcp/auth_callback",
  codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  state: "xyz",
  escopo: "mcp:read",
  recurso: null,
};

test("chave derivada tem 32 bytes e e deterministica", () => {
  assert.equal(CHAVE.length, 32);
  assert.deepEqual(derivarChaveCsrf("segredo-ficticio-de-teste-1"), CHAVE);
  assert.notDeepEqual(CHAVE, OUTRA);
});

test("token valido confere dentro da janela", () => {
  const t = gerarTokenFormulario(CHAVE, P, AGORA);
  assert.equal(t.split(".").length, 3);
  assert.equal(verificarTokenFormulario(CHAVE, t, P, AGORA), true);
  assert.equal(verificarTokenFormulario(CHAVE, t, P, AGORA + 899_000), true);
});

test("expirado (mais de 15 minutos) e recusado", () => {
  const t = gerarTokenFormulario(CHAVE, P, AGORA);
  assert.equal(verificarTokenFormulario(CHAVE, t, P, AGORA + 901_000), false);
});

test("iat no futuro alem da tolerancia e recusado; ate 60 s passa", () => {
  const futuro = gerarTokenFormulario(CHAVE, P, AGORA + 120_000);
  assert.equal(verificarTokenFormulario(CHAVE, futuro, P, AGORA), false);
  const quaseAgora = gerarTokenFormulario(CHAVE, P, AGORA + 30_000);
  assert.equal(verificarTokenFormulario(CHAVE, quaseAgora, P, AGORA), true);
});

test("adulterado em qualquer parametro e recusado", () => {
  const t = gerarTokenFormulario(CHAVE, P, AGORA);
  const variantes = [
    { ...P, clientId: "acmcli_BBBBBBBBBBBBBBBBBBBBBB" },
    { ...P, redirectUri: "https://evil.example/cb" },
    { ...P, codeChallenge: "A".repeat(43) },
    { ...P, state: "outro" },
    { ...P, state: null },
    { ...P, escopo: "mcp:read offline_access" },
    { ...P, recurso: "https://site.example/api/mcp" },
  ];
  for (const v of variantes) assert.equal(verificarTokenFormulario(CHAVE, t, v, AGORA), false);
});

test("assinatura trocada, nonce trocado, formato invalido e chave diferente sao recusados", () => {
  const t = gerarTokenFormulario(CHAVE, P, AGORA);
  const [iat, nonce, sig] = t.split(".");
  assert.equal(verificarTokenFormulario(CHAVE, `${iat}.${nonce}.${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`, P, AGORA), false);
  assert.equal(verificarTokenFormulario(CHAVE, `${iat}.${nonce}x.${sig}`, P, AGORA), false);
  assert.equal(verificarTokenFormulario(CHAVE, `${Number(iat) + 1}.${nonce}.${sig}`, P, AGORA), false);
  for (const lixo of ["", "a.b", "a.b.c.d", "abc.def.ghi", "..", "1.2.3", `${iat}.${nonce}.`, `${iat}..${sig}`]) {
    assert.equal(verificarTokenFormulario(CHAVE, lixo, P, AGORA), false, lixo);
  }
  assert.equal(verificarTokenFormulario(OUTRA, t, P, AGORA), false);
});

test("dois tokens do mesmo pedido sao diferentes (nonce) e ambos validos", () => {
  const a = gerarTokenFormulario(CHAVE, P, AGORA);
  const b = gerarTokenFormulario(CHAVE, P, AGORA);
  assert.notEqual(a, b);
  assert.equal(verificarTokenFormulario(CHAVE, b, P, AGORA), true);
});

// Normalizacao: o resumo vem do PedidoAutorizacao ja normalizado (finding 2).
const SITE = "https://site.example";
const CLIENTE = { clientId: P.clientId, nome: "App", redirectUris: [P.redirectUri] };
const base = {
  client_id: P.clientId,
  redirect_uri: P.redirectUri,
  response_type: "code",
  code_challenge: P.codeChallenge,
  code_challenge_method: "S256",
  state: "xyz",
};

// Mesma conversao que a pagina faz para os campos ocultos (pedido -> ParametrosForm).
const paraForm = (pedido) => ({
  clientId: pedido.clientId,
  redirectUri: pedido.redirectUri,
  codeChallenge: pedido.codeChallenge,
  state: pedido.state,
  escopo: pedido.escopo,
  recurso: pedido.recurso,
});

test("pedido com resource de barra final, host em maiusculas e scope fora de ordem gera o mesmo formulario que o canonico", () => {
  const canonico = avaliarPedido({ ...base, resource: `${SITE}/api/mcp`, scope: "mcp:read offline_access" }, CLIENTE, SITE).pedido;
  for (const extra of [
    { resource: `${SITE}/api/mcp/`, scope: "offline_access mcp:read" },
    { resource: "HTTPS://SITE.example/api/mcp", scope: "mcp:read offline_access" },
  ]) {
    const variante = avaliarPedido({ ...base, ...extra }, CLIENTE, SITE).pedido;
    assert.deepEqual(paraForm(variante), paraForm(canonico));
  }
});

test("token gerado na pagina verifica contra o pedido reavaliado a partir dos campos ocultos", () => {
  const renderizado = avaliarPedido(
    { ...base, resource: `${SITE}/api/mcp/`, scope: "offline_access mcp:read" },
    CLIENTE,
    SITE,
  ).pedido;
  const token = gerarTokenFormulario(CHAVE, paraForm(renderizado), AGORA);
  // O navegador devolve os campos ocultos (valores normalizados); o POST reavalia.
  const ocultos = {
    client_id: renderizado.clientId,
    redirect_uri: renderizado.redirectUri,
    code_challenge: renderizado.codeChallenge,
    state: renderizado.state ?? "",
    scope: renderizado.escopo,
    resource: renderizado.recurso ?? "",
    response_type: "code",
    code_challenge_method: "S256",
  };
  const reavaliado = avaliarPedido(ocultos, CLIENTE, SITE);
  assert.equal(reavaliado.tipo, "ok");
  assert.equal(verificarTokenFormulario(CHAVE, token, paraForm(reavaliado.pedido), AGORA), true);
});
