import { test } from "node:test";
import assert from "node:assert/strict";
import { formatarData, formatarDia } from "@/app/club/[id]/mcp/formatar-data";

test("formatarDia usa o dia de Brasilia e nao mostra hora", () => {
  // 02:30 UTC ainda e o dia anterior em Brasilia (UTC-3).
  assert.equal(formatarDia("2026-05-03T02:30:00Z"), "02/05/2026");
  assert.equal(formatarDia("2026-05-03T15:00:00Z"), "03/05/2026");
});

test("formatarDia devolve null para vazio ou data invalida", () => {
  assert.equal(formatarDia(null), null);
  assert.equal(formatarDia(""), null);
  assert.equal(formatarDia("nao e data"), null);
});

test("formatarData continua mostrando data e hora", () => {
  assert.match(formatarData("2026-05-03T15:00:00Z"), /03\/05\/2026.*12:00/);
  assert.equal(formatarData(null), null);
});
