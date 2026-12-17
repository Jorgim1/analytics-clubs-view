import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type EquipeDoDono = {
  id: string;
  clubId: number | null;
  nome: string;
  status: string;
};

/** Equipes ativas de um dono (por dono_id). Nunca confia em id vindo do cliente. */
export async function listarEquipesDoDono(
  userId: string,
): Promise<EquipeDoDono[]> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("equipes")
    .select("id, club_id, nome_cadastro, nome_oficial, status_identificacao")
    .eq("dono_id", userId)
    .eq("excluida", false)
    .order("nome_cadastro");
  return (data ?? []).map((e) => ({
    id: e.id as string,
    clubId: (e.club_id as number | null) ?? null,
    nome: (e.nome_oficial as string | null) ?? (e.nome_cadastro as string),
    status: e.status_identificacao as string,
  }));
}

/** True se a equipe pertence ao dono (por dono_id). Protege /club/[id]. */
export async function equipeEhDoDono(
  equipeId: string,
  userId: string,
): Promise<boolean> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("equipes")
    .select("id")
    .eq("id", equipeId)
    .eq("dono_id", userId)
    .eq("excluida", false);
  return (data ?? []).length > 0;
}

export type CoresDoClube = {
  cor1: string;
  cor2: string;
  cor3: string;
};

// Defaults do design system (fallback final quando nao ha kit nem escolha).
const COR_DEFAULT_1 = "#0b0f0e";
const COR_DEFAULT_2 = "#ffffff";
const COR_DEFAULT_3 = "#3be37a";

function normalizarHex(valor: string | null, fallback: string): string {
  const s = (valor ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

/**
 * Cores atuais do clube (HU009 CA1). Ordem de preferencia por cor:
 * cor configurada -> cor do kit da EA -> default do design system.
 * Retorna null se a equipe nao pertencer ao dono.
 */
export async function buscarCoresDoClube(
  equipeId: string,
  userId: string,
): Promise<CoresDoClube | null> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("equipes")
    .select("cor1, cor2, cor3, kit_color1, kit_color2, kit_color3")
    .eq("id", equipeId)
    .eq("dono_id", userId)
    .eq("excluida", false)
    .maybeSingle();
  if (!data) return null;

  return {
    cor1: normalizarHex(
      (data.cor1 as string | null) ?? (data.kit_color1 as string | null),
      COR_DEFAULT_1,
    ),
    cor2: normalizarHex(
      (data.cor2 as string | null) ?? (data.kit_color2 as string | null),
      COR_DEFAULT_2,
    ),
    cor3: normalizarHex(
      (data.cor3 as string | null) ?? (data.kit_color3 as string | null),
      COR_DEFAULT_3,
    ),
  };
}

/**
 * Cores atuais do clube SEM exigir posse por dono (para o painel admin, que
 * gerencia qualquer clube). Mesma ordem de preferencia de buscarCoresDoClube:
 * cor configurada -> cor do kit da EA -> default do design system.
 * Retorna null se a equipe nao existir.
 */
export async function buscarCoresDaEquipe(
  equipeId: string,
): Promise<CoresDoClube | null> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("equipes")
    .select("cor1, cor2, cor3, kit_color1, kit_color2, kit_color3")
    .eq("id", equipeId)
    .eq("excluida", false)
    .maybeSingle();
  if (!data) return null;

  return {
    cor1: normalizarHex(
      (data.cor1 as string | null) ?? (data.kit_color1 as string | null),
      COR_DEFAULT_1,
    ),
    cor2: normalizarHex(
      (data.cor2 as string | null) ?? (data.kit_color2 as string | null),
      COR_DEFAULT_2,
    ),
    cor3: normalizarHex(
      (data.cor3 as string | null) ?? (data.kit_color3 as string | null),
      COR_DEFAULT_3,
    ),
  };
}
