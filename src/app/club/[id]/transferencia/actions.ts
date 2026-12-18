"use server";

import { revalidatePath } from "next/cache";

import { equipeEhDoDono } from "@/lib/owner";
import { getPapel, getSessionUser } from "@/lib/auth";
import { revogarTokenMcpAoMudarDono } from "@/lib/mcp-token";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type TransferenciaState = { erro?: string; ok?: boolean };

const ERRO_REVOGAR_MCP =
  "Não foi possível revogar o acesso por IA do clube agora. Nada foi alterado. Tente novamente.";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Dono solicita a transferencia da equipe para outro dono (HU025). Cria uma
 * solicitacao pendente. So o dono da equipe pode solicitar.
 */
export async function solicitarTransferencia(
  _prev: TransferenciaState,
  formData: FormData,
): Promise<TransferenciaState> {
  const user = await getSessionUser();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };
  if ((await getPapel()) !== "dono") {
    return { erro: "Somente o dono pode transferir a equipe." };
  }

  const equipeId = String(formData.get("equipeId") ?? "");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (equipeId.length === 0) return { erro: "Equipe invalida." };
  if (!EMAIL_RE.test(email)) return { erro: "Informe um e-mail valido." };

  if (!(await equipeEhDoDono(equipeId, user.id))) {
    return { erro: "Voce nao e o dono desta equipe." };
  }

  const db = createSupabaseAdminClient();

  // Destinatario precisa ter login (perfil) na plataforma (CA4).
  const { data: destino } = await db
    .from("perfis")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (!destino) {
    return {
      erro:
        "Nao ha login com esse e-mail. Peca ao administrador para criar a conta (HU004) antes de transferir.",
    };
  }
  const destinatarioId = destino.id as string;
  if (destinatarioId === user.id) {
    return { erro: "Voce ja e o dono desta equipe." };
  }

  const { error } = await db.from("transferencias").insert({
    equipe_id: equipeId,
    dono_atual_id: user.id,
    destinatario_id: destinatarioId,
    status: "pendente",
  });
  if (error) {
    // 23505 = unique (transferencias_pendente_uidx): ja ha pendente (CA3).
    if (error.code === "23505") {
      return { erro: "Ja existe uma solicitacao pendente para esta equipe." };
    }
    return { erro: `Nao foi possivel solicitar: ${error.message}` };
  }

  revalidatePath(`/club/${equipeId}/transferencia`);
  return { ok: true };
}

/** Dono cancela a solicitacao pendente da equipe (HU025 CA2). */
export async function cancelarTransferencia(
  _prev: TransferenciaState,
  formData: FormData,
): Promise<TransferenciaState> {
  const user = await getSessionUser();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };
  if ((await getPapel()) !== "dono") {
    return { erro: "Somente o dono pode cancelar." };
  }
  const equipeId = String(formData.get("equipeId") ?? "");
  if (equipeId.length === 0) return { erro: "Equipe invalida." };
  if (!(await equipeEhDoDono(equipeId, user.id))) {
    return { erro: "Voce nao e o dono desta equipe." };
  }

  const db = createSupabaseAdminClient();
  const { error } = await db
    .from("transferencias")
    .update({ status: "cancelada", resolvido_em: new Date().toISOString() })
    .eq("equipe_id", equipeId)
    .eq("status", "pendente");
  if (error) {
    return { erro: `Nao foi possivel cancelar: ${error.message}` };
  }

  revalidatePath(`/club/${equipeId}/transferencia`);
  return { ok: true };
}

/**
 * Destinatario aceita a transferencia (HU039 CA2): assume a equipe e o dono
 * anterior perde o acesso. So o destinatario da solicitacao pendente pode.
 */
export async function aceitarTransferencia(
  _prev: TransferenciaState,
  formData: FormData,
): Promise<TransferenciaState> {
  const user = await getSessionUser();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };
  if ((await getPapel()) !== "dono") {
    return { erro: "Somente um dono pode aceitar." };
  }
  const transferenciaId = String(formData.get("transferenciaId") ?? "");
  if (transferenciaId.length === 0) return { erro: "Solicitacao invalida." };

  const db = createSupabaseAdminClient();
  const { data: t } = await db
    .from("transferencias")
    .select("id, equipe_id, destinatario_id, status")
    .eq("id", transferenciaId)
    .maybeSingle();
  if (!t || t.status !== "pendente") {
    return { erro: "Solicitacao nao esta mais disponivel." };
  }
  if ((t.destinatario_id as string) !== user.id) {
    return { erro: "Esta solicitacao nao e para voce." };
  }

  const equipeId = t.equipe_id as string;
  const agora = new Date().toISOString();

  // O novo dono nao herda o token de acesso por IA: revoga antes de trocar.
  const revogado = await revogarTokenMcpAoMudarDono(equipeId);
  if (!revogado.ok) return { erro: ERRO_REVOGAR_MCP };

  const { error: eqErr } = await db
    .from("equipes")
    .update({ dono_id: user.id, atualizado_em: agora })
    .eq("id", equipeId);
  if (eqErr) return { erro: `Nao foi possivel assumir: ${eqErr.message}` };

  await db
    .from("transferencias")
    .update({ status: "aceita", resolvido_em: agora })
    .eq("id", transferenciaId);

  revalidatePath("/club");
  return { ok: true };
}

/** Destinatario recusa a transferencia (HU039 CA3). */
export async function recusarTransferencia(
  _prev: TransferenciaState,
  formData: FormData,
): Promise<TransferenciaState> {
  const user = await getSessionUser();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };
  if ((await getPapel()) !== "dono") {
    return { erro: "Somente um dono pode recusar." };
  }
  const transferenciaId = String(formData.get("transferenciaId") ?? "");
  if (transferenciaId.length === 0) return { erro: "Solicitacao invalida." };

  const db = createSupabaseAdminClient();
  const { data: t } = await db
    .from("transferencias")
    .select("id, destinatario_id, status")
    .eq("id", transferenciaId)
    .maybeSingle();
  if (!t || t.status !== "pendente") {
    return { erro: "Solicitacao nao esta mais disponivel." };
  }
  if ((t.destinatario_id as string) !== user.id) {
    return { erro: "Esta solicitacao nao e para voce." };
  }

  await db
    .from("transferencias")
    .update({ status: "recusada", resolvido_em: new Date().toISOString() })
    .eq("id", transferenciaId);

  revalidatePath("/club");
  return { ok: true };
}
