import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { TOKEN_REGEX } from "@/lib/mcp/token-core";

/**
 * Segredos do OAuth do MCP (parte pura: sem server-only, sem Next, sem banco).
 * Todo valor aleatorio tem 256 bits (128 no client_id) e so o SHA-256 em
 * hexadecimal e guardado. Nunca registrar em log nenhum destes valores.
 */

export const PREFIXO_ACCESS = "acmo_";
export const PREFIXO_REFRESH = "acmr_";
export const PREFIXO_CODE = "acmk_";
export const PREFIXO_CLIENT_ID = "acmcli_";
export const PREFIXO_CLIENT_SECRET = "acms_";

/** 32 bytes em base64url = 43 caracteres. */
export const ACCESS_REGEX = /^acmo_[A-Za-z0-9_-]{43}$/;
export const REFRESH_REGEX = /^acmr_[A-Za-z0-9_-]{43}$/;
export const CODE_REGEX = /^acmk_[A-Za-z0-9_-]{43}$/;
export const CLIENT_SECRET_REGEX = /^acms_[A-Za-z0-9_-]{43}$/;
/** 16 bytes em base64url = 22 caracteres. */
export const CLIENT_ID_REGEX = /^acmcli_[A-Za-z0-9_-]{22}$/;

const HASH_HEX_REGEX = /^[0-9a-f]{64}$/;

export type SegredoGerado = {
  /** Valor em claro: so existe na resposta que o entrega ao cliente. */
  valor: string;
  /** SHA-256 em hexadecimal: o que vai para o banco. */
  hash: string;
};

/** SHA-256 hexadecimal de um segredo. */
export function hashSegredo(valor: string): string {
  return createHash("sha256").update(valor, "utf8").digest("hex");
}

function gerarSegredo(prefixo: string): SegredoGerado {
  const valor = prefixo + randomBytes(32).toString("base64url");
  return { valor, hash: hashSegredo(valor) };
}

export function gerarAccessToken(): SegredoGerado {
  return gerarSegredo(PREFIXO_ACCESS);
}

export function gerarRefreshToken(): SegredoGerado {
  return gerarSegredo(PREFIXO_REFRESH);
}

export function gerarCodigo(): SegredoGerado {
  return gerarSegredo(PREFIXO_CODE);
}

export function gerarClientSecret(): SegredoGerado {
  return gerarSegredo(PREFIXO_CLIENT_SECRET);
}

/** Identificador publico do cliente (nao e segredo, vai em claro no banco). */
export function gerarClientId(): string {
  return PREFIXO_CLIENT_ID + randomBytes(16).toString("base64url");
}

/**
 * Compara um segredo apresentado com o hash esperado em tempo constante.
 * Hash esperado malformado nunca casa.
 */
export function compararSegredo(
  apresentado: string,
  hashEsperado: string,
): boolean {
  if (!HASH_HEX_REGEX.test(hashEsperado)) return false;
  const hashApresentado = hashSegredo(apresentado);
  return timingSafeEqual(
    Buffer.from(hashApresentado, "hex"),
    Buffer.from(hashEsperado, "hex"),
  );
}

export type CredencialBearer = { tipo: "clube" | "oauth"; token: string };

/**
 * Classifica o cabecalho Authorization do /api/mcp. Aplica trim() como o
 * extrairBearer existente. Token do clube (acm_) e access token OAuth (acmo_)
 * sao aceitos; qualquer outra coisa (acmr_, acmk_, malformado) vira null.
 */
export function classificarBearer(
  header: string | null | undefined,
): CredencialBearer | null {
  if (!header) return null;
  const m = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(header.trim());
  if (!m) return null;
  const token = m[1];
  if (TOKEN_REGEX.test(token)) return { tipo: "clube", token };
  if (ACCESS_REGEX.test(token)) return { tipo: "oauth", token };
  return null;
}
