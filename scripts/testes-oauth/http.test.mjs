import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CORS,
  erroOauth,
  issuerDaRequisicao,
  jsonMetadados,
  jsonOauth,
  metodoNaoPermitido,
  respostaOptions,
  respostaTemporaria,
} from "@/lib/oauth/http";

function semCredenciais(res) {
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.equal(res.headers.has("access-control-allow-credentials"), false);
}

test("respostaOptions: 204, CORS aberto, sem credenciais e sem corpo", async () => {
  const res = respostaOptions("POST, OPTIONS");
  assert.equal(res.status, 204);
  semCredenciais(res);
  assert.equal(res.headers.get("access-control-allow-methods"), "POST, OPTIONS");
  assert.match(res.headers.get("access-control-allow-headers"), /Content-Type/);
  assert.match(res.headers.get("access-control-allow-headers"), /Authorization/);
  assert.equal(res.headers.get("access-control-max-age"), "86400");
  assert.equal(await res.text(), "");
});

test("CORS nunca declara credenciais", () => {
  assert.equal("Access-Control-Allow-Credentials" in CORS, false);
});

test("jsonOauth: no-store, no-cache, JSON e CORS", async () => {
  const res = jsonOauth(200, { a: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("pragma"), "no-cache");
  assert.match(res.headers.get("content-type"), /^application\/json/);
  semCredenciais(res);
  assert.deepEqual(await res.json(), { a: 1 });
});

test("erroOauth: formato RFC 6749 e cabecalhos extras", async () => {
  const res = erroOauth(401, "invalid_client", "falhou", {
    "WWW-Authenticate": 'Basic realm="oauth"',
  });
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("www-authenticate"), 'Basic realm="oauth"');
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("pragma"), "no-cache");
  assert.deepEqual(await res.json(), {
    error: "invalid_client",
    error_description: "falhou",
  });
  assert.deepEqual(await erroOauth(500, "server_error").json(), {
    error: "server_error",
  });
});

test("metodoNaoPermitido: 405 com Allow", () => {
  const res = metodoNaoPermitido("POST, OPTIONS");
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "POST, OPTIONS");
});

test("respostaTemporaria: 429/503 com Retry-After minimo 1 e inteiro", async () => {
  const a = respostaTemporaria(429, 0.2);
  assert.equal(a.status, 429);
  assert.equal(a.headers.get("retry-after"), "1");
  assert.equal((await a.json()).error, "temporarily_unavailable");
  assert.equal(respostaTemporaria(503, 3600).headers.get("retry-after"), "3600");
  assert.equal(respostaTemporaria(503).headers.has("retry-after"), false);
});

test("jsonMetadados: cache publico so com issuer fixo; senao no-store", () => {
  const fixo = jsonMetadados({}, true);
  const derivado = jsonMetadados({}, false);
  assert.equal(fixo.headers.get("cache-control"), "public, max-age=60");
  assert.equal(derivado.headers.get("cache-control"), "no-store");
  semCredenciais(fixo);
  semCredenciais(derivado);
});

test("issuerDaRequisicao: usa host/forwarded e ignora Origin", () => {
  const anterior = process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.NEXT_PUBLIC_SITE_URL;
  try {
    const h = new Headers({
      host: "interno.vercel.app",
      "x-forwarded-host": "site.example",
      "x-forwarded-proto": "https",
      origin: "https://atacante.example",
    });
    assert.equal(issuerDaRequisicao(h), "https://site.example");
    assert.equal(issuerDaRequisicao(new Headers({ origin: "https://x.example" })), null);
    process.env.NEXT_PUBLIC_SITE_URL = "https://fixo.example/";
    assert.equal(issuerDaRequisicao(h), "https://fixo.example");
  } finally {
    if (anterior === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = anterior;
  }
});
