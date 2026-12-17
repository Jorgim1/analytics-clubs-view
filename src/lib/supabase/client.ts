import { createBrowserClient } from "@supabase/ssr";

import { publicEnv } from "@/lib/env";

/**
 * Cliente Supabase para uso no navegador (client components).
 * Usa somente a chave anon, protegida por Row Level Security (HT008).
 * A service role NUNCA e usada aqui.
 */
export function createSupabaseBrowserClient() {
  return createBrowserClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey);
}
