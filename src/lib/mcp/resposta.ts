import "server-only";

import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import type { ContextoMcp } from "./contexto";
import { abrirSessao, type Sessao } from "./consultas";
import {
  ErroConsulta,
  ErroRespostaGrande,
  ErroTimeout,
  ErroUsuario,
} from "./erros";
import { MAX_RESPOSTA_BYTES, TIMEOUT_FERRAMENTA_MS } from "./limites";

const MSG_TIMEOUT = "A consulta demorou demais. Reduza o período ou use ultimos_n.";
const MSG_FALHA = "Não foi possível consultar os dados agora. Tente novamente em instantes.";
const MSG_GRANDE = "A resposta ficou grande demais. Reduza o período ou use ultimos_n.";

function erro(texto: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: texto }] };
}

/**
 * Executa uma ferramenta com UM unico prazo total (AbortSignal compartilhado
 * por todas as consultas dela), serializa o JSON compacto, aplica o limite de
 * bytes e converte qualquer falha em mensagem amigavel sem detalhe interno.
 */
export async function executar(
  nome: string,
  ctx: ContextoMcp,
  fn: (s: Sessao) => Promise<unknown>,
): Promise<CallToolResult> {
  const signal = AbortSignal.timeout(TIMEOUT_FERRAMENTA_MS);
  try {
    const dados = await fn(abrirSessao(ctx, signal));
    const texto = JSON.stringify(dados);
    if (Buffer.byteLength(texto, "utf8") > MAX_RESPOSTA_BYTES) {
      throw new ErroRespostaGrande();
    }
    return { content: [{ type: "text", text: texto }] };
  } catch (e) {
    if (e instanceof ErroUsuario) return erro(e.message);
    if (e instanceof ErroRespostaGrande) return erro(MSG_GRANDE);
    if (e instanceof ErroTimeout || signal.aborted) {
      console.warn("[mcp] prazo da ferramenta esgotado", { ferramenta: nome });
      return erro(MSG_TIMEOUT);
    }
    if (e instanceof ErroConsulta) {
      console.error("[mcp] erro de consulta", { ferramenta: nome, codigo: e.codigo });
      return erro(MSG_FALHA);
    }
    console.error("[mcp] erro inesperado", {
      ferramenta: nome,
      erro: e instanceof Error ? e.name : "desconhecido",
    });
    return erro(MSG_FALHA);
  }
}
