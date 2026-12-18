import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CAMINHO_MCP,
  issuerFixoPorAmbiente,
  recursoValido,
  resolverIssuer,
  urlsOauth,
} from "@/lib/oauth/issuer";
import { montarMetadadosRecurso, montarMetadadosServidor } from "@/lib/oauth/metadados";

const SITE = "https://site.example";

test("a variavel de ambiente tem prioridade e perde caminho e barra final", () => {
  assert.equal(
    resolverIssuer({ siteUrlEnv: "https://analytics.example/", host: "outro.example" }),
    "https://analytics.example",
  );
  assert.equal(
    resolverIssuer({ siteUrlEnv: "https://analytics.example/painel?x=1", host: "outro.example" }),
    "https://analytics.example",
  );
});

test("sem a variavel usa x-forwarded-host ou host, https por padrao", () => {
  assert.equal(resolverIssuer({ host: "preview.vercel.app" }), "https://preview.vercel.app");
  assert.equal(
    resolverIssuer({ host: "interno:3000", forwardedHost: "publico.example, outro" }),
    "https://publico.example",
  );
});

test("http so em localhost/127.0.0.1", () => {
  assert.equal(resolverIssuer({ host: "localhost:3000" }), "http://localhost:3000");
  assert.equal(resolverIssuer({ host: "127.0.0.1:3000" }), "http://127.0.0.1:3000");
  assert.equal(resolverIssuer({ host: "exemplo.com", forwardedProto: "http" }), "https://exemplo.com");
});

test("host invalido ou ausente vira null; o Origin nunca e usado", () => {
  assert.equal(resolverIssuer({}), null);
  assert.equal(resolverIssuer({ host: "" }), null);
  assert.equal(resolverIssuer({ host: "exemplo.com/caminho" }), null);
  assert.equal(resolverIssuer({ host: "a b" }), null);
  assert.equal(resolverIssuer({ host: "user@evil.com" }), null);
  assert.equal(resolverIssuer({ siteUrlEnv: "javascript:alert(1)" }), null);
  assert.equal(resolverIssuer({ siteUrlEnv: "ftp://x.com" }), null);
  // O tipo EntradaIssuer nem tem o campo `origin`: um extra e ignorado.
  assert.equal(resolverIssuer({ host: "a.example", origin: "https://evil.example" }), "https://a.example");
});

test("issuerFixoPorAmbiente so e verdadeiro com a variavel valida", () => {
  assert.equal(issuerFixoPorAmbiente("https://analytics.example"), true);
  assert.equal(issuerFixoPorAmbiente(undefined), false);
  assert.equal(issuerFixoPorAmbiente(null), false);
  assert.equal(issuerFixoPorAmbiente(""), false);
  assert.equal(issuerFixoPorAmbiente("nao e url"), false);
  assert.equal(issuerFixoPorAmbiente("ftp://x.com"), false);
});

test("urlsOauth monta todas as URLs a partir do mesmo issuer", () => {
  const u = urlsOauth(SITE);
  assert.equal(u.recurso, `${SITE}${CAMINHO_MCP}`);
  assert.equal(u.authorize, `${SITE}/oauth/authorize`);
  assert.equal(u.token, `${SITE}/oauth/token`);
  assert.equal(u.register, `${SITE}/oauth/register`);
  assert.equal(u.metadadosRecurso, `${SITE}/.well-known/oauth-protected-resource`);
  assert.equal(u.metadadosRecursoComCaminho, `${SITE}/.well-known/oauth-protected-resource/api/mcp`);
  assert.equal(u.metadadosServidor, `${SITE}/.well-known/oauth-authorization-server`);
});

test("resource: ausente e valido; presente deve ser o nosso /api/mcp", () => {
  assert.equal(recursoValido(null, SITE), true);
  assert.equal(recursoValido(undefined, SITE), true);
  assert.equal(recursoValido(`${SITE}/api/mcp`, SITE), true);
  assert.equal(recursoValido(`${SITE}/api/mcp/`, SITE), true);
  assert.equal(recursoValido("HTTPS://SITE.example/api/mcp", SITE), true);
  assert.equal(recursoValido("https://outro.example/api/mcp", SITE), false);
  assert.equal(recursoValido(`${SITE}/api/outro`, SITE), false);
  assert.equal(recursoValido(`${SITE}/api/mcp/x`, SITE), false);
  assert.equal(recursoValido(`${SITE}/api/x/../mcp`, SITE), false);
  assert.equal(recursoValido(`${SITE}/api/mcp?x=1`, SITE), false);
  assert.equal(recursoValido(`${SITE}/api/mcp#f`, SITE), false);
  assert.equal(recursoValido(`https://user@site.example/api/mcp`, SITE), false);
  assert.equal(recursoValido(`http://site.example/api/mcp`, SITE), false);
  assert.equal(recursoValido("", SITE), false);
  assert.equal(recursoValido("nao e url", SITE), false);
});

test("metadados do servidor: campos obrigatorios, S256 e flag iss", () => {
  const m = montarMetadadosServidor(SITE);
  assert.equal(m.issuer, SITE);
  assert.equal(m.authorization_endpoint, `${SITE}/oauth/authorize`);
  assert.equal(m.token_endpoint, `${SITE}/oauth/token`);
  assert.equal(m.registration_endpoint, `${SITE}/oauth/register`);
  assert.deepEqual(m.response_types_supported, ["code"]);
  assert.deepEqual(m.grant_types_supported, ["authorization_code", "refresh_token"]);
  assert.deepEqual(m.code_challenge_methods_supported, ["S256"]);
  assert.deepEqual(m.token_endpoint_auth_methods_supported, ["none", "client_secret_post", "client_secret_basic"]);
  assert.deepEqual(m.scopes_supported, ["mcp:read", "offline_access"]);
  assert.equal(m.authorization_response_iss_parameter_supported, true);
});

test("metadados do recurso: resource igual a URL do MCP e AS igual ao issuer", () => {
  const m = montarMetadadosRecurso(SITE);
  assert.equal(m.resource, urlsOauth(SITE).recurso);
  assert.deepEqual(m.authorization_servers, [SITE]);
  assert.deepEqual(m.scopes_supported, ["mcp:read"]);
  assert.deepEqual(m.bearer_methods_supported, ["header"]);
  assert.equal(montarMetadadosServidor(SITE).issuer, m.authorization_servers[0]);
});
