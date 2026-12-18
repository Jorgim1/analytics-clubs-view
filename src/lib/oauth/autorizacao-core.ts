import { CLIENT_ID_REGEX } from "@/lib/oauth/tokens";
import { resolverEscopo } from "@/lib/oauth/escopo";
import { recursoValido, urlsOauth } from "@/lib/oauth/issuer";
import { redirectUriRegistrada, validarRedirectUri } from "@/lib/oauth/redirect-uri";

/**
 * Validacao pura do pedido de autorizacao (RFC 6749 4.1.1 + PKCE + RFC 8707).
 * Nao acessa banco: o chamador le o cliente e passa aqui. A ordem das
 * verificacoes e o destino de cada falha seguem o design (6.3):
 *  - client_id / redirect_uri invalidos NUNCA redirecionam (pagina de erro);
 *  - os demais erros voltam ao cliente com `error`, `state` e `iss`.
 */

export type ClienteLido = {
  clientId: string;
  nome: string;
  redirectUris: string[];
};

export type PedidoAutorizacao = {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  /** Escopo canonico (`mcp:read` e, se pedido, `offline_access`). */
  escopo: string;
  /** URL canonica do /api/mcp, ou null se o cliente nao enviou `resource`. */
  recurso: string | null;
};

export type ResultadoPedido =
  | { tipo: "ok"; pedido: PedidoAutorizacao }
  | {
      tipo: "erro_pagina";
      motivo:
        | "client_desconhecido"
        | "redirect_invalido"
        | "parametro_repetido"
        | "ausente";
    }
  | {
      tipo: "erro_redirect";
      redirectUri: string;
      state: string | null;
      error:
        | "invalid_request"
        | "unsupported_response_type"
        | "invalid_scope"
        | "invalid_target";
    };

type Params = Record<string, string | string[] | undefined>;

const CODE_CHALLENGE_REGEX = /^[A-Za-z0-9_-]{43}$/;
/**
 * Tamanho maximo do `state`, em caracteres. A RFC 6749 nao limita o `state`
 * (valor opaco que o servidor DEVE devolver como veio). Clientes como o Gemini
 * ("user bound" do Google) mandam um `state` longo, com dados criptografados,
 * de ate poucos KB; o limite antigo de 512 fazia o `state` ser descartado e o
 * Google respondia "The parameter "state" must be set in the query string".
 * 4096 comporta isso com folga e ainda limita abuso. So acima disso o pedido
 * e recusado (`invalid_request`, redirecionando com o `state` omitido, pois
 * nao ha como devolver um valor tao grande com seguranca).
 */
export const STATE_MAXIMO = 4096;
const NOMES_VERIFICADOS = [
  "client_id",
  "redirect_uri",
  "response_type",
  "code_challenge",
  "code_challenge_method",
  "scope",
  "resource",
  "state",
] as const;

/** Marca de parametro repetido (nunca colide com um valor de texto enviado pelo cliente). */
const REPETIDO = Symbol("repetido");

/** Valor unico do parametro, ou REPETIDO se aparece mais de uma vez. */
function valorDe(params: Params, nome: string): string | undefined | typeof REPETIDO {
  const v = params[nome];
  if (v === undefined) return undefined;
  if (Array.isArray(v)) {
    if (v.length === 0) return undefined;
    if (v.length > 1) return REPETIDO;
    return v[0];
  }
  return v;
}

export function avaliarPedido(
  params: Params,
  cliente: ClienteLido | null,
  issuer: string,
): ResultadoPedido {
  // 1. client_id (nunca redireciona).
  const clientId = valorDe(params, "client_id");
  if (clientId === REPETIDO) return { tipo: "erro_pagina", motivo: "parametro_repetido" };
  if (!clientId) return { tipo: "erro_pagina", motivo: "ausente" };
  if (!CLIENT_ID_REGEX.test(clientId) || !cliente || cliente.clientId !== clientId) {
    return { tipo: "erro_pagina", motivo: "client_desconhecido" };
  }

  // 2. redirect_uri (nunca redireciona; casamento exato, loopback sem porta).
  const redirectUri = valorDe(params, "redirect_uri");
  if (redirectUri === REPETIDO) return { tipo: "erro_pagina", motivo: "parametro_repetido" };
  if (!redirectUri) return { tipo: "erro_pagina", motivo: "ausente" };
  if (
    !validarRedirectUri(redirectUri).ok ||
    !redirectUriRegistrada(cliente.redirectUris, redirectUri)
  ) {
    return { tipo: "erro_pagina", motivo: "redirect_invalido" };
  }

  // A partir daqui o redirect_uri e confiavel: os erros voltam ao cliente.
  const state = valorDe(params, "state");
  const stateExcedido = typeof state === "string" && state.length > STATE_MAXIMO;
  if (stateExcedido) {
    // So o comprimento e o client_id: nunca o conteudo do state.
    console.warn("[oauth] state acima do limite, pedido recusado", {
      comprimento: state.length,
      client_id: clientId,
    });
  }
  const stateEco =
    typeof state === "string" && state.length > 0 && !stateExcedido ? state : null;
  const erro = (
    error: "invalid_request" | "unsupported_response_type" | "invalid_scope" | "invalid_target",
  ): ResultadoPedido => ({ tipo: "erro_redirect", redirectUri, state: stateEco, error });

  // 0. Parametro repetido (depois de validados client_id e redirect_uri).
  for (const nome of NOMES_VERIFICADOS) {
    if (valorDe(params, nome) === REPETIDO) return erro("invalid_request");
  }

  // 3. response_type.
  if (valorDe(params, "response_type") !== "code") return erro("unsupported_response_type");

  // 4. code_challenge.
  const codeChallenge = valorDe(params, "code_challenge");
  if (typeof codeChallenge !== "string" || !CODE_CHALLENGE_REGEX.test(codeChallenge)) {
    return erro("invalid_request");
  }

  // 5. code_challenge_method: so S256.
  if (valorDe(params, "code_challenge_method") !== "S256") return erro("invalid_request");

  // 6. scope.
  const escopo = resolverEscopo(valorDe(params, "scope") as string | undefined);
  if (!escopo.ok) return erro("invalid_scope");

  // 7. resource: vazio (campo oculto do formulario sem recurso) conta como ausente.
  const recursoBruto = valorDe(params, "resource");
  const recursoEnviado = recursoBruto ? (recursoBruto as string) : null;
  if (!recursoValido(recursoEnviado, issuer)) return erro("invalid_target");

  // 8. state grande demais (unico caso em que o state nao e devolvido).
  if (stateExcedido) return erro("invalid_request");

  return {
    tipo: "ok",
    pedido: {
      clientId,
      redirectUri,
      codeChallenge,
      state: stateEco,
      escopo: escopo.escopo,
      recurso: recursoEnviado === null ? null : urlsOauth(issuer).recurso,
    },
  };
}

export type ErroVoltar = "sessao" | "limite" | "token" | "indisponivel";

/**
 * Caminho de volta para a pagina de consentimento (`/oauth/authorize?...&erro=`),
 * com os campos do pedido mais `response_type=code` e `code_challenge_method=S256`
 * fixos, para a pagina reabrir valida.
 */
export function montarUrlVoltar(p: PedidoAutorizacao, erro: ErroVoltar): string {
  const q = new URLSearchParams();
  q.set("client_id", p.clientId);
  q.set("redirect_uri", p.redirectUri);
  q.set("response_type", "code");
  q.set("code_challenge", p.codeChallenge);
  q.set("code_challenge_method", "S256");
  q.set("scope", p.escopo);
  if (p.recurso !== null) q.set("resource", p.recurso);
  if (p.state !== null) q.set("state", p.state);
  q.set("erro", erro);
  return `/oauth/authorize?${q.toString()}`;
}
