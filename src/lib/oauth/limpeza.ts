import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Limpeza oportunista (sem job agendado): com probabilidade de 2 %, apaga
 * linhas OAuth vencidas em lotes. Falha nunca afeta a resposta; loga so o codigo.
 */
export async function limparOportunista(): Promise<void> {
  if (Math.random() >= 0.02) return;
  try {
    const db = createSupabaseAdminClient();
    const { error } = await db.rpc("oauth_limpar_expirados");
    if (error) {
      console.warn("[oauth] falha na limpeza oportunista", { codigo: error.code });
    }
  } catch (e) {
    console.warn("[oauth] falha na limpeza oportunista", {
      erro: e instanceof Error ? e.name : "desconhecido",
    });
  }
}
