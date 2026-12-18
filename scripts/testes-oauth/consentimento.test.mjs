import { test } from "node:test";
import assert from "node:assert/strict";
import { decidirConsentimento } from "@/lib/oauth/consentimento";
import { avaliarPedido } from "@/lib/oauth/autorizacao-core";
import { derivarChaveCsrf, gerarTokenFormulario, verificarTokenFormulario } from "@/lib/oauth/csrf";

// Valores fixos e ficticios: nao ha segredo real aqui.
const SITE = "https://site.example";
const CLIENT_ID = "acmcli_AAAAAAAAAAAAAAAAAAAAAA";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const CLIENTE = { clientId: CLIENT_ID, nome: "App", redirectUris: [REDIRECT] };
const TOKEN_CLUBE = "acm_" + "A".repeat(43); // formato valido, valor ficticio
const EQUIPE = "11111111-1111-4111-8111-111111111111";
const HASH = "a".repeat(64);
const CHAVE = derivarChaveCsrf("segredo-ficticio-de-teste");
const AGORA = Date.now();

const csrfDe = (pedido) => gerarTokenFormulario(CHAVE, pedido, AGORA);

/** Dependencias falsas; `chamadas` registra o que foi usado. */
function montarDeps(sobrescritas = {}) {
  const chamadas = { limitar: 0, resolverToken: 0, criarCodigo: 0 };
  const deps = {
    avaliar: async (params) => avaliarPedido(params, CLIENTE, SITE),
    verificarCsrf: (pedido, token) => verificarTokenFormulario(CHAVE, token, pedido, Date.now()),
    limitar: async () => {
      chamadas.limitar += 1;
      return { permitido: true };
    },
    resolverToken: async (token) => {
      chamadas.resolverToken += 1;
      return token === TOKEN_CLUBE ? { equipeId: EQUIPE, tokenHash: HASH } : null;
    },
    criarCodigo: async () => {
      chamadas.criarCodigo += 1;
      return { code: "acmk_" + "B".repeat(43) };
    },
    ...sobrescritas,
  };
  return { deps, chamadas };
}

/** Campos do formulario como a pagina os renderiza (pedido normalizado). */
function formulario(extra = {}) {
  const pedido = {
    clientId: CLIENT_ID,
    redirectUri: REDIRECT,
    codeChallenge: CHALLENGE,
    state: "xyz",
    escopo: "mcp:read",
    recurso: null,
  };
  const campos = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    code_challenge: CHALLENGE,
    state: "xyz",
    scope: "mcp:read",
    resource: "",
    csrf: csrfDe(pedido),
    acao: "permitir",
    token: TOKEN_CLUBE,
  });
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined) campos.delete(k);
    else campos.set(k, v);
  }
  return campos;
}

test("envio valido: code, state e iss voltam no redirect (sem constantes no formulario)", async () => {
  const { deps, chamadas } = montarDeps();
  const r = await decidirConsentimento(formulario(), SITE, deps);
  assert.equal(r.tipo, "redirecionar");
  const url = new URL(r.url);
  assert.equal(url.origin + url.pathname, REDIRECT);
  assert.equal(url.searchParams.get("code"), "acmk_" + "B".repeat(43));
  assert.equal(url.searchParams.get("state"), "xyz");
  assert.equal(url.searchParams.get("iss"), SITE);
  assert.equal(chamadas.criarCodigo, 1);
});

test("o token do clube colado nunca aparece na URL de resposta", async () => {
  const { deps } = montarDeps();
  for (const campos of [
    formulario(),
    formulario({ csrf: "invalido" }),
    formulario({ acao: "cancelar" }),
    formulario({ token: TOKEN_CLUBE.slice(0, -1) + "Z" }),
  ]) {
    const r = await decidirConsentimento(campos, SITE, deps);
    assert.equal(r.tipo, "redirecionar");
    assert.equal(r.url.includes(TOKEN_CLUBE), false);
    assert.equal(r.url.includes("token="), false);
  }
});

test("resource com barra final e scope fora de ordem renderizam e enviam sem erro de sessao", async () => {
  // A pagina grava os valores normalizados; o POST os reavalia e recalcula o HMAC.
  const bruto = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    response_type: "code",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    scope: "offline_access mcp:read",
    resource: `${SITE}/api/mcp/`,
  });
  const pagina = avaliarPedido(Object.fromEntries(bruto), CLIENTE, SITE);
  assert.equal(pagina.tipo, "ok");
  const p = pagina.pedido;
  const campos = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    code_challenge: p.codeChallenge,
    state: p.state ?? "",
    scope: p.escopo,
    resource: p.recurso ?? "",
    csrf: csrfDe(p),
    acao: "permitir",
    token: TOKEN_CLUBE,
  });
  const { deps } = montarDeps();
  const r = await decidirConsentimento(campos, SITE, deps);
  assert.equal(r.tipo, "redirecionar");
  assert.ok(new URL(r.url).searchParams.get("code"));
});

test("sem a injecao de response_type/code_challenge_method o pedido seria recusado", () => {
  const semConstantes = {
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    code_challenge: CHALLENGE,
    scope: "mcp:read",
  };
  const r = avaliarPedido(semConstantes, CLIENTE, SITE);
  assert.equal(r.tipo, "erro_redirect");
  assert.equal(r.error, "unsupported_response_type");
});

test("CSRF ausente, adulterado ou de outro pedido volta com erro=sessao e nada e consultado", async () => {
  for (const campos of [
    formulario({ csrf: undefined }),
    formulario({ csrf: "1.2.3" }),
    formulario({ code_challenge: "A".repeat(43) }), // pedido diferente do assinado
  ]) {
    const { deps, chamadas } = montarDeps();
    const r = await decidirConsentimento(campos, SITE, deps);
    assert.equal(r.tipo, "redirecionar");
    assert.ok(r.url.startsWith("/oauth/authorize?"));
    assert.equal(new URL(r.url, SITE).searchParams.get("erro"), "sessao");
    assert.equal(chamadas.limitar + chamadas.resolverToken + chamadas.criarCodigo, 0);
  }
});

test("Cancelar redireciona com access_denied, state e iss, sem consultar token nem limite", async () => {
  const { deps, chamadas } = montarDeps();
  const r = await decidirConsentimento(formulario({ acao: "cancelar", token: "" }), SITE, deps);
  assert.equal(r.tipo, "redirecionar");
  const url = new URL(r.url);
  assert.equal(url.searchParams.get("error"), "access_denied");
  assert.equal(url.searchParams.get("state"), "xyz");
  assert.equal(url.searchParams.get("iss"), SITE);
  assert.equal(url.searchParams.get("code"), null);
  assert.equal(chamadas.limitar + chamadas.resolverToken + chamadas.criarCodigo, 0);
});

test("acao desconhecida ou ausente e solicitacao invalida", async () => {
  const { deps } = montarDeps();
  assert.deepEqual(await decidirConsentimento(formulario({ acao: "x" }), SITE, deps), { tipo: "invalida" });
  assert.deepEqual(await decidirConsentimento(formulario({ acao: undefined }), SITE, deps), { tipo: "invalida" });
});

test("client_id ou redirect_uri invalidos: pagina minima, sem redirect", async () => {
  const { deps } = montarDeps();
  assert.deepEqual(
    await decidirConsentimento(formulario({ redirect_uri: "https://evil.example/cb" }), SITE, deps),
    { tipo: "invalida" },
  );
  assert.deepEqual(
    await decidirConsentimento(formulario({ client_id: "acmcli_BBBBBBBBBBBBBBBBBBBBBB" }), SITE, {
      ...deps,
      avaliar: async (params) => avaliarPedido(params, null, SITE),
    }),
    { tipo: "invalida" },
  );
});

test("erro de parametro (resource de outro site) volta ao cliente com invalid_target e iss", async () => {
  const { deps } = montarDeps();
  const r = await decidirConsentimento(formulario({ resource: "https://outro.example/api/mcp" }), SITE, deps);
  assert.equal(r.tipo, "redirecionar");
  const url = new URL(r.url);
  assert.equal(url.origin + url.pathname, REDIRECT);
  assert.equal(url.searchParams.get("error"), "invalid_target");
  assert.equal(url.searchParams.get("iss"), SITE);
});

test("limite de tentativas excedido volta com erro=limite sem consultar o token", async () => {
  const { deps, chamadas } = montarDeps({ limitar: async () => ({ permitido: false }) });
  const r = await decidirConsentimento(formulario(), SITE, deps);
  assert.equal(new URL(r.url, SITE).searchParams.get("erro"), "limite");
  assert.equal(chamadas.resolverToken, 0);
});

test("token malformado e token desconhecido/revogado dao a MESMA resposta (erro=token)", async () => {
  const { deps, chamadas } = montarDeps();
  const malformado = await decidirConsentimento(formulario({ token: "abc" }), SITE, deps);
  assert.equal(chamadas.resolverToken, 0);
  const vazio = await decidirConsentimento(formulario({ token: "   " }), SITE, deps);
  const revogado = await decidirConsentimento(formulario({ token: "acm_" + "C".repeat(43) }), SITE, deps);
  assert.equal(chamadas.resolverToken, 1);
  assert.equal(new URL(malformado.url, SITE).searchParams.get("erro"), "token");
  assert.deepEqual(malformado, vazio);
  assert.deepEqual(malformado, revogado);
  assert.equal(chamadas.criarCodigo, 0);
});

test("espacos ao redor do token colado sao aceitos", async () => {
  const { deps, chamadas } = montarDeps();
  const r = await decidirConsentimento(formulario({ token: `  ${TOKEN_CLUBE}\n` }), SITE, deps);
  assert.ok(new URL(r.url).searchParams.get("code"));
  assert.equal(chamadas.criarCodigo, 1);
});

test("falha de infraestrutura (limitador, banco ou gravacao do code) volta com erro=indisponivel", async () => {
  for (const falha of [
    { limitar: async () => { throw new Error("x"); } },
    { resolverToken: async () => { throw new Error("x"); } },
    { criarCodigo: async () => { throw new Error("x"); } },
  ]) {
    const { deps } = montarDeps(falha);
    const r = await decidirConsentimento(formulario(), SITE, deps);
    assert.equal(new URL(r.url, SITE).searchParams.get("erro"), "indisponivel");
  }
});

test("o code e criado com os dados do pedido normalizado e da geracao do token", async () => {
  let recebido = null;
  const { deps } = montarDeps({
    criarCodigo: async (a) => {
      recebido = a;
      return { code: "acmk_" + "D".repeat(43) };
    },
  });
  await decidirConsentimento(formulario(), SITE, deps);
  assert.equal(recebido.equipeId, EQUIPE);
  assert.equal(recebido.tokenHash, HASH);
  assert.equal(recebido.pedido.clientId, CLIENT_ID);
  assert.equal(recebido.pedido.redirectUri, REDIRECT);
  assert.equal(recebido.pedido.codeChallenge, CHALLENGE);
  assert.equal(recebido.pedido.escopo, "mcp:read");
});

test("campos desconhecidos no formulario sao ignorados", async () => {
  const { deps } = montarDeps();
  const r = await decidirConsentimento(
    formulario({ response_type: "token", code_challenge_method: "plain", extra: "1" }),
    SITE,
    deps,
  );
  // response_type e code_challenge_method sao constantes do servidor, nao do formulario.
  assert.ok(new URL(r.url).searchParams.get("code"));
});
