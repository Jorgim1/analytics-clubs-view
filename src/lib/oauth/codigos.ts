import "server-only";

import { randomUUID } from "node:crypto";

import { ErroInfraMcp } from "@/lib/mcp-token";
import type { PedidoAutorizacao } from "@/lib/oauth/autorizacao-core";
import { ehTabelaAusente } from "@/lib/oauth/banco";
import { calcularExpiraCodigo } from "@/lib/oauth/expiracao";
import { gerarCodigo } from "@/lib/oauth/tokens";
import { urlsOauth } from "@/lib/oauth/issuer";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Cria o code de autorizacao: uso unico, validade de 5 minutos, so o hash vai
 * ao banco. Ligado a client_id, redirect_uri exata, code_challenge, equipe,
 * geracao do token do clube (nula no cliente do clube, que autoriza sem token)
 * e recurso (sempre o canonico). Loga so o codigo do erro.
 */
export async function criarCodigo(a: {
  pedido: PedidoAutorizacao;
  equipeId: string;
  /** NULL no code de cliente do clube criado no painel (grant preso ao cliente). */
  tokenHash: string | null;
  issuer: string;
}): Promise<{ code: string }> {
  const code = gerarCodigo();
  const db = createSupabaseAdminClient();
  const { error } = await db.from("oauth_codigos").insert({
    code_hash: code.hash,
    client_id: a.pedido.clientId,
    equipe_id: a.equipeId,
    token_hash: a.tokenHash,
    familia_id: randomUUID(),
    redirect_uri: a.pedido.redirectUri,
    code_challenge: a.pedido.codeChallenge,
    escopo: a.pedido.escopo,
    recurso: urlsOauth(a.issuer).recurso,
    expira_em: calcularExpiraCodigo(Date.now()),
  });
  if (error) {
    console.error("[oauth] falha ao gravar code", {
      codigo: error.code,
      semMigration: ehTabelaAusente(error.code),
    });
    throw new ErroInfraMcp(error.code ?? "desconhecido");
  }
  return { code: code.valor };
}
