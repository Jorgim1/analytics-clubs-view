import "server-only";

import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";

type CookieToSet = { name: string; value: string; options?: CookieOptions };

/**
 * Cliente Supabase server-side ligado a sessao do usuario (via cookies).
 * Respeita Row Level Security (HT008). Usa a chave anon.
 */
export function createSupabaseServerClient() {
  const cookieStore = cookies();
  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Chamado a partir de um Server Component: ignoravel quando ha middleware
          // responsavel por atualizar a sessao.
        }
      },
    },
  });
}

/**
 * Cliente anonimo server-side (chave anon, SEM cookies de sessao). Le sempre
 * como visitante publico, respeitando as policies publicas (HT008), mesmo que
 * um dono/admin logado acesse as paginas publicas /club-id (HT009).
 *
 * Os GETs usam cache: "no-store": o fetch do Next 14 guarda respostas no Data
 * Cache mesmo com force-dynamic, e o dashboard (URL sempre igual) ficava com
 * numeros velhos apos correcoes de partida.
 */
export function createSupabaseAnonClient() {
  return createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: { fetch: fetchSemCache },
  });
}

const fetchSemCache: typeof fetch = (input, init) =>
  fetch(input, { ...init, cache: "no-store" });

/**
 * Cliente administrativo com a chave service role. IGNORA RLS.
 *
 * Uso restrito a rotinas server-side confiaveis. A chave e lida aqui, dentro
 * de um modulo server-only, para nunca chegar ao bundle do navegador (CA4).
 */
export function createSupabaseAdminClient() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new Error(
      "Variavel de ambiente ausente: SUPABASE_SERVICE_ROLE_KEY. Defina-a no .env.local (veja .env.example).",
    );
  }
  return createClient(publicEnv.supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: { fetch: fetchSemCache },
  });
}
