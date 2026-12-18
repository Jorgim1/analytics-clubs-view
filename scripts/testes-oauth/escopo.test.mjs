import { test } from "node:test";
import assert from "node:assert/strict";
import { escopoTemLeitura, resolverEscopo } from "@/lib/oauth/escopo";

test("ausente ou vazio vira mcp:read", () => {
  assert.deepEqual(resolverEscopo(undefined), { ok: true, escopo: "mcp:read" });
  assert.deepEqual(resolverEscopo(null), { ok: true, escopo: "mcp:read" });
  assert.deepEqual(resolverEscopo(""), { ok: true, escopo: "mcp:read" });
  assert.deepEqual(resolverEscopo("   "), { ok: true, escopo: "mcp:read" });
});

test("mcp:read e offline_access: ordem canonica e sem duplicatas", () => {
  assert.deepEqual(resolverEscopo("mcp:read"), { ok: true, escopo: "mcp:read" });
  assert.deepEqual(resolverEscopo("offline_access"), { ok: true, escopo: "mcp:read offline_access" });
  assert.deepEqual(resolverEscopo("offline_access mcp:read"), { ok: true, escopo: "mcp:read offline_access" });
  assert.deepEqual(resolverEscopo("mcp:read mcp:read offline_access"), { ok: true, escopo: "mcp:read offline_access" });
});

test("escopo desconhecido e recusado", () => {
  assert.deepEqual(resolverEscopo("mcp:write"), { ok: false });
  assert.deepEqual(resolverEscopo("mcp:read admin"), { ok: false });
  assert.deepEqual(resolverEscopo("mcp:read\toffline_access"), { ok: false });
  assert.deepEqual(resolverEscopo("MCP:READ"), { ok: false });
});

test("escopoTemLeitura", () => {
  assert.equal(escopoTemLeitura("mcp:read"), true);
  assert.equal(escopoTemLeitura("mcp:read offline_access"), true);
  assert.equal(escopoTemLeitura("offline_access"), false);
  assert.equal(escopoTemLeitura("mcp:readx"), false);
});
