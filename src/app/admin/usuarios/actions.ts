"use server";

import { randomBytes } from "node:crypto";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth";
import { revogarTokenMcpAoMudarDono } from "@/lib/mcp-token";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type NovoDonoState = {
  erro?: string;
  ok?: boolean;
  email?: string;
  senhaProvisoria?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Senha provisoria forte (o dono troca depois). */
function gerarSenhaProvisoria(): string {
  // 18 bytes -> base64url, com um sufixo para garantir variedade.
  return randomBytes(18).toString("base64url") + "9Aa!";
}

export async function cadastrarDono(
  _prev: NovoDonoState,
  formData: FormData,
): Promise<NovoDonoState> {
  await requireAdmin();

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const equipeId = String(formData.get("equipeId") ?? "").trim();

  if (!EMAIL_RE.test(email)) {
    return { erro: "Informe um e-mail valido." };
  }
  if (equipeId.length === 0) {
    return { erro: "Selecione a equipe do dono." };
  }

  const db = createSupabaseAdminClient();
  const senhaProvisoria = gerarSenhaProvisoria();

  // Cria o usuario ja confirmado, com senha provisoria (CA1/CA2).
  const { data: created, error: createErr } = await db.auth.admin.createUser({
    email,
    password: senhaProvisoria,
    email_confirm: true,
  });

  if (createErr) {
    const msg = createErr.message.toLowerCase();
    // E-mail ja existente (CA3): orienta a usar a definicao de dono (HU021).
    if (msg.includes("already") || msg.includes("exist") || createErr.status === 422) {
      return {
        erro:
          "Ja existe um usuario com esse e-mail. Para vincula-lo a uma equipe, use \"Definir dono\" (HU021).",
      };
    }
    return { erro: `Nao foi possivel criar o usuario: ${createErr.message}` };
  }

  const userId = created.user?.id;
  if (!userId) {
    return { erro: "Usuario criado, mas o identificador nao foi retornado." };
  }

  // Garante o perfil com papel dono (o trigger ja faz isso; upsert cobre corrida).
  await db
    .from("perfis")
    .upsert({ id: userId, email, papel: "dono" }, { onConflict: "id" });

  // A equipe pode ja ter dono: o token de acesso por IA nao e herdado.
  const revogado = await revogarTokenMcpAoMudarDono(equipeId);
  if (!revogado.ok) {
    return {
      erro: "Usuário criado, mas não foi possível vincular à equipe agora. Use 'Definir dono' para vinculá-lo.",
    };
  }

  // Vincula o dono a equipe selecionada (CA4).
  const { error: vincErr } = await db
    .from("equipes")
    .update({ dono_id: userId, atualizado_em: new Date().toISOString() })
    .eq("id", equipeId)
    .eq("excluida", false);

  if (vincErr) {
    return {
      erro: `Usuario criado, mas nao foi possivel vincular a equipe: ${vincErr.message}`,
    };
  }

  revalidatePath("/admin/equipes");
  return { ok: true, email, senhaProvisoria };
}
