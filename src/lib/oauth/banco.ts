/**
 * Sem imports de proposito: pode ser usado por qualquer modulo sem criar ciclo.
 *
 * Codigos do Postgres/PostgREST que indicam que a migration 0006 ainda nao foi
 * aplicada (tabela ou funcao ausente).
 */
const CODIGOS_SEM_MIGRATION = new Set(["42P01", "PGRST205", "PGRST202"]);

export function ehTabelaAusente(codigo: string | undefined): boolean {
  return !!codigo && CODIGOS_SEM_MIGRATION.has(codigo);
}

/**
 * Coluna ausente: migration 0007 ainda nao aplicada (`42703` em filtro/select,
 * `PGRST204` em insert).
 */
const CODIGOS_COLUNA_AUSENTE = new Set(["42703", "PGRST204"]);

export function ehColunaAusente(codigo: string | undefined): boolean {
  return !!codigo && CODIGOS_COLUNA_AUSENTE.has(codigo);
}
