import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type StatusAbandono = "sem_indicio" | "pendente" | "confirmada";

export type PartidaDoClube = {
  matchId: string;
  jogadaEm: string | null;
  timestampEpoch: number | null;
  matchType: string | null;
  adversarioNome: string | null;
  adversarioClubId: number | null;
  gols: number;
  golsContra: number;
  resultado: "V" | "E" | "D" | null;
  editado: boolean;
  statusAbandono: StatusAbandono;
  maiorTempoJogado: number;
};

type PartidaRow = {
  match_id: string;
  gols: number | null;
  gols_contra: number | null;
  resultado: "V" | "E" | "D" | null;
  adversario_nome: string | null;
  adversario_club_id: number | null;
  editado: boolean | null;
  status_abandono: StatusAbandono | null;
  partidas: {
    timestamp_epoch: number | null;
    jogada_em: string | null;
    match_type: string | null;
  } | null;
};

/**
 * Partidas de uma equipe (por equipe_id), da mais recente para a mais antiga.
 * Exclui partidas removidas (RN02). Server-only: usa service role e nunca
 * confia em id vindo do cliente (o chamador valida a posse via equipeEhDoDono).
 */
export async function listarPartidasDoClube(
  equipeId: string,
): Promise<PartidaDoClube[]> {
  const db = createSupabaseAdminClient();

  const { data } = await db
    .from("partida_clube")
    .select(
      "match_id, gols, gols_contra, resultado, adversario_nome, adversario_club_id, editado, status_abandono, partidas!inner(timestamp_epoch, jogada_em, match_type)",
    )
    .eq("equipe_id", equipeId)
    .eq("removido", false);

  const linhas = (data ?? []) as unknown as PartidaRow[];
  if (linhas.length === 0) return [];

  // Maior tempo jogado por partida (persona humana com mais segundos em campo).
  const matchIds = linhas.map((l) => l.match_id);
  const { data: jogadores } = await db
    .from("partida_jogador")
    .select("match_id, seconds_played")
    .in("match_id", matchIds)
    .eq("equipe_id", equipeId);

  const maiorTempoPorMatch = new Map<string, number>();
  for (const j of (jogadores ?? []) as {
    match_id: string;
    seconds_played: number | null;
  }[]) {
    const atual = maiorTempoPorMatch.get(j.match_id) ?? 0;
    const seg = j.seconds_played ?? 0;
    if (seg > atual) maiorTempoPorMatch.set(j.match_id, seg);
  }

  const partidas: PartidaDoClube[] = linhas.map((l) => ({
    matchId: l.match_id,
    jogadaEm: l.partidas?.jogada_em ?? null,
    timestampEpoch: l.partidas?.timestamp_epoch ?? null,
    matchType: l.partidas?.match_type ?? null,
    adversarioNome: l.adversario_nome,
    adversarioClubId: l.adversario_club_id,
    gols: l.gols ?? 0,
    golsContra: l.gols_contra ?? 0,
    resultado: l.resultado,
    editado: l.editado ?? false,
    statusAbandono: l.status_abandono ?? "sem_indicio",
    maiorTempoJogado: maiorTempoPorMatch.get(l.match_id) ?? 0,
  }));

  // CA1: mais recente para a mais antiga.
  partidas.sort(
    (a, b) => (b.timestampEpoch ?? 0) - (a.timestampEpoch ?? 0),
  );

  return partidas;
}

export type JogadorDaPartida = {
  personaId: string;
  playername: string | null;
  pos: string | null;
  gols: number;
  assistencias: number;
  secondsPlayed: number;
};

export type DetalhePartida = PartidaDoClube & {
  clubId: number;
  jogadores: JogadorDaPartida[];
  /** Jogadores humanos do time adversario (quando ha club_id do adversario). */
  jogadoresAdversario: JogadorDaPartida[];
};

type DetalheRow = PartidaRow & { club_id: number };

/**
 * Detalhe de uma partida do clube (para consulta e correcao - HU007).
 * Traz o placar do clube, os metadados da partida e a lista de jogadores
 * humanos do clube. Server-only via service role; retorna null se a partida
 * nao existir para a equipe ou estiver removida (RN01/RN02).
 */
export async function buscarPartidaDoClube(
  equipeId: string,
  matchId: string,
): Promise<DetalhePartida | null> {
  const db = createSupabaseAdminClient();

  const { data } = await db
    .from("partida_clube")
    .select(
      "match_id, club_id, gols, gols_contra, resultado, adversario_nome, adversario_club_id, editado, status_abandono, partidas!inner(timestamp_epoch, jogada_em, match_type)",
    )
    .eq("equipe_id", equipeId)
    .eq("match_id", matchId)
    .eq("removido", false)
    .maybeSingle();

  const linha = data as unknown as DetalheRow | null;
  if (!linha) return null;

  const { data: jogadoresData } = await db
    .from("partida_jogador")
    .select("persona_id, playername, pos, gols, assistencias, seconds_played")
    .eq("equipe_id", equipeId)
    .eq("match_id", matchId)
    .eq("removido", false)
    .order("seconds_played", { ascending: false });

  const jogadores: JogadorDaPartida[] = (
    (jogadoresData ?? []) as {
      persona_id: number | string;
      playername: string | null;
      pos: string | null;
      gols: number | null;
      assistencias: number | null;
      seconds_played: number | null;
    }[]
  ).map((j) => ({
    personaId: String(j.persona_id),
    playername: j.playername,
    pos: j.pos,
    gols: j.gols ?? 0,
    assistencias: j.assistencias ?? 0,
    secondsPlayed: j.seconds_played ?? 0,
  }));

  const maiorTempoJogado = jogadores.reduce(
    (max, j) => (j.secondsPlayed > max ? j.secondsPlayed : max),
    0,
  );

  // Jogadores do adversario: mesma partida, mas pelo club_id do adversario.
  // O adversario nao e uma equipe cadastrada (equipe_id null), por isso
  // filtramos por club_id em vez de equipe_id. Util para conferir/corrigir o
  // placar olhando gols e assistencias do outro time.
  let jogadoresAdversario: JogadorDaPartida[] = [];
  if (linha.adversario_club_id != null) {
    const { data: advData } = await db
      .from("partida_jogador")
      .select("persona_id, playername, pos, gols, assistencias, seconds_played")
      .eq("match_id", matchId)
      .eq("club_id", linha.adversario_club_id)
      .eq("removido", false)
      .order("gols", { ascending: false })
      .order("seconds_played", { ascending: false });

    jogadoresAdversario = (
      (advData ?? []) as {
        persona_id: number | string;
        playername: string | null;
        pos: string | null;
        gols: number | null;
        assistencias: number | null;
        seconds_played: number | null;
      }[]
    ).map((j) => ({
      personaId: String(j.persona_id),
      playername: j.playername,
      pos: j.pos,
      gols: j.gols ?? 0,
      assistencias: j.assistencias ?? 0,
      secondsPlayed: j.seconds_played ?? 0,
    }));
  }

  return {
    matchId: linha.match_id,
    clubId: linha.club_id,
    jogadaEm: linha.partidas?.jogada_em ?? null,
    timestampEpoch: linha.partidas?.timestamp_epoch ?? null,
    matchType: linha.partidas?.match_type ?? null,
    adversarioNome: linha.adversario_nome,
    adversarioClubId: linha.adversario_club_id,
    gols: linha.gols ?? 0,
    golsContra: linha.gols_contra ?? 0,
    resultado: linha.resultado,
    editado: linha.editado ?? false,
    statusAbandono: linha.status_abandono ?? "sem_indicio",
    maiorTempoJogado,
    jogadores,
    jogadoresAdversario,
  };
}
