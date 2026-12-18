import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extrairCredenciaisCliente,
  lerCorpoLimitado,
  rejeitarRepetidos,
  tipoDeMidia,
} from "@/lib/oauth/entrada-http";

function requisicao(corpo, headers = {}) {
  return new Request("https://site.example/oauth/token", { method: "POST", body: corpo, headers });
}

function requisicaoEmChunks(partes, headers = {}) {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const p of partes) controller.enqueue(enc.encode(p));
      controller.close();
    },
  });
  return new Request("https://site.example/oauth/token", { method: "POST", body: stream, headers, duplex: "half" });
}

test("lerCorpoLimitado: dentro do limite e exatamente no limite", async () => {
  assert.deepEqual(await lerCorpoLimitado(requisicao("abc"), 8), { ok: true, texto: "abc" });
  assert.deepEqual(await lerCorpoLimitado(requisicao("12345678"), 8), { ok: true, texto: "12345678" });
  assert.deepEqual(await lerCorpoLimitado(new Request("https://x.example/", { method: "POST" }), 8), { ok: true, texto: "" });
});

test("lerCorpoLimitado: acima do limite com Content-Length", async () => {
  const r = await lerCorpoLimitado(requisicao("123456789"), 8);
  assert.deepEqual(r, { ok: false, status: 413 });
});

test("lerCorpoLimitado: Content-Length mentiroso para menos nao burla o limite", async () => {
  const req = requisicaoEmChunks(["1234", "5678", "9"], { "content-length": "3" });
  // O Content-Length declarado e pequeno; a leitura do fluxo ainda aborta ao passar do limite.
  const r = await lerCorpoLimitado(req, 8);
  assert.deepEqual(r, { ok: false, status: 413 });
});

test("lerCorpoLimitado: corpo em chunks sem Content-Length, dentro e acima do limite", async () => {
  assert.deepEqual(await lerCorpoLimitado(requisicaoEmChunks(["ab", "cd", "ef"]), 8), { ok: true, texto: "abcdef" });
  assert.deepEqual(await lerCorpoLimitado(requisicaoEmChunks(["abcd", "efgh", "i"]), 8), { ok: false, status: 413 });
});

test("lerCorpoLimitado: Content-Length invalido e UTF-8 invalido", async () => {
  const ruim = { headers: { get: (n) => (n === "content-length" ? "abc" : null) }, body: null };
  assert.deepEqual(await lerCorpoLimitado(ruim, 8), { ok: false, status: 400 });
  const bytes = new Request("https://x.example/", { method: "POST", body: new Uint8Array([0xff, 0xfe, 0x41]) });
  assert.deepEqual(await lerCorpoLimitado(bytes, 8), { ok: false, status: 400 });
});

test("lerCorpoLimitado: conta bytes, nao caracteres", async () => {
  // "ç" ocupa 2 bytes em UTF-8: 5 caracteres = 10 bytes.
  assert.deepEqual(await lerCorpoLimitado(requisicaoEmChunks(["çççç", "ç"]), 8), { ok: false, status: 413 });
  assert.deepEqual(await lerCorpoLimitado(requisicaoEmChunks(["çççç"]), 8), { ok: true, texto: "çççç" });
});

test("tipoDeMidia: ignora parametros e caixa", () => {
  assert.equal(tipoDeMidia("application/x-www-form-urlencoded; charset=UTF-8"), "application/x-www-form-urlencoded");
  assert.equal(tipoDeMidia("Application/JSON ; charset=utf-8"), "application/json");
  assert.equal(tipoDeMidia("text/plain"), "text/plain");
  assert.equal(tipoDeMidia(null), "");
  assert.equal(tipoDeMidia(undefined), "");
  assert.equal(tipoDeMidia(""), "");
});

test("rejeitarRepetidos", () => {
  assert.equal(rejeitarRepetidos(new URLSearchParams("a=1&b=2")), false);
  assert.equal(rejeitarRepetidos(new URLSearchParams("a=1&a=1")), true);
  assert.equal(rejeitarRepetidos(new URLSearchParams("")), false);
});

const basic = (id, segredo) => "Basic " + Buffer.from(`${id}:${segredo}`).toString("base64");

test("credenciais: Basic", () => {
  const h = new Headers({ authorization: basic("acmcli_x", "acms_y") });
  assert.deepEqual(extrairCredenciaisCliente(h, new URLSearchParams()), {
    ok: true, clientId: "acmcli_x", segredo: "acms_y", viaBasic: true,
  });
});

test("credenciais: Basic com valores em form-urlencoded", () => {
  const h = new Headers({ authorization: basic("a%3Ab", "s%2Bt+u") });
  const r = extrairCredenciaisCliente(h, new URLSearchParams());
  assert.equal(r.clientId, "a:b");
  assert.equal(r.segredo, "s+t u");
});

test("credenciais: corpo", () => {
  const r = extrairCredenciaisCliente(new Headers(), new URLSearchParams("client_id=acmcli_x&client_secret=acms_y"));
  assert.deepEqual(r, { ok: true, clientId: "acmcli_x", segredo: "acms_y", viaBasic: false });
  const publico = extrairCredenciaisCliente(new Headers(), new URLSearchParams("client_id=acmcli_x"));
  assert.deepEqual(publico, { ok: true, clientId: "acmcli_x", segredo: null, viaBasic: false });
});

test("credenciais: Basic e corpo coincidentes valem; divergentes sao invalid_request", () => {
  const h = new Headers({ authorization: basic("acmcli_x", "acms_y") });
  const igual = extrairCredenciaisCliente(h, new URLSearchParams("client_id=acmcli_x&client_secret=acms_y"));
  assert.equal(igual.ok, true);
  assert.deepEqual(extrairCredenciaisCliente(h, new URLSearchParams("client_id=acmcli_outro")), { ok: false, erro: "invalid_request" });
  assert.deepEqual(extrairCredenciaisCliente(h, new URLSearchParams("client_secret=acms_outro")), { ok: false, erro: "invalid_request" });
});

test("credenciais: nenhuma ou Basic malformado", () => {
  assert.deepEqual(extrairCredenciaisCliente(new Headers(), new URLSearchParams()), { ok: false, erro: "invalid_client" });
  assert.deepEqual(extrairCredenciaisCliente(new Headers({ authorization: "Basic !!!" }), new URLSearchParams()), { ok: false, erro: "invalid_client" });
  const semDoisPontos = "Basic " + Buffer.from("semdoispontos").toString("base64");
  assert.deepEqual(extrairCredenciaisCliente(new Headers({ authorization: semDoisPontos }), new URLSearchParams()), { ok: false, erro: "invalid_client" });
  const idVazio = "Basic " + Buffer.from(":segredo").toString("base64");
  assert.deepEqual(extrairCredenciaisCliente(new Headers({ authorization: idVazio }), new URLSearchParams()), { ok: false, erro: "invalid_client" });
});

test("credenciais: segredo vazio conta como ausente", () => {
  const r = extrairCredenciaisCliente(new Headers(), new URLSearchParams("client_id=acmcli_x&client_secret="));
  assert.equal(r.segredo, null);
  const h = new Headers({ authorization: basic("acmcli_x", "") });
  assert.equal(extrairCredenciaisCliente(h, new URLSearchParams()).segredo, null);
});
