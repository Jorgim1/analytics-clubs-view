import "server-only";

import { createSupabaseAnonClient } from "@/lib/supabase/server";

export type PosChave = "goalkeeper" | "defender" | "midfielder" | "forward";

export type JogadorAgregado = {
  personaId: string;
  playername: string;
  posicaoMaisJogada: string | null; // valor cru (ex.: goalkeeper)
  ehGoleiro: boolean;
  jogos: number;
  gols: number;
  assistencias: number;
  gaPorJogo: number;
  notaMedia: number;
  craque: number; // soma de mom
  conversaoChutes: number; // %
  precisaoPasse: number; // %
  desarmesCertos: number;
  aproveitamento: number; // %
  // Goleiro
  defesas: number;
  golsSofridos: number;
  cleanSheets: number;
  defesasPorJogo: number;
};

type ResultadoRow = {
  match_id: string;
  resultado: "V" | "E" | "D" | null;
  adversario_nome: string | null;
  gols: number | null;
  gols_contra: number | null;
  partidas: { timestamp_epoch: number | null; jogada_em: string | null } | null;
};

type JogadorRow = {
  match_id: string;
  persona_id: number | string;
  playername: string | null;
  pos: string | null;
  rating: number | null;
  gols: number | null;
  assistencias: number | null;
  chutes: number | null;
  passes_certos: number | null;
  passes_tentados: number | null;
  desarmes_certos: number | null;
  defesas: number | null;
  gols_sofridos: number | null;
  clean_sheet_def: number | null;
  clean_sheet_gk: number | null;
  mom: number | null;
};

function pct(n: number, d: number): number {
  if (d <= 0) return 0;
  return Math.round((n / d) * 100);
}

type Acc = {
  personaId: string;
  playername: string;
  playernameOrdem: number;
  jogos: number;
  gols: number;
  assistencias: number;
  somaRating: number;
  craque: number;
  chutes: number;
  passesCertos: number;
  passesTentados: number;
  desarmesCertos: number;
  defesas: number;
  golsSofridos: number;
  cleanSheets: number;
  posContagem: Map<string, number>;
  v: number;
  e: number;
  d: number;
};

function novoAcc(personaId: string, playername: string, ordem: number): Acc {
  return {
    personaId,
    playername,
    playernameOrdem: ordem,
    jogos: 0,
    gols: 0,
    assistencias: 0,
    somaRating: 0,
    craque: 0,
    chutes: 0,
    passesCertos: 0,
    passesTentados: 0,
    desarmesCertos: 0,
    defesas: 0,
    golsSofridos: 0,
    cleanSheets: 0,
    posContagem: new Map(),
    v: 0,
    e: 0,
    d: 0,
  };
}

function acumular(
  a: Acc,
  r: JogadorRow,
  ordem: number,
  resultado: "V" | "E" | "D" | undefined,
) {
  a.jogos += 1;
  a.gols += r.gols ?? 0;
  a.assistencias += r.assistencias ?? 0;
  a.somaRating += r.rating ?? 0;
  a.craque += r.mom ?? 0;
  a.chutes += r.chutes ?? 0;
  a.passesCertos += r.passes_certos ?? 0;
  a.passesTentados += r.passes_tentados ?? 0;
  a.desarmesCertos += r.desarmes_certos ?? 0;
  a.defesas += r.defesas ?? 0;
  a.golsSofridos += r.gols_sofridos ?? 0;
  if ((r.clean_sheet_def ?? 0) > 0 || (r.clean_sheet_gk ?? 0) > 0) {
    a.cleanSheets += 1;
  }
  if (r.pos) {
    a.posContagem.set(r.pos, (a.posContagem.get(r.pos) ?? 0) + 1);
  }
  if (resultado === "V") a.v += 1;
  else if (resultado === "E") a.e += 1;
  else if (resultado === "D") a.d += 1;
  if (ordem < a.playernameOrdem && r.playername) {
    a.playername = r.playername;
    a.playernameOrdem = ordem;
  }
}

function posicaoMaisJogadaDe(a: Acc): string | null {
  let posicao: string | null = null;
  let maior = -1;
  for (const [pos, qtd] of a.posContagem) {
    if (qtd > maior) {
      maior = qtd;
      posicao = pos;
    }
  }
  return posicao;
}

function finalizarAgregado(a: Acc): JogadorAgregado {
  const posicaoMaisJogada = posicaoMaisJogadaDe(a);
  const ehGoleiro =
    (posicaoMaisJogada ?? "").toLowerCase() === "goalkeeper" || a.defesas > 0;
  return {
    personaId: a.personaId,
    playername: a.playername,
    posicaoMaisJogada,
    ehGoleiro,
    jogos: a.jogos,
    gols: a.gols,
    assistencias: a.assistencias,
    gaPorJogo:
      a.jogos > 0
        ? Math.round(((a.gols + a.assistencias) / a.jogos) * 100) / 100
        : 0,
    notaMedia:
      a.jogos > 0 ? Math.round((a.somaRating / a.jogos) * 10) / 10 : 0,
    craque: a.craque,
    conversaoChutes: pct(a.gols, a.chutes),
    precisaoPasse: pct(a.passesCertos, a.passesTentados),
    desarmesCertos: a.desarmesCertos,
    aproveitamento:
      a.jogos > 0 ? Math.round(((3 * a.v + a.e) / (3 * a.jogos)) * 100) : 0,
    defesas: a.defesas,
    golsSofridos: a.golsSofridos,
    cleanSheets: a.cleanSheets,
    defesasPorJogo:
      a.jogos > 0 ? Math.round((a.defesas / a.jogos) * 100) / 100 : 0,
  };
}

async function carregarBaseContabilizada(
  equipeId: string,
  ultimosN?: number | null,
) {
  const db = createSupabaseAnonClient();
  const { data: pcData } = await db
    .from("partida_clube")
    .select(
      "match_id, resultado, adversario_nome, gols, gols_contra, partidas!inner(timestamp_epoch, jogada_em)",
    )
    .eq("equipe_id", equipeId)
    .eq("removido", false)
    .in("status_abandono", ["sem_indicio", "confirmada"]);
  let partidas = (pcData ?? []) as unknown as ResultadoRow[];
  // Corte "ultimos N jogos": ordena desc por timestamp e mantem os N primeiros,
  // antes de derivar os matchIds (propaga o filtro para partida_jogador).
  if (ultimosN && ultimosN > 0) {
    partidas = [...partidas]
      .sort(
        (a, b) =>
          (b.partidas?.timestamp_epoch ?? 0) -
          (a.partidas?.timestamp_epoch ?? 0),
      )
      .slice(0, ultimosN);
  }
  return { db, partidas };
}

/**
 * Estatisticas acumuladas por jogador do clube (HU015). Agrupa por persona_id
 * (so humanos, RN01), usando apenas partidas contabilizadas (removido=false e
 * abandono resolvido, CA5) e os valores corrigidos gravados na base.
 */
export async function carregarEstatisticasJogadores(
  equipeId: string,
  ultimosN?: number | null,
): Promise<JogadorAgregado[]> {
  const { db, partidas } = await carregarBaseContabilizada(equipeId, ultimosN);
  if (partidas.length === 0) return [];

  const resultadoPorMatch = new Map<string, "V" | "E" | "D">();
  for (const p of partidas) {
    if (p.resultado) resultadoPorMatch.set(p.match_id, p.resultado);
  }
  const ordenadas = [...partidas].sort(
    (a, b) =>
      (b.partidas?.timestamp_epoch ?? 0) - (a.partidas?.timestamp_epoch ?? 0),
  );
  const ordemPorMatch = new Map(
    ordenadas.map((p, i) => [p.match_id, i] as const),
  );

  const matchIds = partidas.map((p) => p.match_id);
  const { data: jgData } = await db
    .from("partida_jogador")
    .select(
      "match_id, persona_id, playername, pos, rating, gols, assistencias, chutes, passes_certos, passes_tentados, desarmes_certos, defesas, gols_sofridos, clean_sheet_def, clean_sheet_gk, mom",
    )
    .eq("equipe_id", equipeId)
    .eq("removido", false)
    .in("match_id", matchIds);

  const rows = (jgData ?? []) as JogadorRow[];
  const mapa = new Map<string, Acc>();
  for (const r of rows) {
    const personaId = String(r.persona_id);
    const ordem = ordemPorMatch.get(r.match_id) ?? Number.MAX_SAFE_INTEGER;
    let a = mapa.get(personaId);
    if (!a) {
      a = novoAcc(personaId, r.playername ?? "Jogador", ordem);
      mapa.set(personaId, a);
    }
    acumular(a, r, ordem, resultadoPorMatch.get(r.match_id));
  }

  const resultado = [...mapa.values()].map(finalizarAgregado);
  resultado.sort((x, y) => y.jogos - x.jogos || y.notaMedia - x.notaMedia);
  return resultado;
}

export type PontoSerie = {
  matchId: string;
  data: string | null;
  rating: number;
  gols: number;
  assistencias: number;
};

export type ItemUltimaPartida = {
  matchId: string;
  data: string | null;
  adversarioNome: string | null;
  resultado: "V" | "E" | "D" | null;
  placar: string;
  rating: number;
  gols: number;
  assistencias: number;
};

export type DistribuicaoPos = { pos: string; qtd: number };

export type PerfilJogador = {
  agregado: JogadorAgregado;
  serie: PontoSerie[]; // mais antiga -> mais recente
  distribuicao: DistribuicaoPos[];
  ultimas: ItemUltimaPartida[]; // mais recente -> antiga (ate 5)
};

/**
 * Perfil publico de um jogador (HU030). Retorna null se o personaId nao tiver
 * partidas contabilizadas no clube (CA5). Reaproveita o agregado da HU015.
 */
export async function carregarPerfilJogador(
  equipeId: string,
  personaId: string,
): Promise<PerfilJogador | null> {
  if (!/^\d+$/.test(personaId)) return null;
  const { db, partidas } = await carregarBaseContabilizada(equipeId);
  if (partidas.length === 0) return null;

  const infoPorMatch = new Map<string, ResultadoRow>();
  for (const p of partidas) infoPorMatch.set(p.match_id, p);

  const ordenadasDesc = [...partidas].sort(
    (a, b) =>
      (b.partidas?.timestamp_epoch ?? 0) - (a.partidas?.timestamp_epoch ?? 0),
  );
  const ordemPorMatch = new Map(
    ordenadasDesc.map((p, i) => [p.match_id, i] as const),
  );

  const matchIds = partidas.map((p) => p.match_id);
  const { data: jgData } = await db
    .from("partida_jogador")
    .select(
      "match_id, persona_id, playername, pos, rating, gols, assistencias, chutes, passes_certos, passes_tentados, desarmes_certos, defesas, gols_sofridos, clean_sheet_def, clean_sheet_gk, mom",
    )
    .eq("equipe_id", equipeId)
    .eq("persona_id", personaId)
    .eq("removido", false)
    .in("match_id", matchIds);

  const rows = (jgData ?? []) as JogadorRow[];
  if (rows.length === 0) return null;

  const acc = novoAcc(personaId, rows[0].playername ?? "Jogador", Number.MAX_SAFE_INTEGER);
  for (const r of rows) {
    const ordem = ordemPorMatch.get(r.match_id) ?? Number.MAX_SAFE_INTEGER;
    acumular(acc, r, ordem, infoPorMatch.get(r.match_id)?.resultado ?? undefined);
  }
  const agregado = finalizarAgregado(acc);

  // Serie por partida (mais antiga -> mais recente).
  const rowsOrdenadas = [...rows].sort(
    (a, b) =>
      (infoPorMatch.get(a.match_id)?.partidas?.timestamp_epoch ?? 0) -
      (infoPorMatch.get(b.match_id)?.partidas?.timestamp_epoch ?? 0),
  );
  const serie: PontoSerie[] = rowsOrdenadas.map((r) => ({
    matchId: r.match_id,
    data: infoPorMatch.get(r.match_id)?.partidas?.jogada_em ?? null,
    rating: r.rating ?? 0,
    gols: r.gols ?? 0,
    assistencias: r.assistencias ?? 0,
  }));

  // Distribuicao de posicoes.
  const distribuicao: DistribuicaoPos[] = [...acc.posContagem.entries()]
    .map(([pos, qtd]) => ({ pos, qtd }))
    .sort((a, b) => b.qtd - a.qtd);

  // Ultimas partidas (5 mais recentes).
  const ultimas: ItemUltimaPartida[] = [...rows]
    .sort(
      (a, b) =>
        (infoPorMatch.get(b.match_id)?.partidas?.timestamp_epoch ?? 0) -
        (infoPorMatch.get(a.match_id)?.partidas?.timestamp_epoch ?? 0),
    )
    .slice(0, 5)
    .map((r) => {
      const info = infoPorMatch.get(r.match_id);
      return {
        matchId: r.match_id,
        data: info?.partidas?.jogada_em ?? null,
        adversarioNome: info?.adversario_nome ?? null,
        resultado: info?.resultado ?? null,
        placar: `${info?.gols ?? 0} x ${info?.gols_contra ?? 0}`,
        rating: r.rating ?? 0,
        gols: r.gols ?? 0,
        assistencias: r.assistencias ?? 0,
      };
    });

  return { agregado, serie, distribuicao, ultimas };
}
