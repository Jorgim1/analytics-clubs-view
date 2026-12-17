import "server-only";

import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type Papel = "admin" | "dono";

/** Usuario autenticado (ou null), validado no servidor via getUser(). */
export async function getSessionUser() {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

/** Papel do usuario logado, via funcao SECURITY DEFINER (independe de RLS). */
export async function getPapel(): Promise<Papel | null> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.rpc("papel_do_usuario");
  if (error || !data) return null;
  return data as Papel;
}

/**
 * Garante que o usuario logado e administrador. Caso contrario, redireciona
 * para a tela de login do admin (CA3/CA4). Retorna o usuario admin.
 */
export async function requireAdmin() {
  const user = await getSessionUser();
  if (!user) redirect("/admin/login");
  const papel = await getPapel();
  if (papel !== "admin") redirect("/admin/login?erro=acesso");
  return user;
}

/**
 * Garante que o usuario logado e dono do time. Caso contrario, redireciona
 * para a tela de login do dono (HU005 CA3/CA4). Retorna o usuario dono.
 */
export async function requireDono() {
  const user = await getSessionUser();
  if (!user) redirect("/club/login");
  const papel = await getPapel();
  if (papel !== "dono") redirect("/club/login?erro=acesso");
  return user;
}
