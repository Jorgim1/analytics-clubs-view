/**
 * Limites de seguranca e custo do servidor MCP (parte pura, sem server-only).
 * A cota por minuto (RATE_LIMIT_POR_MINUTO) fica so em token-core.ts.
 */

/** Tamanho maximo do corpo de uma requisicao (413 acima). */
export const MAX_BODY_BYTES = 65_536;

/** Prazo TOTAL de uma chamada de ferramenta (todas as consultas dela). */
export const TIMEOUT_FERRAMENTA_MS = 20_000;

/** Maximo de `ultimos_n`. */
export const MAX_ULTIMOS_N = 500;

/** Teto de partidas analisadas por ferramenta agregadora. */
export const MAX_PARTIDAS_AGREGACAO = 500;

/** Paginacao de listar_partidas. */
export const MAX_POR_PAGINA_PARTIDAS = 200;
export const POR_PAGINA_PARTIDAS_PADRAO = 50;
export const MAX_PAGINA = 10_000;

/** Intervalo efetivo maximo entre `de` e `ate`. */
export const MAX_INTERVALO_DIAS = 400;

/** Partidas por consulta de jogadores (80 x 11 humanos < 1000 linhas). */
export const TAM_LOTE_PARTIDAS = 80;

/** Consultas de lote em paralelo. */
export const CONCORRENCIA_LOTES = 4;

/** Teto de linhas por resposta do PostgREST. */
export const LINHAS_POR_RESPOSTA_POSTGREST = 1000;

/** Linhas lidas de jogadores em detalhar_partida (um time tem no maximo 11). */
export const MAX_JOGADORES_PARTIDA = 50;
export const AVISO_JOGADORES_PARTIDA = 25;

/** Tamanho maximo do JSON final de uma ferramenta. */
export const MAX_RESPOSTA_BYTES = 100_000;

/** Comprimento maximo de nomes vindos do jogo, apos sanitizacao. */
export const MAX_TEXTO = 60;

export const FUSO_HORARIO = "America/Sao_Paulo";
