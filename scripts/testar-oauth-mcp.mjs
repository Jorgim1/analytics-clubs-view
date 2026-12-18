#!/usr/bin/env node
// Testa a camada OAuth 2.1 do servidor MCP do Analytics Clubs, sem navegador.
//
// Uso (prefira variáveis de ambiente: argumentos ficam no histórico do shell):
//   PowerShell:  $env:MCP_TOKEN="acm_..."; node scripts/testar-oauth-mcp.mjs --url https://SEU-SITE
//   Opções:
//     --url <base>             Endereço do site (ou variável MCP_SITE_URL). Aceita também .../api/mcp.
//     --token <acm_...>        Token do clube (ou variável MCP_TOKEN). Prefira a variável.
//     --testar-revogacao       Passo interativo: você desconecta/revoga no painel e o script confere.
//     --cliente-confidencial   Repete o fluxo com um cliente registrado com segredo (Basic), como o Gemini Enterprise.
//     --cliente-clube          Modo SEM TOKEN: testa uma conexão OAuth criada no painel do clube (passo 3), com
//                              ID e chave. Não usa MCP_TOKEN. Variáveis de ambiente (nunca por argumento):
//                                MCP_CLIENT_ID      ID do cliente (acmcli_...)
//                                MCP_CLIENT_SECRET  chave do cliente (acms_...)
//                                MCP_REDIRECT_URI   endereço de retorno cadastrado nessa conexão (https, sem ? nem #)
//                              PowerShell:  $env:MCP_CLIENT_ID="acmcli_..."; $env:MCP_CLIENT_SECRET="acms_...";
//                                           $env:MCP_REDIRECT_URI="https://..."; node scripts/testar-oauth-mcp.mjs --url https://SEU-SITE --cliente-clube
//
// Passos: descoberta (.well-known), registro dinâmico (DCR), PKCE S256, página de
// autorização (cabeçalhos e CSRF), consentimento (POST com o token do clube), troca do
// code, chamadas ao /api/mcp com o access token, rotação do refresh, reuso de code e,
// opcionalmente, revogação e cliente confidencial. No modo --cliente-clube: descoberta,
// página sem campo de token, consentimento sem token, troca com a chave (client_secret_post),
// chamadas ao /api/mcp, rotação do refresh e reuso de code.
//
// O script NUNCA imprime tokens, codes, verifiers nem segredos: todo texto impresso passa
// por seguro(). Cada execução cria clientes e conexões de teste no clube do token; depois,
// use "Desconectar aplicativos" no painel do clube (no modo --cliente-clube, remova a
// conexão no passo 3 se quiser derrubar as conexões de teste). Cada execução consome até 6 das 20
// tentativas de consentimento permitidas por IP a cada 10 minutos (3 execuções seguidas
// podem esbarrar no limite; aguarde antes de repetir).
// Requer Node 18+ (fetch nativo). Sem dependências.

import { createHash, randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";

const TIMEOUT_MS = 30_000;
const VERSAO_PROTOCOLO = "2025-06-18";
let REDIRECT_TESTE = "http://127.0.0.1:8976/callback";
const SINALIZADORES = new Set(["testar-revogacao", "cliente-confidencial", "cliente-clube", "ajuda"]);

function lerArgumentos(argv) {
  const r = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const [chave, valorInline] = a.slice(2).split(/=(.*)/s);
    if (SINALIZADORES.has(chave)) r[chave] = true;
    else r[chave] = valorInline !== undefined ? valorInline : argv[(i += 1)];
  }
  return r;
}

const args = lerArgumentos(process.argv.slice(2));
const modoClube = Boolean(args["cliente-clube"]);
const urlBruta = String(args.url ?? process.env.MCP_SITE_URL ?? "").trim();
// No modo --cliente-clube não há token do clube: a credencial é o ID e a chave do cliente.
const tokenClube = modoClube ? "" : String(args.token ?? process.env.MCP_TOKEN ?? "").trim();
const idClube = modoClube ? String(process.env.MCP_CLIENT_ID ?? "").trim() : "";
const chaveClube = modoClube ? String(process.env.MCP_CLIENT_SECRET ?? "").trim() : "";
const retornoClube = modoClube ? String(process.env.MCP_REDIRECT_URI ?? "").trim() : "";

// Tudo que é segredo vai para este conjunto e é removido de qualquer texto impresso.
const SEGREDOS = new Set();
if (tokenClube) SEGREDOS.add(tokenClube);
if (chaveClube) SEGREDOS.add(chaveClube);

function seguro(texto) {
  let s = String(texto);
  for (const segredo of SEGREDOS) {
    if (segredo.length >= 8) s = s.split(segredo).join("[oculto]");
  }
  return s;
}

function registrarSegredo(valor) {
  if (typeof valor === "string" && valor) SEGREDOS.add(valor);
  return valor;
}

function uso(mensagem) {
  console.error(`ERRO: ${seguro(mensagem)}`);
  console.error(
    [
      "",
      "Uso:",
      '  $env:MCP_TOKEN="acm_..."   # token do clube gerado no painel',
      "  node scripts/testar-oauth-mcp.mjs --url https://SEU-SITE [--testar-revogacao] [--cliente-confidencial]",
      "",
      "Conexão OAuth do painel (sem token):",
      '  $env:MCP_CLIENT_ID="acmcli_..."; $env:MCP_CLIENT_SECRET="acms_..."; $env:MCP_REDIRECT_URI="https://..."',
      "  node scripts/testar-oauth-mcp.mjs --url https://SEU-SITE --cliente-clube",
    ].join("\n"),
  );
  process.exit(2);
}

function fatal(mensagem) {
  console.error(`\nERRO: ${seguro(mensagem)}`);
  process.exit(1);
}

if (args.ajuda) uso("Ajuda solicitada.");
if (modoClube) {
  if (!urlBruta || !idClube || !chaveClube || !retornoClube) {
    uso("Informe a URL do site (--url ou MCP_SITE_URL) e as variáveis MCP_CLIENT_ID, MCP_CLIENT_SECRET e MCP_REDIRECT_URI.");
  }
  if (!/^acmcli_[A-Za-z0-9_-]{22}$/.test(idClube)) {
    uso("MCP_CLIENT_ID deve começar com acmcli_ (formato gerado no painel).");
  }
  if (!/^acms_[A-Za-z0-9_-]{43}$/.test(chaveClube)) {
    uso("MCP_CLIENT_SECRET deve começar com acms_ (formato gerado no painel).");
  }
  let alvoRetorno = null;
  try {
    alvoRetorno = new URL(retornoClube);
  } catch {
    alvoRetorno = null;
  }
  if (!alvoRetorno || alvoRetorno.protocol !== "https:" || alvoRetorno.search || alvoRetorno.hash || alvoRetorno.href !== retornoClube) {
    uso("MCP_REDIRECT_URI deve ser exatamente o endereço https cadastrado na conexão, sem ? nem #.");
  }
  REDIRECT_TESTE = retornoClube;
  if (args["testar-revogacao"] || args["cliente-confidencial"]) {
    uso("--cliente-clube não combina com --testar-revogacao nem com --cliente-confidencial.");
  }
} else {
  if (!urlBruta || !tokenClube) {
    uso("Informe a URL do site (--url ou MCP_SITE_URL) e o token do clube (MCP_TOKEN ou --token).");
  }
  if (!/^acm_[A-Za-z0-9_-]{43}$/.test(tokenClube)) {
    uso("O token do clube deve começar com acm_ (formato gerado no painel).");
  }
}

let base;
try {
  base = new URL(urlBruta);
} catch {
  uso("A URL informada é inválida. Exemplo: https://SEU-SITE");
}
const local = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
if (base.protocol !== "https:" && !(base.protocol === "http:" && local)) {
  uso("Use uma URL https (http só é aceito para localhost), para não expor o token na rede.");
}
base = new URL(base.origin);

// ---------------------------------------------------------------------------
// Utilidades de saída e de verificação
// ---------------------------------------------------------------------------

let falhas = 0;

function titulo(texto) {
  console.log(`\n== ${seguro(texto)} ==`);
}

function conferir(condicao, descricao) {
  if (condicao) {
    console.log(`  OK      ${seguro(descricao)}`);
  } else {
    falhas += 1;
    console.log(`  FALHOU  ${seguro(descricao)}`);
  }
  return Boolean(condicao);
}

/** Como conferir, mas interrompe: os passos seguintes dependem deste. */
function exigir(condicao, descricao) {
  if (!conferir(condicao, descricao)) {
    fatal("Um passo obrigatório falhou; os passos seguintes dependem dele. Corrija e rode de novo.");
  }
}

function info(texto) {
  console.log(`  ..      ${seguro(texto)}`);
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

function extrairJson(texto, tipo) {
  try {
    if (tipo.includes("text/event-stream")) {
      const dados = texto
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .filter(Boolean);
      return dados.length ? JSON.parse(dados[dados.length - 1]) : null;
    }
    return texto.trim() ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
}

/** Faz a requisição sem seguir redirects. Devolve { status, h, texto, json }. */
async function requisitar(caminho, { metodo = "GET", cabecalhos = {}, corpo } = {}) {
  const alvo = new URL(caminho, base);
  let r;
  try {
    r = await fetch(alvo, {
      method: metodo,
      headers: cabecalhos,
      body: corpo,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const causa = e?.cause?.code ?? e?.name ?? "erro de rede";
    fatal(`Não foi possível conectar a ${base.origin} (${causa}). Confira a URL e a conexão.`);
  }
  const texto = await r.text();
  return {
    status: r.status,
    h: r.headers,
    texto,
    json: extrairJson(texto, r.headers.get("content-type") ?? ""),
  };
}

function formulario(obj) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) p.set(k, String(v));
  }
  return p.toString();
}

/** Código de erro OAuth (texto curto e fechado) ou "?" — nunca imprime o corpo. */
function codigoErro(r) {
  const e = r.json?.error;
  return typeof e === "string" && /^[a-z_]{1,40}$/.test(e) ? e : "?";
}

function ehRedirect(status) {
  return [301, 302, 303, 307, 308].includes(status);
}

function locationDe(r) {
  const loc = r.h.get("location");
  if (!loc) return null;
  try {
    return new URL(loc, base);
  } catch {
    return null;
  }
}

function basic(clientId, segredo) {
  const par = `${encodeURIComponent(clientId)}:${encodeURIComponent(segredo)}`;
  return `Basic ${Buffer.from(par).toString("base64")}`;
}

// ---------------------------------------------------------------------------
// MCP
// ---------------------------------------------------------------------------

let urlMcp = new URL("/api/mcp", base).href;
let proximoIdRpc = 1;

async function chamarMcp(bearer, metodo, params) {
  const cabecalhos = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": VERSAO_PROTOCOLO,
  };
  if (bearer) cabecalhos.Authorization = `Bearer ${bearer}`;
  const r = await requisitar(urlMcp, {
    metodo: "POST",
    cabecalhos,
    corpo: JSON.stringify({ jsonrpc: "2.0", id: proximoIdRpc++, method: metodo, params }),
  });
  return r;
}

async function statusMcp(bearer) {
  const r = await chamarMcp(bearer, "tools/list", {});
  return r.status;
}

// ---------------------------------------------------------------------------
// PKCE, registro e autorização
// ---------------------------------------------------------------------------

function novoPkce() {
  const verifier = registrarSegredo(randomBytes(32).toString("base64url"));
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

function decodificarEntidades(valor) {
  return valor
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&#x2F;/g, "/")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Campos <input type="hidden"> do HTML da página de autorização. */
function extrairCamposOcultos(html) {
  const campos = {};
  for (const tag of html.match(/<input\b[^>]*>/gi) ?? []) {
    const atributos = {};
    for (const m of tag.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)) atributos[m[1].toLowerCase()] = decodificarEntidades(m[2]);
    if (atributos.type === "hidden" && atributos.name) campos[atributos.name] = atributos.value ?? "";
  }
  return campos;
}

async function registrarCliente(corpo) {
  const r = await requisitar("/oauth/register", {
    metodo: "POST",
    cabecalhos: { "Content-Type": "application/json" },
    corpo: JSON.stringify(corpo),
  });
  if (r.json?.client_secret) registrarSegredo(r.json.client_secret);
  return r;
}

function paramsAutorizacao(cliente, pkce, state, extras = {}) {
  const p = {
    response_type: "code",
    client_id: cliente.clientId,
    redirect_uri: REDIRECT_TESTE,
    code_challenge: pkce.challenge,
    code_challenge_method: "S256",
    state,
    scope: "mcp:read offline_access",
    resource: urlMcp,
    ...extras,
  };
  for (const k of Object.keys(p)) if (p[k] === null) delete p[k];
  return p;
}

function abrirPagina(params) {
  return requisitar(`/oauth/authorize?${formulario(params)}`);
}

// O que o Chrome e o Firefox enviam ao submeter o formulário sob Referrer-Policy: no-referrer.
const CABECALHOS_NAVEGADOR = { Origin: "null", "Sec-Fetch-Site": "same-origin" };

// Sem token (modo --cliente-clube), o campo "token" nem é enviado (formulario ignora null).
function enviarDecisao(campos, { acao = "permitir", token = tokenClube || null, cabecalhos = CABECALHOS_NAVEGADOR } = {}) {
  return requisitar("/oauth/authorize/decidir", {
    metodo: "POST",
    cabecalhos: { "Content-Type": "application/x-www-form-urlencoded", ...cabecalhos },
    corpo: formulario({ ...campos, token, acao }),
  });
}

/** Abre a página, extrai os campos ocultos e envia "Permitir". Devolve o code. */
async function obterCode(cliente, descricao, extras = {}) {
  const pkce = novoPkce();
  const state = randomBytes(12).toString("base64url");
  const pagina = await abrirPagina(paramsAutorizacao(cliente, pkce, state, extras));
  exigir(pagina.status === 200, `${descricao}: página de autorização abre (HTTP 200)`);
  const campos = extrairCamposOcultos(pagina.texto);
  exigir(Boolean(campos.csrf && campos.client_id), `${descricao}: página traz o campo csrf e os campos ocultos`);

  const r = await enviarDecisao(campos);
  const loc = locationDe(r);
  if (loc?.searchParams.get("erro") === "limite") {
    fatal("Limite de tentativas de autorização atingido (20 por IP a cada 10 minutos). Aguarde e rode de novo.");
  }
  exigir(r.status === 303 && loc !== null, `${descricao}: consentimento redireciona (HTTP 303)`);
  const code = registrarSegredo(loc.searchParams.get("code"));
  const destinoCerto = `${loc.origin}${loc.pathname}` === REDIRECT_TESTE;
  exigir(destinoCerto && Boolean(code), `${descricao}: Location aponta para o redirect_uri e traz um code`);
  conferir(loc.searchParams.get("state") === state, `${descricao}: state devolvido igual ao enviado`);
  conferir(loc.searchParams.get("iss") === emissor, `${descricao}: iss devolvido igual ao issuer`);
  return { code, pkce, state };
}

function trocarCode(cliente, { code, pkce }, { verifier = pkce.verifier, redirectUri = REDIRECT_TESTE, resource = urlMcp } = {}) {
  const cabecalhos = { "Content-Type": "application/x-www-form-urlencoded" };
  const corpo = {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
    resource,
  };
  autenticarCliente(cliente, cabecalhos, corpo);
  return requisitar("/oauth/token", { metodo: "POST", cabecalhos, corpo: formulario(corpo) });
}

/** Credencial do cliente no /oauth/token: Basic, client_secret_post (conexão do painel) ou só o client_id. */
function autenticarCliente(cliente, cabecalhos, corpo) {
  if (cliente.segredo && cliente.post) {
    corpo.client_id = cliente.clientId;
    corpo.client_secret = cliente.segredo;
  } else if (cliente.segredo) {
    cabecalhos.Authorization = basic(cliente.clientId, cliente.segredo);
  } else {
    corpo.client_id = cliente.clientId;
  }
}

function renovar(cliente, refreshToken) {
  const cabecalhos = { "Content-Type": "application/x-www-form-urlencoded" };
  const corpo = { grant_type: "refresh_token", refresh_token: refreshToken };
  autenticarCliente(cliente, cabecalhos, corpo);
  return requisitar("/oauth/token", { metodo: "POST", cabecalhos, corpo: formulario(corpo) });
}

/** Registra os tokens de uma resposta de /oauth/token como segredos e os devolve. */
function lerTokens(r) {
  const access = registrarSegredo(r.json?.access_token);
  const refresh = registrarSegredo(r.json?.refresh_token);
  return { access, refresh };
}

function adulterar(token) {
  const ultimo = token.slice(-1);
  return token.slice(0, -1) + (ultimo === "A" ? "B" : "A");
}

// ---------------------------------------------------------------------------
// Passos
// ---------------------------------------------------------------------------

console.log(`Servidor: ${base.origin}`);

let emissor = base.origin;

// 1) Descoberta
titulo("1. Descoberta (.well-known e desafio 401)");
{
  const sem = await chamarMcp(null, "initialize", {
    protocolVersion: VERSAO_PROTOCOLO,
    capabilities: {},
    clientInfo: { name: "testar-oauth-mcp", version: "1.0.0" },
  });
  const desafio = sem.h.get("www-authenticate") ?? "";
  conferir(sem.status === 401, "POST /api/mcp sem token responde 401");
  conferir(/^Bearer\b/i.test(desafio) && /resource_metadata="[^"]+"/.test(desafio), "401 traz WWW-Authenticate com resource_metadata");

  const prm = await requisitar("/.well-known/oauth-protected-resource");
  exigir(
    prm.status === 200 && prm.json !== null,
    "GET /.well-known/oauth-protected-resource responde 200 com JSON (se der 404 na Vercel, ver o plano B do design: rewrites)",
  );
  const prmCaminho = await requisitar("/.well-known/oauth-protected-resource/api/mcp");
  conferir(prmCaminho.status === 200 && prmCaminho.json?.resource === prm.json?.resource, "variante com caminho (/api/mcp) responde 200 com o mesmo resource");
  conferir(prm.h.get("access-control-allow-origin") === "*", "metadados do recurso têm CORS aberto (*)");
  conferir(prm.h.get("access-control-allow-credentials") === null, "metadados do recurso não enviam Allow-Credentials");

  const as = await requisitar("/.well-known/oauth-authorization-server");
  exigir(as.status === 200 && as.json !== null, "GET /.well-known/oauth-authorization-server responde 200 com JSON");
  const m = as.json;
  emissor = String(m.issuer ?? "");
  conferir(emissor === base.origin, "issuer igual à origem testada (se divergir, NEXT_PUBLIC_SITE_URL aponta para outro endereço)");
  conferir(prm.json.resource === new URL("/api/mcp", emissor).href, "resource do PRM é <issuer>/api/mcp");
  conferir(Array.isArray(prm.json.authorization_servers) && prm.json.authorization_servers[0] === emissor, "authorization_servers do PRM aponta para o issuer");
  conferir(m.authorization_endpoint === `${emissor}/oauth/authorize`, "authorization_endpoint coerente");
  conferir(m.token_endpoint === `${emissor}/oauth/token`, "token_endpoint coerente");
  conferir(m.registration_endpoint === `${emissor}/oauth/register`, "registration_endpoint coerente");
  conferir(Array.isArray(m.code_challenge_methods_supported) && m.code_challenge_methods_supported.includes("S256"), "S256 anunciado em code_challenge_methods_supported");
  conferir(Array.isArray(m.response_types_supported) && m.response_types_supported.join() === "code", "response_types_supported é só code");
  conferir(["authorization_code", "refresh_token"].every((g) => m.grant_types_supported?.includes(g)), "grant_types_supported tem authorization_code e refresh_token");
  conferir(m.authorization_response_iss_parameter_supported === true, "authorization_response_iss_parameter_supported é true");
  conferir(as.h.get("access-control-allow-origin") === "*", "metadados do servidor têm CORS aberto (*)");
  urlMcp = String(prm.json.resource);

  const opcoes = await requisitar("/oauth/token", {
    metodo: "OPTIONS",
    cabecalhos: { Origin: "https://exemplo.invalid", "Access-Control-Request-Method": "POST" },
  });
  conferir(opcoes.status === 204 && opcoes.h.get("access-control-allow-origin") === "*", "OPTIONS /oauth/token responde 204 com CORS");
}

// Modo sem token: conexão OAuth criada no painel (ID e chave), sem registro dinâmico.
if (modoClube) {
  await fluxoClienteClube();
  encerrar("OK: fluxo da conexão OAuth do painel (sem token) verificado.", "As conexões de teste ficam ligadas à conexão OAuth: remova-a no passo 3 do painel para derrubá-las.");
}

// 2) Registro dinâmico de cliente
titulo("2. Registro dinâmico de cliente (DCR)");
let cliente;
{
  const ruim = await registrarCliente({ client_name: "Teste", redirect_uris: ["javascript:alert(1)"] });
  conferir(ruim.status === 400 && codigoErro(ruim) === "invalid_redirect_uri", "redirect_uri com javascript: é recusado (400 invalid_redirect_uri)");
  const http = await registrarCliente({ client_name: "Teste", redirect_uris: ["http://exemplo.invalid/cb"] });
  conferir(http.status === 400, "redirect_uri http fora de loopback é recusado (400)");

  const ok = await registrarCliente({
    client_name: "Teste automatizado (testar-oauth-mcp)",
    redirect_uris: [REDIRECT_TESTE],
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  });
  exigir(ok.status === 201 && /^acmcli_[A-Za-z0-9_-]{22}$/.test(ok.json?.client_id ?? ""), "cliente público registrado (201, client_id acmcli_...)");
  conferir(ok.json.client_secret === undefined, "cliente público não recebe client_secret");
  conferir(ok.json.token_endpoint_auth_method === "none", "token_endpoint_auth_method efetivo é none");
  cliente = { clientId: ok.json.client_id, segredo: null };
}

// 3) PKCE
titulo("3. PKCE S256");
{
  const vetor = createHash("sha256").update("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk").digest("base64url");
  conferir(vetor === "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", "geração do challenge confere com o vetor do RFC 7636 (apêndice B)");
}

// 4) Página de autorização
titulo("4. Página de autorização");
{
  const pkce = novoPkce();
  const state = randomBytes(12).toString("base64url");
  const pagina = await abrirPagina(paramsAutorizacao(cliente, pkce, state));
  exigir(pagina.status === 200, "GET /oauth/authorize abre (HTTP 200)");
  const csrf = extrairCamposOcultos(pagina.texto).csrf;
  conferir(Boolean(csrf), "página traz o campo csrf");
  conferir(/Somente leitura/i.test(pagina.texto) && /name="token"/.test(pagina.texto), "página mostra o texto de somente leitura e o campo do token");
  conferir((pagina.h.get("x-frame-options") ?? "").toUpperCase() === "DENY", "X-Frame-Options: DENY");
  conferir(/frame-ancestors\s+'none'/.test(pagina.h.get("content-security-policy") ?? ""), "Content-Security-Policy com frame-ancestors 'none'");
  conferir((pagina.h.get("referrer-policy") ?? "").toLowerCase() === "no-referrer", "Referrer-Policy: no-referrer");
  conferir(/no-store/.test(pagina.h.get("cache-control") ?? ""), "Cache-Control: no-store");
  conferir(pagina.h.get("access-control-allow-origin") === null, "página de autorização não tem CORS");

  const outroRedirect = await abrirPagina(paramsAutorizacao(cliente, pkce, state, { redirect_uri: "https://exemplo.invalid/cb" }));
  conferir(outroRedirect.status === 200 && !outroRedirect.h.get("location") && /data-erro-autorizacao/.test(outroRedirect.texto), "redirect_uri não registrado mostra a página de erro, sem redirecionar");
  const clienteDesconhecido = await abrirPagina(paramsAutorizacao({ clientId: "acmcli_AAAAAAAAAAAAAAAAAAAAAA" }, pkce, state));
  conferir(clienteDesconhecido.status === 200 && !clienteDesconhecido.h.get("location") && /data-erro-autorizacao/.test(clienteDesconhecido.texto), "client_id desconhecido mostra a página de erro, sem redirecionar");

  const semDesafio = await abrirPagina(paramsAutorizacao(cliente, pkce, state, { code_challenge: null }));
  const locSem = locationDe(semDesafio);
  conferir(ehRedirect(semDesafio.status) && locSem?.searchParams.get("error") === "invalid_request", "pedido sem code_challenge volta ao cliente com error=invalid_request");
  conferir(locSem?.searchParams.get("iss") === emissor && locSem?.searchParams.get("state") === state, "o erro devolve state e iss");
  const plain = await abrirPagina(paramsAutorizacao(cliente, pkce, state, { code_challenge_method: "plain" }));
  conferir(ehRedirect(plain.status) && locationDe(plain)?.searchParams.get("error") === "invalid_request", "code_challenge_method=plain é recusado");
}

// 5) Consentimento
titulo("5. Consentimento (POST /oauth/authorize/decidir)");
let sessao;
{
  const pkce = novoPkce();
  const state = randomBytes(12).toString("base64url");
  const pagina = await abrirPagina(paramsAutorizacao(cliente, pkce, state));
  exigir(pagina.status === 200, "página aberta para o teste de consentimento");
  const campos = extrairCamposOcultos(pagina.texto);

  const semCsrf = await enviarDecisao({ ...campos, csrf: "invalido" });
  conferir(ehRedirect(semCsrf.status) && locationDe(semCsrf)?.searchParams.get("erro") === "sessao", "csrf inválido volta à página com erro=sessao");

  const tokenFalso = `acm_${randomBytes(32).toString("base64url")}`;
  registrarSegredo(tokenFalso);
  const invalido = await enviarDecisao(campos, { token: tokenFalso });
  conferir(ehRedirect(invalido.status) && locationDe(invalido)?.searchParams.get("erro") === "token", "token do clube inexistente volta com erro=token (mensagem genérica)");
  conferir(!seguroNaUrl(invalido), "o token colado não aparece na URL de retorno");

  const cruzada = await enviarDecisao(campos, { cabecalhos: { Origin: "https://exemplo.invalid", "Sec-Fetch-Site": "cross-site" } });
  conferir(cruzada.status === 403, "envio com Sec-Fetch-Site: cross-site é recusado (403)");

  const cancelar = await enviarDecisao(campos, { acao: "cancelar" });
  const locCancelar = locationDe(cancelar);
  conferir(
    cancelar.status === 303 && locCancelar?.searchParams.get("error") === "access_denied" && locCancelar?.searchParams.get("state") === state && locCancelar?.searchParams.get("iss") === emissor,
    "Cancelar volta com error=access_denied, state e iss",
  );

  // Pedido com barra final no resource: tem de renderizar e ser aceito (sem erro=sessao).
  const barra = await obterCode(cliente, "resource com barra final", { resource: `${urlMcp}/` });
  conferir(Boolean(barra.code), "resource com barra final é aceito sem erro=sessao");

  sessao = await obterCode(cliente, "fluxo principal");
}

// 6) Troca do code
titulo("6. Troca do code (POST /oauth/token)");
let tokens;
{
  const errado = await trocarCode(cliente, sessao, { verifier: registrarSegredo(randomBytes(32).toString("base64url")) });
  conferir(errado.status === 400 && codigoErro(errado) === "invalid_grant", "verifier errado é recusado (invalid_grant)");
  const outroRedirect = await trocarCode(cliente, sessao, { redirectUri: "http://127.0.0.1:8976/outro" });
  conferir(outroRedirect.status === 400 && codigoErro(outroRedirect) === "invalid_grant", "redirect_uri diferente é recusado (invalid_grant)");

  const certo = await trocarCode(cliente, sessao);
  exigir(certo.status === 200, "troca com o verifier certo responde 200 (o code continuava utilizável após as falhas)");
  tokens = lerTokens(certo);
  conferir(/^acmo_[A-Za-z0-9_-]{43}$/.test(tokens.access ?? ""), "access_token tem o formato acmo_...");
  conferir(/^acmr_[A-Za-z0-9_-]{43}$/.test(tokens.refresh ?? ""), "refresh_token tem o formato acmr_...");
  conferir(String(certo.json.token_type).toLowerCase() === "bearer", "token_type é Bearer");
  conferir(Number.isInteger(certo.json.expires_in) && certo.json.expires_in > 0 && certo.json.expires_in <= 3600, "expires_in é positivo e no máximo 3600");
  conferir(String(certo.json.scope ?? "").split(" ").includes("mcp:read"), "scope inclui mcp:read");
  conferir(/no-store/.test(certo.h.get("cache-control") ?? "") && (certo.h.get("pragma") ?? "").toLowerCase() === "no-cache", "Cache-Control: no-store e Pragma: no-cache");
  conferir(certo.h.get("access-control-allow-origin") === "*" && certo.h.get("access-control-allow-credentials") === null, "token endpoint tem CORS aberto, sem credenciais");
}

// 7) Chamadas ao MCP com o access token
titulo("7. /api/mcp com o access token");
{
  const init = await chamarMcp(tokens.access, "initialize", {
    protocolVersion: VERSAO_PROTOCOLO,
    capabilities: {},
    clientInfo: { name: "testar-oauth-mcp", version: "1.0.0" },
  });
  conferir(init.status === 200 && Boolean(init.json?.result?.serverInfo), "initialize com o access token (200)");
  const lista = await chamarMcp(tokens.access, "tools/list", {});
  const nomes = (lista.json?.result?.tools ?? []).map((f) => f.name);
  conferir(lista.status === 200 && nomes.includes("descrever_dados"), `tools/list lista as ferramentas (${nomes.length}), inclusive descrever_dados`);
  const dados = await chamarMcp(tokens.access, "tools/call", { name: "descrever_dados", arguments: {} });
  let descricao = null;
  try {
    descricao = JSON.parse(dados.json?.result?.content?.find((c) => c.type === "text")?.text ?? "");
  } catch {
    descricao = null;
  }
  conferir(dados.status === 200 && !dados.json?.result?.isError && Boolean(descricao?.clube), "tools/call descrever_dados devolve os dados do clube");
  if (descricao?.clube?.nome) info(`Clube conectado: ${descricao.clube.nome}`);

  conferir((await statusMcp(adulterar(tokens.access))) === 401, "access token adulterado dá 401");
  conferir((await statusMcp(tokenClube)) === 200, "o token do clube (Bearer direto) continua dando 200");

  const clubeComoCode = await requisitar("/oauth/token", {
    metodo: "POST",
    cabecalhos: { "Content-Type": "application/x-www-form-urlencoded" },
    corpo: formulario({ grant_type: "authorization_code", client_id: cliente.clientId, code: tokenClube, redirect_uri: REDIRECT_TESTE, code_verifier: novoPkce().verifier }),
  });
  conferir(clubeComoCode.status === 400 && codigoErro(clubeComoCode) === "invalid_grant", "token do clube como code em /oauth/token é recusado");
  const clubeComoRefresh = await renovar(cliente, tokenClube);
  conferir(clubeComoRefresh.status === 400 && codigoErro(clubeComoRefresh) === "invalid_grant", "token do clube como refresh_token em /oauth/token é recusado");
  const refreshComoBearer = await statusMcp(tokens.refresh);
  conferir(refreshComoBearer === 401, "refresh token usado como Bearer em /api/mcp dá 401");
}

// 8) Rotação do refresh
titulo("8. Rotação do refresh token");
{
  const antigo = tokens;
  const r = await renovar(cliente, antigo.refresh);
  exigir(r.status === 200, "refresh responde 200");
  const novo = lerTokens(r);
  conferir(Boolean(novo.access) && novo.access !== antigo.access && Boolean(novo.refresh) && novo.refresh !== antigo.refresh, "o refresh emite um par novo e diferente");
  conferir((await statusMcp(novo.access)) === 200, "o access token novo funciona");
  conferir((await statusMcp(antigo.access)) === 401, "o access token antigo deixou de valer (401)");

  const reuso = await renovar(cliente, antigo.refresh);
  conferir(reuso.status === 400 && codigoErro(reuso) === "invalid_grant", "reapresentar o refresh antigo dá invalid_grant");
  conferir((await statusMcp(novo.access)) === 401, "após o reuso, o access novo também falha (família derrubada)");
  const novoRefresh = await renovar(cliente, novo.refresh);
  conferir(novoRefresh.status === 400 && codigoErro(novoRefresh) === "invalid_grant", "após o reuso, o refresh novo também dá invalid_grant");
}

// 9) Reuso de code
titulo("9. Reuso de code");
{
  const s = await obterCode(cliente, "fluxo do reuso de code");
  const primeira = await trocarCode(cliente, s);
  exigir(primeira.status === 200, "primeira troca do code responde 200");
  const t = lerTokens(primeira);
  conferir((await statusMcp(t.access)) === 200, "o access da primeira troca funciona");
  const segunda = await trocarCode(cliente, s);
  conferir(segunda.status === 400 && codigoErro(segunda) === "invalid_grant", "segunda troca do mesmo code dá invalid_grant");
  conferir((await statusMcp(t.access)) === 401, "o access emitido pela primeira troca passou a dar 401");
}

// 10) Revogação (interativa)
if (args["testar-revogacao"]) {
  titulo("10. Revogação do token do clube / desconexão (interativo)");
  const s = await obterCode(cliente, "fluxo da revogação");
  const resp = await trocarCode(cliente, s);
  exigir(resp.status === 200, "conexão de teste criada");
  const t = lerTokens(resp);
  conferir((await statusMcp(t.access)) === 200, "o access funciona antes da revogação");

  console.log("\n  No painel do clube, em Acesso por IA (MCP), clique em Desconectar aplicativos");
  console.log("  (ou gere um novo token / revogue o atual) e depois pressione Enter aqui.");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question("  Pressione Enter para continuar... ");
  rl.close();

  conferir((await statusMcp(t.access)) === 401, "o access da conexão deu 401 depois da revogação");
  const r = await renovar(cliente, t.refresh);
  conferir(r.status === 400 && codigoErro(r) === "invalid_grant", "o refresh da conexão dá invalid_grant depois da revogação");
  const bearer = await statusMcp(tokenClube);
  if (bearer === 200) info("O token do clube continua valendo (esperado se você só clicou em Desconectar aplicativos).");
  else info("O token do clube não vale mais (esperado se você gerou um novo token ou revogou o atual).");
}

// 11) Cliente confidencial
if (args["cliente-confidencial"]) {
  titulo("11. Cliente confidencial (client_secret_basic)");
  const ok = await registrarCliente({
    client_name: "Teste confidencial (testar-oauth-mcp)",
    redirect_uris: [REDIRECT_TESTE],
    token_endpoint_auth_method: "client_secret_basic",
  });
  exigir(ok.status === 201 && /^acms_[A-Za-z0-9_-]{43}$/.test(ok.json?.client_secret ?? ""), "cliente confidencial registrado (201, com client_secret acms_...)");
  const confidencial = { clientId: ok.json.client_id, segredo: ok.json.client_secret };

  const s = await obterCode(confidencial, "fluxo do cliente confidencial");
  const semSegredo = await trocarCode({ clientId: confidencial.clientId, segredo: null }, s);
  conferir(semSegredo.status === 401 && codigoErro(semSegredo) === "invalid_client", "troca sem segredo é recusada (401 invalid_client)");
  const segredoErrado = await trocarCode({ clientId: confidencial.clientId, segredo: `acms_${randomBytes(32).toString("base64url")}` }, s);
  conferir(segredoErrado.status === 401 && codigoErro(segredoErrado) === "invalid_client", "troca com segredo errado é recusada (401 invalid_client)");
  const certo = await trocarCode(confidencial, s);
  conferir(certo.status === 200, "troca com Basic e o segredo certo responde 200");
  if (certo.status === 200) {
    const t = lerTokens(certo);
    conferir((await statusMcp(t.access)) === 200, "o access do cliente confidencial funciona no /api/mcp");
  }
  const publicoComSegredo = await requisitar("/oauth/token", {
    metodo: "POST",
    cabecalhos: { "Content-Type": "application/x-www-form-urlencoded", Authorization: basic(cliente.clientId, "acms_qualquercoisa") },
    corpo: formulario({ grant_type: "refresh_token", refresh_token: `acmr_${randomBytes(32).toString("base64url")}` }),
  });
  conferir(publicoComSegredo.status === 401 && codigoErro(publicoComSegredo) === "invalid_client", "cliente público apresentando segredo é recusado (401 invalid_client)");
}

// ---------------------------------------------------------------------------

/** O token colado nunca deve aparecer na URL de retorno. */
function seguroNaUrl(resposta) {
  const loc = resposta.h.get("location") ?? "";
  return loc.includes(tokenClube);
}

/** Fluxo da conexão do painel: sem token, com ID e chave (client_secret_post). */
async function fluxoClienteClube() {
  const conexao = { clientId: idClube, segredo: chaveClube, post: true };

  titulo("C1. Página de autorização sem token");
  {
    const pkce = novoPkce();
    const state = randomBytes(12).toString("base64url");
    const pagina = await abrirPagina(paramsAutorizacao(conexao, pkce, state));
    exigir(pagina.status === 200 && !/data-erro-autorizacao/.test(pagina.texto), "GET /oauth/authorize abre a página de consentimento (HTTP 200, sem erro). Se der erro, a conexão foi removida, o clube mudou ou a 0008 não foi aplicada");
    const campos = extrairCamposOcultos(pagina.texto);
    conferir(Boolean(campos.csrf), "página traz o campo csrf");
    conferir(!/name="token"/.test(pagina.texto), "página NÃO pede o token do clube");
    conferir(/Somente leitura/i.test(pagina.texto) && /Permitir/.test(pagina.texto), "página mostra o texto de somente leitura e o botão Permitir");
    conferir((pagina.h.get("x-frame-options") ?? "").toUpperCase() === "DENY", "X-Frame-Options: DENY");
    conferir(/frame-ancestors\s+'none'/.test(pagina.h.get("content-security-policy") ?? ""), "Content-Security-Policy com frame-ancestors 'none'");
    conferir((pagina.h.get("referrer-policy") ?? "").toLowerCase() === "no-referrer", "Referrer-Policy: no-referrer");
    conferir(/no-store/.test(pagina.h.get("cache-control") ?? ""), "Cache-Control: no-store");

    const outroRedirect = await abrirPagina(paramsAutorizacao(conexao, pkce, state, { redirect_uri: "https://exemplo.invalid/cb" }));
    conferir(outroRedirect.status === 200 && !outroRedirect.h.get("location") && /data-erro-autorizacao/.test(outroRedirect.texto), "redirect_uri diferente do cadastrado mostra a página de erro, sem redirecionar");
    const semDesafio = await abrirPagina(paramsAutorizacao(conexao, pkce, state, { code_challenge: null }));
    conferir(ehRedirect(semDesafio.status) && locationDe(semDesafio)?.searchParams.get("error") === "invalid_request", "pedido sem code_challenge volta ao cliente com error=invalid_request");
  }

  titulo("C2. Consentimento sem token");
  let sessao;
  {
    const pkce = novoPkce();
    const state = randomBytes(12).toString("base64url");
    const pagina = await abrirPagina(paramsAutorizacao(conexao, pkce, state));
    exigir(pagina.status === 200, "página aberta para o teste de consentimento");
    const campos = extrairCamposOcultos(pagina.texto);

    const semCsrf = await enviarDecisao({ ...campos, csrf: "invalido" });
    conferir(ehRedirect(semCsrf.status) && locationDe(semCsrf)?.searchParams.get("erro") === "sessao", "csrf inválido volta à página com erro=sessao");
    const cruzada = await enviarDecisao(campos, { cabecalhos: { Origin: "https://exemplo.invalid", "Sec-Fetch-Site": "cross-site" } });
    conferir(cruzada.status === 403, "envio com Sec-Fetch-Site: cross-site é recusado (403)");
    const cancelar = await enviarDecisao(campos, { acao: "cancelar" });
    const locCancelar = locationDe(cancelar);
    conferir(
      cancelar.status === 303 && locCancelar?.searchParams.get("error") === "access_denied" && locCancelar?.searchParams.get("state") === state && locCancelar?.searchParams.get("iss") === emissor,
      "Cancelar volta com error=access_denied, state e iss",
    );

    sessao = await obterCode(conexao, "conexão do painel (sem token)");
  }

  titulo("C3. Troca do code com a chave do cliente");
  let tokens;
  {
    const semChave = await trocarCode({ clientId: idClube, segredo: null }, sessao);
    conferir(semChave.status === 401 && codigoErro(semChave) === "invalid_client", "troca sem a chave é recusada (401 invalid_client)");
    const chaveErrada = await trocarCode({ clientId: idClube, segredo: `acms_${randomBytes(32).toString("base64url")}`, post: true }, sessao);
    conferir(chaveErrada.status === 401 && codigoErro(chaveErrada) === "invalid_client", "troca com a chave errada é recusada (401 invalid_client)");
    const errado = await trocarCode(conexao, sessao, { verifier: registrarSegredo(randomBytes(32).toString("base64url")) });
    conferir(errado.status === 400 && codigoErro(errado) === "invalid_grant", "verifier errado é recusado (invalid_grant)");

    const certo = await trocarCode(conexao, sessao);
    exigir(certo.status === 200, "troca com a chave e o verifier certos responde 200 (o code continuava utilizável após as falhas)");
    tokens = lerTokens(certo);
    conferir(/^acmo_[A-Za-z0-9_-]{43}$/.test(tokens.access ?? ""), "access_token tem o formato acmo_...");
    conferir(/^acmr_[A-Za-z0-9_-]{43}$/.test(tokens.refresh ?? ""), "refresh_token tem o formato acmr_...");
    conferir(/no-store/.test(certo.h.get("cache-control") ?? ""), "Cache-Control: no-store");
  }

  titulo("C4. /api/mcp com o access token (sem token do clube)");
  {
    const init = await chamarMcp(tokens.access, "initialize", {
      protocolVersion: VERSAO_PROTOCOLO,
      capabilities: {},
      clientInfo: { name: "testar-oauth-mcp", version: "1.0.0" },
    });
    conferir(init.status === 200 && Boolean(init.json?.result?.serverInfo), "initialize com o access token (200)");
    const dados = await chamarMcp(tokens.access, "tools/call", { name: "descrever_dados", arguments: {} });
    let descricao = null;
    try {
      descricao = JSON.parse(dados.json?.result?.content?.find((c) => c.type === "text")?.text ?? "");
    } catch {
      descricao = null;
    }
    conferir(dados.status === 200 && !dados.json?.result?.isError && Boolean(descricao?.clube), "tools/call descrever_dados devolve os dados do clube");
    if (descricao?.clube?.nome) info(`Clube conectado: ${descricao.clube.nome}`);
    conferir((await statusMcp(adulterar(tokens.access))) === 401, "access token adulterado dá 401");
    conferir((await statusMcp(tokens.refresh)) === 401, "refresh token usado como Bearer em /api/mcp dá 401");
  }

  titulo("C5. Rotação do refresh token");
  {
    const antigo = tokens;
    const r = await renovar(conexao, antigo.refresh);
    exigir(r.status === 200, "refresh com a chave certa responde 200");
    const novo = lerTokens(r);
    conferir(Boolean(novo.access) && novo.access !== antigo.access && Boolean(novo.refresh) && novo.refresh !== antigo.refresh, "o refresh emite um par novo e diferente");
    conferir((await statusMcp(novo.access)) === 200, "o access token novo funciona");
    conferir((await statusMcp(antigo.access)) === 401, "o access token antigo deixou de valer (401)");
    const semChave = await renovar({ clientId: idClube, segredo: null }, novo.refresh);
    conferir(semChave.status === 401 && codigoErro(semChave) === "invalid_client", "refresh sem a chave é recusado (401 invalid_client)");
    const reuso = await renovar(conexao, antigo.refresh);
    conferir(reuso.status === 400 && codigoErro(reuso) === "invalid_grant", "reapresentar o refresh antigo dá invalid_grant");
    conferir((await statusMcp(novo.access)) === 401, "após o reuso, o access novo também falha (família derrubada)");
  }

  titulo("C6. Reuso de code");
  {
    const s = await obterCode(conexao, "fluxo do reuso de code");
    const primeira = await trocarCode(conexao, s);
    exigir(primeira.status === 200, "primeira troca do code responde 200");
    const t = lerTokens(primeira);
    conferir((await statusMcp(t.access)) === 200, "o access da primeira troca funciona");
    const segunda = await trocarCode(conexao, s);
    conferir(segunda.status === 400 && codigoErro(segunda) === "invalid_grant", "segunda troca do mesmo code dá invalid_grant");
    conferir((await statusMcp(t.access)) === 401, "o access emitido pela primeira troca passou a dar 401");
  }
}

/** Resumo final: sai com 1 se alguma verificação falhou. */
function encerrar(mensagemOk, aviso) {
  console.log("");
  if (falhas > 0) {
    console.log(`FALHOU: ${falhas} verificação(ões) com problema. Revise as linhas FALHOU acima.`);
    process.exit(1);
  }
  console.log(mensagemOk);
  console.log(aviso);
  process.exit(0);
}

encerrar(
  "OK: fluxo OAuth completo verificado.",
  "Os clientes e as conexões de teste ficam no clube: clique em Desconectar aplicativos no painel para limpá-las.",
);
