"use server";

import { revalidatePath } from "next/cache";

import { equipeEhDoDono } from "@/lib/owner";
import { getPapel, getSessionUser } from "@/lib/auth";
import { salvarEscudo } from "@/lib/escudo";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type EscudoState = { erro?: string; ok?: boolean };

export async function salvarEscudoAction(
  _prev: EscudoState,
  formData: FormData,
): Promise<EscudoState> {
  const user = await getSessionUser();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const papel = await getPapel();
  if (papel !== "dono" && papel !== "admin") {
    return { erro: "Sem permissao para alterar o escudo." };
  }

  const equipeId = String(formData.get("equipeId") ?? "");
  if (equipeId.length === 0) return { erro: "Equipe invalida." };

  if (papel === "dono" && !(await equipeEhDoDono(equipeId, user.id))) {
    return { erro: "Sem permissao para alterar o escudo." };
  }

  const arquivo = formData.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { erro: "Selecione uma imagem." };
  }

  const res = await salvarEscudo(equipeId, arquivo);
  if ("erro" in res) return { erro: res.erro };

  // Atualiza a gestao e o cabecalho publico (/{clubId} e subpaginas).
  revalidatePath(`/club/${equipeId}`);
  revalidatePath(`/club/${equipeId}/escudo`);
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("equipes")
    .select("club_id")
    .eq("id", equipeId)
    .maybeSingle();
  const clubId = (data?.club_id as number | null) ?? null;
  if (clubId !== null) {
    revalidatePath(`/${clubId}`, "layout");
  }

  return { ok: true };
}
