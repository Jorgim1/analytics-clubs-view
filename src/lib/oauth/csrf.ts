import {
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * Token de formulario sem estado (HMAC efemero) da pagina de consentimento.
 * Valor: "<iat>.<nonce>.<assinatura>". A assinatura cobre um resumo dos
 * parametros do pedido NORMALIZADO, entao o formulario so vale para os
 * parametros exatos que foram renderizados, por 15 minutos.
 */

export type ParametrosForm = {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  escopo: string;
  recurso: string | null;
};

const VALIDADE_SEG = 900;
const TOLERANCIA_FUTURO_SEG = 60;
const IAT_REGEX = /^\d{1,12}$/;
const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;

/** Chave derivada (HKDF-SHA256) do segredo do servidor; a chave de servico nao e usada direto. */
export function derivarChaveCsrf(segredoBase: string): Buffer {
  return Buffer.from(
    hkdfSync("sha256", segredoBase, "acm-oauth", "csrf-v1", 32),
  );
}

function resumo(p: ParametrosForm): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        p.clientId,
        p.redirectUri,
        p.codeChallenge,
        p.state ?? "",
        p.escopo,
        p.recurso ?? "",
      ]),
      "utf8",
    )
    .digest("base64url");
}

function assinar(chave: Buffer, iat: string, nonce: string, p: ParametrosForm): string {
  return createHmac("sha256", chave)
    .update(`v1|${iat}|${nonce}|${resumo(p)}`, "utf8")
    .digest("base64url");
}

export function gerarTokenFormulario(
  chave: Buffer,
  p: ParametrosForm,
  agoraMs: number,
): string {
  const iat = String(Math.floor(agoraMs / 1000));
  const nonce = randomBytes(16).toString("base64url");
  return `${iat}.${nonce}.${assinar(chave, iat, nonce, p)}`;
}

export function verificarTokenFormulario(
  chave: Buffer,
  token: string,
  p: ParametrosForm,
  agoraMs: number,
): boolean {
  const partes = token.split(".");
  if (partes.length !== 3) return false;
  const [iat, nonce, assinatura] = partes;
  if (!IAT_REGEX.test(iat)) return false;
  if (!BASE64URL_REGEX.test(nonce) || !BASE64URL_REGEX.test(assinatura)) return false;
  const agoraSeg = Math.floor(agoraMs / 1000);
  const emitido = Number(iat);
  if (emitido < agoraSeg - VALIDADE_SEG) return false;
  if (emitido > agoraSeg + TOLERANCIA_FUTURO_SEG) return false;
  const esperada = Buffer.from(assinar(chave, iat, nonce, p), "utf8");
  const recebida = Buffer.from(assinatura, "utf8");
  if (esperada.length !== recebida.length) return false;
  return timingSafeEqual(esperada, recebida);
}
