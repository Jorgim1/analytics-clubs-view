import "server-only";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

import type { ContextoMcp } from "./contexto";
import { INSTRUCOES_SERVIDOR } from "./descricao";
import { registrarFerramentas } from "./ferramentas";
import { registrarPrompts } from "./prompts";
import { MAX_BODY_BYTES } from "./limites";

// Mensagens de validacao do zod em portugues do Brasil (config global do
// nucleo do zod, compartilhada com o SDK: ha uma unica instancia instalada).
z.config(z.locales.ptBR());

/**
 * Atende UMA requisicao MCP em modo stateless: servidor e transporte novos por
 * requisicao, `ctx` fechado nas ferramentas e resposta em JSON (sem SSE).
 */
export async function tratarRequisicaoMcp(
  req: Request,
  ctx: ContextoMcp,
): Promise<Response> {
  const server = new McpServer(
    { name: "analytics-clubs", version: "1.0.0" },
    { instructions: INSTRUCOES_SERVIDOR },
  );
  registrarFerramentas(server, ctx);
  registrarPrompts(server);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MAX_BODY_BYTES,
  });
  try {
    await server.connect(transport);
    return await transport.handleRequest(req);
  } finally {
    await server.close();
  }
}
