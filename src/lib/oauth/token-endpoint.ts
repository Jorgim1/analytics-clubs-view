import type { ErroToken } from "@/lib/oauth/fluxo";
import { resolverEscopo } from "@/lib/oauth/escopo";
import { recursoValido } from "@/lib/oauth/issuer";
import { compararSegredo } from "@/lib/oauth/tokens";
import type { ClienteNormalizado } from "@/lib/oauth/registro-cliente";

/**
 * Logica pura do token endpoint e do registro (sem banco): autenticacao do
 * cliente, leitura dos parametros do corpo e montagem da resposta do registro.
 */

function erro(
  status: 400 | 401,
  error: ErroToken["error"],
  descricao: string,
): ErroToken {
  return { status, error, error_description: descricao };
}

/**
 * Autenticacao do cliente conforme registrada: publico (`none`) nao pode
 * apresentar segredo; confidencial deve apresentar o segredo certo (Basic ou
 * corpo, tanto faz). Comparacao do hash em tempo constante.
 */
export function autenticarCliente(
  cliente: { metodoAuth: string; segredoHash: string | null },
  segredo: string | null,
): boolean {
  if (cliente.metodoAuth === "none") {
    return segredo === null && cliente.segredoHash === null;
  }
  if (segredo === null || cliente.segredoHash === null) return false;
  return compararSegredo(segredo, cliente.segredoHash);
}

export type PedidoToken =
  | { grant: "authorization_code"; code: string; redirectUri: string; codeVerifier: string }
  | { grant: "refresh_token"; refreshToken: string };

/**
 * Le e valida os parametros do corpo (parametros desconhecidos sao ignorados,
 * RFC 6749 3.2). `resource`, quando enviado, deve ser o nosso /api/mcp.
 */
export function interpretarPedidoToken(
  corpo: URLSearchParams,
  issuer: string,
): { ok: true; pedido: PedidoToken } | { ok: false; erro: ErroToken } {
  const grant = corpo.get("grant_type");
  if (!grant) {
    return { ok: false, erro: erro(400, "invalid_request", "grant_type é obrigatório.") };
  }
  if (grant !== "authorization_code" && grant !== "refresh_token") {
    return {
      ok: false,
      erro: erro(400, "unsupported_grant_type", "grant_type não suportado."),
    };
  }
  if (!recursoValido(corpo.get("resource"), issuer)) {
    return { ok: false, erro: erro(400, "invalid_target", "resource inválido.") };
  }
  if (grant === "authorization_code") {
    const code = corpo.get("code");
    const redirectUri = corpo.get("redirect_uri");
    const codeVerifier = corpo.get("code_verifier");
    if (!code || !redirectUri || !codeVerifier) {
      return {
        ok: false,
        erro: erro(
          400,
          "invalid_request",
          "code, redirect_uri e code_verifier são obrigatórios.",
        ),
      };
    }
    return {
      ok: true,
      pedido: { grant, code, redirectUri, codeVerifier },
    };
  }
  const refreshToken = corpo.get("refresh_token");
  if (!refreshToken) {
    return {
      ok: false,
      erro: erro(400, "invalid_request", "refresh_token é obrigatório."),
    };
  }
  const escopo = corpo.get("scope");
  if (escopo !== null && escopo.trim() !== "" && !resolverEscopo(escopo).ok) {
    return { ok: false, erro: erro(400, "invalid_scope", "Escopo não reconhecido.") };
  }
  return { ok: true, pedido: { grant, refreshToken } };
}

/** Corpo do `201` do registro (RFC 7591); o segredo so existe aqui, uma vez. */
export function montarRespostaRegistro(
  c: ClienteNormalizado,
  clientId: string,
  clientSecret: string | undefined,
  agoraMs: number,
): Record<string, unknown> {
  const resposta: Record<string, unknown> = {
    client_id: clientId,
    client_id_issued_at: Math.floor(agoraMs / 1000),
    client_name: c.clientName,
    redirect_uris: c.redirectUris,
    token_endpoint_auth_method: c.metodoAuth,
    grant_types: c.grantTypes,
    response_types: ["code"],
  };
  if (clientSecret !== undefined) {
    resposta.client_secret = clientSecret;
    resposta.client_secret_expires_at = 0;
  }
  return resposta;
}
