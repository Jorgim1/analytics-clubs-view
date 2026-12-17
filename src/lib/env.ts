/**
 * Acesso centralizado e validado as variaveis de ambiente.
 *
 * - As variaveis publicas (NEXT_PUBLIC_*) podem ser lidas em qualquer lugar.
 * - A service role e isolada em um modulo server-only (getServiceRoleKey),
 *   entao qualquer tentativa de importa-la em um client component quebra o
 *   build (CA4).
 */

function required(name: string, value: string | undefined): string {
  if (!value || value.length === 0) {
    throw new Error(
      `Variavel de ambiente ausente: ${name}. Defina-a no .env.local (veja .env.example).`,
    );
  }
  return value;
}

// Numero de WhatsApp do admin (so digitos) usado no convite da home (HU028).
// Fica em env (NEXT_PUBLIC_WHATSAPP_ADMIN); o fallback e o canal atual e
// permite rodar em dev sem configurar. So digitos para montar o link wa.me.
const whatsappAdmin = (
  process.env.NEXT_PUBLIC_WHATSAPP_ADMIN ?? "5531995358993"
).replace(/\D/g, "");

/** Variaveis publicas, seguras para o navegador. */
export const publicEnv = {
  supabaseUrl: required(
    "NEXT_PUBLIC_SUPABASE_URL",
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  ),
  supabaseAnonKey: required(
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ),
  whatsappAdmin,
};
