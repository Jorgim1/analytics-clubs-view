import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLIENTES_INDISPONIVEIS,
  LIMITE_CLIENTES_POR_CLUBE,
  NOME_PADRAO_PAINEL,
  hostDoRetorno,
  montarClientesPainel,
  prefixoClientId,
  validarPedidoClienteDoClube,
} from "@/lib/oauth/clientes-painel-core";

const GEMINI =
  "https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-a48929f89b89f2984bfc4cc5";
const CLIENT_ID = "acmcli_AAAAAAAAAAAAAAAAAAAAAA";
const HASH = "f".repeat(64);

test("o endereco real do Gemini passa e sai identico, com metodo client_secret_post e um unico redirect", () => {
  const r = validarPedidoClienteDoClube(GEMINI, undefined);
  assert.equal(r.ok, true);
  assert.deepEqual(r.cliente.redirectUris, [GEMINI]);
  assert.equal(r.cliente.metodoAuth, "client_secret_post");
  assert.deepEqual(r.cliente.grantTypes, ["authorization_code", "refresh_token"]);
  assert.equal(r.cliente.clientName, NOME_PADRAO_PAINEL);
});

test("espaco e quebra de linha ao redor sao removidos; o endereco nao e reescrito", () => {
  const r = validarPedidoClienteDoClube(`  \n${GEMINI}\r\n `, "Gemini");
  assert.equal(r.ok, true);
  assert.deepEqual(r.cliente.redirectUris, [GEMINI]);
  assert.equal(r.cliente.clientName, "Gemini");
  const comBarra = validarPedidoClienteDoClube("https://app.example/cb/", null);
  assert.deepEqual(comBarra.cliente.redirectUris, ["https://app.example/cb/"]);
});

test("so https: http, loopback, esquemas perigosos, fragmento, IP, curinga e espaco interno sao recusados", () => {
  const recusados = [
    "http://app.example/cb",
    "http://localhost:3000/cb",
    "http://127.0.0.1/cb",
    "javascript:alert(1)",
    "data:text/html,x",
    "ftp://app.example/cb",
    "https://app.example/cb#frag",
    "https://127.0.0.1/cb",
    "https://[::1]/cb",
    "https://*.example/cb",
    "https://app.example/c b",
    "https://user:senha@app.example/cb",
    "https://app.example\\cb",
    "app.example/cb",
  ];
  for (const uri of recusados) {
    const r = validarPedidoClienteDoClube(uri, undefined);
    assert.equal(r.ok, false, uri);
    assert.equal(typeof r.erro, "string");
  }
});

test("http recebe a mensagem especifica de https; os demais, a de endereco invalido", () => {
  assert.equal(validarPedidoClienteDoClube("http://localhost/cb", undefined).erro, "O endereço de retorno deve começar com https://.");
  assert.equal(validarPedidoClienteDoClube("javascript:alert(1)", undefined).erro, "Endereço de retorno inválido. Confira se copiou o endereço completo.");
});

test("endereco vazio, ausente, nao textual ou maior que 512 caracteres e recusado", () => {
  for (const uri of ["", "   \n", undefined, null, 42, {}, ["https://a.example/cb"]]) {
    const r = validarPedidoClienteDoClube(uri, undefined);
    assert.equal(r.ok, false);
    assert.equal(r.erro, "Cole o endereço de retorno (redirect URI) mostrado pelo aplicativo.");
  }
  const longo = "https://app.example/" + "a".repeat(600);
  assert.equal(validarPedidoClienteDoClube(longo, undefined).ok, false);
  const noLimite = "https://app.example/" + "a".repeat(512 - "https://app.example/".length);
  assert.equal(noLimite.length, 512);
  assert.equal(validarPedidoClienteDoClube(noLimite, undefined).ok, true);
});

test("nome: omitido, vazio ou so espacos vira 'Aplicativo'", () => {
  for (const nome of [undefined, null, "", "   "]) {
    assert.equal(validarPedidoClienteDoClube(GEMINI, nome).cliente.clientName, NOME_PADRAO_PAINEL);
  }
});

test("nome: caracteres de controle e bidirecionais sao removidos e espacos colapsados", () => {
  const r = validarPedidoClienteDoClube(GEMINI, "  Meu\u202E  app\u0007\n\u2066x\u2069  ");
  assert.equal(r.ok, true);
  assert.equal(r.cliente.clientName, "Meu app x");
  // So caracteres invisiveis: usa o padrao.
  assert.equal(validarPedidoClienteDoClube(GEMINI, "\u202E\u200B").cliente.clientName, NOME_PADRAO_PAINEL);
});

test("nome: ate 100 caracteres passa; mais de 100 e recusado; nao textual e recusado", () => {
  assert.equal(validarPedidoClienteDoClube(GEMINI, "n".repeat(100)).ok, true);
  const longo = validarPedidoClienteDoClube(GEMINI, "n".repeat(101));
  assert.equal(longo.ok, false);
  assert.equal(longo.erro, "O nome deve ter no máximo 100 caracteres.");
  for (const nome of [42, {}, ["x"], true]) {
    const r = validarPedidoClienteDoClube(GEMINI, nome);
    assert.equal(r.ok, false);
    assert.equal(r.erro, "Nome inválido.");
  }
});

test("todo resultado ok tem metodo client_secret_post e exatamente um redirect", () => {
  for (const [uri, nome] of [[GEMINI, undefined], ["https://chatgpt.com/cb", "x"], ["https://a.example/b?c=1", ""]]) {
    const r = validarPedidoClienteDoClube(uri, nome);
    assert.equal(r.ok, true);
    assert.equal(r.cliente.metodoAuth, "client_secret_post");
    assert.equal(r.cliente.redirectUris.length, 1);
  }
});

test("limite por clube e 5", () => {
  assert.equal(LIMITE_CLIENTES_POR_CLUBE, 5);
  assert.equal(CLIENTES_INDISPONIVEIS.limite, 5);
  assert.equal(montarClientesPainel([]).limite, 5);
});

test("montarClientesPainel nunca expoe o hash do segredo nem o segredo, mesmo se a linha trouxer", () => {
  const linha = {
    client_id: CLIENT_ID,
    client_name: "Gemini",
    redirect_uris: [GEMINI],
    criado_em: "2026-05-01T10:00:00Z",
    ultimo_uso_em: null,
    // Campos que nunca devem passar (a consulta real nem os seleciona).
    client_secret_hash: HASH,
    client_secret: "acms_" + "S".repeat(43),
    metodo_auth: "client_secret_post",
  };
  const saida = montarClientesPainel([linha]);
  const json = JSON.stringify(saida);
  assert.equal(json.includes(HASH), false);
  assert.equal(json.includes("acms_"), false);
  assert.equal(json.includes("client_secret"), false);
  assert.deepEqual(Object.keys(saida.itens[0]).sort(), [
    "clientId", "criadoEm", "hostRetorno", "nome", "prefixo", "ultimoUsoEm",
  ]);
});

test("montarClientesPainel: prefixo de 13 caracteres, host, ordem e nome padrao", () => {
  const saida = montarClientesPainel([
    { client_id: CLIENT_ID, client_name: "B", redirect_uris: [GEMINI], criado_em: "2026-05-02T00:00:00Z", ultimo_uso_em: "2026-05-03T00:00:00Z" },
    { client_id: "acmcli_BBBBBBBBBBBBBBBBBBBBBB", client_name: "", redirect_uris: ["https://claude.ai/cb"], criado_em: "2026-05-01T00:00:00Z", ultimo_uso_em: null },
  ]);
  assert.equal(saida.disponivel, true);
  assert.deepEqual(saida.itens.map((i) => i.clientId), [CLIENT_ID, "acmcli_BBBBBBBBBBBBBBBBBBBBBB"]);
  assert.equal(saida.itens[0].prefixo, "acmcli_AAAAAA");
  assert.equal(saida.itens[0].prefixo.length, 13);
  assert.equal(saida.itens[0].hostRetorno, "oauth-redirect.googleusercontent.com");
  assert.equal(saida.itens[0].ultimoUsoEm, "2026-05-03T00:00:00Z");
  assert.equal(saida.itens[1].nome, NOME_PADRAO_PAINEL);
  assert.equal(saida.itens[1].ultimoUsoEm, null);
});

test("semToken: falso por padrao e no estado indisponivel; verdadeiro so quando informado", () => {
  assert.equal(CLIENTES_INDISPONIVEIS.semToken, false);
  assert.equal(montarClientesPainel([]).semToken, false);
  assert.equal(montarClientesPainel([], true).semToken, true);
  assert.equal(montarClientesPainel([], false).semToken, false);
});

test("a lista com semToken continua sem expor segredo, hash nem dono da emissao", () => {
  const linha = {
    client_id: CLIENT_ID,
    client_name: "Gemini",
    redirect_uris: [GEMINI],
    criado_em: "2026-05-01T10:00:00Z",
    ultimo_uso_em: null,
    dono_id_emissao: "11111111-1111-4111-8111-111111111111",
    client_secret_hash: HASH,
  };
  const saida = montarClientesPainel([linha], true);
  const json = JSON.stringify(saida);
  assert.equal(json.includes(HASH), false);
  assert.equal(json.includes("dono_id_emissao"), false);
  assert.equal(json.includes("11111111-1111"), false);
  assert.deepEqual(Object.keys(saida.itens[0]).sort(), [
    "clientId", "criadoEm", "hostRetorno", "nome", "prefixo", "ultimoUsoEm",
  ]);
});

test("prefixoClientId e hostDoRetorno; indisponivel nao tem itens", () => {
  assert.equal(prefixoClientId(CLIENT_ID), "acmcli_AAAAAA");
  assert.equal(hostDoRetorno(GEMINI), "oauth-redirect.googleusercontent.com");
  assert.equal(hostDoRetorno("nao e url"), "");
  assert.equal(CLIENTES_INDISPONIVEIS.disponivel, false);
  assert.deepEqual(CLIENTES_INDISPONIVEIS.itens, []);
});
