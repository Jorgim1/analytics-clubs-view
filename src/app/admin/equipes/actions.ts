"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/auth";
import { revogarTokenMcpAoMudarDono } from "@/lib/mcp-token";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const ERRO_REVOGAR_MCP =
  "Não foi possível revogar o acesso por IA do clube agora. Nada foi alterado. Tente novamente.";

export type CadastroState = { erro?: string };

export async function cadastrarEquipe(
  _prev: CadastroState,
  formData: FormData,
): Promise<CadastroState> {
  await requireAdmin();

  const nome = String(formData.get("nome") ?? "").trim();
  if (nome.length === 0) {
    return { erro: "Informe o nome do clube." };
  }

  const db = createSupabaseAdminClient();
  const { error } = await db.from("equipes").insert({
    nome_cadastro: nome,
    platform: "common-gen5",
    status_identificacao: "aguardando_identificacao",
  });

  if (error) {
    // 23505 = violacao de unique (equipes_nome_ativo_uidx): nome ja ativo (CA3)
    if (error.code === "23505") {
      return { erro: "Ja existe uma equipe ativa com esse nome." };
    }
    return { erro: `Nao foi possivel cadastrar: ${error.message}` };
  }

  revalidatePath("/admin/equipes");
  redirect("/admin/equipes");
}

export type EditNomeState = { erro?: string; ok?: boolean };

/** Altera o nome da equipe (HU019 CA1). */
export async function editarNome(
  _prev: EditNomeState,
  formData: FormData,
): Promise<EditNomeState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const nome = String(formData.get("nome") ?? "").trim();
  if (id.length === 0) return { erro: "Equipe invalida." };
  if (nome.length === 0) return { erro: "Informe o nome do clube." };

  const db = createSupabaseAdminClient();
  const { error } = await db
    .from("equipes")
    .update({ nome_cadastro: nome, atualizado_em: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return { erro: "Ja existe uma equipe ativa com esse nome." };
    }
    return { erro: `Nao foi possivel salvar: ${error.message}` };
  }
  revalidatePath("/admin/equipes");
  revalidatePath(`/admin/equipes/${id}`);
  return { ok: true };
}

export type ClubIdState = {
  erro?: string;
  ok?: boolean;
  precisaConfirmar?: boolean;
  alerta?: string;
};

/** Define/troca o clubId da equipe (HU019 CA2/CA3/CA4/CA5). */
export async function definirClubId(
  _prev: ClubIdState,
  formData: FormData,
): Promise<ClubIdState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const clubIdRaw = String(formData.get("clubId") ?? "").trim();
  const confirmar = String(formData.get("confirmar") ?? "") === "1";

  if (id.length === 0) return { erro: "Equipe invalida." };
  // clubId deve ser numerico (CA5)
  if (!/^\d+$/.test(clubIdRaw)) {
    return { erro: "O clubId deve ser um numero." };
  }
  const novoClubId = Number(clubIdRaw);

  const db = createSupabaseAdminClient();

  // Equipe atual
  const { data: equipe, error: eqErr } = await db
    .from("equipes")
    .select("id, club_id")
    .eq("id", id)
    .single();
  if (eqErr || !equipe) return { erro: "Equipe nao encontrada." };

  const clubIdAtual = equipe.club_id as number | null;
  const trocando = clubIdAtual !== null && clubIdAtual !== novoClubId;

  // clubId ja usado por outra equipe ativa (CA5)
  const { data: emUso } = await db
    .from("equipes")
    .select("id")
    .eq("club_id", novoClubId)
    .eq("excluida", false)
    .neq("id", id);
  if ((emUso ?? []).length > 0) {
    return { erro: "Este clubId ja esta em uso por outra equipe ativa." };
  }

  // Se ja tem partidas e esta trocando, exige confirmacao (CA3)
  if (trocando && !confirmar) {
    const { count } = await db
      .from("partida_clube")
      .select("*", { count: "exact", head: true })
      .eq("equipe_id", id);
    if ((count ?? 0) > 0) {
      return {
        precisaConfirmar: true,
        alerta:
          `Esta equipe ja tem ${count} registro(s) de partida no clubId ${clubIdAtual}. ` +
          "O clube pode ter sido recriado no jogo com outro ID. As partidas antigas " +
          "continuam no historico e o endereco antigo passa a redirecionar. Confirmar a troca?",
      };
    }
  }

  // Grava o novo clubId e marca como identificada (CA2)
  const { error: upErr } = await db
    .from("equipes")
    .update({
      club_id: novoClubId,
      status_identificacao: "identificada",
      motivo_pendencia: null,
      atualizado_em: new Date().toISOString(),
    })
    .eq("id", id);
  if (upErr) {
    if (upErr.code === "23505") {
      return { erro: "Este clubId ja esta em uso por outra equipe ativa." };
    }
    return { erro: `Nao foi possivel salvar: ${upErr.message}` };
  }

  // Historico de clubId para redirecionar /club-id antigos (CA4)
  if (trocando && clubIdAtual !== null) {
    await db
      .from("equipe_club_ids")
      .update({ ativo: false })
      .eq("equipe_id", id)
      .eq("club_id", clubIdAtual);
  }
  // Registra o novo clubId como ativo (se ainda nao houver)
  const { data: jaExiste } = await db
    .from("equipe_club_ids")
    .select("id")
    .eq("equipe_id", id)
    .eq("club_id", novoClubId);
  if ((jaExiste ?? []).length === 0) {
    await db
      .from("equipe_club_ids")
      .insert({ equipe_id: id, club_id: novoClubId, ativo: true });
  } else {
    await db
      .from("equipe_club_ids")
      .update({ ativo: true })
      .eq("equipe_id", id)
      .eq("club_id", novoClubId);
  }

  revalidatePath("/admin/equipes");
  revalidatePath(`/admin/equipes/${id}`);
  return { ok: true };
}

export type DefinirDonoState = {
  erro?: string;
  ok?: boolean;
  precisaConfirmar?: boolean;
  alerta?: string;
};

/**
 * Define, troca ou remove o dono de uma equipe (HU021). Escolhe um usuario
 * ja cadastrado com papel dono. Se a equipe ja tinha dono e ha mudanca,
 * exige confirmacao (CA2). donoId vazio = deixar sem dono (CA3).
 */
export async function definirDono(
  _prev: DefinirDonoState,
  formData: FormData,
): Promise<DefinirDonoState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const donoId = String(formData.get("donoId") ?? "").trim();
  const confirmar = String(formData.get("confirmar") ?? "") === "1";
  if (id.length === 0) return { erro: "Equipe invalida." };

  const db = createSupabaseAdminClient();

  const { data: equipe, error: eqErr } = await db
    .from("equipes")
    .select("id, dono_id")
    .eq("id", id)
    .single();
  if (eqErr || !equipe) return { erro: "Equipe nao encontrada." };
  const donoAtual = (equipe.dono_id as string | null) ?? null;
  const novoDono = donoId.length > 0 ? donoId : null;

  // Sem mudanca real.
  if (donoAtual === novoDono) {
    return { ok: true };
  }

  // Se o novo dono foi informado, precisa existir com papel dono.
  if (novoDono) {
    const { data: perfil } = await db
      .from("perfis")
      .select("id, papel")
      .eq("id", novoDono)
      .maybeSingle();
    if (!perfil || (perfil.papel as string) !== "dono") {
      return { erro: "Selecione um usuario dono valido." };
    }
  }

  // Trocar/remover um dono existente exige confirmacao (CA2).
  if (donoAtual !== null && !confirmar) {
    return {
      precisaConfirmar: true,
      alerta: novoDono
        ? "Esta equipe ja tem um dono. Ao confirmar, o dono anterior perde o acesso a ela e o novo dono assume."
        : "Esta equipe ja tem um dono. Ao confirmar, ela fica sem dono e o dono anterior perde o acesso.",
    };
  }

  // Troca de dono: o token de acesso por IA do clube nao e herdado.
  const revogado = await revogarTokenMcpAoMudarDono(id);
  if (!revogado.ok) return { erro: ERRO_REVOGAR_MCP };

  const { error: upErr } = await db
    .from("equipes")
    .update({ dono_id: novoDono, atualizado_em: new Date().toISOString() })
    .eq("id", id);
  if (upErr) {
    return { erro: `Nao foi possivel salvar o dono: ${upErr.message}` };
  }

  revalidatePath("/admin/equipes");
  revalidatePath(`/admin/equipes/${id}`);
  return { ok: true };
}

export type ExclusaoState = {
  erro?: string;
  ok?: boolean;
  precisaConfirmar?: boolean;
};

/**
 * Exclui logicamente uma equipe (HU020). Exige confirmacao (CA1). A equipe
 * deixa de ser coletada, sua pagina publica some e o dono perde o acesso a
 * ela (tudo derivado da flag excluida). Partidas/snapshots permanecem (CA5).
 */
export async function excluirEquipe(
  _prev: ExclusaoState,
  formData: FormData,
): Promise<ExclusaoState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const confirmar = String(formData.get("confirmar") ?? "") === "1";
  if (id.length === 0) return { erro: "Equipe invalida." };
  if (!confirmar) return { precisaConfirmar: true };

  // Equipe excluida nao responde: revoga o token de acesso por IA antes.
  const revogado = await revogarTokenMcpAoMudarDono(id);
  if (!revogado.ok) return { erro: ERRO_REVOGAR_MCP };

  const db = createSupabaseAdminClient();
  const { error } = await db
    .from("equipes")
    .update({ excluida: true, atualizado_em: new Date().toISOString() })
    .eq("id", id);
  if (error) {
    return { erro: `Nao foi possivel excluir: ${error.message}` };
  }

  revalidatePath("/admin/equipes");
  revalidatePath(`/admin/equipes/${id}`);
  return { ok: true };
}

/**
 * Reativa uma equipe excluida (HU026). Exige confirmacao (CA1). Volta a ser
 * coletada e a pagina publica reaparece; o historico e preservado (CA2/CA3).
 */
export async function reativarEquipe(
  _prev: ExclusaoState,
  formData: FormData,
): Promise<ExclusaoState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const confirmar = String(formData.get("confirmar") ?? "") === "1";
  if (id.length === 0) return { erro: "Equipe invalida." };
  if (!confirmar) return { precisaConfirmar: true };

  const db = createSupabaseAdminClient();

  // Se a equipe tem clubId, ele nao pode colidir com outra equipe ativa.
  const { data: equipe } = await db
    .from("equipes")
    .select("id, club_id")
    .eq("id", id)
    .single();
  const clubId = (equipe?.club_id as number | null) ?? null;
  if (clubId !== null) {
    const { data: emUso } = await db
      .from("equipes")
      .select("id")
      .eq("club_id", clubId)
      .eq("excluida", false)
      .neq("id", id);
    if ((emUso ?? []).length > 0) {
      return {
        erro:
          "O clubId desta equipe ja esta em uso por outra equipe ativa. Ajuste antes de reativar.",
      };
    }
  }

  const { error } = await db
    .from("equipes")
    .update({ excluida: false, atualizado_em: new Date().toISOString() })
    .eq("id", id);
  if (error) {
    return { erro: `Nao foi possivel reativar: ${error.message}` };
  }

  revalidatePath("/admin/equipes");
  revalidatePath(`/admin/equipes/${id}`);
  return { ok: true };
}
