import { createHash, timingSafeEqual } from "node:crypto";

/** PKCE (RFC 7636): so o metodo S256 existe aqui; `plain` nunca e aceito. */

const VERIFICADOR_REGEX = /^[A-Za-z0-9\-._~]{43,128}$/;
const DESAFIO_REGEX = /^[A-Za-z0-9_-]{43}$/;

/** BASE64URL(SHA256(verificador)), sem preenchimento. */
export function calcularDesafioS256(verificador: string): string {
  return createHash("sha256").update(verificador, "ascii").digest("base64url");
}

/**
 * Confere o code_verifier contra o code_challenge gravado, em tempo constante.
 * Verificador ou desafio fora do formato nunca casam.
 */
export function verificarPkceS256(
  verificador: string,
  desafio: string,
): boolean {
  if (!VERIFICADOR_REGEX.test(verificador)) return false;
  if (!DESAFIO_REGEX.test(desafio)) return false;
  const calculado = Buffer.from(calcularDesafioS256(verificador), "utf8");
  const esperado = Buffer.from(desafio, "utf8");
  if (calculado.length !== esperado.length) return false;
  return timingSafeEqual(calculado, esperado);
}
