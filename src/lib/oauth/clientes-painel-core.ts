import { hostDoRedirect, validarRedirectUri } from "@/lib/oauth/redirect-uri";
import { sanitizarNome, type ClienteNormalizado } from "@/lib/oauth/registro-cliente";

/**
 * Clientes OAuth do clube, criados no painel (parte pura: sem banco). O
 * segredo em claro nunca passa por aqui: a listagem usa uma lista branca de
 * colunas.
 */
export const LIMITE_CLIENTES_POR_CLUBE = 5;
export const NOME_PADRAO_PAINEL = "Aplicativo";

const NOME_MAXIMO = 100;
const REDIRECT_MAXIMO = 512;
const PREFIXO_TAMANHO = 13;

export type PedidoClienteClube =
  | { ok: true; cliente: ClienteNormalizado }
  | { ok: false; erro: string };

/**
 * Valida o pedido de criacao. Fluxo manual: so `https:` (o validador do DCR
 * aceita `http://localhost`, aqui nao) e um unico redirect URI. O endereco nao
 * e reescrito: o casamento no `/oauth/authorize` e por igualdade exata.
 */
export function validarPedidoClienteDoClube(
  redirectUri: unknown,
  nome: unknown,
): PedidoClienteClube {
  if (typeof redirectUri !== "string") {
    return {
      ok: false,
      erro: "Cole o endereço de retorno (redirect URI) mostrado pelo aplicativo.",
    };
  }
  // A colagem costuma trazer espaco ou quebra de linha nas pontas.
  const uri = redirectUri.trim();
  if (uri.length === 0) {
    return {
      ok: false,
      erro: "Cole o endereço de retorno (redirect URI) mostrado pelo aplicativo.",
    };
  }
  const enderecoInvalido = {
    ok: false,
    erro: "Endereço de retorno inválido. Confira se copiou o endereço completo.",
  } as const;
  if (uri.length > REDIRECT_MAXIMO) return enderecoInvalido;
  const valido = validarRedirectUri(uri);
  if (!valido.ok) return enderecoInvalido;
  if (!valido.uri.startsWith("https://")) {
    return { ok: false, erro: "O endereço de retorno deve começar com https://." };
  }

  let clientName = NOME_PADRAO_PAINEL;
  if (nome !== undefined && nome !== null) {
    if (typeof nome !== "string") return { ok: false, erro: "Nome inválido." };
    const aparado = nome.trim();
    if (Array.from(aparado).length > NOME_MAXIMO) {
      return { ok: false, erro: "O nome deve ter no máximo 100 caracteres." };
    }
    clientName = sanitizarNome(aparado) || NOME_PADRAO_PAINEL;
  }

  return {
    ok: true,
    cliente: {
      clientName,
      redirectUris: [valido.uri],
      metodoAuth: "client_secret_post",
      grantTypes: ["authorization_code", "refresh_token"],
    },
  };
}

/** `acmcli_` + 6 caracteres: identifica o cliente na lista sem expor o ID inteiro. */
export function prefixoClientId(clientId: string): string {
  return clientId.slice(0, PREFIXO_TAMANHO);
}

/** Host do endereco de retorno (para exibicao); vazio se invalido. */
export function hostDoRetorno(uri: string): string {
  return hostDoRedirect(uri);
}

/** Colunas lidas da tabela para a lista (lista branca: nunca o hash do segredo). */
export type LinhaListagem = {
  client_id: string;
  client_name: string;
  redirect_uris: string[];
  criado_em: string;
  ultimo_uso_em: string | null;
};

export type ClienteOauthItem = {
  clientId: string;
  nome: string;
  prefixo: string;
  hostRetorno: string;
  criadoEm: string;
  ultimoUsoEm: string | null;
};

export type ClientesOauthPainel = {
  /** false quando a migration 0007 ainda nao foi aplicada (a secao some). */
  disponivel: boolean;
  itens: ClienteOauthItem[];
  limite: number;
  /**
   * true quando a migration 0008 esta aplicada: as conexoes do painel autorizam
   * sem token. false: o fluxo antigo (colar o token) continua valendo.
   */
  semToken: boolean;
};

export const CLIENTES_INDISPONIVEIS: ClientesOauthPainel = {
  disponivel: false,
  itens: [],
  limite: LIMITE_CLIENTES_POR_CLUBE,
  semToken: false,
};

/**
 * Monta a lista copiando SOMENTE as colunas da lista branca: qualquer campo
 * extra da linha (inclusive `client_secret_hash`) e descartado por construcao.
 */
export function montarClientesPainel(
  linhas: readonly LinhaListagem[],
  semToken = false,
): ClientesOauthPainel {
  const itens = linhas.map((l) => ({
    clientId: l.client_id,
    nome: l.client_name || NOME_PADRAO_PAINEL,
    prefixo: prefixoClientId(l.client_id),
    hostRetorno: hostDoRetorno(l.redirect_uris?.[0] ?? ""),
    criadoEm: l.criado_em,
    ultimoUsoEm: l.ultimo_uso_em ?? null,
  }));
  return { disponivel: true, itens, limite: LIMITE_CLIENTES_POR_CLUBE, semToken };
}
