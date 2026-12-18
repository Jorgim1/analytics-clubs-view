import { validarRedirectUri } from "@/lib/oauth/redirect-uri";

/** Validacao do corpo do registro dinamico de clientes (RFC 7591). */

export type ClienteNormalizado = {
  clientName: string;
  redirectUris: string[];
  metodoAuth: "none" | "client_secret_post" | "client_secret_basic";
  grantTypes: string[];
};

export type ErroRegistro = {
  error: "invalid_client_metadata" | "invalid_redirect_uri";
  error_description: string;
};

const METODOS = ["none", "client_secret_post", "client_secret_basic"] as const;
const GRANTS_SUPORTADOS = ["authorization_code", "refresh_token"];
const NOME_PADRAO = "Aplicativo sem nome";
const NOME_MAXIMO = 100;
const MAXIMO_REDIRECTS = 5;

function metadata(descricao: string): { ok: false } & ErroRegistro {
  return { ok: false, error: "invalid_client_metadata", error_description: descricao };
}

function redirect(descricao: string): { ok: false } & ErroRegistro {
  return { ok: false, error: "invalid_redirect_uri", error_description: descricao };
}

function listaDeTextos(valor: unknown): string[] | null {
  if (!Array.isArray(valor)) return null;
  if (!valor.every((v) => typeof v === "string")) return null;
  return valor as string[];
}

/**
 * Nome autodeclarado e nao confiavel: troca espacos por um so espaco e remove
 * caracteres de controle (Cc) e de formatacao Unicode (Cf, inclui as marcas
 * bidirecionais U+202E e U+2066 a U+2069).
 */
export function sanitizarNome(bruto: string): string {
  const limpo = bruto
    .replace(/\s+/gu, " ")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  return Array.from(limpo).slice(0, NOME_MAXIMO).join("").trim();
}

export function validarRegistroCliente(
  corpo: unknown,
): { ok: true; cliente: ClienteNormalizado } | ({ ok: false } & ErroRegistro) {
  if (corpo === null || typeof corpo !== "object" || Array.isArray(corpo)) {
    return metadata("O corpo deve ser um objeto JSON.");
  }
  const c = corpo as Record<string, unknown>;

  // redirect_uris: obrigatorio, 1 a 5.
  const uris = c.redirect_uris;
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > MAXIMO_REDIRECTS) {
    return redirect("redirect_uris deve ter de 1 a 5 enderecos.");
  }
  const redirectUris: string[] = [];
  for (const uri of uris) {
    const r = validarRedirectUri(uri);
    if (!r.ok) return redirect(r.motivo);
    if (!redirectUris.includes(r.uri)) redirectUris.push(r.uri);
  }

  // client_name: opcional.
  let clientName = NOME_PADRAO;
  if (c.client_name !== undefined) {
    if (typeof c.client_name !== "string") {
      return metadata("client_name deve ser um texto.");
    }
    clientName = sanitizarNome(c.client_name) || NOME_PADRAO;
  }

  // token_endpoint_auth_method: padrao "none".
  let metodoAuth: ClienteNormalizado["metodoAuth"] = "none";
  if (c.token_endpoint_auth_method !== undefined) {
    const m = METODOS.find((x) => x === c.token_endpoint_auth_method);
    if (!m) return metadata("token_endpoint_auth_method nao suportado.");
    metodoAuth = m;
  }

  // grant_types: interseccao com os suportados; extras sao ignorados.
  let grantTypes = [...GRANTS_SUPORTADOS];
  if (c.grant_types !== undefined) {
    const lista = listaDeTextos(c.grant_types);
    if (!lista) return metadata("grant_types deve ser uma lista de textos.");
    grantTypes = GRANTS_SUPORTADOS.filter((g) => lista.includes(g));
    if (!grantTypes.includes("authorization_code")) {
      return metadata("grant_types deve incluir authorization_code.");
    }
  }

  // response_types: se presente, deve incluir "code"; extras sao ignorados.
  if (c.response_types !== undefined) {
    const lista = listaDeTextos(c.response_types);
    if (!lista) return metadata("response_types deve ser uma lista de textos.");
    if (!lista.includes("code")) {
      return metadata("response_types deve incluir code.");
    }
  }

  // Demais campos (scope, client_uri, logo_uri, contacts, jwks...) sao ignorados.
  return {
    ok: true,
    cliente: { clientName, redirectUris, metodoAuth, grantTypes },
  };
}
