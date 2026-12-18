import {
  origemPermitida,
  responder401,
  responder403,
  responder405,
  responder429,
  responder500,
  responder503,
  semCache,
} from "@/lib/mcp/http";
import { tratarRequisicaoMcp } from "@/lib/mcp/servidor";
import { validarAccessTokenOauth } from "@/lib/oauth/acesso";
import { issuerDaRequisicao } from "@/lib/oauth/http";
import { urlsOauth } from "@/lib/oauth/issuer";
import { classificarBearer } from "@/lib/oauth/tokens";
import {
  consumirCotaMcp,
  ErroInfraMcp,
  validarTokenMcp,
} from "@/lib/mcp-token";

/**
 * Endpoint MCP (Streamable HTTP, stateless, somente leitura). O middleware do
 * Next nao cobre /api/mcp: a autenticacao e feita aqui, por token Bearer. Dois
 * tipos de credencial resolvem para o MESMO ContextoMcp: o token do clube
 * (acm_) e o access token OAuth (acmo_, so aceito aqui). O 401 anuncia o
 * OAuth (WWW-Authenticate com resource_metadata).
 *
 * GET e DELETE com Authorization respondem 405: nao ha stream SSE nem sessao
 * a encerrar no modo stateless (permitido pela especificacao). GET sem
 * Authorization responde 401 com o desafio, para clientes que sondam por GET
 * descobrirem o OAuth.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

/** 401 com o desafio OAuth; sem issuer confiavel, o `Bearer` simples de sempre. */
function desafio401(headers: Headers): Response {
  const issuer = issuerDaRequisicao(headers);
  return responder401(issuer ? urlsOauth(issuer).metadadosRecurso : undefined);
}

export async function POST(req: Request): Promise<Response> {
  try {
    if (!origemPermitida(req.headers)) return responder403();

    // Token so por cabecalho; a query string nunca e lida.
    const cred = classificarBearer(req.headers.get("authorization"));
    if (!cred) return desafio401(req.headers);

    const validado =
      cred.tipo === "clube"
        ? await validarTokenMcp(cred.token)
        : await validarAccessTokenOauth(cred.token);
    if (!validado) return desafio401(req.headers);

    const cota = await consumirCotaMcp(validado.ctx.equipeId, validado.tokenHash);
    if (!cota.permitido) {
      // retryAfterSeg = 0: token revogado ou substituido entre a validacao e a cota.
      return cota.retryAfterSeg === 0
        ? desafio401(req.headers)
        : responder429(cota.retryAfterSeg);
    }

    return semCache(await tratarRequisicaoMcp(req, validado.ctx));
  } catch (e) {
    if (e instanceof ErroInfraMcp) return responder503();
    // Nunca registrar token, cabecalhos ou corpo: so o tipo do erro.
    console.error("[mcp] erro interno", {
      erro: e instanceof Error ? e.name : "desconhecido",
    });
    return responder500();
  }
}

export async function GET(req: Request): Promise<Response> {
  if (!req.headers.get("authorization")) return desafio401(req.headers);
  return responder405();
}

export async function DELETE(): Promise<Response> {
  return responder405();
}
