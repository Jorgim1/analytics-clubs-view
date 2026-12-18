import { equipeDoEmbed, type EquipeDoGrant } from "@/lib/oauth/acesso-core";

/**
 * Como o cliente OAuth se liga a um clube na autorizacao (parte pura: sem banco).
 * Decide se o consentimento exige o token do clube ou nao.
 *
 * - `dcr`: cliente do registro automatico (equipe_id nulo); exige o token de
 *   qualquer clube, como sempre.
 * - `clube`: cliente criado no painel, clube ativo e dono atual = dono da
 *   emissao; autoriza SEM token, para o clube do cliente.
 * - `clube_indisponivel`: cliente do clube com a migration 0008 aplicada, mas
 *   clube excluido ou dono divergente; erro (nunca cai para o fluxo com token).
 * - `legado`: cliente do clube sem a coluna dono_id_emissao (0008 ainda nao
 *   aplicada); fluxo antigo: cola o token e ele precisa ser do clube do cliente.
 */
export type VinculoCliente =
  | { tipo: "dcr" }
  | { tipo: "clube"; equipeId: string; nomeClube: string }
  | { tipo: "clube_indisponivel" }
  | { tipo: "legado"; equipeId: string };

/** Linha lida de `oauth_clientes` (com a coluna da 0008 e o clube embutido). */
export type LinhaVinculo = {
  equipe_id: string | null;
  dono_id_emissao: string | null;
  equipes: EquipeDoGrant | EquipeDoGrant[] | null;
};

/** Classifica o cliente. O `equipeId` devolvido vem sempre da linha do cliente. */
export function classificarVinculo(
  linha: LinhaVinculo | null | undefined,
): VinculoCliente {
  if (!linha || !linha.equipe_id) return { tipo: "dcr" };
  const equipe = equipeDoEmbed(linha.equipes);
  if (!equipe || equipe.excluida) return { tipo: "clube_indisponivel" };
  if ((equipe.dono_id ?? null) !== (linha.dono_id_emissao ?? null)) {
    return { tipo: "clube_indisponivel" };
  }
  return {
    tipo: "clube",
    equipeId: linha.equipe_id,
    nomeClube: equipe.nome_oficial ?? equipe.nome_cadastro ?? "",
  };
}
