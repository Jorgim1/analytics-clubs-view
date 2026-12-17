"use server";

import { normalizarEmail } from "@/lib/auth-rules";
import { getSiteOrigin } from "@/lib/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SolicitarState = { erro?: string; ok?: boolean };

const MSG_EMAIL_INVALIDO = "Informe um e-mail válido.";
const MSG_RATE_LIMIT =
  "Muitas solicitações. Aguarde alguns minutos e tente novamente.";
const MSG_INDISPONIVEL =
  "Não foi possível enviar o link agora. Tente novamente mais tarde.";

export async function solicitarRecuperacao(
  _prev: SolicitarState,
  formData: FormData,
): Promise<SolicitarState> {
  const email = normalizarEmail(formData.get("email"));
  if (!email) return { erro: MSG_EMAIL_INVALIDO };

  const origin = getSiteOrigin();
  if (!origin) {
    console.error("[recuperar-senha] origem indeterminada");
    return { erro: MSG_INDISPONIVEL };
  }

  // Cliente com cookies: o code_verifier do PKCE e gravado em cookie aqui e
  // lido no callback pelo exchangeCodeForSession.
  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback`,
  });

  if (error) {
    const code = error.code ?? "";
    if (
      error.status === 429 ||
      code === "over_email_send_rate_limit" ||
      code === "over_request_rate_limit"
    ) {
      console.warn("[recuperar-senha] rate limit", error.status, code);
      return { erro: MSG_RATE_LIMIT };
    }
    if (code === "validation_failed" || code === "email_address_invalid") {
      return { erro: MSG_EMAIL_INVALIDO };
    }
    // Outros erros viram sucesso para o usuario: um erro distinto so ocorreria
    // para e-mails existentes e permitiria enumerar usuarios.
    console.error("[recuperar-senha] falha ao solicitar", error.status, code);
  }

  return { ok: true };
}
