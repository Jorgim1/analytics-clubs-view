import { compararHashes } from "@/lib/mcp/token-core";
import { expirou } from "@/lib/oauth/expiracao";
import { escopoTemLeitura } from "@/lib/oauth/escopo";

/**
 * Regra pura de validade da linha de `oauth_tokens` para um access token
 * (design, secao 5). Nao acessa banco. A parte da "geracao do token do clube"
 * (mesmo hash, nao revogado, equipe nao excluida, mesmo dono) e conferida a
 * parte, por `lerGeracaoDoTokenClube`, que reaproveita `tokenValeParaEquipe`.
 * Grant sem `token_hash` (cliente do clube criado no painel): a validade vem do
 * cliente e do clube, por `grantDoClubeVale`.
 */
export type LinhaAccessOauth = {
  equipe_id: string;
  /** NULL no grant de cliente do clube (preso ao cliente, nao ao token). */
  token_hash: string | null;
  client_id: string;
  access_hash: string;
  access_expira_em: string;
  refresh_usado_em: string | null;
  revogado_em: string | null;
  escopo: string;
};

/**
 * true so se: o hash lido casa com o apresentado (tempo constante), nao foi
 * revogado, o par nao foi substituido por rotacao, o access nao expirou e o
 * escopo concede leitura.
 */
export function linhaAccessVale(
  linha: LinhaAccessOauth,
  hashApresentado: string,
  agoraMs: number,
): boolean {
  if (!compararHashes(hashApresentado, linha.access_hash)) return false;
  if (linha.revogado_em) return false;
  if (linha.refresh_usado_em) return false;
  if (expirou(linha.access_expira_em, agoraMs)) return false;
  return escopoTemLeitura(linha.escopo);
}

/** Clube embutido na leitura do cliente (objeto ou lista, conforme o PostgREST). */
export type EquipeDoGrant = {
  club_id: number | null;
  nome_oficial: string | null;
  nome_cadastro: string | null;
  excluida: boolean;
  dono_id: string | null;
};

/** Cliente OAuth lido para validar um grant sem token. */
export type ClienteDoGrant = {
  client_id: string;
  equipe_id: string | null;
  dono_id_emissao: string | null;
  equipes: EquipeDoGrant | EquipeDoGrant[] | null;
};

export function equipeDoEmbed(
  e: EquipeDoGrant | EquipeDoGrant[] | null | undefined,
): EquipeDoGrant | null {
  if (!e) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

/**
 * Regra do grant sem `token_hash` (espelha `oauth_grant_valido` com token NULL):
 * o cliente existe, pertence ao clube do grant (nunca ao de outro), o clube nao
 * foi excluido e o dono atual e o dono da emissao (NULL so casa com NULL).
 */
export function grantDoClubeVale(
  cliente: ClienteDoGrant | null | undefined,
  equipeIdDoGrant: string,
): boolean {
  if (!cliente) return false;
  if (!cliente.equipe_id || cliente.equipe_id !== equipeIdDoGrant) return false;
  const equipe = equipeDoEmbed(cliente.equipes);
  if (!equipe || equipe.excluida) return false;
  return (equipe.dono_id ?? null) === (cliente.dono_id_emissao ?? null);
}
