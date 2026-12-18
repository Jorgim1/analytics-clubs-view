/**
 * Entrada HTTP dos endpoints OAuth (parte pura: so Web APIs, sem Next, sem banco).
 * Nada aqui registra corpo, cabecalho Authorization, segredo ou token em log.
 */

type Cabecalhos = { get(nome: string): string | null };

/**
 * Tipo de midia em minusculas, sem parametros:
 * "application/x-www-form-urlencoded; charset=UTF-8" vira
 * "application/x-www-form-urlencoded"; ausente vira "".
 * Os endpoints comparam o Content-Type SEMPRE por esta funcao.
 */
export function tipoDeMidia(contentType: string | null | undefined): string {
  if (!contentType) return "";
  return contentType.split(";")[0].trim().toLowerCase();
}

/**
 * Le o corpo como texto UTF-8, interrompendo a leitura ao passar de `maxBytes`
 * (vale tambem para corpo `chunked` sem Content-Length).
 */
export async function lerCorpoLimitado(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; texto: string } | { ok: false; status: 413 | 400 }> {
  const declarado = req.headers.get("content-length");
  if (declarado !== null) {
    const n = Number(declarado);
    if (!Number.isFinite(n) || n < 0) return { ok: false, status: 400 };
    if (n > maxBytes) return { ok: false, status: 413 };
  }
  if (!req.body) return { ok: true, texto: "" };
  const leitor = req.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await leitor.cancel().catch(() => undefined);
        return { ok: false, status: 413 };
      }
      partes.push(value);
    }
  } catch {
    return { ok: false, status: 400 };
  }
  const bytes = new Uint8Array(total);
  let posicao = 0;
  for (const parte of partes) {
    bytes.set(parte, posicao);
    posicao += parte.byteLength;
  }
  try {
    return { ok: true, texto: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch {
    return { ok: false, status: 400 };
  }
}

/** true se algum nome de parametro aparece mais de uma vez. */
export function rejeitarRepetidos(corpo: URLSearchParams): boolean {
  const vistos = new Set<string>();
  for (const nome of corpo.keys()) {
    if (vistos.has(nome)) return true;
    vistos.add(nome);
  }
  return false;
}

function decodificarForm(texto: string): string | null {
  try {
    return decodeURIComponent(texto.replace(/\+/g, "%20"));
  } catch {
    return null;
  }
}

/**
 * Credenciais do cliente no token endpoint: `Authorization: Basic` (valores em
 * form-urlencoded, RFC 6749 2.3.1) ou `client_id`/`client_secret` no corpo.
 * Os dois ao mesmo tempo so valem se coincidirem. Segredo vazio conta como ausente.
 */
export function extrairCredenciaisCliente(
  headers: Headers,
  corpo: URLSearchParams,
):
  | { ok: true; clientId: string; segredo: string | null; viaBasic: boolean }
  | { ok: false; erro: "invalid_request" | "invalid_client" } {
  let idBasic: string | null = null;
  let segredoBasic: string | null = null;
  const auth = (headers.get("authorization") ?? "").trim();
  const basic = /^Basic +([A-Za-z0-9+/_-]+={0,2})$/i.exec(auth);
  if (basic) {
    let decodificado: string;
    try {
      decodificado = Buffer.from(basic[1], "base64").toString("utf8");
    } catch {
      return { ok: false, erro: "invalid_client" };
    }
    const dois = decodificado.indexOf(":");
    if (dois < 0) return { ok: false, erro: "invalid_client" };
    const id = decodificarForm(decodificado.slice(0, dois));
    const segredo = decodificarForm(decodificado.slice(dois + 1));
    if (id === null || segredo === null || id === "") {
      return { ok: false, erro: "invalid_client" };
    }
    idBasic = id;
    segredoBasic = segredo === "" ? null : segredo;
  } else if (/^Basic\b/i.test(auth)) {
    return { ok: false, erro: "invalid_client" };
  }

  const idCorpo = corpo.get("client_id") || null;
  const segredoCorpo = corpo.get("client_secret") || null;

  if (idBasic !== null) {
    if (idCorpo !== null && idCorpo !== idBasic) {
      return { ok: false, erro: "invalid_request" };
    }
    if (segredoCorpo !== null && segredoCorpo !== segredoBasic) {
      return { ok: false, erro: "invalid_request" };
    }
    return { ok: true, clientId: idBasic, segredo: segredoBasic, viaBasic: true };
  }
  if (idCorpo === null) return { ok: false, erro: "invalid_client" };
  return { ok: true, clientId: idCorpo, segredo: segredoCorpo, viaBasic: false };
}

/**
 * Origem do envio do formulario de consentimento. Decide pelo Sec-Fetch-Site
 * quando existe (so `same-origin` passa; sob Referrer-Policy: no-referrer o
 * navegador manda `Origin: null`, que e aceito). Sem Sec-Fetch-Site, `Origin`
 * ausente ou "null" passa (a defesa e o HMAC do formulario) e qualquer outro
 * `Origin` deve ter o mesmo host da requisicao.
 */
export function origemFormularioPermitida(h: Cabecalhos): boolean {
  const sfs = h.get("sec-fetch-site");
  if (sfs) return sfs === "same-origin";
  const origem = h.get("origin");
  if (!origem || origem === "null") return true;
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  try {
    return !!host && new URL(origem).host.toLowerCase() === host;
  } catch {
    return false;
  }
}
