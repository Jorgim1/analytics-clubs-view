import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACCESS_REGEX,
  CLIENT_ID_REGEX,
  CLIENT_SECRET_REGEX,
  CODE_REGEX,
  REFRESH_REGEX,
  classificarBearer,
  compararSegredo,
  gerarAccessToken,
  gerarClientId,
  gerarClientSecret,
  gerarCodigo,
  gerarRefreshToken,
  hashSegredo,
} from "@/lib/oauth/tokens";
import { gerarTokenBruto } from "@/lib/mcp/token-core";

const GERADORES = [
  ["access", gerarAccessToken, "acmo_", ACCESS_REGEX],
  ["refresh", gerarRefreshToken, "acmr_", REFRESH_REGEX],
  ["code", gerarCodigo, "acmk_", CODE_REGEX],
  ["client_secret", gerarClientSecret, "acms_", CLIENT_SECRET_REGEX],
];

for (const [nome, gerar, prefixo, regex] of GERADORES) {
  test(`${nome}: formato, tamanho, prefixo e hash`, () => {
    const a = gerar();
    assert.ok(a.valor.startsWith(prefixo));
    assert.equal(a.valor.length, prefixo.length + 43);
    assert.ok(regex.test(a.valor));
    assert.match(a.hash, /^[0-9a-f]{64}$/);
    assert.equal(a.hash, hashSegredo(a.valor));
  });
  test(`${nome}: valores sao unicos`, () => {
    const vistos = new Set();
    for (let i = 0; i < 50; i++) vistos.add(gerar().valor);
    assert.equal(vistos.size, 50);
  });
}

test("client_id: prefixo, 22 caracteres e unicidade", () => {
  const id = gerarClientId();
  assert.ok(id.startsWith("acmcli_"));
  assert.equal(id.length, "acmcli_".length + 22);
  assert.ok(CLIENT_ID_REGEX.test(id));
  assert.notEqual(id, gerarClientId());
});

test("hash e estavel e conhecido (SHA-256 de 'abc')", () => {
  assert.equal(
    hashSegredo("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  assert.equal(hashSegredo("abc"), hashSegredo("abc"));
});

test("compararSegredo aceita o certo e recusa o errado ou hash malformado", () => {
  const s = gerarAccessToken();
  assert.equal(compararSegredo(s.valor, s.hash), true);
  assert.equal(compararSegredo(s.valor + "x", s.hash), false);
  assert.equal(compararSegredo(s.valor, "zz"), false);
  assert.equal(compararSegredo(s.valor, s.hash.toUpperCase()), false);
});

test("cada regex so aceita o seu prefixo", () => {
  const a = gerarAccessToken().valor;
  const r = gerarRefreshToken().valor;
  const k = gerarCodigo().valor;
  assert.equal(REFRESH_REGEX.test(a), false);
  assert.equal(CODE_REGEX.test(r), false);
  assert.equal(ACCESS_REGEX.test(k), false);
});

test("classificarBearer: clube, oauth e rejeicoes", () => {
  const clube = gerarTokenBruto().token;
  const acesso = gerarAccessToken().valor;
  assert.deepEqual(classificarBearer(`Bearer ${clube}`), { tipo: "clube", token: clube });
  assert.deepEqual(classificarBearer(`Bearer ${acesso}`), { tipo: "oauth", token: acesso });
  // acmr_ e acmk_ nunca valem como credencial do MCP.
  assert.equal(classificarBearer(`Bearer ${gerarRefreshToken().valor}`), null);
  assert.equal(classificarBearer(`Bearer ${gerarCodigo().valor}`), null);
  assert.equal(classificarBearer(`Bearer ${gerarClientSecret().valor}`), null);
  assert.equal(classificarBearer(`Basic ${acesso}`), null);
  assert.equal(classificarBearer("Bearer"), null);
  assert.equal(classificarBearer("Bearer acmo_curto"), null);
  assert.equal(classificarBearer(`Bearer ${acesso} extra`), null);
  assert.equal(classificarBearer(null), null);
  assert.equal(classificarBearer(undefined), null);
  assert.equal(classificarBearer(""), null);
});

test("classificarBearer: 'bearer' minusculo e espacos nas pontas sao aceitos", () => {
  const clube = gerarTokenBruto().token;
  const acesso = gerarAccessToken().valor;
  assert.deepEqual(classificarBearer(`bearer ${acesso}`), { tipo: "oauth", token: acesso });
  assert.deepEqual(classificarBearer(`  Bearer ${clube} `), { tipo: "clube", token: clube });
});
