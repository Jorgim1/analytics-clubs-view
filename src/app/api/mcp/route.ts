import { extrairBearer } from "@/lib/mcp/token-core";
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
import {
  consumirCotaMcp,
  ErroInfraMcp,
  validarTokenMcp,
} from "@/lib/mcp-token";

/**
 * Endpoint MCP (Streamable HTTP, stateless, somente leitura). O middleware do
 * Next nao cobre /api/mcp: a autenticacao e feita aqui, por token Bearer.
 *
 * GET e DELETE respondem 405: nao ha stream SSE nem sessao a encerrar no modo
 * stateless (permitido pela especificacao).
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: Request): Promise<Response> {
  try {
    if (!origemPermitida(req.headers)) return responder403();

    // Token so por cabecalho; a query string nunca e lida.
    const token = extrairBearer(req.headers.get("authorization"));
    if (!token) return responder401();

    const validado = await validarTokenMcp(token);
    if (!validado) return responder401();

    const cota = await consumirCotaMcp(validado.ctx.equipeId, validado.tokenHash);
    if (!cota.permitido) {
      // retryAfterSeg = 0: token revogado ou substituido entre a validacao e a cota.
      return cota.retryAfterSeg === 0 ? responder401() : responder429(cota.retryAfterSeg);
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

export async function GET(): Promise<Response> {
  return responder405();
}

export async function DELETE(): Promise<Response> {
  return responder405();
}
