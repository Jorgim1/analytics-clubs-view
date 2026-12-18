import { ErroInfraMcp } from "@/lib/mcp-token";
import { armazenamentoSupabase } from "@/lib/oauth/armazenamento";
import { lerCliente } from "@/lib/oauth/clientes";
import {
  extrairCredenciaisCliente,
  lerCorpoLimitado,
  rejeitarRepetidos,
  tipoDeMidia,
} from "@/lib/oauth/entrada-http";
import { renovarTokens, trocarCodigoPorTokens } from "@/lib/oauth/fluxo";
import {
  erroOauth,
  issuerDaRequisicao,
  jsonOauth,
  metodoNaoPermitido,
  respostaOptions,
  respostaTemporaria,
} from "@/lib/oauth/http";
import { chaveIp, extrairIp } from "@/lib/oauth/ip";
import { consumirLimite } from "@/lib/oauth/limites";
import { limparOportunista } from "@/lib/oauth/limpeza";
import {
  autenticarCliente,
  interpretarPedidoToken,
} from "@/lib/oauth/token-endpoint";

/**
 * Token endpoint (RFC 6749 + PKCE S256): `authorization_code` e `refresh_token`
 * com rotacao. As transicoes de code e refresh sao funcoes SQL atomicas. Nunca
 * registra corpo, cabecalho Authorization, segredo, code, verifier nem token:
 * so `error.code`, o nome do erro e a familia (em caso de reuso).
 *
 * Limite de taxa SO por IP: um contador compartilhado por todos permitiria que um anonimo
 * derrubasse o refresh de todas as conexoes.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TAMANHO_MAXIMO = 8192;

function invalidClient(viaBasic: boolean): Response {
  return erroOauth(
    401,
    "invalid_client",
    "Autenticação do cliente falhou.",
    viaBasic ? { "WWW-Authenticate": 'Basic realm="oauth"' } : undefined,
  );
}

export async function POST(req: Request): Promise<Response> {
  try {
    const limite = await consumirLimite(
      `tok:ip:${chaveIp(extrairIp(req.headers))}`,
      120,
      60,
    );
    if (!limite.permitido) {
      console.warn("[oauth] limite de taxa excedido", { chave: "tok:ip" });
      return respostaTemporaria(429, limite.retryAfterSeg);
    }

    if (tipoDeMidia(req.headers.get("content-type")) !== "application/x-www-form-urlencoded") {
      return erroOauth(400, "invalid_request", "Content-Type deve ser application/x-www-form-urlencoded.");
    }
    const lido = await lerCorpoLimitado(req, TAMANHO_MAXIMO);
    if (!lido.ok) {
      return erroOauth(400, "invalid_request", "Corpo inválido ou grande demais.");
    }
    const corpo = new URLSearchParams(lido.texto);
    if (rejeitarRepetidos(corpo)) {
      return erroOauth(400, "invalid_request", "Parâmetro repetido.");
    }

    // Autenticacao do cliente conforme registrada (Basic ou corpo).
    const tentouBasic = /^Basic\b/i.test((req.headers.get("authorization") ?? "").trim());
    const cred = extrairCredenciaisCliente(req.headers, corpo);
    if (!cred.ok) {
      return cred.erro === "invalid_request"
        ? erroOauth(400, "invalid_request", "Credenciais do cliente divergentes.")
        : invalidClient(tentouBasic);
    }
    const cliente = await lerCliente(cred.clientId);
    if (!cliente || !autenticarCliente(cliente, cred.segredo)) {
      return invalidClient(cred.viaBasic);
    }

    const issuer = issuerDaRequisicao(req.headers);
    if (!issuer) {
      console.error("[oauth] issuer indeterminado");
      return erroOauth(500, "server_error", "Erro interno do servidor.");
    }
    const lidoPedido = interpretarPedidoToken(corpo, issuer);
    if (!lidoPedido.ok) {
      const e = lidoPedido.erro;
      return erroOauth(e.status, e.error, e.error_description);
    }
    const pedido = lidoPedido.pedido;

    const resultado =
      pedido.grant === "authorization_code"
        ? await trocarCodigoPorTokens(
            {
              clientId: cliente.clientId,
              code: pedido.code,
              redirectUri: pedido.redirectUri,
              codeVerifier: pedido.codeVerifier,
            },
            armazenamentoSupabase,
            Date.now(),
          )
        : await renovarTokens(
            { clientId: cliente.clientId, refreshToken: pedido.refreshToken },
            armazenamentoSupabase,
            Date.now(),
          );

    if (!resultado.ok) {
      if (resultado.reuso) {
        console.warn("[oauth] reuso de credencial OAuth detectado", {
          familia: resultado.reuso.familiaId,
        });
      }
      const e = resultado.erro;
      return erroOauth(e.status, e.error, e.error_description);
    }
    const resposta = jsonOauth(200, resultado.resposta);
    await limparOportunista();
    return resposta;
  } catch (e) {
    if (e instanceof ErroInfraMcp) return respostaTemporaria(503);
    console.error("[oauth] erro interno no token endpoint", {
      erro: e instanceof Error ? e.name : "desconhecido",
    });
    return erroOauth(500, "server_error", "Erro interno do servidor.");
  }
}

export function OPTIONS(): Response {
  return respostaOptions("POST, OPTIONS");
}

const naoPermitido = (): Response => metodoNaoPermitido("POST, OPTIONS");
export const GET = naoPermitido;
export const PUT = naoPermitido;
export const PATCH = naoPermitido;
export const DELETE = naoPermitido;
