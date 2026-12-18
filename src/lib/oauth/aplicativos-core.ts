/**
 * Aplicativos conectados por OAuth (parte pura, usada pelo painel). Um item por
 * familia de tokens ativa; o painel mostra ate 20 e avisa se houver mais.
 */
export type AplicativoOauth = {
  clientId: string;
  nome: string;
  conectadoEm: string;
};

export type AplicativosOauth = {
  /** false quando a migration 0006 ainda nao foi aplicada (a secao some). */
  disponivel: boolean;
  /** No maximo 20. */
  itens: AplicativoOauth[];
  maisDeVinte: boolean;
};

export const LIMITE_APLICATIVOS = 20;

export const APLICATIVOS_INDISPONIVEIS: AplicativosOauth = {
  disponivel: false,
  itens: [],
  maisDeVinte: false,
};

export type LinhaConexao = { client_id: string; conectado_em: string };

/**
 * Monta a lista a partir das linhas lidas (ordenadas da mais recente para a
 * mais antiga; no maximo 21) e dos nomes dos clientes. Cliente sem nome
 * conhecido vira "Aplicativo".
 */
export function montarAplicativos(
  linhas: readonly LinhaConexao[],
  nomes: ReadonlyMap<string, string>,
): AplicativosOauth {
  const itens = linhas.slice(0, LIMITE_APLICATIVOS).map((l) => ({
    clientId: l.client_id,
    nome: nomes.get(l.client_id) || "Aplicativo",
    conectadoEm: l.conectado_em,
  }));
  return {
    disponivel: true,
    itens,
    maisDeVinte: linhas.length > LIMITE_APLICATIVOS,
  };
}
