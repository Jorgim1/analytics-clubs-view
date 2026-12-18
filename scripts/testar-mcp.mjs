#!/usr/bin/env node
// Testa o servidor MCP do Analytics Clubs (Streamable HTTP, somente leitura).
//
// Uso (prefira variáveis de ambiente: argumentos ficam no histórico do shell):
//   PowerShell:  $env:MCP_URL="https://SEU-SITE/api/mcp"; $env:MCP_TOKEN="acm_..."; node scripts/testar-mcp.mjs
//   Argumentos:  node scripts/testar-mcp.mjs --url https://SEU-SITE/api/mcp --token acm_... [--ultimos-n 10]
//
// Passos: initialize, notifications/initialized, tools/list, tools/call
// descrever_dados e tools/call resumo_clube. O token nunca é impresso.
// Requer Node 18+ (fetch nativo). Sem dependências.

const TIMEOUT_MS = 30_000;
const VERSAO_PROTOCOLO = "2025-06-18";

function lerArgumentos(argv) {
  const r = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const [chave, valorInline] = a.slice(2).split(/=(.*)/s);
    r[chave] = valorInline !== undefined ? valorInline : argv[(i += 1)];
  }
  return r;
}

const args = lerArgumentos(process.argv.slice(2));
const url = (args.url ?? process.env.MCP_URL ?? "").trim();
const token = (args.token ?? process.env.MCP_TOKEN ?? "").trim();
const ultimosN = args["ultimos-n"] ? Number(args["ultimos-n"]) : 10;

// Remove o token de qualquer texto antes de imprimir.
function seguro(texto) {
  const s = String(texto);
  return token ? s.split(token).join("[token oculto]") : s;
}

function falhar(mensagem, codigo = 1) {
  console.error(`ERRO: ${seguro(mensagem)}`);
  process.exit(codigo);
}

if (!url || !token) {
  falhar(
    "Informe a URL e o token. Use as variáveis MCP_URL e MCP_TOKEN (recomendado) ou --url e --token.",
    2,
  );
}
if (!Number.isInteger(ultimosN) || ultimosN < 1 || ultimosN > 500) {
  falhar("--ultimos-n deve ser um inteiro entre 1 e 500.", 2);
}

let alvo;
try {
  alvo = new URL(url);
} catch {
  falhar("A URL informada é inválida. Exemplo: https://SEU-SITE/api/mcp", 2);
}
const local = ["localhost", "127.0.0.1", "[::1]"].includes(alvo.hostname);
if (alvo.protocol !== "https:" && !(alvo.protocol === "http:" && local)) {
  falhar("Use uma URL https (http só é aceito para localhost), para não expor o token na rede.", 2);
}

let proximoId = 1;
let versaoNegociada = VERSAO_PROTOCOLO;

/** Extrai o objeto JSON-RPC de uma resposta JSON ou SSE. */
function extrairJson(texto, tipo) {
  if (tipo.includes("text/event-stream")) {
    const dados = texto
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .filter(Boolean);
    if (dados.length === 0) return null;
    return JSON.parse(dados[dados.length - 1]);
  }
  return texto.trim() ? JSON.parse(texto) : null;
}

async function enviar(corpo, { notificacao = false } = {}) {
  let resp;
  try {
    resp = await fetch(alvo, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${token}`,
        "MCP-Protocol-Version": versaoNegociada,
      },
      body: JSON.stringify(corpo),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const causa = e?.cause?.code ?? e?.name ?? "erro de rede";
    falhar(`Não foi possível conectar a ${alvo.origin} (${causa}). Confira a URL e a conexão.`);
  }

  if (resp.status === 401) {
    falhar("401: token ausente, inválido, revogado ou substituído. Gere um token novo no painel do clube.");
  }
  if (resp.status === 429) {
    falhar(`429: limite de requisições por minuto atingido. Tente de novo em ${resp.headers.get("retry-after") ?? "alguns"} s.`);
  }
  if (resp.status === 403) falhar("403: origem não permitida.");
  if (resp.status === 503) falhar("503: serviço indisponível. Se a migration 0005 ainda não foi aplicada, aplique-a no SQL Editor do Supabase.");
  if (notificacao) {
    if (resp.status !== 202 && !resp.ok) falhar(`A notificação foi recusada (HTTP ${resp.status}).`);
    return null;
  }
  if (!resp.ok) falhar(`HTTP ${resp.status} em ${corpo.method}.`);

  const texto = await resp.text();
  let json;
  try {
    json = extrairJson(texto, resp.headers.get("content-type") ?? "");
  } catch {
    falhar(`Resposta inválida (não é JSON) em ${corpo.method}.`);
  }
  if (!json) falhar(`Resposta vazia em ${corpo.method}.`);
  if (json.error) falhar(`Erro do servidor em ${corpo.method}: ${json.error.message ?? "sem mensagem"}`);
  return json.result;
}

async function chamar(metodo, params) {
  return enviar({ jsonrpc: "2.0", id: proximoId++, method: metodo, params });
}

/** Chama uma ferramenta e devolve o JSON do texto da resposta. */
async function chamarFerramenta(nome, argumentos = {}) {
  const r = await chamar("tools/call", { name: nome, arguments: argumentos });
  const texto = r?.content?.find((c) => c.type === "text")?.text ?? "";
  if (r?.isError) falhar(`A ferramenta ${nome} devolveu erro: ${texto}`);
  try {
    return JSON.parse(texto);
  } catch {
    return falhar(`A ferramenta ${nome} devolveu um texto que não é JSON.`);
  }
}

function titulo(texto) {
  console.log(`\n== ${texto} ==`);
}

console.log(`Servidor: ${alvo.origin}${alvo.pathname}`);

// 1) initialize
const init = await chamar("initialize", {
  protocolVersion: VERSAO_PROTOCOLO,
  capabilities: {},
  clientInfo: { name: "testar-mcp", version: "1.0.0" },
});
versaoNegociada = init?.protocolVersion ?? VERSAO_PROTOCOLO;
titulo("initialize");
console.log(`Servidor: ${init?.serverInfo?.name ?? "?"} ${init?.serverInfo?.version ?? ""}`.trim());
console.log(`Versão do protocolo: ${versaoNegociada}`);

await enviar({ jsonrpc: "2.0", method: "notifications/initialized" }, { notificacao: true });

// 2) tools/list
const lista = await chamar("tools/list", {});
const ferramentas = lista?.tools ?? [];
titulo(`tools/list (${ferramentas.length} ferramentas)`);
for (const f of ferramentas) {
  const parametros = Object.keys(f.inputSchema?.properties ?? {});
  console.log(`- ${f.name}${parametros.length ? ` (${parametros.join(", ")})` : ""}`);
}
for (const esperada of ["descrever_dados", "resumo_clube"]) {
  if (!ferramentas.some((f) => f.name === esperada)) falhar(`A ferramenta ${esperada} não foi listada.`);
}

// 3) descrever_dados
const dados = await chamarFerramenta("descrever_dados");
titulo("descrever_dados");
console.log(`Clube: ${dados.clube?.nome ?? "?"} (club_id EA ${dados.clube?.club_id_ea ?? "?"})`);
console.log(`Partidas contabilizadas: ${dados.cobertura?.partidas_contabilizadas ?? "?"}`);
const primeira = dados.cobertura?.primeira_partida;
const ultima = dados.cobertura?.ultima_partida;
if (primeira && ultima) {
  console.log(`Período: ${primeira.data_local} ${primeira.hora_local} a ${ultima.data_local} ${ultima.hora_local} (${dados.cobertura.fuso_horario})`);
}
console.log(`Definições: ${Object.keys(dados.definicoes ?? {}).length}; ferramentas no catálogo: ${(dados.ferramentas ?? []).length}`);

// 4) resumo_clube
const resumo = await chamarFerramenta("resumo_clube", { ultimos_n: ultimosN });
titulo(`resumo_clube (últimas ${ultimosN} partidas)`);
const r = resumo.resumo ?? {};
console.log(`Jogos: ${r.jogos} | V ${r.vitorias} E ${r.empates} D ${r.derrotas} | Aproveitamento: ${r.aproveitamento_pct}%`);
console.log(`Gols: ${r.gols_pro} pró, ${r.gols_contra} contra (saldo ${r.saldo_gols}) | Jogos sem sofrer gol: ${r.jogos_sem_sofrer_gol}`);
console.log(`Últimos resultados: ${(resumo.forma?.ultimos_resultados ?? []).join(" ") || "-"}`);
const m = resumo.metadados ?? {};
console.log(`Recorte analisado: ${m.partidas_analisadas ?? "?"} de ${m.partidas_no_recorte ?? "?"} partidas${m.truncado ? " (truncado)" : ""}`);

console.log("\nOK: servidor MCP respondeu a initialize, tools/list, descrever_dados e resumo_clube.");
