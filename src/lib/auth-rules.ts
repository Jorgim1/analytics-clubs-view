// Regras de validacao do fluxo de recuperacao de senha.
// Modulo isomorfico (sem server-only): o client repete as regras so por UX;
// a Server Action e a barreira autoritativa.

import type { Papel } from "@/lib/auth";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const EMAIL_MAX_LENGTH = 254;

export const PASSWORD_MIN_LENGTH = 8;
// Limite do bcrypt usado pelo Supabase Auth.
export const PASSWORD_MAX_LENGTH = 72;

/** Destinos permitidos para o parametro `next` do callback. */
export const NEXT_PERMITIDOS = ["/redefinir-senha"] as const;

export type AreaLogin = "admin" | "club";

/** Valida o e-mail; retorna o e-mail normalizado ou null. */
export function normalizarEmail(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const email = valor.trim().toLowerCase();
  if (!email || email.length > EMAIL_MAX_LENGTH || !EMAIL_RE.test(email)) {
    return null;
  }
  return email;
}

/** Retorna a mensagem de erro da nova senha ou null quando valida. */
export function validarNovaSenha(
  senha: unknown,
  confirmacao: unknown,
): string | null {
  if (typeof senha !== "string" || typeof confirmacao !== "string") {
    return "Informe a nova senha e a confirmação.";
  }
  if (senha.length < PASSWORD_MIN_LENGTH) {
    return `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  }
  if (senha.length > PASSWORD_MAX_LENGTH) {
    return `A senha deve ter no máximo ${PASSWORD_MAX_LENGTH} caracteres.`;
  }
  if (senha !== confirmacao) {
    return "As senhas não conferem.";
  }
  return null;
}

/** `de` so aceita valores de uma lista fixa; qualquer outro vira null. */
export function normalizarDe(valor: unknown): AreaLogin | null {
  return valor === "admin" || valor === "club" ? valor : null;
}

/** Caminho de login por papel. Sem papel, usa o login do dono. */
export function loginPorPapel(papel: Papel | null): string {
  return papel === "admin" ? "/admin/login" : "/club/login";
}

/** `next` so e aceito se igual a um item da allowlist; padrao /redefinir-senha. */
export function normalizarNext(valor: unknown): string {
  const permitido = NEXT_PERMITIDOS.find((p) => p === valor);
  return permitido ?? NEXT_PERMITIDOS[0];
}
