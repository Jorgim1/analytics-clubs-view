import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TTL_ACCESS_SEG,
  TTL_CODIGO_SEG,
  TTL_REFRESH_SEG,
  calcularExpiraCodigo,
  calcularExpiracoes,
  expirou,
} from "@/lib/oauth/expiracao";
import { ehTabelaAusente } from "@/lib/oauth/banco";

const AGORA = Date.UTC(2026, 11, 18, 12, 0, 0);

test("constantes: access 1 h, refresh 60 dias, code 5 min", () => {
  assert.equal(TTL_ACCESS_SEG, 3600);
  assert.equal(TTL_REFRESH_SEG, 60 * 24 * 3600);
  assert.equal(TTL_CODIGO_SEG, 300);
  assert.ok(TTL_CODIGO_SEG <= 600, "o brief limita o code a 10 minutos");
});

test("calcularExpiracoes e calcularExpiraCodigo somam os TTLs", () => {
  const e = calcularExpiracoes(AGORA);
  assert.equal(Date.parse(e.accessExpiraEm) - AGORA, 3600 * 1000);
  assert.equal(Date.parse(e.refreshExpiraEm) - AGORA, 60 * 24 * 3600 * 1000);
  assert.equal(Date.parse(calcularExpiraCodigo(AGORA)) - AGORA, 300 * 1000);
});

test("expirou: bordas (no instante exato ja expirou)", () => {
  const iso = new Date(AGORA).toISOString();
  assert.equal(expirou(iso, AGORA - 1), false);
  assert.equal(expirou(iso, AGORA), true);
  assert.equal(expirou(iso, AGORA + 1), true);
});

test("expirou: data invalida expira (falha fechada)", () => {
  assert.equal(expirou("nao e data", AGORA), true);
  assert.equal(expirou("", AGORA), true);
});

test("ehTabelaAusente reconhece os codigos da migration ausente", () => {
  for (const c of ["42P01", "PGRST205", "PGRST202"]) assert.equal(ehTabelaAusente(c), true);
  for (const c of ["23505", "42501", "", undefined]) assert.equal(ehTabelaAusente(c), false);
});
