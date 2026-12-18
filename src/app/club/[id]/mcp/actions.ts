"use server";

import { revalidatePath } from "next/cache";

import { getPapel, getSessionUser } from "@/lib/auth";
import {
  ErroInfraMcp,
  buscarStatusTokenMcp,
  emitirTokenMcp,
  revogarTokenMcpDaEquipe,
} from "@/lib/mcp-token";
import {
  criarClienteDoClube,
  removerClienteDoClube,
  type MotivoFalhaCriarCliente,
} from "@/lib/oauth/clientes-painel";
import { validarPedidoClienteDoClube } from "@/lib/oauth/clientes-painel-core";
import { revogarGrantsOauthDaEquipe } from "@/lib/oauth/grants";
import { consumirLimite } from "@/lib/oauth/limites";
import { CLIENT_ID_REGEX } from "@/lib/oauth/tokens";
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

export type ClienteOauthState = {
  erro?: string;
  ok?: boolean;
  /** Em claro: devolvido somente na resposta da criação. */
  credenciais?: { clientId: string; clientSecret: string; nome: string };
};

const MENSAGEM_CRIAR_FALHOU =
  "Não foi possível gerar o ID e a chave agora. Tente novamente.";

const MENSAGENS_CRIAR: Record<MotivoFalhaCriarCliente, string> = {
  limite: "Este clube já tem 5 aplicativos cadastrados. Remova um para gerar outro.",
  equipe_invalida: "Clube não encontrado.",
  sem_permissao: "Sem permissão para gerenciar o acesso por IA.",
  indisponivel:
    "O cadastro de aplicativos ainda não foi habilitado neste ambiente (migração 0007 pendente).",
  erro: MENSAGEM_CRIAR_FALHOU,
};

/**
 * Gera o ID e a chave de um cliente OAuth ligado ao clube (para aplicativos que
 * pedem os dois, como a tela do Gemini). Mesma autorização do token: dono
 * (somente do próprio clube) ou admin (qualquer clube). A chave em claro só é
 * devolvida aqui; no banco fica apenas o hash. Máximo de 5 por clube.
 */
export async function criarClienteOauth(
  equipeId: string,
  redirectUri: string,
  nome?: string,
): Promise<ClienteOauthState> {
  // Argumentos diretos de server action não passam por formData: tipar à mão.
  if (typeof equipeId !== "string" || !UUID_REGEX.test(equipeId)) {
    return { erro: "Clube inválido." };
  }

  const auth = await autorizarAcaoMcp(equipeId);
  if ("erro" in auth) return { erro: auth.erro };

  // Valida antes de consumir a cota de tentativas.
  const pedido = validarPedidoClienteDoClube(redirectUri, nome);
  if (!pedido.ok) return { erro: pedido.erro };

  try {
    const limite = await consumirLimite(`cli:eq:${equipeId}`, 10, 3600);
    if (!limite.permitido) {
      return { erro: "Muitas tentativas. Aguarde alguns minutos e tente novamente." };
    }
  } catch (e) {
    // Falha de infraestrutura do limitador: falha fechada, sem criar o cliente.
    if (!(e instanceof ErroInfraMcp)) {
      console.error("[oauth] falha ao consumir limite de clientes", {
        erro: e instanceof Error ? e.name : "desconhecido",
      });
    }
    return { erro: MENSAGEM_CRIAR_FALHOU };
  }

  const resultado = await criarClienteDoClube({
    equipeId,
    userId: auth.userId,
    papel: auth.papel,
    cliente: pedido.cliente,
  });
  if (!resultado.ok) return { erro: MENSAGENS_CRIAR[resultado.motivo] };

  revalidarPaineis(equipeId);
  return {
    ok: true,
    credenciais: {
      clientId: resultado.clientId,
      clientSecret: resultado.clientSecret,
      nome: resultado.nome,
    },
  };
}

/**
 * Remove um cliente OAuth do clube (apaga o cliente e derruba as conexões
 * dele). Só apaga cliente cujo clube é o já autorizado: o `clientId` sozinho
 * nunca basta. A confirmação é feita na interface.
 */
export async function removerClienteOauth(
  equipeId: string,
  clientId: string,
): Promise<ClienteOauthState> {
  if (typeof equipeId !== "string" || !UUID_REGEX.test(equipeId)) {
    return { erro: "Clube inválido." };
  }
  if (typeof clientId !== "string" || !CLIENT_ID_REGEX.test(clientId)) {
    return { erro: "Aplicativo inválido." };
  }

  const auth = await autorizarAcaoMcp(equipeId);
  if ("erro" in auth) return { erro: auth.erro };

  const resultado = await removerClienteDoClube(equipeId, clientId);
  if (!resultado.ok) {
    return { erro: "Não foi possível remover o aplicativo agora. Tente novamente." };
  }
  if (!resultado.removido) {
    return { erro: "Aplicativo não encontrado. Atualize a página." };
  }

  revalidarPaineis(equipeId);
  return { ok: true };
}