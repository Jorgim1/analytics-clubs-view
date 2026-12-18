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
