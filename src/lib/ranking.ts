import "server-only";

import { createSupabaseAnonClient } from "@/lib/supabase/server";

export type TipoRanking = "temporada" | "historico";

export type LinhaRanking = {
  rank: number;
  clubId: number;
  clubName: string | null;
  skillRating: number | null;
  divisao: number | null;
  wins: number;
  ties: number;
  losses: number;
  goals: number;
  goalsAgainst: number;
};

export type Ranking = {
  tipo: TipoRanking;
  atualizadoEm: string | null; // data do snapshot
  linhas: LinhaRanking[];
  clubeNoTop: boolean;
  posicaoDoClube: number | null;
};

type RankingRow = {
  rank: number;
  club_id: number;
  club_name: string | null;
  skill_rating: number | null;
  divisao: number | null;
  wins: number | null;
  ties: number | null;
  losses: number | null;
  goals: number | null;
  goals_against: number | null;
};

/**
 * Ranking publico (HU017). Usa a data mais recente do tipo pedido e ordena
 * por rank. Marca a posicao do clube atual (se estiver no top). Leitura anon.
 */
export async function carregarRanking(
  tipo: TipoRanking,
  clubId: number,
): Promise<Ranking> {
  const db = createSupabaseAnonClient();

  // Data mais recente disponivel para o tipo.
  const { data: ultima } = await db
    .from("snapshot_ranking")
    .select("data")
    .eq("tipo", tipo)
    .order("data", { ascending: false })
    .limit(1)
    .maybeSingle();

  const dataRef = (ultima?.data as string | null) ?? null;
  if (!dataRef) {
    return {
      tipo,
      atualizadoEm: null,
      linhas: [],
      clubeNoTop: false,
      posicaoDoClube: null,
    };
  }

  const { data } = await db
    .from("snapshot_ranking")
    .select(
      "rank, club_id, club_name, skill_rating, divisao, wins, ties, losses, goals, goals_against",
    )
    .eq("tipo", tipo)
    .eq("data", dataRef)
    .order("rank", { ascending: true });

  const linhas: LinhaRanking[] = ((data ?? []) as RankingRow[]).map((r) => ({
    rank: r.rank,
    clubId: r.club_id,
    clubName: r.club_name,
    skillRating: r.skill_rating,
    divisao: r.divisao,
    wins: r.wins ?? 0,
    ties: r.ties ?? 0,
    losses: r.losses ?? 0,
    goals: r.goals ?? 0,
    goalsAgainst: r.goals_against ?? 0,
  }));

  const doClube = linhas.find((l) => l.clubId === clubId) ?? null;

  return {
    tipo,
    atualizadoEm: dataRef,
    linhas,
    clubeNoTop: doClube !== null,
    posicaoDoClube: doClube?.rank ?? null,
  };
}
