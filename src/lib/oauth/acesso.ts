import "server-only";

import {
  ErroInfraMcp,
  lerGeracaoDoTokenClube,
  type TokenValidado,
} from "@/lib/mcp-token";
import { linhaAccessVale, type LinhaAccessOauth } from "@/lib/oauth/acesso-core";
import { ehTabelaAusente } from "@/lib/oauth/banco";
import { ACCESS_REGEX, hashSegredo } from "@/lib/oauth/tokens";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Valida um access token OAuth (`acmo_...`) em tempo de requisicao e o resolve
 * para o MESMO `ContextoMcp` do Bearer direto. O contexto vem so da linha do
 * grant e da equipe lida do banco: nenhum parametro do cliente o influencia.
 *
 * Devolve null por qualquer motivo de rejeicao (inexistente, expirado,
 * revogado, par substituido, geracao do token do clube morta), sem distinguir.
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
      "equipe_id, token_hash, access_hash, access_expira_em, refresh_usado_em, revogado_em, escopo",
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

  // A geracao do token do clube que autorizou o grant precisa continuar valendo.
  return lerGeracaoDoTokenClube(linha.equipe_id, linha.token_hash);
}
