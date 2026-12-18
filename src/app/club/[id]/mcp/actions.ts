"use server";

import { revalidatePath } from "next/cache";

import { getPapel, getSessionUser } from "@/lib/auth";
import {
  buscarStatusTokenMcp,
  emitirTokenMcp,
  revogarTokenMcpDaEquipe,
} from "@/lib/mcp-token";
import { revogarGrantsOauthDaEquipe } from "@/lib/oauth/grants";
import { equipeEhDoDono } from "@/lib/owner";

export type McpTokenState = {
  erro?: string;
  ok?: boolean;
  precisaConfirmar?: boolean;
  /** Token em claro: devolvido somente na resposta da geração. */
  token?: string;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Autoriza a ação sobre o token: dono (somente do próprio clube) ou admin
 * (qualquer clube). Mesmo padrão de autorizarAcaoPartida.
 */
async function autorizarAcaoMcp(
  equipeId: string,
): Promise<{ papel: "dono" | "admin"; userId: string } | { erro: string }> {
  const user = await getSessionUser();
  if (!user) return { erro: "Sessão expirada. Entre novamente." };

  const papel = await getPapel();
  if (papel !== "dono" && papel !== "admin") {
    return { erro: "Sem permissão para gerenciar o acesso por IA." };
  }
  if (papel === "dono") {
    const ehDoDono = await equipeEhDoDono(equipeId, user.id);
    if (!ehDoDono) {
      return { erro: "Sem permissão para gerenciar o acesso por IA." };
    }
  }
  return { papel, userId: user.id };
}

function revalidarPaineis(equipeId: string) {
  revalidatePath(`/club/${equipeId}`);
  revalidatePath(`/admin/equipes/${equipeId}`);
}

/**
 * Gera um novo token de acesso por IA (MCP) para o clube, substituindo o
 * anterior. Se já houver token ativo, exige confirmação. O token em claro só
 * é devolvido aqui.
 */
export async function gerarTokenMcp(
  _prev: McpTokenState,
  formData: FormData,
): Promise<McpTokenState> {
  const equipeId = String(formData.get("equipeId") ?? "");
  const confirmar = String(formData.get("confirmar") ?? "") === "1";
  if (!UUID_REGEX.test(equipeId)) return { erro: "Clube inválido." };

  const auth = await autorizarAcaoMcp(equipeId);
  if ("erro" in auth) return { erro: auth.erro };

  const status = await buscarStatusTokenMcp(equipeId);
  if (!status.disponivel) {
    return {
      erro: "O acesso por IA ainda não foi habilitado neste ambiente (migração 0005 pendente).",
    };
  }
  if (status.ativo && !confirmar) return { precisaConfirmar: true };

  const resultado = await emitirTokenMcp(equipeId, auth.userId, auth.papel);
  if (!resultado.ok) return { erro: resultado.erro };

  revalidarPaineis(equipeId);
  return { ok: true, token: resultado.token };
}

/** Revoga o token de acesso por IA do clube. Exige confirmação. */
export async function revogarTokenMcp(
  _prev: McpTokenState,
  formData: FormData,
): Promise<McpTokenState> {
  const equipeId = String(formData.get("equipeId") ?? "");
  const confirmar = String(formData.get("confirmar") ?? "") === "1";
  if (!UUID_REGEX.test(equipeId)) return { erro: "Clube inválido." };

  const auth = await autorizarAcaoMcp(equipeId);
  if ("erro" in auth) return { erro: auth.erro };

  if (!confirmar) return { precisaConfirmar: true };

  const resultado = await revogarTokenMcpDaEquipe(equipeId);
  if (!resultado.ok) {
    return { erro: "Não foi possível revogar o token agora. Tente novamente." };
  }

  revalidarPaineis(equipeId);
  return { ok: true };
}

/**
 * Desconecta os aplicativos conectados por OAuth (ChatGPT, Claude, Gemini...)
 * sem trocar o token do clube: revoga so os grants OAuth. Mesma autorização do
 * token (dono do clube ou admin). Exige confirmação.
 */
export async function desconectarAplicativosMcp(
  _prev: McpTokenState,
  formData: FormData,
): Promise<McpTokenState> {
  const equipeId = String(formData.get("equipeId") ?? "");
  const confirmar = String(formData.get("confirmar") ?? "") === "1";
  if (!UUID_REGEX.test(equipeId)) return { erro: "Clube inválido." };

  const auth = await autorizarAcaoMcp(equipeId);
  if ("erro" in auth) return { erro: auth.erro };

  if (!confirmar) return { precisaConfirmar: true };

  const resultado = await revogarGrantsOauthDaEquipe(equipeId);
  if (!resultado.ok) {
    return {
      erro: "Não foi possível desconectar os aplicativos agora. Tente novamente.",
    };
  }

  revalidarPaineis(equipeId);
  return { ok: true };
}