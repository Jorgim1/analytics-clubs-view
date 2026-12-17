import "server-only";

import { createSupabaseAnonClient } from "@/lib/supabase/server";

export type ResultadoPartida = "V" | "E" | "D";

/**
 * Recorte do filtro "ultimos N jogos": qualquer inteiro positivo de jogos
 * (undefined/null = Todos).
 */
export type FiltroJogos = number;

/**
 * Mantem as N partidas mais recentes. Ordena internamente (copia) do mais
 * recente para o mais antigo, com timestamps nulos/zero por ultimo, entao o
 * resultado nao depende da ordem de entrada. Sem N (undefined/null/<=0)
 * retorna o array como recebido.
 */
export function aplicarFiltroUltimosN<T extends { timestampEpoch: number }>(
  partidas: T[],
  n?: number | null,
): T[] {
  if (!n || n <= 0) return partidas;
  const valido = (t: number) => (t > 0 ? t : -Infinity);
  return [...partidas]
    .sort((a, b) => {
      const ta = valido(a.timestampEpoch);
      const tb = valido(b.timestampEpoch);
      return ta === tb ? 0 : tb > ta ? 1 : -1;
    })
    .slice(0, n);
}

/** Limite maximo aceito para o filtro de jogos (evita valores absurdos). */
export const MAX_FILTRO_JOGOS = 1000;

/**
 * Valida o parametro `jogos` da URL. Aceita qualquer inteiro positivo (ate
 * MAX_FILTRO_JOGOS); ausencia, valor nao numerico ou <= 0 retorna undefined
 * (= Todos).
 */
export function parseJogosParam(
  raw: string | string[] | undefined,
): FiltroJogos | undefined {
  const valor = Array.isArray(raw) ? raw[0] : raw;
  if (!valor || !/^\d+$/.test(valor)) return undefined;
  const n = Number(valor);
  if (!Number.isInteger(n) || n <= 0) return undefined;
  return Math.min(n, MAX_FILTRO_JOGOS);
}

type PartidaClubeRow = {
  match_id: string;
  gols: number | null;
  gols_contra: number | null;
  resultado: ResultadoPartida | null;
  adversario_nome: string | null;
  editado: boolean | null;
  status_abandono: string | null;
  partidas: {
    timestamp_epoch: number | null;
    jogada_em: string | null;
  } | null;
};

type JogadorRow = {
  match_id: string;
  persona_id: number | string;
  playername: string | null;
  rating: number | null;
  gols: number | null;
  assistencias: number | null;
  mom: number | null;
  passes_certos: number | null;
  passes_tentados: number | null;
};

export type PartidaResumo = {
  matchId: string;
  timestampEpoch: number;
  jogadaEm: string | null;
  gols: number;
  golsContra: number;
  resultado: ResultadoPartida;
  adversarioNome: string | null;
  editado: boolean;
  abandonoConfirmado: boolean;
};

export type Destaque = {
  personaId: string;
  playername: string;
  valor: number;
};

export type Identidade = {
  nome: string | null;
  divisaoAtual: number | null;
  skillRating: number | null;
  crestAssetId: number | null;
};

export type DashboardClube = {
  temPartidas: boolean;
  identidade: Identidade;
  // Numeros gerais
  jogos: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  aproveitamento: number; // 0-100
  golsPro: number;
  golsContra: number;
  saldo: number;
  // Medias
  golsProPorJogo: number;
  golsContraPorJogo: number;
  cleanSheets: number;
  precisaoPasse: number; // % (passes certos / tentados do time)
  // Forma e sequencias
  ultimos5: ResultadoPartida[]; // mais recente -> antigo
  sequenciaAtual: { tipo: ResultadoPartida; qtd: number } | null;
  maiorSequenciaVitorias: number;
  maiorInvencibilidade: number;
  ultimaPartida:
    | (PartidaResumo & { craque: string | null })
    | null;
  // Destaques
  artilheiro: Destaque | null;
  liderAssistencias: Destaque | null;
  maisCraque: Destaque | null;
  melhorNotaMedia: Destaque | null;
};

const MIN_JOGOS_NOTA = 5;

function calcularResultado(gols: number, golsContra: number): ResultadoPartida {
  if (gols > golsContra) return "V";
  if (gols < golsContra) return "D";
  return "E";
}

/** Aproveitamento (3V + E) / (3J) em porcentagem (0-100). */
function aproveitamentoPct(v: number, e: number, j: number): number {
  if (j === 0) return 0;
  return Math.round(((3 * v + e) / (3 * j)) * 100);
}

/** Sequencia atual (a partir da mais recente) e maiores sequencias. */
function calcularSequencias(resultadosRecenteParaAntigo: ResultadoPartida[]) {
  const r = resultadosRecenteParaAntigo;
  let sequenciaAtual: { tipo: ResultadoPartida; qtd: number } | null = null;
  if (r.length > 0) {
    const tipo = r[0];
    let qtd = 0;
    for (const x of r) {
      if (x === tipo) qtd += 1;
      else break;
    }
    sequenciaAtual = { tipo, qtd };
  }

  let maiorV = 0;
  let correnteV = 0;
  let maiorInv = 0;
  let correnteInv = 0;
  for (const x of r) {
    if (x === "V") {
      correnteV += 1;
      if (correnteV > maiorV) maiorV = correnteV;
    } else {
      correnteV = 0;
    }
    if (x === "V" || x === "E") {
      correnteInv += 1;
      if (correnteInv > maiorInv) maiorInv = correnteInv;
    } else {
      correnteInv = 0;
    }
  }
  return {
    sequenciaAtual,
    maiorSequenciaVitorias: maiorV,
    maiorInvencibilidade: maiorInv,
  };
}

function dashboardVazio(identidade: Identidade): DashboardClube {
  return {
    temPartidas: false,
    identidade,
    jogos: 0,
    vitorias: 0,
    empates: 0,
    derrotas: 0,
    aproveitamento: 0,
    golsPro: 0,
    golsContra: 0,
    saldo: 0,
    golsProPorJogo: 0,
    golsContraPorJogo: 0,
    cleanSheets: 0,
    precisaoPasse: 0,
    ultimos5: [],
    sequenciaAtual: null,
    maiorSequenciaVitorias: 0,
    maiorInvencibilidade: 0,
    ultimaPartida: null,
    artilheiro: null,
    liderAssistencias: null,
    maisCraque: null,
    melhorNotaMedia: null,
  };
}

/**
 * Fonte dos gols (decisao 8 das historias de usuario): placar, gols pro/contra,
 * saldo, medias, clean sheets, resultado e Evolucao saem de partida_clube
 * (gols da IA incluidos). So as estatisticas individuais (artilheiro, lideres,
 * tabela de jogadores, precisaoPasse) saem de partida_jogador (humanos).
 */
function mapearPartida(l: PartidaClubeRow): PartidaResumo {
  const gols = l.gols ?? 0;
  const golsContra = l.gols_contra ?? 0;
  return {
    matchId: l.match_id,
    timestampEpoch: l.partidas?.timestamp_epoch ?? 0,
    jogadaEm: l.partidas?.jogada_em ?? null,
    gols,
    golsContra,
    resultado: l.resultado ?? calcularResultado(gols, golsContra),
    adversarioNome: l.adversario_nome,
    editado: l.editado ?? false,
    abandonoConfirmado: (l.status_abandono ?? "") === "confirmada",
  };
}

/**
 * Agrega o dashboard publico do clube (HU010). Le apenas partidas
 * contabilizadas via client anon (RLS publica); mesmo assim filtra
 * explicitamente removido=false e status_abandono resolvido.
 */
export async function carregarDashboardDoClube(
  equipeId: string,
  clubId: number,
  ultimosN?: number | null,
): Promise<DashboardClube> {
  const db = createSupabaseAnonClient();

  const { data: snap } = await db
    .from("snapshot_clube")
    .select("skill_rating, divisao_atual, nome, crest_asset_id")
    .eq("club_id", clubId)
    .order("data", { ascending: false })
    .limit(1)
    .maybeSingle();

  const identidade: Identidade = {
    nome: (snap?.nome as string | null) ?? null,
    divisaoAtual: (snap?.divisao_atual as number | null) ?? null,
    skillRating: (snap?.skill_rating as number | null) ?? null,
    crestAssetId: (snap?.crest_asset_id as number | null) ?? null,
  };

  const { data: pcData } = await db
    .from("partida_clube")
    .select(
      "match_id, gols, gols_contra, resultado, adversario_nome, editado, status_abandono, partidas!inner(timestamp_epoch, jogada_em)",
    )
    .eq("equipe_id", equipeId)
    .eq("removido", false)
    .in("status_abandono", ["sem_indicio", "confirmada"]);

  const linhas = (pcData ?? []) as unknown as PartidaClubeRow[];
  if (linhas.length === 0) return dashboardVazio(identidade);

  const todasOrdenadas: PartidaResumo[] = linhas
    .map(mapearPartida)
    .sort((a, b) => b.timestampEpoch - a.timestampEpoch);
  const partidas = aplicarFiltroUltimosN(todasOrdenadas, ultimosN);
  if (partidas.length === 0) return dashboardVazio(identidade);

  const jogos = partidas.length;
  let vitorias = 0;
  let empates = 0;
  let derrotas = 0;
  let golsPro = 0;
  let golsContra = 0;
  let cleanSheets = 0;
  for (const p of partidas) {
    if (p.resultado === "V") vitorias += 1;
    else if (p.resultado === "E") empates += 1;
    else derrotas += 1;
    golsPro += p.gols;
    golsContra += p.golsContra;
    if (p.golsContra === 0) cleanSheets += 1;
  }

  const resultados = partidas.map((p) => p.resultado);
  const { sequenciaAtual, maiorSequenciaVitorias, maiorInvencibilidade } =
    calcularSequencias(resultados);

  const matchIds = partidas.map((p) => p.matchId);
  const { data: jgData } = await db
    .from("partida_jogador")
    .select(
      "match_id, persona_id, playername, rating, gols, assistencias, mom, passes_certos, passes_tentados",
    )
    .eq("equipe_id", equipeId)
    .eq("removido", false)
    .in("match_id", matchIds);

  const jogadores = (jgData ?? []) as JogadorRow[];
  const ordemPorMatch = new Map(partidas.map((p, i) => [p.matchId, i]));

  // Precisao de passe do time (soma de certos/tentados dos jogadores do clube).
  let passesCertos = 0;
  let passesTentados = 0;
  for (const j of jogadores) {
    passesCertos += j.passes_certos ?? 0;
    passesTentados += j.passes_tentados ?? 0;
  }
  const precisaoPasse =
    passesTentados > 0
      ? Math.round((passesCertos / passesTentados) * 100)
      : 0;

  type Agregado = {
    personaId: string;
    playername: string;
    playernameOrdem: number;
    gols: number;
    assistencias: number;
    mom: number;
    somaRating: number;
    jogos: number;
  };
  const porPersona = new Map<string, Agregado>();
  for (const j of jogadores) {
    const personaId = String(j.persona_id);
    const ordem = ordemPorMatch.get(j.match_id) ?? Number.MAX_SAFE_INTEGER;
    const atual = porPersona.get(personaId);
    if (!atual) {
      porPersona.set(personaId, {
        personaId,
        playername: j.playername ?? "Jogador",
        playernameOrdem: ordem,
        gols: j.gols ?? 0,
        assistencias: j.assistencias ?? 0,
        mom: j.mom ?? 0,
        somaRating: j.rating ?? 0,
        jogos: 1,
      });
    } else {
      atual.gols += j.gols ?? 0;
      atual.assistencias += j.assistencias ?? 0;
      atual.mom += j.mom ?? 0;
      atual.somaRating += j.rating ?? 0;
      atual.jogos += 1;
      if (ordem < atual.playernameOrdem && j.playername) {
        atual.playername = j.playername;
        atual.playernameOrdem = ordem;
      }
    }
  }

  const agregados = [...porPersona.values()];

  function melhorPor(
    valorDe: (a: Agregado) => number,
    filtro?: (a: Agregado) => boolean,
  ): Destaque | null {
    const elegiveis = filtro ? agregados.filter(filtro) : agregados;
    let melhor: Agregado | null = null;
    let melhorValor = -1;
    for (const a of elegiveis) {
      const v = valorDe(a);
      if (v > melhorValor) {
        melhorValor = v;
        melhor = a;
      }
    }
    if (!melhor || melhorValor <= 0) return null;
    return {
      personaId: melhor.personaId,
      playername: melhor.playername,
      valor: melhorValor,
    };
  }

  const artilheiro = melhorPor((a) => a.gols);
  const liderAssistencias = melhorPor((a) => a.assistencias);
  const maisCraque = melhorPor((a) => a.mom);
  const melhorNotaMedia = melhorPor(
    (a) => Math.round((a.somaRating / a.jogos) * 10) / 10,
    (a) => a.jogos >= MIN_JOGOS_NOTA,
  );

  const ultima = partidas[0];
  const craqueUltima =
    jogadores.find((j) => j.match_id === ultima.matchId && (j.mom ?? 0) > 0)
      ?.playername ?? null;

  return {
    temPartidas: true,
    identidade,
    jogos,
    vitorias,
    empates,
    derrotas,
    aproveitamento: aproveitamentoPct(vitorias, empates, jogos),
    golsPro,
    golsContra,
    saldo: golsPro - golsContra,
    golsProPorJogo: Math.round((golsPro / jogos) * 100) / 100,
    golsContraPorJogo: Math.round((golsContra / jogos) * 100) / 100,
    cleanSheets,
    precisaoPasse,
    ultimos5: resultados.slice(0, 5),
    sequenciaAtual,
    maiorSequenciaVitorias,
    maiorInvencibilidade,
    ultimaPartida: { ...ultima, craque: craqueUltima },
    artilheiro,
    liderAssistencias,
    maisCraque,
    melhorNotaMedia,
  };
}

export type HistoricoPublico = {
  partidas: PartidaResumo[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
};

export const HISTORICO_POR_PAGINA = 20;

/**
 * Historico publico de partidas do clube, paginado no banco (HU013).
 */
export async function listarHistoricoPublico(
  equipeId: string,
  opts: { pagina?: number; porPagina?: number } = {},
): Promise<HistoricoPublico> {
  const porPagina = Math.max(1, opts.porPagina ?? HISTORICO_POR_PAGINA);
  const paginaSolicitada = Math.max(1, Math.floor(opts.pagina ?? 1));

  const db = createSupabaseAnonClient();

  const { count } = await db
    .from("partida_clube")
    .select("match_id", { count: "exact", head: true })
    .eq("equipe_id", equipeId)
    .eq("removido", false)
    .in("status_abandono", ["sem_indicio", "confirmada"]);

  const total = count ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
  const pagina = Math.min(paginaSolicitada, totalPaginas);
  const offset = (pagina - 1) * porPagina;

  if (total === 0) {
    return { partidas: [], total: 0, pagina: 1, porPagina, totalPaginas: 1 };
  }

  const { data } = await db
    .from("partida_clube")
    .select(
      "match_id, gols, gols_contra, resultado, adversario_nome, editado, status_abandono, partidas!inner(timestamp_epoch, jogada_em)",
    )
    .eq("equipe_id", equipeId)
    .eq("removido", false)
    .in("status_abandono", ["sem_indicio", "confirmada"])
    // Ordena as linhas de partida_clube pela coluna do pai (partidas). Com
    // `referencedTable` o PostgREST ordenaria so o recurso embutido e o
    // range cortaria linhas em ordem arbitraria.
    .order("partidas(timestamp_epoch)", { ascending: false, nullsFirst: false })
    .range(offset, offset + porPagina - 1);

  const linhas = (data ?? []) as unknown as PartidaClubeRow[];
  const partidas = linhas
    .map(mapearPartida)
    .sort((a, b) => b.timestampEpoch - a.timestampEpoch);

  return { partidas, total, pagina, porPagina, totalPaginas };
}

type DetalheJogadorRow = {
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
  desarmes_tentados: number | null;
  defesas: number | null;
  gols_sofridos: number | null;
  mom: number | null;
  cartoes_vermelhos: number | null;
};

export type JogadorPartida = {
  personaId: string;
  playername: string;
  pos: string | null;
  ehGoleiro: boolean;
  rating: number;
  gols: number;
  assistencias: number;
  chutes: number;
  passesCertos: number;
  passesTentados: number;
  desarmesCertos: number;
  desarmesTentados: number;
  defesas: number;
  golsSofridos: number;
  craque: boolean;
  cartaoVermelho: boolean;
};

export type TotaisTime = {
  chutes: number;
  passesCertos: number;
  passesTentados: number;
  precisaoPasse: number; // %
  desarmesCertos: number;
  desarmesTentados: number;
  precisaoDesarme: number; // %
  defesas: number;
};

export type DetalhePublicoPartida = {
  matchId: string;
  jogadaEm: string | null;
  gols: number;
  golsContra: number;
  resultado: ResultadoPartida;
  adversarioNome: string | null;
  editado: boolean;
  abandonoConfirmado: boolean;
  totais: TotaisTime;
  jogadores: JogadorPartida[];
  golsNaoAtribuidos: number;
};

function pct(certos: number, tentados: number): number {
  if (tentados <= 0) return 0;
  return Math.round((certos / tentados) * 100);
}

/**
 * Detalhe publico de uma partida do clube (HU029).
 */
export async function buscarDetalhePublico(
  equipeId: string,
  matchId: string,
): Promise<DetalhePublicoPartida | null> {
  const db = createSupabaseAnonClient();

  const { data: pc } = await db
    .from("partida_clube")
    .select(
      "match_id, gols, gols_contra, resultado, adversario_nome, editado, status_abandono, partidas!inner(timestamp_epoch, jogada_em)",
    )
    .eq("equipe_id", equipeId)
    .eq("match_id", matchId)
    .eq("removido", false)
    .in("status_abandono", ["sem_indicio", "confirmada"])
    .maybeSingle();

  if (!pc) return null;
  const resumo = mapearPartida(pc as unknown as PartidaClubeRow);

  const { data: jgData } = await db
    .from("partida_jogador")
    .select(
      "persona_id, playername, pos, rating, gols, assistencias, chutes, passes_certos, passes_tentados, desarmes_certos, desarmes_tentados, defesas, gols_sofridos, mom, cartoes_vermelhos",
    )
    .eq("equipe_id", equipeId)
    .eq("match_id", matchId)
    .eq("removido", false)
    .order("rating", { ascending: false });

  const rows = (jgData ?? []) as DetalheJogadorRow[];

  const jogadores: JogadorPartida[] = rows.map((r) => ({
    personaId: String(r.persona_id),
    playername: r.playername ?? "Jogador",
    pos: r.pos,
    ehGoleiro: (r.pos ?? "").toLowerCase() === "goalkeeper",
    rating: r.rating ?? 0,
    gols: r.gols ?? 0,
    assistencias: r.assistencias ?? 0,
    chutes: r.chutes ?? 0,
    passesCertos: r.passes_certos ?? 0,
    passesTentados: r.passes_tentados ?? 0,
    desarmesCertos: r.desarmes_certos ?? 0,
    desarmesTentados: r.desarmes_tentados ?? 0,
    defesas: r.defesas ?? 0,
    golsSofridos: r.gols_sofridos ?? 0,
    craque: (r.mom ?? 0) > 0,
    cartaoVermelho: (r.cartoes_vermelhos ?? 0) > 0,
  }));

  const totais: TotaisTime = jogadores.reduce(
    (acc, j) => {
      acc.chutes += j.chutes;
      acc.passesCertos += j.passesCertos;
      acc.passesTentados += j.passesTentados;
      acc.desarmesCertos += j.desarmesCertos;
      acc.desarmesTentados += j.desarmesTentados;
      acc.defesas += j.defesas;
      return acc;
    },
    {
      chutes: 0,
      passesCertos: 0,
      passesTentados: 0,
      precisaoPasse: 0,
      desarmesCertos: 0,
      desarmesTentados: 0,
      precisaoDesarme: 0,
      defesas: 0,
    },
  );
  totais.precisaoPasse = pct(totais.passesCertos, totais.passesTentados);
  totais.precisaoDesarme = pct(totais.desarmesCertos, totais.desarmesTentados);

  const somaGolsJogadores = jogadores.reduce((s, j) => s + j.gols, 0);
  const golsNaoAtribuidos = Math.max(0, resumo.gols - somaGolsJogadores);

  return {
    matchId: resumo.matchId,
    jogadaEm: resumo.jogadaEm,
    gols: resumo.gols,
    golsContra: resumo.golsContra,
    resultado: resumo.resultado,
    adversarioNome: resumo.adversarioNome,
    editado: resumo.editado,
    abandonoConfirmado: resumo.abandonoConfirmado,
    totais,
    jogadores,
    golsNaoAtribuidos,
  };
}

export type PontoEvolucao = {
  data: string | null;
  golsPro: number;
  golsContra: number;
  mmGolsPro: number;
  mmGolsContra: number;
  aproveitamentoAcum: number; // %
  notaMediaTime: number; // 0-10
};

export type PontoSnapshot = {
  data: string;
  skillRating: number | null;
  divisao: number | null;
};

export type EvolucaoClube = {
  temPartidas: boolean;
  temSnapshots: boolean;
  porPartida: PontoEvolucao[];
  snapshots: PontoSnapshot[];
};

function mediaMovel(valores: number[], w: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < valores.length; i += 1) {
    const ini = Math.max(0, i - w + 1);
    const janela = valores.slice(ini, i + 1);
    const soma = janela.reduce((s, v) => s + v, 0);
    out.push(Math.round((soma / janela.length) * 100) / 100);
  }
  return out;
}

/**
 * Series temporais para a pagina de evolucao (HU011).
 */
export async function carregarEvolucaoDoClube(
  equipeId: string,
  clubId: number,
  ultimosN?: number | null,
): Promise<EvolucaoClube> {
  const db = createSupabaseAnonClient();

  const { data: pcData } = await db
    .from("partida_clube")
    .select(
      "match_id, gols, gols_contra, resultado, adversario_nome, editado, status_abandono, partidas!inner(timestamp_epoch, jogada_em)",
    )
    .eq("equipe_id", equipeId)
    .eq("removido", false)
    .in("status_abandono", ["sem_indicio", "confirmada"]);

  const linhas = (pcData ?? []) as unknown as PartidaClubeRow[];
  // Seleciona os N mais recentes (ordenando desc) antes de reordenar asc
  // para montar a serie temporal sobre exatamente o subconjunto filtrado.
  const ordenadasDesc = linhas
    .map(mapearPartida)
    .sort((a, b) => b.timestampEpoch - a.timestampEpoch);
  const recortadas = aplicarFiltroUltimosN(ordenadasDesc, ultimosN);
  const partidas = [...recortadas].sort(
    (a, b) => a.timestampEpoch - b.timestampEpoch,
  );

  const notaPorMatch = new Map<string, number>();
  if (partidas.length > 0) {
    const matchIds = partidas.map((p) => p.matchId);
    const { data: jgData } = await db
      .from("partida_jogador")
      .select("match_id, rating")
      .eq("equipe_id", equipeId)
      .eq("removido", false)
      .in("match_id", matchIds);
    const soma = new Map<string, { total: number; n: number }>();
    for (const j of (jgData ?? []) as { match_id: string; rating: number | null }[]) {
      const cur = soma.get(j.match_id) ?? { total: 0, n: 0 };
      cur.total += j.rating ?? 0;
      cur.n += 1;
      soma.set(j.match_id, cur);
    }
    for (const [mid, { total, n }] of soma) {
      notaPorMatch.set(mid, n > 0 ? Math.round((total / n) * 10) / 10 : 0);
    }
  }

  const golsProArr = partidas.map((p) => p.gols);
  const golsContraArr = partidas.map((p) => p.golsContra);
  const mmPro = mediaMovel(golsProArr, 5);
  const mmContra = mediaMovel(golsContraArr, 5);

  let v = 0;
  let e = 0;
  const porPartida: PontoEvolucao[] = partidas.map((p, i) => {
    if (p.resultado === "V") v += 1;
    else if (p.resultado === "E") e += 1;
    const jogosAcum = i + 1;
    return {
      data: p.jogadaEm,
      golsPro: p.gols,
      golsContra: p.golsContra,
      mmGolsPro: mmPro[i],
      mmGolsContra: mmContra[i],
      aproveitamentoAcum: aproveitamentoPct(v, e, jogosAcum),
      notaMediaTime: notaPorMatch.get(p.matchId) ?? 0,
    };
  });

  const { data: snapData } = await db
    .from("snapshot_clube")
    .select("data, skill_rating, divisao_atual")
    .eq("club_id", clubId)
    .order("data", { ascending: true });

  const snapshots: PontoSnapshot[] = (
    (snapData ?? []) as {
      data: string;
      skill_rating: number | null;
      divisao_atual: number | null;
    }[]
  ).map((s) => ({
    data: s.data,
    skillRating: s.skill_rating,
    divisao: s.divisao_atual,
  }));

  return {
    temPartidas: partidas.length > 0,
    temSnapshots: snapshots.length > 0,
    porPartida,
    snapshots,
  };
}
