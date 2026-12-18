import { test } from "node:test";
import assert from "node:assert/strict";
import { origemFormularioPermitida } from "@/lib/oauth/entrada-http";

const h = (obj) => new Headers(obj);

test("Sec-Fetch-Site same-origin com Origin: null e aceito (Referrer-Policy: no-referrer)", () => {
  assert.equal(origemFormularioPermitida(h({ "sec-fetch-site": "same-origin", origin: "null" })), true);
});

test("Sec-Fetch-Site same-origin sem Origin e aceito", () => {
  assert.equal(origemFormularioPermitida(h({ "sec-fetch-site": "same-origin" })), true);
});

test("cross-site, same-site e none sao recusados, mesmo com Origin igual ao host", () => {
  const base = { host: "site.example", origin: "https://site.example" };
  assert.equal(origemFormularioPermitida(h({ ...base, "sec-fetch-site": "cross-site" })), false);
  assert.equal(origemFormularioPermitida(h({ ...base, "sec-fetch-site": "same-site" })), false);
  assert.equal(origemFormularioPermitida(h({ ...base, "sec-fetch-site": "none" })), false);
});

test("sem Sec-Fetch-Site: Origin de outro site e recusado", () => {
  assert.equal(origemFormularioPermitida(h({ origin: "https://outro.com", host: "site.example" })), false);
});

test("sem Sec-Fetch-Site: Origin null ou ausente e aceito (a defesa e o HMAC)", () => {
  assert.equal(origemFormularioPermitida(h({ origin: "null" })), true);
  assert.equal(origemFormularioPermitida(h({})), true);
});

test("sem Sec-Fetch-Site: Origin igual ao Host (e ao X-Forwarded-Host) e aceito", () => {
  assert.equal(origemFormularioPermitida(h({ origin: "https://site.example", host: "site.example" })), true);
  assert.equal(
    origemFormularioPermitida(h({ origin: "https://publico.example", host: "interno:3000", "x-forwarded-host": "publico.example" })),
    true,
  );
  assert.equal(
    origemFormularioPermitida(h({ origin: "https://interno:3000", host: "interno:3000", "x-forwarded-host": "publico.example" })),
    false,
  );
});

test("Origin malformado e recusado; sem host tambem", () => {
  assert.equal(origemFormularioPermitida(h({ origin: "isso nao e url", host: "site.example" })), false);
  assert.equal(origemFormularioPermitida(h({ origin: "https://site.example" })), false);
});
