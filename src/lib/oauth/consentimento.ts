import {
  montarUrlVoltar,
  type ErroVoltar,
  type PedidoAutorizacao,
  type ResultadoPedido,
} from "@/lib/oauth/autorizacao-core";
import { montarUrlRedirect } from "@/lib/oauth/redirect-uri";
import { TOKEN_REGEX } from "@/lib/mcp/token-core";

/**
 * Sequencia do POST de consentimento (design 6.4, passos 2 a 9), pura: as
 * dependencias (banco, limitador, CSRF) sao injetadas, entao da para testar
 * sem banco. A origem (passo 1) e o corpo ficam na rota.
 *
 * O token do clube colado existe so como variavel local aqui e na dependencia
 * `resolverToken`: nunca vai para URL, resposta nem log.
 */
export type DepsConsentimento = {
  /** Le o cliente no banco e avalia o pedido (pode lancar em falha do banco). */
  avaliar(
    params: Record<string, string | undefined>,
  ): Promise<ResultadoPedido>;
  verificarCsrf(pedido: PedidoAutorizacao, token: string): boolean;
  /** Limite por IP das tentativas de autorizacao (20 por 10 min). */
  limitar(): Promise<{ permitido: boolean }>;
  /** Token do clube -> equipe e geracao, ou null (qualquer motivo, sem distinguir). */
  resolverToken(
    token: string,
  ): Promise<{ equipeId: string; tokenHash: string } | null>;
  /**
   * Clube dono do cliente (criado no painel) ou null (cliente DCR, global).
   * Pode lancar em falha do banco.
   */
  equipeDoCliente(clientId: string): Promise<string | null>;
  criarCodigo(a: {
    pedido: PedidoAutorizacao;
    equipeId: string;
    tokenHash: string;
  }): Promise<{ code: string }>;
};

export type SaidaDecisao =
  /** Nao ha para onde redirecionar: HTML minimo "Solicitacao invalida" (400). */
  | { tipo: "invalida" }
  /** 303 para `url` (absoluta para o cliente; relativa para a pagina de consentimento). */
  | { tipo: "redirecionar"; url: string };

/** Campos do formulario que entram no pedido (os demais sao ignorados). */
const CAMPOS_PEDIDO = [
  "client_id",
  "redirect_uri",
  "code_challenge",
  "state",
  "scope",
  "resource",
] as const;

export async function decidirConsentimento(
  campos: URLSearchParams,
  issuer: string,
  deps: DepsConsentimento,
): Promise<SaidaDecisao> {
  // Passo 2: reavalia os campos ocultos com a mesma funcao da pagina. O
  // formulario nao carrega response_type nem code_challenge_method: sao
  // constantes injetadas aqui (sem isso nenhum envio valido passaria).
  const params: Record<string, string | undefined> = {
    response_type: "code",
    code_challenge_method: "S256",
  };
  for (const nome of CAMPOS_PEDIDO) {
    const v = campos.get(nome);
    if (v !== null) params[nome] = v;
  }
  const avaliado = await deps.avaliar(params);
  if (avaliado.tipo === "erro_pagina") return { tipo: "invalida" };
  if (avaliado.tipo === "erro_redirect") {
    return {
      tipo: "redirecionar",
      url: montarUrlRedirect(avaliado.redirectUri, {
        error: avaliado.error,
        state: avaliado.state ?? undefined,
        iss: issuer,
      }),
    };
  }
  const pedido = avaliado.pedido;
  const voltar = (erro: ErroVoltar): SaidaDecisao => ({
    tipo: "redirecionar",
    url: montarUrlVoltar(pedido, erro),
  });

  // Passo 3: CSRF (HMAC atrelado aos parametros normalizados).
  const csrf = campos.get("csrf") ?? "";
  if (!csrf || !deps.verificarCsrf(pedido, csrf)) return voltar("sessao");

  // Passo 4: Cancelar nao consulta token.
  const acao = campos.get("acao");
  if (acao === "cancelar") {
    return {
      tipo: "redirecionar",
      url: montarUrlRedirect(pedido.redirectUri, {
        error: "access_denied",
        state: pedido.state ?? undefined,
        iss: issuer,
      }),
    };
  }
  if (acao !== "permitir") return { tipo: "invalida" };

  try {
    // Passo 5: limite de tentativas por IP.
    const limite = await deps.limitar();
    if (!limite.permitido) return voltar("limite");

    // Passos 6 e 7: token do clube colado (mensagem unica para qualquer falha).
    const token = (campos.get("token") ?? "").trim();
    if (!TOKEN_REGEX.test(token)) return voltar("token");
    const resolvido = await deps.resolverToken(token);
    if (!resolvido) return voltar("token");

    // Cliente criado no painel: so autoriza com o token do clube a que esta
    // ligado (mesma mensagem generica de token invalido). Cliente DCR e global.
    const vinculo = await deps.equipeDoCliente(pedido.clientId);
    if (vinculo !== null && vinculo !== resolvido.equipeId) return voltar("token");

    // Passos 8 e 9: code de uso unico e redirect ao cliente.
    const { code } = await deps.criarCodigo({
      pedido,
      equipeId: resolvido.equipeId,
      tokenHash: resolvido.tokenHash,
    });
    return {
      tipo: "redirecionar",
      url: montarUrlRedirect(pedido.redirectUri, {
        code,
        state: pedido.state ?? undefined,
        iss: issuer,
      }),
    };
  } catch {
    // Falha de infraestrutura (banco, limitador): as dependencias ja logaram
    // so o codigo do erro. Fecha com a mensagem de indisponibilidade.
    return voltar("indisponivel");
  }
}
