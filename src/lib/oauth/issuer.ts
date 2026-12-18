/**
 * Issuer canonico do OAuth do MCP. Sem caminho e sem barra final; todo valor
 * derivado (resource, endpoints, `iss`) usa exatamente esta string.
 *
 * O cabecalho `Origin` NUNCA e usado: num endpoint publico de metadados, um
 * site qualquer poderia fazer o navegador do usuario obter um issuer forjado.
 */

export type EntradaIssuer = {
  siteUrlEnv?: string | null;
  host?: string | null;
  forwardedHost?: string | null;
  forwardedProto?: string | null;
};

export const CAMINHO_MCP = "/api/mcp";

const HOST_RE = /^[a-z0-9.-]+(:\d+)?$/i;
const LOCAL_RE = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;

function origemValida(valor: string | null | undefined): string | null {
  if (!valor) return null;
  try {
    const url = new URL(valor);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

function primeiro(valor: string | null | undefined): string {
  return (valor ?? "").split(",")[0].trim();
}

/** Issuer a partir da variavel de ambiente ou do host da requisicao; null se nada for confiavel. */
export function resolverIssuer(e: EntradaIssuer): string | null {
  const daEnv = origemValida(e.siteUrlEnv);
  if (daEnv) return daEnv;
  const host = primeiro(e.forwardedHost) || primeiro(e.host);
  if (!host || !HOST_RE.test(host)) return null;
  let proto = "https";
  if (LOCAL_RE.test(host)) {
    proto = primeiro(e.forwardedProto).toLowerCase() === "https" ? "https" : "http";
  }
  return origemValida(`${proto}://${host}`);
}

/** true quando NEXT_PUBLIC_SITE_URL esta definida e valida (cache publico dos metadados). */
export function issuerFixoPorAmbiente(
  siteUrlEnv: string | null | undefined,
): boolean {
  return origemValida(siteUrlEnv) !== null;
}

export function urlsOauth(issuer: string): {
  issuer: string;
  recurso: string;
  authorize: string;
  token: string;
  register: string;
  metadadosRecurso: string;
  metadadosRecursoComCaminho: string;
  metadadosServidor: string;
} {
  return {
    issuer,
    recurso: `${issuer}${CAMINHO_MCP}`,
    authorize: `${issuer}/oauth/authorize`,
    token: `${issuer}/oauth/token`,
    register: `${issuer}/oauth/register`,
    metadadosRecurso: `${issuer}/.well-known/oauth-protected-resource`,
    metadadosRecursoComCaminho: `${issuer}/.well-known/oauth-protected-resource${CAMINHO_MCP}`,
    metadadosServidor: `${issuer}/.well-known/oauth-authorization-server`,
  };
}

const RECURSO_REGEX = /^(https?:\/\/[^/?#@]+)(\/api\/mcp\/?)$/i;

/**
 * `resource` (RFC 8707): ausente (null/undefined) e valido; presente, deve ser
 * a URL do nosso /api/mcp (barra final e maiusculas em esquema/host aceitas),
 * sem query, fragmento nem credenciais.
 */
export function recursoValido(
  valor: string | null | undefined,
  issuer: string,
): boolean {
  if (valor === null || valor === undefined) return true;
  const m = RECURSO_REGEX.exec(valor);
  if (!m) return false;
  try {
    return new URL(m[1]).origin === new URL(issuer).origin;
  } catch {
    return false;
  }
}
