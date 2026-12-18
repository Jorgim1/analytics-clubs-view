import { test } from "node:test";
import assert from "node:assert/strict";
import { avaliarPedido, montarUrlVoltar, STATE_MAXIMO } from "@/lib/oauth/autorizacao-core";

const SITE = "https://site.example";
const CLIENT_ID = "acmcli_AAAAAAAAAAAAAAAAAAAAAA";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const CLIENTE = { clientId: CLIENT_ID, nome: "App", redirectUris: [REDIRECT, "http://127.0.0.1:8976/callback"] };

const valido = (extra = {}) => ({
  client_id: CLIENT_ID,
  redirect_uri: REDIRECT,
  response_type: "code",
  code_challenge: CHALLENGE,
  code_challenge_method: "S256",
  state: "xyz",
  ...extra,
});

test("pedido valido devolve o pedido normalizado", () => {
  const r = avaliarPedido(valido(), CLIENTE, SITE);
  assert.equal(r.tipo, "ok");
  assert.deepEqual(r.pedido, {
    clientId: CLIENT_ID,
    redirectUri: REDIRECT,
    codeChallenge: CHALLENGE,
    state: "xyz",
    escopo: "mcp:read",
    recurso: null,
  });
});

test("client_id: ausente, mal formado, desconhecido ou repetido mostram a pagina de erro", () => {
  assert.deepEqual(avaliarPedido(valido({ client_id: undefined }), CLIENTE, SITE), { tipo: "erro_pagina", motivo: "ausente" });
  assert.deepEqual(avaliarPedido(valido({ client_id: "abc" }), CLIENTE, SITE), { tipo: "erro_pagina", motivo: "client_desconhecido" });
  assert.deepEqual(avaliarPedido(valido(), null, SITE), { tipo: "erro_pagina", motivo: "client_desconhecido" });
  assert.deepEqual(
    avaliarPedido(valido({ client_id: "acmcli_BBBBBBBBBBBBBBBBBBBBBB" }), CLIENTE, SITE),
    { tipo: "erro_pagina", motivo: "client_desconhecido" },
  );
  assert.deepEqual(avaliarPedido(valido({ client_id: [CLIENT_ID, CLIENT_ID] }), CLIENTE, SITE), { tipo: "erro_pagina", motivo: "parametro_repetido" });
});

test("redirect_uri: ausente, nao registrado, invalido ou repetido mostram a pagina de erro (nunca redirecionam)", () => {
  assert.deepEqual(avaliarPedido(valido({ redirect_uri: undefined }), CLIENTE, SITE), { tipo: "erro_pagina", motivo: "ausente" });
  assert.deepEqual(avaliarPedido(valido({ redirect_uri: "https://evil.example/cb" }), CLIENTE, SITE), { tipo: "erro_pagina", motivo: "redirect_invalido" });
  assert.deepEqual(avaliarPedido(valido({ redirect_uri: REDIRECT + "/" }), CLIENTE, SITE), { tipo: "erro_pagina", motivo: "redirect_invalido" });
  assert.deepEqual(avaliarPedido(valido({ redirect_uri: "javascript:alert(1)" }), CLIENTE, SITE), { tipo: "erro_pagina", motivo: "redirect_invalido" });
  assert.deepEqual(avaliarPedido(valido({ redirect_uri: [REDIRECT, REDIRECT] }), CLIENTE, SITE), { tipo: "erro_pagina", motivo: "parametro_repetido" });
});

test("loopback casa ignorando a porta e o pedido guarda a string enviada", () => {
  const r = avaliarPedido(valido({ redirect_uri: "http://127.0.0.1:50123/callback" }), CLIENTE, SITE);
  assert.equal(r.tipo, "ok");
  assert.equal(r.pedido.redirectUri, "http://127.0.0.1:50123/callback");
});

const erroRedirect = (r, error, state = "xyz") => {
  assert.equal(r.tipo, "erro_redirect");
  assert.equal(r.error, error);
  assert.equal(r.state, state);
  assert.equal(r.redirectUri, REDIRECT);
};

test("response_type diferente de code", () => {
  erroRedirect(avaliarPedido(valido({ response_type: "token" }), CLIENTE, SITE), "unsupported_response_type");
  erroRedirect(avaliarPedido(valido({ response_type: undefined }), CLIENTE, SITE), "unsupported_response_type");
});

test("code_challenge ausente ou invalido", () => {
  erroRedirect(avaliarPedido(valido({ code_challenge: undefined }), CLIENTE, SITE), "invalid_request");
  erroRedirect(avaliarPedido(valido({ code_challenge: "curto" }), CLIENTE, SITE), "invalid_request");
  erroRedirect(avaliarPedido(valido({ code_challenge: CHALLENGE + "A" }), CLIENTE, SITE), "invalid_request");
});

test("code_challenge_method: plain e ausente sao recusados", () => {
  erroRedirect(avaliarPedido(valido({ code_challenge_method: "plain" }), CLIENTE, SITE), "invalid_request");
  erroRedirect(avaliarPedido(valido({ code_challenge_method: undefined }), CLIENTE, SITE), "invalid_request");
  erroRedirect(avaliarPedido(valido({ code_challenge_method: "s256" }), CLIENTE, SITE), "invalid_request");
});

test("scope: vazio vira mcp:read; offline_access canonico; desconhecido recusa", () => {
  assert.equal(avaliarPedido(valido({ scope: "" }), CLIENTE, SITE).pedido.escopo, "mcp:read");
  assert.equal(avaliarPedido(valido({ scope: "offline_access mcp:read" }), CLIENTE, SITE).pedido.escopo, "mcp:read offline_access");
  erroRedirect(avaliarPedido(valido({ scope: "mcp:write" }), CLIENTE, SITE), "invalid_scope");
});

test("resource: canonico quando valido, invalid_target quando errado, vazio conta como ausente", () => {
  const ok = avaliarPedido(valido({ resource: `${SITE}/api/mcp/` }), CLIENTE, SITE);
  assert.equal(ok.pedido.recurso, `${SITE}/api/mcp`);
  assert.equal(avaliarPedido(valido({ resource: "" }), CLIENTE, SITE).pedido.recurso, null);
  erroRedirect(avaliarPedido(valido({ resource: "https://outro.example/api/mcp" }), CLIENTE, SITE), "invalid_target");
  erroRedirect(avaliarPedido(valido({ resource: [`${SITE}/api/mcp`, `${SITE}/api/mcp`] }), CLIENTE, SITE), "invalid_request");
});

/** State de `n` caracteres (BMP), com ou sem caracteres especiais. */
const stateDe = (n, especiais) => {
  const base = especiais ? "Ab%+=/ &?#é中-_.~*" : "AbCd0123456789-_";
  return base.repeat(Math.ceil(n / base.length)).slice(0, n);
};

test("state: STATE_MAXIMO e 4096 e o state de 600, 2000 e 4096 caracteres e devolvido identico", () => {
  assert.equal(STATE_MAXIMO, 4096);
  for (const n of [1, 512, 513, 600, 2000, 4096]) {
    for (const especiais of [false, true]) {
      const state = stateDe(n, especiais);
      const r = avaliarPedido(valido({ state }), CLIENTE, SITE);
      assert.equal(r.tipo, "ok");
      assert.equal(r.pedido.state, state);
      // O erro de outro campo tambem devolve o state inteiro.
      erroRedirect(avaliarPedido(valido({ state, scope: "mcp:write" }), CLIENTE, SITE), "invalid_scope", state);
    }
  }
});

test("state acima de 4096 e invalid_request sem state, e registra so o comprimento e o client_id", () => {
  const segredo = "SEGREDO" + "a".repeat(4100);
  const avisos = [];
  const original = console.warn;
  console.warn = (...args) => avisos.push(args);
  try {
    erroRedirect(avaliarPedido(valido({ state: stateDe(4097, true) }), CLIENTE, SITE), "invalid_request", null);
    erroRedirect(avaliarPedido(valido({ state: segredo }), CLIENTE, SITE), "invalid_request", null);
  } finally {
    console.warn = original;
  }
  assert.equal(avisos.length, 2);
  assert.deepEqual(avisos[1][1], { comprimento: segredo.length, client_id: CLIENT_ID });
  assert.equal(JSON.stringify(avisos).includes("SEGREDO"), false);
});

test("state ausente ou vazio vira null (nao e enviado)", () => {
  assert.equal(avaliarPedido(valido({ state: undefined }), CLIENTE, SITE).pedido.state, null);
  assert.equal(avaliarPedido(valido({ state: "" }), CLIENTE, SITE).pedido.state, null);
});

test("parametro repetido depois de validar client e redirect volta ao cliente", () => {
  erroRedirect(avaliarPedido(valido({ scope: ["mcp:read", "mcp:read"] }), CLIENTE, SITE), "invalid_request");
  erroRedirect(avaliarPedido(valido({ code_challenge: [CHALLENGE, CHALLENGE] }), CLIENTE, SITE), "invalid_request");
});

test("o valor literal 'repetido' nao e confundido com parametro repetido", () => {
  const r = avaliarPedido(valido({ state: "repetido" }), CLIENTE, SITE);
  assert.equal(r.tipo, "ok");
  assert.equal(r.pedido.state, "repetido");
});

test("parametros desconhecidos sao ignorados", () => {
  const r = avaliarPedido(valido({ nonce: "n", prompt: "consent", login_hint: "x", access_type: "offline" }), CLIENTE, SITE);
  assert.equal(r.tipo, "ok");
  assert.equal(Object.keys(r.pedido).length, 6);
});

test("montarUrlVoltar inclui response_type e S256 fixos e o resultado reavalia como ok", () => {
  const pedido = avaliarPedido(
    valido({ scope: "offline_access", resource: `${SITE}/api/mcp/`, state: "a b&c" }),
    CLIENTE,
    SITE,
  ).pedido;
  const url = new URL(montarUrlVoltar(pedido, "token"), SITE);
  assert.equal(url.pathname, "/oauth/authorize");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("erro"), "token");
  const params = Object.fromEntries(url.searchParams.entries());
  const r = avaliarPedido(params, CLIENTE, SITE);
  assert.equal(r.tipo, "ok");
  assert.deepEqual(r.pedido, pedido);
});

test("montarUrlVoltar sem state nem resource omite os campos", () => {
  const pedido = avaliarPedido(valido({ state: undefined }), CLIENTE, SITE).pedido;
  const url = new URL(montarUrlVoltar(pedido, "sessao"), SITE);
  assert.equal(url.searchParams.has("state"), false);
  assert.equal(url.searchParams.has("resource"), false);
});

test("o mapa de campos do formulario SEM as constantes e recusado (a injecao no POST e necessaria)", () => {
  const pedido = avaliarPedido(valido(), CLIENTE, SITE).pedido;
  const campos = {
    client_id: pedido.clientId,
    redirect_uri: pedido.redirectUri,
    code_challenge: pedido.codeChallenge,
    state: pedido.state ?? "",
    scope: pedido.escopo,
    resource: pedido.recurso ?? "",
  };
  assert.equal(avaliarPedido(campos, CLIENTE, SITE).error, "unsupported_response_type");
  const completo = { ...campos, response_type: "code", code_challenge_method: "S256" };
  const r = avaliarPedido(completo, CLIENTE, SITE);
  assert.equal(r.tipo, "ok");
  assert.deepEqual(r.pedido, pedido);
});
