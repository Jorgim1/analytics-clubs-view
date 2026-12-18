import { test } from "node:test";
import assert from "node:assert/strict";
import {
  autenticarCliente,
  interpretarPedidoToken,
  montarRespostaRegistro,
} from "@/lib/oauth/token-endpoint";
import { gerarClientSecret, hashSegredo } from "@/lib/oauth/tokens";

const ISSUER = "https://site.example";
const RECURSO = "https://site.example/api/mcp";

function corpo(obj) {
  return new URLSearchParams(obj);
}

test("autenticarCliente: publico nao pode apresentar segredo", () => {
  const publico = { metodoAuth: "none", segredoHash: null };
  assert.equal(autenticarCliente(publico, null), true);
  assert.equal(autenticarCliente(publico, "acms_qualquer"), false);
});

test("autenticarCliente: confidencial exige o segredo certo (Basic ou corpo, tanto faz)", () => {
  const s = gerarClientSecret();
  for (const metodoAuth of ["client_secret_basic", "client_secret_post"]) {
    const c = { metodoAuth, segredoHash: s.hash };
    assert.equal(autenticarCliente(c, s.valor), true);
    assert.equal(autenticarCliente(c, gerarClientSecret().valor), false);
    assert.equal(autenticarCliente(c, null), false);
  }
});

test("autenticarCliente: hash malformado ou ausente em cliente confidencial nunca autentica", () => {
  assert.equal(autenticarCliente({ metodoAuth: "client_secret_post", segredoHash: null }, "x"), false);
  assert.equal(autenticarCliente({ metodoAuth: "client_secret_post", segredoHash: "zz" }, "x"), false);
  assert.equal(autenticarCliente({ metodoAuth: "none", segredoHash: hashSegredo("x") }, null), false);
});

test("interpretarPedidoToken: authorization_code feliz, ignorando parametros desconhecidos", () => {
  const r = interpretarPedidoToken(
    corpo({
      grant_type: "authorization_code",
      code: "acmk_x",
      redirect_uri: "https://cb.example/x",
      code_verifier: "v".repeat(43),
      client_id: "acmcli_x",
      qualquer_coisa: "ignorada",
    }),
    ISSUER,
  );
  assert.equal(r.ok, true);
  assert.deepEqual(r.pedido, {
    grant: "authorization_code",
    code: "acmk_x",
    redirectUri: "https://cb.example/x",
    codeVerifier: "v".repeat(43),
  });
});

test("interpretarPedidoToken: campos obrigatorios do authorization_code", () => {
  for (const faltando of ["code", "redirect_uri", "code_verifier"]) {
    const base = {
      grant_type: "authorization_code",
      code: "acmk_x",
      redirect_uri: "https://cb.example/x",
      code_verifier: "v".repeat(43),
    };
    delete base[faltando];
    const r = interpretarPedidoToken(corpo(base), ISSUER);
    assert.equal(r.ok, false);
    assert.equal(r.erro.error, "invalid_request");
    assert.equal(r.erro.status, 400);
  }
});

test("interpretarPedidoToken: refresh_token feliz e ausente", () => {
  const ok = interpretarPedidoToken(
    corpo({ grant_type: "refresh_token", refresh_token: "acmr_x", scope: "mcp:read offline_access" }),
    ISSUER,
  );
  assert.deepEqual(ok, { ok: true, pedido: { grant: "refresh_token", refreshToken: "acmr_x" } });
  const sem = interpretarPedidoToken(corpo({ grant_type: "refresh_token" }), ISSUER);
  assert.equal(sem.ok, false);
  assert.equal(sem.erro.error, "invalid_request");
});

test("interpretarPedidoToken: escopo desconhecido no refresh vira invalid_scope", () => {
  const r = interpretarPedidoToken(
    corpo({ grant_type: "refresh_token", refresh_token: "acmr_x", scope: "admin" }),
    ISSUER,
  );
  assert.equal(r.ok, false);
  assert.equal(r.erro.error, "invalid_scope");
});

test("interpretarPedidoToken: grant_type ausente ou nao suportado", () => {
  assert.equal(interpretarPedidoToken(corpo({}), ISSUER).erro.error, "invalid_request");
  for (const g of ["client_credentials", "password", "implicit", "urn:ietf:params:oauth:grant-type:device_code"]) {
    const r = interpretarPedidoToken(corpo({ grant_type: g }), ISSUER);
    assert.equal(r.ok, false);
    assert.equal(r.erro.error, "unsupported_grant_type");
    assert.equal(r.erro.status, 400);
  }
});

test("interpretarPedidoToken: resource valido passa (com barra final) e invalido da invalid_target", () => {
  const base = { grant_type: "refresh_token", refresh_token: "acmr_x" };
  assert.equal(interpretarPedidoToken(corpo({ ...base, resource: RECURSO }), ISSUER).ok, true);
  assert.equal(interpretarPedidoToken(corpo({ ...base, resource: `${RECURSO}/` }), ISSUER).ok, true);
  for (const ruim of ["https://outro.example/api/mcp", `${RECURSO}?x=1`, "https://site.example/outro", ""]) {
    const r = interpretarPedidoToken(corpo({ ...base, resource: ruim }), ISSUER);
    assert.equal(r.ok, false, ruim);
    assert.equal(r.erro.error, "invalid_target");
  }
});

test("montarRespostaRegistro: publico nao leva segredo; confidencial leva o segredo uma vez", () => {
  const cliente = {
    clientName: "App",
    redirectUris: ["https://cb.example/x"],
    metodoAuth: "none",
    grantTypes: ["authorization_code", "refresh_token"],
  };
  const pub = montarRespostaRegistro(cliente, "acmcli_abc", undefined, 1_700_000_000_999);
  assert.equal(pub.client_id, "acmcli_abc");
  assert.equal(pub.client_id_issued_at, 1_700_000_000);
  assert.equal("client_secret" in pub, false);
  assert.equal("client_secret_expires_at" in pub, false);
  assert.equal(pub.token_endpoint_auth_method, "none");
  assert.deepEqual(pub.response_types, ["code"]);
  assert.deepEqual(pub.grant_types, ["authorization_code", "refresh_token"]);

  const conf = montarRespostaRegistro(
    { ...cliente, metodoAuth: "client_secret_basic" },
    "acmcli_abc",
    "acms_segredo",
    0,
  );
  assert.equal(conf.client_secret, "acms_segredo");
  assert.equal(conf.client_secret_expires_at, 0);
  assert.equal(conf.token_endpoint_auth_method, "client_secret_basic");
});
