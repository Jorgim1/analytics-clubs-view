import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/server";

import {
  aplicarPlanoEmMemoria,
  calcularRecorte,
  dividirLote,
  estaTruncado,
  filtrarBarreiraClube,
  limiteAgregacao,
  mapearLinhaJogador,
  mapearLinhaQ1,
  type JogadorLinha,
  type LinhaJogadorBruta,
  type LinhaQ1Bruta,
  type OrdemPartidas,
  type PartidaMcp,
} from "./agregacao";
import type { ContextoMcp } from "./contexto";
import { ErroConsulta, ErroTimeout } from "./erros";
import { escaparLike, type FiltroNormalizado } from "./filtros";
import {
  CONCORRENCIA_LOTES,
  LINHAS_POR_RESPOSTA_POSTGREST,
  MAX_JOGADORES_PARTIDA,
  MAX_PARTIDAS_AGREGACAO,
  TAM_LOTE_PARTIDAS,
} from "./limites";

/**
 * TODO o acesso ao banco das ferramentas MCP passa por aqui. O client admin
 * (service role) ignora RLS: o isolamento entre clubes vem exclusivamente dos
 * dois construtores abaixo (qPartidaClube e qPartidaJogador), que sempre
 * filtram por `equipe_id = ctx.equipeId`. Nenhum argumento de ferramenta
 * chega aqui como equipe ou clube. Somente SELECT.
 */

type Db = ReturnType<typeof createSupabaseAdminClient>;

/** Sessao de uma chamada de ferramenta: equipe do token, banco e prazo unico. */
export type Sessao = {
  ctx: ContextoMcp;
  db: Db;
  /** Mesmo AbortSignal (prazo total) para todas as consultas da chamada. */
  signal: AbortSignal;
};

export function abrirSessao(ctx: ContextoMcp, signal: AbortSignal): Sessao {
  return { ctx, db: createSupabaseAdminClient(), signal };
}

/** Colunas de partida_clube lidas por todas as consultas de partidas (Q1). */
export const SELECT_Q1 =
  "match_id, club_id, gols, gols_contra, resultado, adversario_nome, adversario_club_id, editado, status_abandono, partidas!inner(timestamp_epoch, match_type)";

const SELECT_Q2 =
  "match_id, club_id, persona_id, playername, pos, rating, gols, assistencias, chutes, passes_tentados, passes_certos, desarmes_tentados, desarmes_certos, defesas, gols_sofridos, clean_sheet_def, clean_sheet_gk, mom, cartoes_vermelhos, seconds_played, editado";

const SELECT_CONTAGEM = "match_id, partidas!inner(timestamp_epoch)";

type OpcoesContagem = { count?: "exact"; head?: boolean };

/** Partidas contabilizadas DA EQUIPE do token (unico ponto de acesso a partida_clube). */
function qPartidaClube(s: Sessao, colunas: string, opts?: OpcoesContagem) {
  return s.db
    .from("partida_clube")
    .select(colunas, opts)
    .eq("equipe_id", s.ctx.equipeId)
    .eq("removido", false)
    .in("status_abandono", ["sem_indicio", "confirmada"]);
}

/** Jogadores humanos DA EQUIPE do token (unico ponto de acesso a partida_jogador). */
function qPartidaJogador(s: Sessao, colunas: string) {
  return s.db
    .from("partida_jogador")
    .select(colunas)
    .eq("equipe_id", s.ctx.equipeId)
    .eq("removido", false);
}

/** qPartidaClube + filtros de data (join !inner em partidas) e adversario. */
function qPartidasDoRecorte(
  s: Sessao,
  colunas: string,
  filtro: FiltroNormalizado,
  opts?: OpcoesContagem,
) {
  let q = qPartidaClube(s, colunas, opts);
  if (filtro.inicioEpoch !== null) {
    q = q.gte("partidas.timestamp_epoch", filtro.inicioEpoch);
  }
  if (filtro.fimEpoch !== null) {
    q = q.lte("partidas.timestamp_epoch", filtro.fimEpoch);
  }
  if (filtro.adversario) {
    q = q.ilike("adversario_nome", `%${escaparLike(filtro.adversario)}%`);
  }
  return q;
}

type Ordenavel<T> = {
  order(coluna: string, opcoes: { ascending?: boolean; nullsFirst?: boolean }): T;
};

/** Ordem cronologica por partidas.timestamp_epoch, desempate por match_id na mesma direcao. */
function ordenarPorData<T extends Ordenavel<T>>(q: T, asc: boolean): T {
  return q
    .order("partidas(timestamp_epoch)", { ascending: asc, nullsFirst: false })
    .order("match_id", { ascending: asc });
}

/** Converte falha do PostgREST em erro tipado (timeout se o prazo estourou). */
function falhar(s: Sessao, error: { code?: string } | null): never {
  if (s.signal.aborted) throw new ErroTimeout();
  throw new ErroConsulta(error?.code || "desconhecido");
}

// ---------------------------------------------------------------------------
// Identidade e cobertura
// ---------------------------------------------------------------------------

export type Identidade = {
  nome: string;
  club_id_ea: number | null;
  divisao_atual: number | null;
  skill_rating: number | null;
};

/** Dado publico do proprio clube (mesmo que a pagina publica mostra). */
export async function identidade(s: Sessao): Promise<Identidade> {
  const base: Identidade = {
    nome: s.ctx.nomeClube,
    club_id_ea: s.ctx.clubId,
    divisao_atual: null,
    skill_rating: null,
  };
  if (s.ctx.clubId === null) return base;
  const { data, error } = await s.db
    .from("snapshot_clube")
    .select("skill_rating, divisao_atual, nome")
    .eq("club_id", s.ctx.clubId)
    .order("data", { ascending: false })
    .limit(1)
    .abortSignal(s.signal)
    .maybeSingle();
  if (error) falhar(s, error);
  const snap = data as {
    skill_rating: number | null;
    divisao_atual: number | null;
    nome: string | null;
  } | null;
  return {
    nome: base.nome || snap?.nome || "",
    club_id_ea: base.club_id_ea,
    divisao_atual: snap?.divisao_atual ?? null,
    skill_rating: snap?.skill_rating ?? null,
  };
}

export type Cobertura = {
  totalContabilizadas: number;
  primeira: PartidaMcp | null;
  ultima: PartidaMcp | null;
};

/** Total de partidas contabilizadas e a mais antiga/mais recente (sem filtros). */
export async function cobertura(s: Sessao): Promise<Cobertura> {
  const semFiltro: FiltroNormalizado = {
    ultimosN: null,
    de: null,
    ate: null,
    inicioEpoch: null,
    fimEpoch: null,
    adversario: null,
    recorte: { ultimos_n: null, de: null, ate: null, adversario: null },
  };
  const [recente, antiga] = await Promise.all([
    ordenarPorData(
      qPartidasDoRecorte(s, SELECT_Q1, semFiltro, { count: "exact" }),
      false,
    )
      .range(0, 0)
      .abortSignal(s.signal),
    ordenarPorData(qPartidasDoRecorte(s, SELECT_Q1, semFiltro), true)
      .range(0, 0)
      .abortSignal(s.signal),
  ]);
  if (recente.error) falhar(s, recente.error);
  if (antiga.error) falhar(s, antiga.error);
  const linhasRecente = (recente.data ?? []) as unknown as LinhaQ1Bruta[];
  const linhasAntiga = (antiga.data ?? []) as unknown as LinhaQ1Bruta[];
  return {
    totalContabilizadas: recente.count ?? linhasRecente.length,
    ultima: linhasRecente[0] ? mapearLinhaQ1(linhasRecente[0]) : null,
    primeira: linhasAntiga[0] ? mapearLinhaQ1(linhasAntiga[0]) : null,
  };
}

// ---------------------------------------------------------------------------
// Partidas
// ---------------------------------------------------------------------------

export type PartidasParaAgregacao = {
  /** Mais recente primeiro. */
  partidas: PartidaMcp[];
  totalRecorte: number;
  analisadas: number;
  truncado: boolean;
};

/**
 * Sem paginacao: UMA consulta com range(0, n-1) (offset sempre 0) e contagem
 * exata do recorte. A selecao e sempre decrescente: o corte (ultimos_n ou teto
 * de 500) elimina o lado ANTIGO.
 */
export async function partidasParaAgregacao(
  s: Sessao,
  filtro: FiltroNormalizado,
  max: number = MAX_PARTIDAS_AGREGACAO,
): Promise<PartidasParaAgregacao> {
  const n = limiteAgregacao(filtro.ultimosN, max);
  const { data, error, count } = await ordenarPorData(
    qPartidasDoRecorte(s, SELECT_Q1, filtro, { count: "exact" }),
    false,
  )
    .range(0, n - 1)
    .abortSignal(s.signal);
  if (error) falhar(s, error);
  const partidas = ((data ?? []) as unknown as LinhaQ1Bruta[]).map(mapearLinhaQ1);
  const totalRecorte = count ?? partidas.length;
  return {
    partidas,
    totalRecorte,
    analisadas: partidas.length,
    truncado: estaTruncado(filtro.ultimosN, totalRecorte, max),
  };
}

export type PartidasPaginadas = {
  itens: PartidaMcp[];
  /** Total do recorte (sem aplicar ultimos_n). */
  totalRecorte: number;
  /** Total considerando ultimos_n. */
  total: number;
  totalPaginas: number;
};

/**
 * Com paginacao: (1) conta (head, mesmos filtros); (2) calcula o range sem I/O;
 * (3) so busca os dados se a pagina existir, de modo que `range` nunca recebe
 * offset >= total (evita PGRST103).
 */
export async function partidasPaginadas(
  s: Sessao,
  filtro: FiltroNormalizado,
  pagina: number,
  porPagina: number,
  ordem: OrdemPartidas,
): Promise<PartidasPaginadas> {
  const contagem = await qPartidasDoRecorte(s, SELECT_CONTAGEM, filtro, {
    count: "exact",
    head: true,
  }).abortSignal(s.signal);
  if (contagem.error) falhar(s, contagem.error);
  const totalRecorte = contagem.count ?? 0;

  const plano = calcularRecorte({
    totalRecorte,
    ultimosN: filtro.ultimosN,
    pagina,
    porPagina,
    ordem,
  });
  const resultado = { totalRecorte, total: plano.total, totalPaginas: plano.totalPaginas };
  if (plano.vazio) return { ...resultado, itens: [] };

  const { data, error } = await ordenarPorData(
    qPartidasDoRecorte(s, SELECT_Q1, filtro),
    plano.consulta.asc,
  )
    .range(plano.consulta.de, plano.consulta.ate)
    .abortSignal(s.signal);
  if (error) {
    if (error.code === "PGRST103") {
      // Corrida: partidas removidas entre a contagem e a leitura.
      console.warn("[mcp] pagina fora do intervalo apos a contagem");
      return { ...resultado, itens: [] };
    }
    falhar(s, error);
  }
  const itens = ((data ?? []) as unknown as LinhaQ1Bruta[]).map(mapearLinhaQ1);
  return { ...resultado, itens: aplicarPlanoEmMemoria(itens, plano) };
}

/** Uma partida contabilizada do clube; null se nao existir, nao for do clube ou nao contabilizada. */
export async function buscarPartida(
  s: Sessao,
  matchId: string,
): Promise<PartidaMcp | null> {
  const { data, error } = await qPartidaClube(s, SELECT_Q1)
    .eq("match_id", matchId)
    .range(0, 0)
    .abortSignal(s.signal);
  if (error) falhar(s, error);
  const linha = ((data ?? []) as unknown as LinhaQ1Bruta[])[0];
  return linha ? mapearLinhaQ1(linha) : null;
}

// ---------------------------------------------------------------------------
// Jogadores (somente do clube do token)
// ---------------------------------------------------------------------------

function criarLimitador(max: number) {
  let ativos = 0;
  const fila: (() => void)[] = [];
  return async function limitar<T>(fn: () => Promise<T>): Promise<T> {
    if (ativos >= max) await new Promise<void>((resolver) => fila.push(resolver));
    else ativos += 1;
    try {
      return await fn();
    } finally {
      const proximo = fila.shift();
      if (proximo) proximo();
      else ativos -= 1;
    }
  };
}

/**
 * Jogadores humanos do clube nas partidas informadas (todas vindas de Q1, ou
 * seja, contabilizadas e da equipe). Consulta em lotes de ids; lote que
 * devolve 1000 linhas (teto do PostgREST) e dividido ao meio e reconsultado.
 * Barreira 3: descarta linha cujo club_id difere do club_id da partida em Q1.
 */
export async function jogadoresDasPartidas(
  s: Sessao,
  partidas: PartidaMcp[],
): Promise<JogadorLinha[]> {
  if (partidas.length === 0) return [];
  const clubIdPorPartida = new Map(
    partidas.map((p) => [p.matchId, p.clubIdPartida] as const),
  );
  const limitar = criarLimitador(CONCORRENCIA_LOTES);

  async function consultarLote(ids: string[]): Promise<JogadorLinha[]> {
    const linhas = await limitar(async () => {
      const { data, error } = await qPartidaJogador(s, SELECT_Q2)
        .in("match_id", ids)
        .range(0, LINHAS_POR_RESPOSTA_POSTGREST - 1)
        .abortSignal(s.signal);
      if (error) falhar(s, error);
      return ((data ?? []) as unknown as LinhaJogadorBruta[]).map(mapearLinhaJogador);
    });
    if (linhas.length < LINHAS_POR_RESPOSTA_POSTGREST) return linhas;
    if (ids.length === 1) throw new ErroConsulta("lote_unico_cheio");
    console.warn("[mcp] lote de jogadores no teto do PostgREST; dividindo", {
      tamanho: ids.length,
    });
    const [a, b] = dividirLote(ids);
    const partes = await Promise.all([consultarLote(a), consultarLote(b)]);
    return partes.flat();
  }

  const ids = partidas.map((p) => p.matchId);
  const lotes: string[][] = [];
  for (let i = 0; i < ids.length; i += TAM_LOTE_PARTIDAS) {
    lotes.push(ids.slice(i, i + TAM_LOTE_PARTIDAS));
  }
  const todas = (await Promise.all(lotes.map(consultarLote))).flat();
  const { validas, descartadas } = filtrarBarreiraClube(todas, clubIdPorPartida);
  if (descartadas > 0) {
    console.warn("[mcp] jogador descartado pela barreira de club_id", {
      quantidade: descartadas,
    });
  }
  return validas;
}

export type JogadoresDaPartida = {
  linhas: JogadorLinha[];
  /** true se a leitura atingiu o limite de linhas (lista possivelmente incompleta). */
  possivelmenteIncompleta: boolean;
};

/** Jogadores humanos do clube em UMA partida ja validada (de Q1). */
export async function jogadoresDaPartida(
  s: Sessao,
  partida: PartidaMcp,
): Promise<JogadoresDaPartida> {
  const { data, error } = await qPartidaJogador(s, SELECT_Q2)
    .eq("match_id", partida.matchId)
    .range(0, MAX_JOGADORES_PARTIDA - 1)
    .abortSignal(s.signal);
  if (error) falhar(s, error);
  const lidas = ((data ?? []) as unknown as LinhaJogadorBruta[]).map(mapearLinhaJogador);
  const { validas, descartadas } = filtrarBarreiraClube(
    lidas,
    new Map([[partida.matchId, partida.clubIdPartida]]),
  );
  if (descartadas > 0) {
    console.warn("[mcp] jogador descartado pela barreira de club_id", {
      quantidade: descartadas,
    });
  }
  return {
    linhas: validas,
    possivelmenteIncompleta: lidas.length >= MAX_JOGADORES_PARTIDA,
  };
}
