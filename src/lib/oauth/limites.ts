import "server-only";
import { ehTabelaAusente } from "@/lib/oauth/banco";
import { ErroInfraMcp } from "@/lib/mcp-token";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Limite de taxa por chave (janela fixa), por uma funcao SQL atomica.
 * Lanca ErroInfraMcp em falha: quem chama deve FECHAR (503), nunca abrir.
 * Loga so o codigo do erro.
 */
export async function consumirLimite(
  chave: string,
  limite: number,
  janelaSeg: number,
): Promise<{ permitido: boolean; retryAfterSeg: number }> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("oauth_registrar_tentativa", {
    p_chave: chave,
    p_limite: limite,
    p_janela_seg: janelaSeg,
  });
  const linha = Array.isArray(data) ? data[0] : data;
  if (error || !linha) {
    const codigo = error?.code ?? "sem_resposta";
    console.error("[oauth] falha no limite de taxa", {
      codigo,
      semMigration: ehTabelaAusente(error?.code),
    });
    throw new ErroInfraMcp(codigo);
  }
  return {
    permitido: Boolean(linha.permitido),
    retryAfterSeg: Math.max(1, Number(linha.retry_after_seg ?? 1)),
  };
}
