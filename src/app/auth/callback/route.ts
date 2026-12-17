import { NextResponse, type NextRequest } from "next/server";

import { normalizarNext } from "@/lib/auth-rules";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Troca o code (PKCE) por sessao e redireciona para um destino interno da
 * allowlist. Sempre responde com redirect, nunca com erro cru.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const invalido = NextResponse.redirect(
    new URL("/recuperar-senha?erro=link_invalido", origin),
  );

  const code = searchParams.get("code");
  if (!code || searchParams.get("error") || searchParams.get("error_code")) {
    return invalido;
  }

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.warn("[auth/callback] troca de code falhou", error.status, error.code);
    return invalido;
  }

  return NextResponse.redirect(new URL(normalizarNext(searchParams.get("next")), origin));
}
