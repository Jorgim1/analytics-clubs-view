import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ehRedirectLoopback,
  hostDoRedirect,
  hostReconhecido,
  montarUrlRedirect,
  redirectUriRegistrada,
  validarRedirectUri,
} from "@/lib/oauth/redirect-uri";

const ok = (u) => validarRedirectUri(u).ok;

test("https e loopback http sao aceitos", () => {
  assert.equal(ok("https://chatgpt.com/connector_platform_oauth_redirect"), true);
  assert.equal(ok("https://claude.ai/api/mcp/auth_callback"), true);
  assert.equal(ok("https://vertexaisearch.cloud.google.com/oauth-redirect"), true);
  assert.equal(ok("http://localhost:3118/callback"), true);
  assert.equal(ok("http://127.0.0.1/cb"), true);
  assert.equal(ok("http://127.0.0.1:8976/callback"), true);
});

test("http fora de loopback e esquemas perigosos sao recusados", () => {
  assert.equal(ok("http://exemplo.com/cb"), false);
  assert.equal(ok("http://localhost.evil.com/cb"), false);
  assert.equal(ok("http://127.0.0.1.evil.com/cb"), false);
  for (const u of [
    "javascript:alert(1)",
    "data:text/html,x",
    "file:///etc/passwd",
    "cursor://anysphere.cursor-retrieval/oauth",
    "ftp://exemplo.com/x",
  ]) {
    assert.equal(ok(u), false, u);
  }
});

test("fragmento, credenciais, curinga, IP literal, barra invertida, espaco e tamanho sao recusados", () => {
  assert.equal(ok("https://exemplo.com/cb#frag"), false);
  assert.equal(ok("https://exemplo.com/cb#"), false);
  assert.equal(ok("https://user:pass@exemplo.com/cb"), false);
  assert.equal(ok("https://user@exemplo.com/cb"), false);
  assert.equal(ok("https://*.exemplo.com/cb"), false);
  assert.equal(ok("https://exemplo.com/*"), false);
  assert.equal(ok("https://203.0.113.5/cb"), false);
  assert.equal(ok("https://[2001:db8::1]/cb"), false);
  assert.equal(ok("https://exemplo.com\\@evil.com/cb"), false);
  assert.equal(ok("https://exemplo.com/a b"), false);
  assert.equal(ok("https://exemplo.com/a\u0000b"), false);
  assert.equal(ok("https://exemplo.com/" + "a".repeat(512)), false);
  assert.equal(ok(""), false);
  assert.equal(ok(null), false);
  assert.equal(ok(42), false);
});

test("casamento e exato (string contra string)", () => {
  const reg = ["https://claude.ai/api/mcp/auth_callback"];
  assert.equal(redirectUriRegistrada(reg, "https://claude.ai/api/mcp/auth_callback"), true);
  assert.equal(redirectUriRegistrada(reg, "https://claude.ai/api/mcp/auth_callback/"), false);
  assert.equal(redirectUriRegistrada(reg, "https://claude.ai/api/mcp/auth_callback?x=1"), false);
  assert.equal(redirectUriRegistrada(reg, "https://claude.ai:444/api/mcp/auth_callback"), false);
  assert.equal(redirectUriRegistrada(reg, "https://CLAUDE.ai/api/mcp/auth_callback"), false);
  assert.equal(redirectUriRegistrada(reg, "https://claude.ai.evil.com/api/mcp/auth_callback"), false);
});

test("porta e ignorada so em loopback", () => {
  const reg = ["http://127.0.0.1:8976/callback"];
  assert.equal(redirectUriRegistrada(reg, "http://127.0.0.1:41234/callback"), true);
  assert.equal(redirectUriRegistrada(reg, "http://127.0.0.1/callback"), true);
  assert.equal(redirectUriRegistrada(reg, "http://127.0.0.1:41234/outro"), false);
  assert.equal(redirectUriRegistrada(reg, "http://localhost:8976/callback"), false);
  assert.equal(redirectUriRegistrada(reg, "http://127.0.0.1:41234/callback?x=1"), false);
  const regLocalhost = ["http://localhost:3118/callback"];
  assert.equal(redirectUriRegistrada(regLocalhost, "http://localhost:9999/callback"), true);
  // Em https a porta nunca e ignorada.
  const regHttps = ["https://exemplo.com:8443/cb"];
  assert.equal(redirectUriRegistrada(regHttps, "https://exemplo.com:9443/cb"), false);
});

test("ordem diferente da query nao casa; pedido invalido nunca casa", () => {
  const reg = ["http://127.0.0.1:1/cb?a=1&b=2"];
  assert.equal(redirectUriRegistrada(reg, "http://127.0.0.1:2/cb?a=1&b=2"), true);
  assert.equal(redirectUriRegistrada(reg, "http://127.0.0.1:2/cb?b=2&a=1"), false);
  assert.equal(redirectUriRegistrada(["javascript:alert(1)"], "javascript:alert(1)"), false);
  assert.equal(redirectUriRegistrada(["http://exemplo.com/cb"], "http://exemplo.com/cb"), false);
});

test("ehRedirectLoopback", () => {
  assert.equal(ehRedirectLoopback("http://localhost:1/cb"), true);
  assert.equal(ehRedirectLoopback("http://127.0.0.1/cb"), true);
  assert.equal(ehRedirectLoopback("https://localhost/cb"), false);
  assert.equal(ehRedirectLoopback("http://localhost.evil.com/cb"), false);
});

test("hostReconhecido: igualdade exata, nunca sufixo nem subdominio", () => {
  assert.equal(hostReconhecido("https://chatgpt.com/connector_platform_oauth_redirect"), true);
  assert.equal(hostReconhecido("https://claude.ai/api/mcp/auth_callback"), true);
  assert.equal(hostReconhecido("https://vertexaisearch.cloud.google.com/oauth-redirect"), true);
  assert.equal(hostReconhecido("https://chatgpt.com.evil.com/x"), false);
  assert.equal(hostReconhecido("https://evilclaude.ai/x"), false);
  assert.equal(hostReconhecido("https://claude.ai.evil.com/x"), false);
  assert.equal(hostReconhecido("https://sub.claude.ai/x"), false);
  assert.equal(hostReconhecido("http://localhost:1/cb"), false);
  // Host nao ASCII: o host exibido e o punycode xn--..., nunca o reconhecido.
  assert.equal(hostReconhecido("https://cl\u0430ude.ai/x"), false);
  assert.match(hostDoRedirect("https://cl\u0430ude.ai/x"), /^xn--/);
});

test("hostDoRedirect", () => {
  assert.equal(hostDoRedirect("https://Claude.AI/api"), "claude.ai");
  assert.equal(hostDoRedirect("http://127.0.0.1:8976/cb"), "127.0.0.1");
  assert.equal(hostDoRedirect("nao e url"), "");
});

test("montarUrlRedirect preserva a query existente e acrescenta code/state/iss", () => {
  const u = new URL(
    montarUrlRedirect("https://exemplo.com/cb?x=1", {
      code: "abc",
      state: "s t&=",
      iss: "https://site.example",
    }),
  );
  assert.equal(u.origin + u.pathname, "https://exemplo.com/cb");
  assert.equal(u.searchParams.get("x"), "1");
  assert.equal(u.searchParams.get("code"), "abc");
  assert.equal(u.searchParams.get("state"), "s t&=");
  assert.equal(u.searchParams.get("iss"), "https://site.example");
});

test("montarUrlRedirect ignora parametros indefinidos", () => {
  const u = new URL(montarUrlRedirect("http://127.0.0.1:1/cb", { error: "access_denied", state: undefined }));
  assert.equal(u.searchParams.get("error"), "access_denied");
  assert.equal(u.searchParams.has("state"), false);
});
