import "server-only";

import {
  ErroInfraMcp,
  lerGeracaoDoTokenClube,
  type TokenValidado,
} from "@/lib/mcp-token";
import {
  equipeDoEmbed,
  grantDoClubeVale,
  linhaAccessVale,
  type ClienteDoGrant,
  type LinhaAccessOauth,
} from "@/lib/oauth/acesso-core";
import { ehTabelaAusente } from "@/lib/oauth/banco";
import { ACCESS_REGEX, hashSegredo } from "@/lib/oauth/tokens";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Valida um access token OAuth (`acmo_...`) em tempo de requisicao e o resolve
 * para o MESMO `ContextoMcp` do Bearer direto. O contexto vem so da linha do
 * grant e da equipe lida do banco: nenhum parametro do cliente o influencia.
 *
 * Devolve null por qualquer motivo de rejeicao (inexistente, expirado,
 * revogado, par substituido, geracao do token do clube morta, cliente do clube
 * removido, clube excluido ou dono trocado), sem distinguir.
 * Lanca ErroInfraMcp so em falha de infraestrutura. Tabela ausente (migration
 * 0006 nao aplicada) vira null (401): um `acmo_` so existe se as tabelas existiam.
 * Nunca loga o token, o hash nem o objeto de erro.
 */
export async function validarAccessTokenOauth(
  tokenBruto: string,
): Promise<TokenValidado | null> {
  if (!ACCESS_REGEX.test(tokenBruto)) return null;
  const hash = hashSegredo(tokenBruto);

  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("oauth_tokens")
    .select(
      "equipe_id, token_hash, client_id, access_hash, access_expira_em, refresh_usado_em, revogado_em, escopo",
    )
    .eq("access_hash", hash)
    .maybeSingle();
  if (error) {
    if (ehTabelaAusente(error.code)) return null;
    console.error("[oauth] falha ao validar access token", {
      codigo: error.code,
    });
    throw new ErroInfraMcp(error.code ?? "desconhecido");
  }
  if (!data) return null;

  const linha = data as unknown as LinhaAccessOauth;
  if (!linhaAccessVale(linha, hash, Date.now())) return null;

  // Grant preso ao token do clube: a geracao que o autorizou precisa continuar valendo.
  if (linha.token_hash !== null) {
    return lerGeracaoDoTokenClube(linha.equipe_id, linha.token_hash);
  }

  // Grant sem token (cliente do clube criado no painel): vale enquanto o cliente
  // existir para o clube do grant, o clube nao for excluido e o dono atual for
  // o da emissao. O contexto vem so do clube lido do banco.
  const { data: cliente, error: erroCliente } = await db
    .from("oauth_clientes")
    .select(
      "client_id, equipe_id, dono_id_emissao, " +
        // `!equipe_id` desambigua o embed (relacao direta, nao a N:N via oauth_tokens).
        "equipes!equipe_id!inner(club_id, nome_oficial, nome_cadastro, excluida, dono_id)",
    )
    .eq("client_id", linha.client_id)
    .maybeSingle();
  if (erroCliente) {
    console.error("[oauth] falha ao validar cliente do grant", {
      codigo: erroCliente.code,
    });
    throw new ErroInfraMcp(erroCliente.code ?? "desconhecido");
  }
  const lido = cliente as unknown as ClienteDoGrant | null;
  if (!grantDoClubeVale(lido, linha.equipe_id)) return null;
  const equipe = equipeDoEmbed(lido?.equipes);
  if (!equipe) return null;
  return {
    ctx: Object.freeze({
      equipeId: linha.equipe_id,
      clubId: equipe.club_id ?? null,
      nomeClube: equipe.nome_oficial ?? equipe.nome_cadastro ?? "",
    }),
    tokenHash: null,
  };
}
