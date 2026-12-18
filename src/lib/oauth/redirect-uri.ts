/**
 * Validacao e casamento de redirect_uri (RFC 6749, RFC 8252, RFC 9700).
 * Regras: so `https:` (host DNS, nunca IP literal) ou `http:` em loopback
 * (`localhost`/`127.0.0.1`); sem userinfo, fragmento, curinga, espaco, controle
 * ou barra invertida. O casamento e por igualdade exata de string; so em
 * loopback a porta e ignorada (clientes nativos usam porta efemera).
 */

export type ResultadoRedirect =
  | { ok: true; uri: string }
  | { ok: false; motivo: string };

const TAMANHO_MAXIMO = 512;
const PROIBIDOS = /[\s\u0000-\u001f\u007f\\*]/;
const IPV4_LITERAL = /^\d{1,3}(\.\d{1,3}){3}$/;
const LOOPBACK_REGEX =
  /^http:\/\/(localhost|127\.0\.0\.1)(?::(\d{1,5}))?(\/[^?#]*)?(\?[^#]*)?$/;

/** Hosts de apps conhecidos: SO para exibir um aviso na pagina de consentimento. */
const HOSTS_RECONHECIDOS = new Set([
  "chatgpt.com",
  "claude.ai",
  "claude.com",
  "vertexaisearch.cloud.google.com",
]);

export function validarRedirectUri(bruto: unknown): ResultadoRedirect {
  if (typeof bruto !== "string" || bruto.length === 0) {
    return { ok: false, motivo: "redirect_uri deve ser um texto." };
  }
  if (bruto.length > TAMANHO_MAXIMO) {
    return { ok: false, motivo: "redirect_uri muito longo." };
  }
  if (PROIBIDOS.test(bruto)) {
    return { ok: false, motivo: "redirect_uri contem caracteres proibidos." };
  }
  if (bruto.includes("#")) {
    return { ok: false, motivo: "redirect_uri nao pode ter fragmento." };
  }
  let url: URL;
  try {
    url = new URL(bruto);
  } catch {
    return { ok: false, motivo: "redirect_uri invalido." };
  }
  if (url.username || url.password) {
    return { ok: false, motivo: "redirect_uri nao pode ter credenciais." };
  }
  if (url.protocol === "https:") {
    const host = url.hostname;
    if (!host || host.startsWith("[") || IPV4_LITERAL.test(host)) {
      return { ok: false, motivo: "redirect_uri https exige um nome de host." };
    }
    return { ok: true, uri: bruto };
  }
  if (url.protocol === "http:") {
    if (!LOOPBACK_REGEX.test(bruto)) {
      return {
        ok: false,
        motivo: "redirect_uri http so e aceito em localhost ou 127.0.0.1.",
      };
    }
    return { ok: true, uri: bruto };
  }
  return { ok: false, motivo: "Esquema de redirect_uri nao permitido." };
}

/** `http://localhost` ou `http://127.0.0.1`, com ou sem porta. */
export function ehRedirectLoopback(uri: string): boolean {
  return LOOPBACK_REGEX.test(uri);
}

function semPorta(uri: string): string | null {
  const m = LOOPBACK_REGEX.exec(uri);
  if (!m) return null;
  return `http://${m[1]}${m[3] ?? ""}${m[4] ?? ""}`;
}

/**
 * Casamento do redirect_uri pedido com os registrados. Exato (string contra
 * string); em loopback, ignora so a porta. Pedido invalido nunca casa.
 */
export function redirectUriRegistrada(
  registradas: readonly string[],
  solicitada: string,
): boolean {
  if (!validarRedirectUri(solicitada).ok) return false;
  if (registradas.includes(solicitada)) return true;
  const base = semPorta(solicitada);
  if (base === null) return false;
  return registradas.some((r) => semPorta(r) === base);
}

/** Host em ASCII (punycode quando houver), minusculo; vazio se invalido. */
export function hostDoRedirect(uri: string): string {
  try {
    return new URL(uri).hostname;
  } catch {
    return "";
  }
}

/** So para exibicao: igualdade exata com a lista (nunca sufixo nem subdominio). */
export function hostReconhecido(uri: string): boolean {
  try {
    const url = new URL(uri);
    return url.protocol === "https:" && HOSTS_RECONHECIDOS.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Monta o redirect de volta ao cliente a partir do redirect_uri JA validado,
 * preservando a query existente e acrescentando os parametros definidos.
 */
export function montarUrlRedirect(
  redirectUri: string,
  params: Record<string, string | undefined>,
): string {
  const url = new URL(redirectUri);
  for (const [nome, valor] of Object.entries(params)) {
    if (valor !== undefined) url.searchParams.set(nome, valor);
  }
  return url.toString();
}
