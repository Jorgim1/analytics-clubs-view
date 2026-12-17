"use server";

import { revalidatePath } from "next/cache";

import { equipeEhDoDono } from "@/lib/owner";
import { getPapel, getSessionUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type CoresState = { erro?: string; ok?: boolean };

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Valida e normaliza um hex #RRGGBB. Retorna null se invalido (CA3). */
function hexValido(valor: FormDataEntryValue | null): string | null {
  const s = String(valor ?? "").trim();
  return HEX.test(s) ? s.toLowerCase() : null;
}

/**
 * Salva as 3 cores do clube (HU009). Dono so altera clubes dele; admin
 * altera qualquer clube (consistente com a gestao de partidas).
 */
export async function salvarCores(
  _prev: CoresState,
  formData: FormData,
): Promise<CoresState> {
  const user = await getSessionUser();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const papel = await getPapel();
  if (papel !== "dono" && papel !== "admin") {
    return { erro: "Sem permissao para alterar as cores." };
  }

  const equipeId = String(formData.get("equipeId") ?? "");
  if (equipeId.length === 0) return { erro: "Equipe invalida." };

  if (papel === "dono") {
    const ehDoDono = await equipeEhDoDono(equipeId, user.id);
    if (!ehDoDono) return { erro: "Sem permissao para alterar as cores." };
  }

  // Validacao das 3 cores (CA3): qualquer hex invalido impede a gravacao.
  const cor1 = hexValido(formData.get("cor1"));
  const cor2 = hexValido(formData.get("cor2"));
  const cor3 = hexValido(formData.get("cor3"));
  if (cor1 === null || cor2 === null || cor3 === null) {
    return {
      erro: "Informe as 3 cores em formato hexadecimal valido (ex.: #1a2b3c).",
    };
  }

  const db = createSupabaseAdminClient();
  const { data: atualizada, error } = await db
    .from("equipes")
    .update({
      cor1,
      cor2,
      cor3,
      atualizado_em: new Date().toISOString(),
    })
    .eq("id", equipeId)
    .select("club_id")
    .maybeSingle();
  if (error) {
    return { erro: `Nao foi possivel salvar as cores: ${error.message}` };
  }

  revalidatePath(`/club/${equipeId}`);
  revalidatePath(`/club/${equipeId}/cores`);
  // A pagina publica /{clubId} (e suas subpaginas tematizadas pelo layout)
  // passa a usar as novas cores (CA5). Revalida o segmento pelo layout.
  const clubId = (atualizada?.club_id as number | null) ?? null;
  if (clubId !== null) {
    revalidatePath(`/${clubId}`, "layout");
  }
  return { ok: true };
}
