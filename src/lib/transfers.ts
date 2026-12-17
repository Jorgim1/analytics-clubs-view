import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type SolicitacaoRecebida = {
  id: string;
  equipeId: string;
  equipeNome: string;
  donoAtualEmail: string | null;
};

export type PendenteDaEquipe = {
  id: string;
  destinatarioEmail: string | null;
  criadoEm: string;
};

function nomeDaEquipe(e: {
  nome_oficial: string | null;
  nome_cadastro: string | null;
}): string {
  return e.nome_oficial ?? e.nome_cadastro ?? "Equipe";
}

/** Solicitacoes pendentes recebidas pelo usuario (destinatario) - HU039 CA1. */
export async function solicitacoesRecebidas(
  userId: string,
): Promise<SolicitacaoRecebida[]> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("transferencias")
    .select("id, equipe_id, dono_atual_id")
    .eq("destinatario_id", userId)
    .eq("status", "pendente")
    .order("criado_em", { ascending: false });

  const linhas = (data ?? []) as {
    id: string;
    equipe_id: string;
    dono_atual_id: string | null;
  }[];
  if (linhas.length === 0) return [];

  const equipeIds = [...new Set(linhas.map((l) => l.equipe_id))];
  const donoIds = [
    ...new Set(linhas.map((l) => l.dono_atual_id).filter(Boolean)),
  ] as string[];

  const { data: equipes } = await db
    .from("equipes")
    .select("id, nome_oficial, nome_cadastro")
    .in("id", equipeIds);
  const nomePorEquipe = new Map(
    (equipes ?? []).map((e) => [e.id as string, nomeDaEquipe(e)]),
  );

  const emailPorDono = new Map<string, string>();
  if (donoIds.length > 0) {
    const { data: perfis } = await db
      .from("perfis")
      .select("id, email")
      .in("id", donoIds);
    for (const p of perfis ?? [])
      emailPorDono.set(p.id as string, p.email as string);
  }

  return linhas.map((l) => ({
    id: l.id,
    equipeId: l.equipe_id,
    equipeNome: nomePorEquipe.get(l.equipe_id) ?? "Equipe",
    donoAtualEmail: l.dono_atual_id
      ? emailPorDono.get(l.dono_atual_id) ?? null
      : null,
  }));
}

/** Transferencia pendente de uma equipe (para o dono ver/cancelar) - HU025. */
export async function transferenciaPendenteDaEquipe(
  equipeId: string,
): Promise<PendenteDaEquipe | null> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("transferencias")
    .select("id, destinatario_id, criado_em")
    .eq("equipe_id", equipeId)
    .eq("status", "pendente")
    .maybeSingle();
  if (!data) return null;

  let destinatarioEmail: string | null = null;
  const destId = (data.destinatario_id as string | null) ?? null;
  if (destId) {
    const { data: perfil } = await db
      .from("perfis")
      .select("email")
      .eq("id", destId)
      .maybeSingle();
    destinatarioEmail = (perfil?.email as string | null) ?? null;
  }

  return {
    id: data.id as string,
    destinatarioEmail,
    criadoEm: data.criado_em as string,
  };
}
