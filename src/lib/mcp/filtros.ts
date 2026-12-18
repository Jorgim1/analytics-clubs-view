import { z } from "zod";

import { ErroUsuario } from "./erros";
import { MAX_INTERVALO_DIAS, MAX_TEXTO, MAX_ULTIMOS_N } from "./limites";

/**
 * Filtros comuns das ferramentas (parte pura, sem server-only e sem alias).
 * Datas em America/Sao_Paulo (UTC-3 fixo, como o site; o Brasil nao tem
 * horario de verao desde 2019).
 */

const DATA_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DIA_SEG = 86_400;
const OFFSET_SP_HORAS = 3;

export const MSG_ADVERSARIO = "Informe pelo menos 2 caracteres do nome do adversário.";
const MSG_DATA = "Use a data no formato AAAA-MM-DD.";

/** Shape zod dos filtros comuns (nenhum aceita equipe ou clube). */
export const filtroBaseShape = {
  ultimos_n: z
    .number()
    .int()
    .min(1)
    .max(MAX_ULTIMOS_N)
    .optional()
    .describe(
      "Considera só as N partidas contabilizadas mais recentes (dentro de de/ate/adversario). Ex.: 5, 10, 20. Máximo 500.",
    ),
  de: z
    .string()
    .regex(DATA_REGEX, { error: MSG_DATA })
    .optional()
    .describe(
      "Data inicial, inclusive, no formato AAAA-MM-DD (fuso America/Sao_Paulo). Sem 'ate', vale até hoje.",
    ),
  ate: z
    .string()
    .regex(DATA_REGEX, { error: MSG_DATA })
    .optional()
    .describe(
      "Data final, inclusive, no formato AAAA-MM-DD (fuso America/Sao_Paulo). Sem 'de', vale os 400 dias anteriores.",
    ),
  adversario: z
    .string()
    .trim()
    .min(2, { error: MSG_ADVERSARIO })
    .max(MAX_TEXTO)
    .optional()
    .describe(
      "Parte do nome do adversário (sem diferenciar maiúsculas; acentos contam). Ex.: 'tkv'.",
    ),
};

export type EntradaFiltro = {
  ultimos_n?: number;
  de?: string;
  ate?: string;
  adversario?: string;
};

export type FiltroNormalizado = {
  ultimosN: number | null;
  /** Datas efetivas (AAAA-MM-DD) apos completar o intervalo aberto. */
  de: string | null;
  ate: string | null;
  inicioEpoch: number | null;
  fimEpoch: number | null;
  adversario: string | null;
  /** O que o chamador pediu, para ecoar em `metadados.recorte`. */
  recorte: {
    ultimos_n: number | null;
    de: string | null;
    ate: string | null;
    adversario: string | null;
  };
};

/** Remove controles e quebras de linha, colapsa espacos e corta em `max`. */
export function limparTexto(valor: unknown, max: number = MAX_TEXTO): string {
  if (valor === null || valor === undefined) return "";
  const s = String(valor)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(s).slice(0, max).join("");
}

/**
 * Escapa um texto para `ilike`: `%`, `_` e `\` viram literais e `*` (que o
 * PostgREST converte em `%`) vira espaco.
 */
export function escaparLike(texto: string): string {
  return texto
    .replace(/\*/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
}

type DataCivil = { a: number; m: number; d: number };

/** Interpreta AAAA-MM-DD; null se o formato ou a data (calendario) forem invalidos. */
export function parseDataIso(s: string): DataCivil | null {
  if (!DATA_REGEX.test(s)) return null;
  const a = Number(s.slice(0, 4));
  const m = Number(s.slice(5, 7));
  const d = Number(s.slice(8, 10));
  const t = new Date(Date.UTC(a, m - 1, d));
  if (
    t.getUTCFullYear() !== a ||
    t.getUTCMonth() !== m - 1 ||
    t.getUTCDate() !== d
  ) {
    return null;
  }
  return { a, m, d };
}

function formatarData(t: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(t.getUTCFullYear(), 4)}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`;
}

/** Data de hoje em Sao Paulo (AAAA-MM-DD). */
export function hojeSaoPaulo(agora: Date = new Date()): string {
  return formatarData(new Date(agora.getTime() - OFFSET_SP_HORAS * 3_600_000));
}

/** Epoch (s) de 00:00:00 em Sao Paulo do dia informado. */
export function inicioDoDiaEpoch(c: DataCivil): number {
  return Date.UTC(c.a, c.m - 1, c.d, OFFSET_SP_HORAS) / 1000;
}

/** Epoch (s) de 23:59:59 em Sao Paulo do dia informado. */
export function fimDoDiaEpoch(c: DataCivil): number {
  return Date.UTC(c.a, c.m - 1, c.d + 1, OFFSET_SP_HORAS) / 1000 - 1;
}

function somarDias(c: DataCivil, dias: number): DataCivil {
  const t = new Date(Date.UTC(c.a, c.m - 1, c.d + dias));
  return { a: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

/**
 * Valida e completa o filtro. Lanca ErroUsuario com mensagem amigavel.
 * Segunda barreira depois do zod: datas reais, `de <= ate`, intervalo maximo.
 */
export function normalizarFiltro(
  entrada: EntradaFiltro,
  agora: Date = new Date(),
): FiltroNormalizado {
  const recorte = {
    ultimos_n: entrada.ultimos_n ?? null,
    de: entrada.de ?? null,
    ate: entrada.ate ?? null,
    adversario: entrada.adversario ?? null,
  };

  let ultimosN: number | null = null;
  if (entrada.ultimos_n !== undefined) {
    if (
      !Number.isInteger(entrada.ultimos_n) ||
      entrada.ultimos_n < 1 ||
      entrada.ultimos_n > MAX_ULTIMOS_N
    ) {
      throw new ErroUsuario(
        `ultimos_n deve ser um inteiro entre 1 e ${MAX_ULTIMOS_N}.`,
      );
    }
    ultimosN = entrada.ultimos_n;
  }

  let adversario: string | null = null;
  if (entrada.adversario !== undefined) {
    const limpo = limparTexto(entrada.adversario);
    if (limpo.length < 2) throw new ErroUsuario(MSG_ADVERSARIO);
    adversario = limpo;
  }

  let de: DataCivil | null = null;
  let ate: DataCivil | null = null;
  if (entrada.de !== undefined) {
    de = parseDataIso(entrada.de);
    if (!de) {
      throw new ErroUsuario(
        "A data 'de' é inválida. Use uma data real no formato AAAA-MM-DD.",
      );
    }
  }
  if (entrada.ate !== undefined) {
    ate = parseDataIso(entrada.ate);
    if (!ate) {
      throw new ErroUsuario(
        "A data 'ate' é inválida. Use uma data real no formato AAAA-MM-DD.",
      );
    }
  }

  // Intervalo aberto: so 'de' vai ate hoje; so 'ate' recua o maximo permitido.
  if (de && !ate) ate = parseDataIso(hojeSaoPaulo(agora));
  else if (ate && !de) de = somarDias(ate, -MAX_INTERVALO_DIAS);

  let inicioEpoch: number | null = null;
  let fimEpoch: number | null = null;
  if (de && ate) {
    inicioEpoch = inicioDoDiaEpoch(de);
    fimEpoch = fimDoDiaEpoch(ate);
    if (inicioEpoch > fimEpoch) {
      throw new ErroUsuario(
        "A data inicial ('de') não pode ser posterior à data final ('ate').",
      );
    }
    const dias = Math.round((inicioDoDiaEpoch(ate) - inicioEpoch) / DIA_SEG);
    if (dias > MAX_INTERVALO_DIAS) {
      throw new ErroUsuario(
        `O intervalo máximo é de ${MAX_INTERVALO_DIAS} dias. Use ultimos_n ou reduza o período.`,
      );
    }
  }

  return {
    ultimosN,
    de: de ? formatarData(new Date(Date.UTC(de.a, de.m - 1, de.d))) : null,
    ate: ate ? formatarData(new Date(Date.UTC(ate.a, ate.m - 1, ate.d))) : null,
    inicioEpoch,
    fimEpoch,
    adversario,
    recorte,
  };
}
