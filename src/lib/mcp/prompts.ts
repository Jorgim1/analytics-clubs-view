import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { MAX_TEXTO } from "./limites";

/**
 * Prompt MCP opcional: orienta a IA do manager a montar um relatorio do clube.
 * So devolve texto de orientacao; nao acessa o banco. Argumentos de prompt sao
 * sempre strings e entram apenas como texto (cortados e sem quebras de linha).
 */

function limpar(valor: string | undefined): string {
  return Array.from((valor ?? "").replace(/\s+/g, " ").trim())
    .slice(0, MAX_TEXTO * 2)
    .join("");
}

export function registrarPrompts(server: McpServer): void {
  server.registerPrompt(
    "relatorio_do_clube",
    {
      title: "Relatório do clube",
      description:
        "Orienta a IA a montar um relatório completo do clube (resumo, jogadores, adversários e evolução) a partir das ferramentas deste servidor.",
      argsSchema: {
        periodo: z
          .string()
          .optional()
          .describe("Período desejado em linguagem natural. Ex.: 'últimas 10 partidas' ou 'dezembro de 2025'."),
        foco: z
          .string()
          .optional()
          .describe("Foco opcional. Ex.: 'ataque', 'goleiro', 'contra o adversário X'."),
      },
    },
    ({ periodo, foco }) => {
      const per = limpar(periodo);
      const fo = limpar(foco);
      const texto = [
        "Monte um relatório do meu clube usando as ferramentas deste servidor.",
        per ? `Período pedido: ${per}.` : "Período: se eu não disse, use as últimas 10 partidas.",
        fo ? `Foco: ${fo}.` : "",
        "",
        "Passos:",
        "1. Chame `descrever_dados` primeiro e use as definições dele ao explicar os números.",
        "2. Converta o período em filtros (`ultimos_n`, ou `de` e `ate` no formato AAAA-MM-DD) e use os mesmos filtros em todas as chamadas.",
        "3. Chame `resumo_clube` para os KPIs (jogos, V/E/D, aproveitamento, gols, saldo, sequências, destaques).",
        "4. Chame `estatisticas_jogadores` (ordene por gols, assistências ou nota média; separe goleiros com `grupo`) e, se útil, `perfil_jogador` para quem se destacou.",
        "5. Chame `serie_temporal` para a evolução (aproveitamento acumulado, médias móveis) e `desempenho_por_adversario` para os confrontos.",
        "6. Apresente tabelas e gráficos claros, com conclusões objetivas e pontos de atenção.",
        "",
        "Regras: não invente números, use só o que as ferramentas devolveram; informe o recorte usado (`metadados.recorte` e `metadados.periodo_analisado`); avise se `metadados.truncado` for verdadeiro e cite as `observacoes` relevantes; lembre que o placar do clube inclui gols de jogadores de IA e que as estatísticas individuais são só de humanos.",
      ]
        .filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== ""))
        .join("\n");
      return { messages: [{ role: "user", content: { type: "text", text: texto } }] };
    },
  );
}
