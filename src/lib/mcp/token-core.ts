import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Parte pura do token MCP (sem server-only e sem alias "@/"), para poder ser
 * testada fora do Next.
 */

/** Unico lugar onde a cota existe; o SQL recebe o limite como parametro. */
export const RATE_LIMIT_POR_MINUTO = 60;

export const PREFIXO_TOKEN = "acm_";

/** 32 bytes em base64url = 43 caracteres. */
export const TOKEN_REGEX = /^acm_[A-Za-z0-9_-]{43}$/;

const HASH_HEX_REGEX = /^[0-9a-f]{64}$/;

export type TokenGerado = {
  /** Token em claro: so existe na resposta da geracao. */
  token: string;
  /** SHA-256 em hexadecimal: o que vai para o banco. */
  hash: string;
  /** Primeiros 12 caracteres (acm_ + 8) para identificacao visual. */
  prefixo: string;
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function gerarTokenBruto(): TokenGerado {
  const token = PREFIXO_TOKEN + randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token), prefixo: token.slice(0, 12) };
}

/** Compara dois hashes hexadecimais em tempo constante. */
export function compararHashes(a: string, b: string): boolean {
  if (!HASH_HEX_REGEX.test(a) || !HASH_HEX_REGEX.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

/** Extrai o token do cabecalho Authorization; null se ausente ou malformado. */
export function extrairBearer(header: string | null | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(header.trim());
  if (!m) return null;
  return TOKEN_REGEX.test(m[1]) ? m[1] : null;
}
