import { test } from "node:test";
import assert from "node:assert/strict";
import { validarRegistroCliente } from "@/lib/oauth/registro-cliente";

const BASE = { redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] };

test("padroes: metodo none, nome padrao, grants completos", () => {
  const r = validarRegistroCliente(BASE);
  assert.equal(r.ok, true);
  assert.equal(r.cliente.metodoAuth, "none");
  assert.equal(r.cliente.clientName, "Aplicativo sem nome");
  assert.deepEqual(r.cliente.grantTypes, ["authorization_code", "refresh_token"]);
  assert.deepEqual(r.cliente.redirectUris, BASE.redirect_uris);
});

test("corpo que nao e objeto e recusado", () => {
  for (const corpo of [null, undefined, "x", 1, [], [BASE]]) {
    const r = validarRegistroCliente(corpo);
    assert.equal(r.ok, false);
    assert.equal(r.error, "invalid_client_metadata");
  }
});

test("redirect_uris: obrigatorio, 1 a 5, cada um valido", () => {
  for (const corpo of [{}, { redirect_uris: [] }, { redirect_uris: "https://a.example/cb" }]) {
    const r = validarRegistroCliente(corpo);
    assert.equal(r.ok, false);
    assert.equal(r.error, "invalid_redirect_uri");
  }
  const seis = Array.from({ length: 6 }, (_, i) => `https://a.example/cb${i}`);
  assert.equal(validarRegistroCliente({ redirect_uris: seis }).ok, false);
  const cinco = seis.slice(0, 5);
  assert.equal(validarRegistroCliente({ redirect_uris: cinco }).ok, true);
  for (const ruim of ["javascript:alert(1)", "http://exemplo.com/cb", "https://a.example/cb#f", 42]) {
    const r = validarRegistroCliente({ redirect_uris: [ruim] });
    assert.equal(r.ok, false, String(ruim));
    assert.equal(r.error, "invalid_redirect_uri");
  }
  assert.equal(validarRegistroCliente({ redirect_uris: ["https://a.example/cb", "javascript:x"] }).ok, false);
});

test("redirect_uris: duplicatas sao removidas; loopback aceito", () => {
  const r = validarRegistroCliente({
    redirect_uris: ["https://a.example/cb", "https://a.example/cb", "http://127.0.0.1:8976/callback"],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.cliente.redirectUris, ["https://a.example/cb", "http://127.0.0.1:8976/callback"]);
});

test("client_name: limite de 100, tipo errado e sanitizacao", () => {
  const longo = validarRegistroCliente({ ...BASE, client_name: "x".repeat(300) });
  assert.equal(longo.cliente.clientName.length, 100);
  assert.equal(validarRegistroCliente({ ...BASE, client_name: 42 }).ok, false);
  assert.equal(validarRegistroCliente({ ...BASE, client_name: "   " }).cliente.clientName, "Aplicativo sem nome");
  assert.equal(validarRegistroCliente({ ...BASE, client_name: "  Meu   App\n\tX " }).cliente.clientName, "Meu App X");
  // Controle (Cc) e formatacao (Cf, inclusive marcas bidirecionais) sao removidos.
  assert.equal(validarRegistroCliente({ ...BASE, client_name: "App\u202Egnp.exe" }).cliente.clientName, "Appgnp.exe");
  assert.equal(validarRegistroCliente({ ...BASE, client_name: "\u2066x\u2069" }).cliente.clientName, "x");
  assert.equal(validarRegistroCliente({ ...BASE, client_name: "a\u0000b\u200Bc" }).cliente.clientName, "abc");
});

test("token_endpoint_auth_method: validos e invalidos", () => {
  for (const m of ["none", "client_secret_post", "client_secret_basic"]) {
    const r = validarRegistroCliente({ ...BASE, token_endpoint_auth_method: m });
    assert.equal(r.ok, true);
    assert.equal(r.cliente.metodoAuth, m);
  }
  for (const m of ["private_key_jwt", "client_secret_jwt", "tls_client_auth", "", 1]) {
    const r = validarRegistroCliente({ ...BASE, token_endpoint_auth_method: m });
    assert.equal(r.ok, false, String(m));
    assert.equal(r.error, "invalid_client_metadata");
  }
});

test("grant_types: sem authorization_code e erro; extras sao ignorados (interseccao)", () => {
  assert.equal(validarRegistroCliente({ ...BASE, grant_types: ["refresh_token"] }).ok, false);
  assert.equal(validarRegistroCliente({ ...BASE, grant_types: [] }).ok, false);
  assert.equal(validarRegistroCliente({ ...BASE, grant_types: "authorization_code" }).ok, false);
  assert.equal(validarRegistroCliente({ ...BASE, grant_types: [1] }).ok, false);
  const r = validarRegistroCliente({
    ...BASE,
    grant_types: ["authorization_code", "refresh_token", "client_credentials"],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.cliente.grantTypes, ["authorization_code", "refresh_token"]);
  const so = validarRegistroCliente({ ...BASE, grant_types: ["authorization_code", "implicit"] });
  assert.deepEqual(so.cliente.grantTypes, ["authorization_code"]);
});

test("response_types: extras ignorados; sem code e erro", () => {
  assert.equal(validarRegistroCliente({ ...BASE, response_types: ["code", "token"] }).ok, true);
  assert.equal(validarRegistroCliente({ ...BASE, response_types: ["code"] }).ok, true);
  assert.equal(validarRegistroCliente({ ...BASE, response_types: ["token"] }).ok, false);
  assert.equal(validarRegistroCliente({ ...BASE, response_types: "code" }).ok, false);
});

test("campos extras sao ignorados e nao aparecem no resultado", () => {
  const r = validarRegistroCliente({
    ...BASE,
    scope: "admin",
    client_uri: "https://a.example",
    logo_uri: "javascript:x",
    contacts: ["a@b.c"],
    jwks: {},
    software_id: "x",
  });
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.cliente).sort(), ["clientName", "grantTypes", "metodoAuth", "redirectUris"]);
});
