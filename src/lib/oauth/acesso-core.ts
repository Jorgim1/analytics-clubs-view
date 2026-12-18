import { compararHashes } from "@/lib/mcp/token-core";
import { expirou } from "@/lib/oauth/expiracao";
import { escopoTemLeitura } from "@/lib/oauth/escopo";

/**
 * Regra pura de validade da linha de `oauth_tokens` para um access token
 * (design, secao 5). Nao acessa banco. A parte da "geracao do token do clube"
 * (mesmo hash, nao revogado, equipe nao excluida, mesmo dono) e conferida a
 * parte, por `lerGeracaoDoTokenClube`, que reaproveita `tokenValeParaEquipe`.
 */
export type LinhaAccessOauth = {
  equipe_id: string;
  token_hash: string;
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
