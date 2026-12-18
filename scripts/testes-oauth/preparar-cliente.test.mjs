import { test } from "node:test";
import assert from "node:assert/strict";
import { prepararCliente } from "@/lib/oauth/preparar-cliente";
import { validarPedidoClienteDoClube } from "@/lib/oauth/clientes-painel-core";
import { validarRegistroCliente } from "@/lib/oauth/registro-cliente";
import { autenticarCliente } from "@/lib/oauth/token-endpoint";
import { extrairCredenciaisCliente } from "@/lib/oauth/entrada-http";
import { CLIENT_ID_REGEX, CLIENT_SECRET_REGEX, hashSegredo } from "@/lib/oauth/tokens";

const GEMINI =
  "https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-a48929f89b89f2984bfc4cc5";

const clientePainel = () => validarPedidoClienteDoClube(GEMINI, "Gemini").cliente;

test("client_secret_post: gera client_id e segredo nos formatos, hash confere e a linha nao tem o segredo", () => {
  const p = prepararCliente(clientePainel());
  assert.match(p.clientId, CLIENT_ID_REGEX);
  assert.match(p.clientSecret, CLIENT_SECRET_REGEX);
  assert.equal(p.linha.client_id, p.clientId);
  assert.equal(p.linha.client_secret_hash, hashSegredo(p.clientSecret));
  assert.match(p.linha.client_secret_hash, /^[0-9a-f]{64}$/);
  assert.equal(p.linha.metodo_auth, "client_secret_post");
  assert.equal(p.linha.client_name, "Gemini");
  assert.deepEqual(p.linha.redirect_uris, [GEMINI]);
  assert.equal(JSON.stringify(p.linha).includes(p.clientSecret), false);
});

test("a linha so tem as colunas do DCR: sem equipe_id nem criado_por (valida antes da 0007)", () => {
  const p = prepararCliente(clientePainel());
  assert.deepEqual(Object.keys(p.linha).sort(), [
    "client_id", "client_name", "client_secret_hash", "metodo_auth", "redirect_uris",
  ]);
});

test("duas chamadas geram credenciais distintas", () => {
  const a = prepararCliente(clientePainel());
  const b = prepararCliente(clientePainel());
  assert.notEqual(a.clientId, b.clientId);
  assert.notEqual(a.clientSecret, b.clientSecret);
  assert.notEqual(a.linha.client_secret_hash, b.linha.client_secret_hash);
});

test("metodo none (DCR publico): sem segredo e hash nulo", () => {
  const r = validarRegistroCliente({ redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] });
  const p = prepararCliente(r.cliente);
  assert.equal(p.clientSecret, null);
  assert.equal(p.linha.client_secret_hash, null);
  assert.equal(p.linha.metodo_auth, "none");
  assert.match(p.clientId, CLIENT_ID_REGEX);
});

test("DCR confidencial (client_secret_basic): gera segredo e guarda so o hash", () => {
  const r = validarRegistroCliente({
    redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
    token_endpoint_auth_method: "client_secret_basic",
  });
  const p = prepararCliente(r.cliente);
  assert.match(p.clientSecret, CLIENT_SECRET_REGEX);
  assert.equal(p.linha.client_secret_hash, hashSegredo(p.clientSecret));
  assert.equal(p.linha.metodo_auth, "client_secret_basic");
});

test("a regra (metodo_auth = 'none') = (hash is null) vale para os dois caminhos", () => {
  const dcrPublico = prepararCliente(validarRegistroCliente({ redirect_uris: ["https://a.example/cb"] }).cliente);
  const painel = prepararCliente(clientePainel());
  for (const p of [dcrPublico, painel]) {
    assert.equal(p.linha.metodo_auth === "none", p.linha.client_secret_hash === null);
  }
});

test("o token endpoint autentica o cliente do painel: segredo certo passa; errado, ausente ou de outro cliente nao", () => {
  const p = prepararCliente(clientePainel());
  const outro = prepararCliente(clientePainel());
  const c = { metodoAuth: p.linha.metodo_auth, segredoHash: p.linha.client_secret_hash };
  assert.equal(autenticarCliente(c, p.clientSecret), true);
  assert.equal(autenticarCliente(c, outro.clientSecret), false);
  assert.equal(autenticarCliente(c, null), false);
  assert.equal(autenticarCliente(c, p.clientSecret + "x"), false);
});

test("o segredo do cliente do painel chega por corpo (client_secret_post) e tambem por Basic", () => {
  const p = prepararCliente(clientePainel());
  const c = { metodoAuth: p.linha.metodo_auth, segredoHash: p.linha.client_secret_hash };

  const porCorpo = extrairCredenciaisCliente(
    new Headers(),
    new URLSearchParams({ client_id: p.clientId, client_secret: p.clientSecret }),
  );
  assert.equal(porCorpo.ok, true);
  assert.equal(porCorpo.clientId, p.clientId);
  assert.equal(autenticarCliente(c, porCorpo.segredo), true);

  const basic = "Basic " + Buffer.from(`${p.clientId}:${p.clientSecret}`).toString("base64");
  const porBasic = extrairCredenciaisCliente(new Headers({ authorization: basic }), new URLSearchParams());
  assert.equal(porBasic.ok, true);
  assert.equal(porBasic.clientId, p.clientId);
  assert.equal(autenticarCliente(c, porBasic.segredo), true);
});
