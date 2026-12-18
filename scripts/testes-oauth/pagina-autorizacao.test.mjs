import { test } from "node:test";
import assert from "node:assert/strict";
import { NOME_CLUBE_PADRAO, variantePagina } from "@/lib/oauth/vinculo-core";

const EQUIPE = "11111111-1111-4111-8111-111111111111";

test("cliente do clube ativo: variante sem token com o nome do clube", () => {
  assert.deepEqual(
    variantePagina({ tipo: "clube", equipeId: EQUIPE, nomeClube: "  Meu Clube " }),
    { tipo: "sem_token", nomeClube: "Meu Clube" },
  );
});

test("cliente do clube sem nome: usa o nome padrão", () => {
  assert.deepEqual(
    variantePagina({ tipo: "clube", equipeId: EQUIPE, nomeClube: "   " }),
    { tipo: "sem_token", nomeClube: NOME_CLUBE_PADRAO },
  );
});

test("cliente DCR continua com token", () => {
  assert.deepEqual(variantePagina({ tipo: "dcr" }), { tipo: "com_token" });
});

test("cliente do clube sem a 0008 (legado) continua com token", () => {
  assert.deepEqual(variantePagina({ tipo: "legado", equipeId: EQUIPE }), {
    tipo: "com_token",
  });
});

test("clube excluído ou dono divergente: indisponível, nunca com token", () => {
  assert.deepEqual(variantePagina({ tipo: "clube_indisponivel" }), {
    tipo: "indisponivel",
  });
});
