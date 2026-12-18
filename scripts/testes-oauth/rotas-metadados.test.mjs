import { test } from "node:test";
import assert from "node:assert/strict";
import * as recurso from "@/app/.well-known/oauth-protected-resource/route";
import * as recursoComCaminho from "@/app/.well-known/oauth-protected-resource/api/mcp/route";
import * as servidor from "@/app/.well-known/oauth-authorization-server/route";

// Os handlers de metadados importam so modulos puros: rodam direto, sem banco.
function req(url = "https://site.example/.well-known/x", headers = {}) {
  return new Request(url, { headers });
}

async function comEnv(valor, fn) {
  const anterior = process.env.NEXT_PUBLIC_SITE_URL;
  if (valor === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
  else process.env.NEXT_PUBLIC_SITE_URL = valor;
  try {
    return await fn();
  } finally {
    if (anterior === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = anterior;
  }
}

test("PRM (raiz e com caminho): 200, mesmo corpo, resource = issuer + /api/mcp, CORS sem credenciais", async () => {
  await comEnv("https://site.example", async () => {
    const a = recurso.GET(req());
    const b = recursoComCaminho.GET(req());
    assert.equal(a.status, 200);
    const corpo = await a.json();
    assert.deepEqual(corpo, await b.json());
    assert.equal(corpo.resource, "https://site.example/api/mcp");
    assert.deepEqual(corpo.authorization_servers, ["https://site.example"]);
    for (const res of [a, b]) {
      assert.equal(res.headers.get("access-control-allow-origin"), "*");
      assert.equal(res.headers.has("access-control-allow-credentials"), false);
      assert.equal(res.headers.get("cache-control"), "public, max-age=60");
    }
  });
});

test("AS metadata: 200 com os campos exigidos e issuer igual ao do PRM", async () => {
  await comEnv("https://site.example", async () => {
    const res = servidor.GET(req());
    assert.equal(res.status, 200);
    const m = await res.json();
    assert.equal(m.issuer, "https://site.example");
    assert.equal(m.authorization_endpoint, "https://site.example/oauth/authorize");
    assert.equal(m.token_endpoint, "https://site.example/oauth/token");
    assert.equal(m.registration_endpoint, "https://site.example/oauth/register");
    assert.deepEqual(m.code_challenge_methods_supported, ["S256"]);
    assert.deepEqual(m.response_types_supported, ["code"]);
    assert.deepEqual(m.grant_types_supported, ["authorization_code", "refresh_token"]);
    assert.equal(m.authorization_response_iss_parameter_supported, true);
  });
});

test("sem NEXT_PUBLIC_SITE_URL: issuer vem do host encaminhado e o cache e no-store", async () => {
  await comEnv(undefined, async () => {
    const res = servidor.GET(
      req("https://x/.well-known/y", {
        "x-forwarded-host": "preview.example",
        "x-forwarded-proto": "https",
        origin: "https://atacante.example",
      }),
    );
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal((await res.json()).issuer, "https://preview.example");
  });
});

test("host indeterminado: 500 server_error sem vazar detalhe", async () => {
  await comEnv(undefined, async () => {
    const original = console.error;
    console.error = () => {};
    try {
      const res = recurso.GET(new Request("https://x/", { headers: { host: "" } }));
      assert.equal(res.status, 500);
      assert.deepEqual(await res.json(), { error: "server_error" });
    } finally {
      console.error = original;
    }
  });
});

test("OPTIONS responde 204 com CORS e outros metodos dao 405 com Allow", () => {
  for (const mod of [recurso, recursoComCaminho, servidor]) {
    const op = mod.OPTIONS();
    assert.equal(op.status, 204);
    assert.equal(op.headers.get("access-control-allow-origin"), "*");
    assert.equal(op.headers.has("access-control-allow-credentials"), false);
    const post = mod.POST();
    assert.equal(post.status, 405);
    assert.equal(post.headers.get("allow"), "GET, OPTIONS");
    assert.equal(mod.dynamic, "force-dynamic");
    assert.equal(mod.runtime, "nodejs");
  }
});
