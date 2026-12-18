import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularDesafioS256, verificarPkceS256 } from "@/lib/oauth/pkce";

// Vetor do RFC 7636, apendice B (valores publicos de exemplo, nao sao segredos).
const VERIFICADOR = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const DESAFIO = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

test("S256 calcula o desafio do vetor do RFC 7636", () => {
  assert.equal(calcularDesafioS256(VERIFICADOR), DESAFIO);
});

test("verificador correto confere", () => {
  assert.equal(verificarPkceS256(VERIFICADOR, DESAFIO), true);
});

test("verificador errado nao confere", () => {
  assert.equal(verificarPkceS256(VERIFICADOR.replace("d", "e"), DESAFIO), false);
});

test("verificador curto, longo ou com caracteres invalidos e recusado", () => {
  assert.equal(verificarPkceS256("a".repeat(42), DESAFIO), false);
  assert.equal(verificarPkceS256("a".repeat(129), DESAFIO), false);
  assert.equal(verificarPkceS256(VERIFICADOR.slice(0, 40) + "!!!", DESAFIO), false);
  assert.equal(verificarPkceS256(VERIFICADOR.slice(0, 40) + " ab", DESAFIO), false);
});

test("desafio com tamanho errado ou formato invalido e recusado", () => {
  assert.equal(verificarPkceS256(VERIFICADOR, DESAFIO.slice(0, 42)), false);
  assert.equal(verificarPkceS256(VERIFICADOR, DESAFIO + "A"), false);
  assert.equal(verificarPkceS256(VERIFICADOR, "+".repeat(43)), false);
});

test("plain nao e aceito: o proprio verificador nunca vale como desafio", () => {
  assert.equal(verificarPkceS256(VERIFICADOR, VERIFICADOR), false);
});
