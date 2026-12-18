import { limparTexto } from "./filtros";
import { FUSO_HORARIO, MAX_PARTIDAS_AGREGACAO } from "./limites";

/**
 * Funcoes puras de mapeamento e agregacao (sem server-only, sem alias, sem
 * acesso a banco). Mesma semantica do site publico: placar do clube vem de
 * partida_clube (inclui gols de jogadores de IA); estatistica individual so
 * de humanos. Percentuais com 1 casa decimal e medias com 2.
 */

export type Resultado = "V" | "E" | "D";

export type PartidaMcp = {
  matchId: string;
  /** club_id da linha de partida_clube (barreira de isolamento dos jogadores). */
  clubIdPartida: number;
  timestampEpoch: number;
  tipoPartida: string | null;
  adversarioNome: string | null;
  adversarioClubId: number | null;
  golsPro: number;
  golsContra: number;
  resultado: Resultado;
  editada: boolean;
  abandonoConfirmado: boolean;
};

export type JogadorLinha = {
  matchId: string;
  clubId: number;
  personaId: string;
  playername: string | null;
  pos: string | null;
  rating: number | null;
  gols: number;
  assistencias: number;
  chutes: number;
  passesTentados: number;
  passesCertos: number;
  desarmesTentados: number;
  desarmesCertos: number;
  defesas: number;
  golsSofridos: number;
  cleanSheetDef: number;
  cleanSheetGk: number;
  mom: number;
  cartoesVermelhos: number;
  secondsPlayed: number;
  editado: boolean;
};

// ---------------------------------------------------------------------------
// Numeros e formatacao
// ---------------------------------------------------------------------------

export function arredondar(n: number, casas: number): number {
  const f = 10 ** casas;
  return Math.round(n * f) / f;
}

/** Percentual n/d com 1 casa decimal; 0 se d <= 0. */
export function pct(n: number, d: number): number {
  return d > 0 ? arredondar((n / d) * 100, 1) : 0;
}

/** Aproveitamento (3V + E) / (3J), em %, 1 casa decimal. */
export function aproveitamentoPct(v: number, e: number, j: number): number {
  return j > 0 ? arredondar(((3 * v + e) / (3 * j)) * 100, 1) : 0;
}

/** Media com 2 casas; 0 se d <= 0. */
export function media(soma: number, d: number): number {
  return d > 0 ? arredondar(soma / d, 2) : 0;
}

export function resultadoDe(golsPro: number, golsContra: number): Resultado {
  if (golsPro > golsContra) return "V";
  if (golsPro < golsContra) return "D";
  return "E";
}

const DIAS_SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

export type DataLocal = {
  jogada_em_utc: string;
  data_local: string;
  hora_local: string;
  dia_semana: string;
};

/** Data/hora da partida em America/Sao_Paulo (UTC-3 fixo, como o site). */
export function formatarLocal(timestampEpoch: number): DataLocal {
  const utc = new Date(timestampEpoch * 1000);
  const l = new Date((timestampEpoch - 3 * 3600) * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    jogada_em_utc: utc.toISOString(),
    data_local: `${l.getUTCFullYear()}-${p(l.getUTCMonth() + 1)}-${p(l.getUTCDate())}`,
    hora_local: `${p(l.getUTCHours())}:${p(l.getUTCMinutes())}`,
    dia_semana: DIAS_SEMANA[l.getUTCDay()],
  };
}

// ---------------------------------------------------------------------------
// Nomes (texto do jogo e entrada nao confiavel)
// ---------------------------------------------------------------------------

/** Nome real: nao nulo, nao vazio e diferente de "-" (o coletor grava "-"). */
export function ehNomeReal(playername: string | null | undefined): boolean {
  if (playername === null || playername === undefined) return false;
  const t = playername.trim();
  return t !== "" && t !== "-";
}

export function nomeExibicao(
  playername: string | null | undefined,
  personaId: string,
): string {
  if (ehNomeReal(playername)) {
    const limpo = limparTexto(playername);
    if (limpo !== "") return limpo;
  }
  return `Jogador ${personaId}`;
}

// ---------------------------------------------------------------------------
// Mapeamento das linhas do banco
// ---------------------------------------------------------------------------

type Num = number | string | null | undefined;
const n = (v: Num): number => {
  const x = typeof v === "string" ? Number(v) : v;
  return typeof x === "number" && Number.isFinite(x) ? x : 0;
};
const nn = (v: Num): number | null => {
  if (v === null || v === undefined) return null;
  const x = typeof v === "string" ? Number(v) : v;
  return Number.isFinite(x) ? x : null;
};

type EmbutidoPartidas = {
  timestamp_epoch: Num;
  match_type: string | null;
};

export type LinhaQ1Bruta = {
  match_id: string;
  club_id: Num;
  gols: Num;
  gols_contra: Num;
  resultado: string | null;
  adversario_nome: string | null;
  adversario_club_id: Num;
  editado: boolean | null;
  status_abandono: string | null;
  partidas: EmbutidoPartidas | EmbutidoPartidas[] | null;
};

export function mapearLinhaQ1(l: LinhaQ1Bruta): PartidaMcp {
  const emb = Array.isArray(l.partidas) ? l.partidas[0] : l.partidas;
  const golsPro = n(l.gols);
  const golsContra = n(l.gols_contra);
  const r = l.resultado;
  return {
    matchId: String(l.match_id),
    clubIdPartida: n(l.club_id),
    timestampEpoch: n(emb?.timestamp_epoch),
    tipoPartida: emb?.match_type ?? null,
    adversarioNome: l.adversario_nome ? limparTexto(l.adversario_nome) || null : null,
    adversarioClubId: nn(l.adversario_club_id),
    golsPro,
    golsContra,
    resultado: r === "V" || r === "E" || r === "D" ? r : resultadoDe(golsPro, golsContra),
    editada: l.editado ?? false,
    abandonoConfirmado: l.status_abandono === "confirmada",
  };
}

export type LinhaJogadorBruta = {
  match_id: string;
  club_id: Num;
  persona_id: Num;
  playername: string | null;
  pos: string | null;
  rating: Num;
  gols: Num;
  assistencias: Num;
  chutes: Num;
  passes_tentados: Num;
  passes_certos: Num;
  desarmes_tentados: Num;
  desarmes_certos: Num;
  defesas: Num;
  gols_sofridos: Num;
  clean_sheet_def: Num;
  clean_sheet_gk: Num;
  mom: Num;
  cartoes_vermelhos: Num;
  seconds_played: Num;
  editado: boolean | null;
};

export function mapearLinhaJogador(l: LinhaJogadorBruta): JogadorLinha {
  return {
    matchId: String(l.match_id),
    clubId: n(l.club_id),
    personaId: String(l.persona_id),
    playername: l.playername,
    pos: l.pos,
    rating: nn(l.rating),
    gols: n(l.gols),
    assistencias: n(l.assistencias),
    chutes: n(l.chutes),
    passesTentados: n(l.passes_tentados),
    passesCertos: n(l.passes_certos),
    desarmesTentados: n(l.desarmes_tentados),
    desarmesCertos: n(l.desarmes_certos),
    defesas: n(l.defesas),
    golsSofridos: n(l.gols_sofridos),
    cleanSheetDef: n(l.clean_sheet_def),
    cleanSheetGk: n(l.clean_sheet_gk),
    mom: n(l.mom),
    cartoesVermelhos: n(l.cartoes_vermelhos),
    secondsPlayed: n(l.seconds_played),
    editado: l.editado ?? false,
  };
}

/**
 * Barreira 3 de isolamento: descarta a linha de jogador cujo `club_id` difere
 * do `club_id` da partida correspondente em Q1 (ou cuja partida nao esta em Q1).
 */
export function filtrarBarreiraClube(
  linhas: JogadorLinha[],
  clubIdPorPartida: Map<string, number>,
): { validas: JogadorLinha[]; descartadas: number } {
  const validas: JogadorLinha[] = [];
  let descartadas = 0;
  for (const l of linhas) {
    const esperado = clubIdPorPartida.get(l.matchId);
    if (esperado === undefined || esperado !== l.clubId) descartadas += 1;
    else validas.push(l);
  }
  return { validas, descartadas };
}

/** Divide uma lista ao meio (para reconsultar um lote que atingiu o teto). */
export function dividirLote<T>(lista: T[]): [T[], T[]] {
  const meio = Math.ceil(lista.length / 2);
  return [lista.slice(0, meio), lista.slice(meio)];
}

// ---------------------------------------------------------------------------
// Recorte, paginacao e truncamento
// ---------------------------------------------------------------------------

/** Linhas a ler numa ferramenta agregadora (sempre as mais recentes, range 0..n-1). */
export function limiteAgregacao(
  ultimosN: number | null,
  max: number = MAX_PARTIDAS_AGREGACAO,
): number {
  return ultimosN ?? max;
}

/**
 * `truncado` so quando NAO houve `ultimos_n` e o recorte passa do teto; com
 * `ultimos_n` o corte e intencional.
 */
export function estaTruncado(
  ultimosN: number | null,
  totalRecorte: number,
  max: number = MAX_PARTIDAS_AGREGACAO,
): boolean {
  return ultimosN === null && totalRecorte > max;
}

export type OrdemPartidas = "recentes_primeiro" | "antigas_primeiro";

export type PlanoPagina = {
  total: number;
  totalPaginas: number;
  /** true quando a consulta de dados NAO deve ser executada. */
  vazio: boolean;
  /** Consulta de dados: direcao e range (so quando !vazio). */
  consulta: { asc: boolean; de: number; ate: number };
  /** Reordenacao em memoria depois da consulta (antigas_primeiro com ultimos_n). */
  fatiaEmMemoria: { inicio: number; fim: number } | null;
  inverter: boolean;
};

/**
 * Calcula o range da pagina. A selecao do conjunto e SEMPRE decrescente (mais
 * recentes primeiro); `ultimos_n` limita o conjunto pelo lado antigo. `range`
 * nunca recebe offset >= total (evita PGRST103).
 */
export function calcularRecorte(p: {
  totalRecorte: number;
  ultimosN: number | null;
  pagina: number;
  porPagina: number;
  ordem: OrdemPartidas;
}): PlanoPagina {
  const total = Math.min(p.totalRecorte, p.ultimosN ?? p.totalRecorte);
  const off = (p.pagina - 1) * p.porPagina;
  const totalPaginas = total > 0 ? Math.ceil(total / p.porPagina) : 0;
  const fim = Math.min(off + p.porPagina, total);
  const vazio = total === 0 || off >= total;
  const base = { total, totalPaginas, vazio };
  const semConsulta = { asc: false, de: 0, ate: 0 };
  if (vazio) {
    return { ...base, consulta: semConsulta, fatiaEmMemoria: null, inverter: false };
  }
  if (p.ordem === "recentes_primeiro") {
    return {
      ...base,
      consulta: { asc: false, de: off, ate: fim - 1 },
      fatiaEmMemoria: null,
      inverter: false,
    };
  }
  if (p.ultimosN === null) {
    return {
      ...base,
      consulta: { asc: true, de: off, ate: fim - 1 },
      fatiaEmMemoria: null,
      inverter: false,
    };
  }
  // antigas_primeiro com ultimos_n: o conjunto sao as N mais recentes; le tudo
  // em ordem decrescente, inverte em memoria e fatia a pagina.
  return {
    ...base,
    consulta: { asc: false, de: 0, ate: total - 1 },
    fatiaEmMemoria: { inicio: off, fim },
    inverter: true,
  };
}

/** Aplica a reordenacao/fatia em memoria do plano a uma lista ja lida. */
export function aplicarPlanoEmMemoria<T>(itens: T[], plano: PlanoPagina): T[] {
  if (!plano.inverter || !plano.fatiaEmMemoria) return itens;
  return [...itens]
    .reverse()
    .slice(plano.fatiaEmMemoria.inicio, plano.fatiaEmMemoria.fim);
}

export type Periodo = { de: string; ate: string } | null;

/** Datas locais da partida mais antiga e da mais recente das analisadas. */
export function periodoAnalisado(partidas: PartidaMcp[]): Periodo {
  if (partidas.length === 0) return null;
  let min = partidas[0].timestampEpoch;
  let max = min;
  for (const p of partidas) {
    if (p.timestampEpoch < min) min = p.timestampEpoch;
    if (p.timestampEpoch > max) max = p.timestampEpoch;
  }
  return { de: formatarLocal(min).data_local, ate: formatarLocal(max).data_local };
}

// ---------------------------------------------------------------------------
// Metadados e itens de partida
// ---------------------------------------------------------------------------

export const OBS_CONTABILIZADA =
  "Só entram partidas contabilizadas: não removidas e sem abandono pendente. O placar é o do clube (inclui gols de jogadores de IA); as estatísticas individuais são só de jogadores humanos.";

export type Metadados = {
  fuso_horario: string;
  recorte: {
    ultimos_n: number | null;
    de: string | null;
    ate: string | null;
    adversario: string | null;
  };
  periodo_analisado: Periodo;
  partidas_no_recorte: number;
  partidas_analisadas: number;
  truncado: boolean;
  observacoes: string[];
};

export function montarMetadados(p: {
  recorte: Metadados["recorte"];
  periodo: Periodo;
  partidasNoRecorte: number;
  partidasAnalisadas: number;
  truncado: boolean;
  observacoes?: string[];
}): Metadados {
  const obs = [OBS_CONTABILIZADA, ...(p.observacoes ?? [])];
  if (p.truncado) {
    obs.push(
      `Os totais referem-se às ${p.partidasAnalisadas} partidas mais recentes do recorte (de ${p.partidasNoRecorte} partidas). Para totais de temporada use recortes menores (de/ate) e some os resultados.`,
    );
  }
  if (p.partidasNoRecorte === 0) {
    obs.push("Nenhuma partida contabilizada encontrada para este recorte.");
  }
  return {
    fuso_horario: FUSO_HORARIO,
    recorte: p.recorte,
    periodo_analisado: p.periodo,
    partidas_no_recorte: p.partidasNoRecorte,
    partidas_analisadas: p.partidasAnalisadas,
    truncado: p.truncado,
    observacoes: obs,
  };
}

export type PartidaItem = DataLocal & {
  match_id: string;
  tipo_partida: string | null;
  adversario: { nome: string | null; club_id_ea: number | null };
  placar: { gols_pro: number; gols_contra: number; saldo: number; texto: string };
  resultado: Resultado;
  editada: boolean;
  abandono_confirmado: boolean;
};

/** Item de partida para a saida. Do adversario so nome, club_id da EA e placar. */
export function itemPartida(p: PartidaMcp): PartidaItem {
  return {
    match_id: p.matchId,
    tipo_partida: p.tipoPartida,
    ...formatarLocal(p.timestampEpoch),
    adversario: { nome: p.adversarioNome, club_id_ea: p.adversarioClubId },
    placar: {
      gols_pro: p.golsPro,
      gols_contra: p.golsContra,
      saldo: p.golsPro - p.golsContra,
      texto: `${p.golsPro} x ${p.golsContra}`,
    },
    resultado: p.resultado,
    editada: p.editada,
    abandono_confirmado: p.abandonoConfirmado,
  };
}

// ---------------------------------------------------------------------------
// Sequencias
// ---------------------------------------------------------------------------

export function sequencias(recenteParaAntigo: Resultado[]): {
  sequenciaAtual: { tipo: Resultado; qtd: number } | null;
  maiorSequenciaVitorias: number;
  maiorInvencibilidade: number;
  maiorSequenciaDerrotas: number;
} {
  const r = recenteParaAntigo;
  let sequenciaAtual: { tipo: Resultado; qtd: number } | null = null;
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
  let cV = 0;
  let maiorInv = 0;
  let cInv = 0;
  let maiorD = 0;
  let cD = 0;
  for (const x of r) {
    cV = x === "V" ? cV + 1 : 0;
    cInv = x === "V" || x === "E" ? cInv + 1 : 0;
    cD = x === "D" ? cD + 1 : 0;
    if (cV > maiorV) maiorV = cV;
    if (cInv > maiorInv) maiorInv = cInv;
    if (cD > maiorD) maiorD = cD;
  }
  return {
    sequenciaAtual,
    maiorSequenciaVitorias: maiorV,
    maiorInvencibilidade: maiorInv,
    maiorSequenciaDerrotas: maiorD,
  };
}

// ---------------------------------------------------------------------------
// Jogadores
// ---------------------------------------------------------------------------

export function ehGoleiroPosicao(pos: string | null): boolean {
  return (pos ?? "").toLowerCase() === "goalkeeper";
}

export function cleanSheetJogador(l: JogadorLinha): boolean {
  return l.cleanSheetDef > 0 || l.cleanSheetGk > 0;
}

export type AgregadoJogador = {
  persona_id: string;
  nome: string;
  posicao_mais_jogada: string | null;
  eh_goleiro: boolean;
  jogos: number;
  minutos_jogados: number;
  gols: number;
  assistencias: number;
  ga_por_jogo: number;
  nota_media: number;
  craque: number;
  chutes: number;
  conversao_chutes_pct: number;
  passes_certos: number;
  passes_tentados: number;
  precisao_passe_pct: number;
  desarmes_certos: number;
  desarmes_tentados: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  aproveitamento_pct: number;
  defesas: number;
  defesas_por_jogo: number;
  gols_sofridos: number;
  clean_sheets: number;
};

type Acc = {
  personaId: string;
  nome: string | null;
  nomeOrdem: number;
  jogos: number;
  segundos: number;
  gols: number;
  assistencias: number;
  somaRating: number;
  craque: number;
  chutes: number;
  passesCertos: number;
  passesTentados: number;
  desarmesCertos: number;
  desarmesTentados: number;
  defesas: number;
  golsSofridos: number;
  cleanSheets: number;
  pos: Map<string, number>;
  v: number;
  e: number;
  d: number;
};

/**
 * Agrega por persona_id (so humanos). `ordemPorPartida`: posicao da partida na
 * lista do mais recente (0) para o mais antigo; o nome exibido e o nome real da
 * partida mais recente. `resultadoPorPartida` alimenta V/E/D e aproveitamento.
 */
export function agregarJogadores(
  linhas: JogadorLinha[],
  resultadoPorPartida: Map<string, Resultado>,
  ordemPorPartida: Map<string, number>,
): AgregadoJogador[] {
  const mapa = new Map<string, Acc>();
  for (const l of linhas) {
    const ordem = ordemPorPartida.get(l.matchId) ?? Number.MAX_SAFE_INTEGER;
    let a = mapa.get(l.personaId);
    if (!a) {
      a = {
        personaId: l.personaId,
        nome: null,
        nomeOrdem: Number.MAX_SAFE_INTEGER,
        jogos: 0,
        segundos: 0,
        gols: 0,
        assistencias: 0,
        somaRating: 0,
        craque: 0,
        chutes: 0,
        passesCertos: 0,
        passesTentados: 0,
        desarmesCertos: 0,
        desarmesTentados: 0,
        defesas: 0,
        golsSofridos: 0,
        cleanSheets: 0,
        pos: new Map(),
        v: 0,
        e: 0,
        d: 0,
      };
      mapa.set(l.personaId, a);
    }
    a.jogos += 1;
    a.segundos += l.secondsPlayed;
    a.gols += l.gols;
    a.assistencias += l.assistencias;
    a.somaRating += l.rating ?? 0;
    a.craque += l.mom;
    a.chutes += l.chutes;
    a.passesCertos += l.passesCertos;
    a.passesTentados += l.passesTentados;
    a.desarmesCertos += l.desarmesCertos;
    a.desarmesTentados += l.desarmesTentados;
    a.defesas += l.defesas;
    a.golsSofridos += l.golsSofridos;
    if (cleanSheetJogador(l)) a.cleanSheets += 1;
    if (l.pos) a.pos.set(l.pos, (a.pos.get(l.pos) ?? 0) + 1);
    const r = resultadoPorPartida.get(l.matchId);
    if (r === "V") a.v += 1;
    else if (r === "E") a.e += 1;
    else if (r === "D") a.d += 1;
    if (ehNomeReal(l.playername) && ordem < a.nomeOrdem) {
      a.nome = l.playername;
      a.nomeOrdem = ordem;
    }
  }

  return [...mapa.values()].map((a) => {
    let posicao: string | null = null;
    let maior = -1;
    for (const [p, q] of a.pos) {
      if (q > maior) {
        maior = q;
        posicao = p;
      }
    }
    return {
      persona_id: a.personaId,
      nome: nomeExibicao(a.nome, a.personaId),
      posicao_mais_jogada: posicao,
      eh_goleiro: ehGoleiroPosicao(posicao) || a.defesas > 0,
      jogos: a.jogos,
      minutos_jogados: Math.round(a.segundos / 60),
      gols: a.gols,
      assistencias: a.assistencias,
      ga_por_jogo: media(a.gols + a.assistencias, a.jogos),
      nota_media: media(a.somaRating, a.jogos),
      craque: a.craque,
      chutes: a.chutes,
      conversao_chutes_pct: pct(a.gols, a.chutes),
      passes_certos: a.passesCertos,
      passes_tentados: a.passesTentados,
      precisao_passe_pct: pct(a.passesCertos, a.passesTentados),
      desarmes_certos: a.desarmesCertos,
      desarmes_tentados: a.desarmesTentados,
      vitorias: a.v,
      empates: a.e,
      derrotas: a.d,
      aproveitamento_pct: aproveitamentoPct(a.v, a.e, a.jogos),
      defesas: a.defesas,
      defesas_por_jogo: media(a.defesas, a.jogos),
      gols_sofridos: a.golsSofridos,
      clean_sheets: a.cleanSheets,
    };
  });
}

export type Destaque = { persona_id: string; nome: string; valor: number };

const MIN_JOGOS_NOTA = 5;

function melhorPor(
  lista: AgregadoJogador[],
  valor: (a: AgregadoJogador) => number,
  filtro?: (a: AgregadoJogador) => boolean,
): Destaque | null {
  let melhor: AgregadoJogador | null = null;
  let melhorValor = 0;
  for (const a of filtro ? lista.filter(filtro) : lista) {
    const v = valor(a);
    if (v <= 0) continue;
    // Desempate deterministico: mais jogos e, depois, menor persona_id.
    const ganha =
      melhor === null ||
      v > melhorValor ||
      (v === melhorValor &&
        (a.jogos > melhor.jogos ||
          (a.jogos === melhor.jogos &&
            a.persona_id.localeCompare(melhor.persona_id, "en", { numeric: true }) < 0)));
    if (ganha) {
      melhor = a;
      melhorValor = v;
    }
  }
  return melhor
    ? { persona_id: melhor.persona_id, nome: melhor.nome, valor: melhorValor }
    : null;
}

export function destaques(lista: AgregadoJogador[]) {
  return {
    artilheiro: melhorPor(lista, (a) => a.gols),
    lider_assistencias: melhorPor(lista, (a) => a.assistencias),
    mais_craque: melhorPor(lista, (a) => a.craque),
    melhor_nota_media: melhorPor(
      lista,
      (a) => a.nota_media,
      (a) => a.jogos >= MIN_JOGOS_NOTA,
    ),
  };
}

export type TotaisHumanos = {
  chutes: number;
  passes_certos: number;
  passes_tentados: number;
  precisao_passe_pct: number;
  desarmes_certos: number;
  desarmes_tentados: number;
  precisao_desarme_pct: number;
  defesas: number;
};

export function totaisHumanos(linhas: JogadorLinha[]): TotaisHumanos {
  let chutes = 0;
  let pc = 0;
  let pt = 0;
  let dc = 0;
  let dt = 0;
  let defesas = 0;
  for (const l of linhas) {
    chutes += l.chutes;
    pc += l.passesCertos;
    pt += l.passesTentados;
    dc += l.desarmesCertos;
    dt += l.desarmesTentados;
    defesas += l.defesas;
  }
  return {
    chutes,
    passes_certos: pc,
    passes_tentados: pt,
    precisao_passe_pct: pct(pc, pt),
    desarmes_certos: dc,
    desarmes_tentados: dt,
    precisao_desarme_pct: pct(dc, dt),
    defesas,
  };
}

// ---------------------------------------------------------------------------
// Resumo do clube
// ---------------------------------------------------------------------------

/** `partidas` em ordem decrescente (mais recente primeiro). */
export function construirResumo(partidas: PartidaMcp[], jogadores: JogadorLinha[]) {
  const jogos = partidas.length;
  let v = 0;
  let e = 0;
  let d = 0;
  let golsPro = 0;
  let golsContra = 0;
  let semSofrer = 0;
  let semMarcar = 0;
  for (const p of partidas) {
    if (p.resultado === "V") v += 1;
    else if (p.resultado === "E") e += 1;
    else d += 1;
    golsPro += p.golsPro;
    golsContra += p.golsContra;
    if (p.golsContra === 0) semSofrer += 1;
    if (p.golsPro === 0) semMarcar += 1;
  }

  const resultados = partidas.map((p) => p.resultado);
  const seq = sequencias(resultados);
  const totais = totaisHumanos(jogadores);
  const resultadoPorPartida = new Map(partidas.map((p) => [p.matchId, p.resultado] as const));
  const ordemPorPartida = new Map(partidas.map((p, i) => [p.matchId, i] as const));
  const agregados = agregarJogadores(jogadores, resultadoPorPartida, ordemPorPartida);
  const somaRating = jogadores.reduce((s, l) => s + (l.rating ?? 0), 0);
  const comDados = new Set(jogadores.map((l) => l.matchId)).size;

  return {
    resumo: {
      jogos,
      vitorias: v,
      empates: e,
      derrotas: d,
      aproveitamento_pct: aproveitamentoPct(v, e, jogos),
      gols_pro: golsPro,
      gols_contra: golsContra,
      saldo_gols: golsPro - golsContra,
      gols_pro_por_jogo: media(golsPro, jogos),
      gols_contra_por_jogo: media(golsContra, jogos),
      jogos_sem_sofrer_gol: semSofrer,
      jogos_sem_marcar: semMarcar,
    },
    jogadores_humanos: {
      partidas_com_dados: comDados,
      chutes: totais.chutes,
      passes_certos: totais.passes_certos,
      passes_tentados: totais.passes_tentados,
      precisao_passe_pct: totais.precisao_passe_pct,
      desarmes_certos: totais.desarmes_certos,
      desarmes_tentados: totais.desarmes_tentados,
      defesas: totais.defesas,
      nota_media: media(somaRating, jogadores.length),
    },
    forma: {
      ultimos_resultados: resultados.slice(0, 10),
      sequencia_atual: seq.sequenciaAtual,
      maior_sequencia_vitorias: seq.maiorSequenciaVitorias,
      maior_invencibilidade: seq.maiorInvencibilidade,
      maior_sequencia_derrotas: seq.maiorSequenciaDerrotas,
    },
    destaques: destaques(agregados),
  };
}

// ---------------------------------------------------------------------------
// Jogadores: filtro, ordenacao e perfil (etapa D)
// ---------------------------------------------------------------------------

export type GrupoJogadores = "todos" | "linha" | "goleiros";

export const CRITERIOS_ORDEM_JOGADORES = [
  "jogos",
  "gols",
  "assistencias",
  "ga_por_jogo",
  "nota_media",
  "craque",
  "conversao_chutes_pct",
  "precisao_passe_pct",
  "desarmes_certos",
  "aproveitamento_pct",
  "defesas",
  "clean_sheets",
] as const;

export type CriterioOrdemJogadores = (typeof CRITERIOS_ORDEM_JOGADORES)[number];

export type OrdemLista = "desc" | "asc";

/**
 * Filtra por grupo (goleiros x linha) e minimo de jogos, ordena (desempate por
 * jogos desc e nome) e informa o total antes do corte por `limite`.
 */
export function filtrarOrdenarJogadores(
  lista: AgregadoJogador[],
  p: {
    grupo: GrupoJogadores;
    minJogos: number;
    ordenarPor: CriterioOrdemJogadores;
    ordem: OrdemLista;
    limite: number;
  },
): { total: number; itens: AgregadoJogador[] } {
  const filtrados = lista.filter((a) => {
    if (a.jogos < p.minJogos) return false;
    if (p.grupo === "goleiros") return a.eh_goleiro;
    if (p.grupo === "linha") return !a.eh_goleiro;
    return true;
  });
  const sinal = p.ordem === "asc" ? 1 : -1;
  filtrados.sort(
    (a, b) =>
      sinal * (a[p.ordenarPor] - b[p.ordenarPor]) ||
      b.jogos - a.jogos ||
      a.nome.localeCompare(b.nome, "pt-BR") ||
      a.persona_id.localeCompare(b.persona_id, "en", { numeric: true }),
  );
  return { total: filtrados.length, itens: filtrados.slice(0, p.limite) };
}

export type ResolucaoJogador =
  | { tipo: "ok"; personaId: string }
  | { tipo: "nenhum" }
  | { tipo: "ambiguo"; candidatos: { persona_id: string; nome: string }[] };

/**
 * Resolve o jogador entre as linhas do PROPRIO clube ja lidas no recorte.
 * `persona_id` e exato. Por `nome`: igualdade sem diferenciar maiusculas
 * (qualquer nome real usado pela persona) e, se nao houver, "contem".
 */
export function resolverJogador(
  linhas: JogadorLinha[],
  entrada: { personaId?: string; nome?: string },
  ordemPorPartida: Map<string, number>,
): ResolucaoJogador {
  if (entrada.personaId) {
    return linhas.some((l) => l.personaId === entrada.personaId)
      ? { tipo: "ok", personaId: entrada.personaId }
      : { tipo: "nenhum" };
  }
  const alvo = limparTexto(entrada.nome ?? "").toLowerCase();
  if (alvo.length < 2) return { tipo: "nenhum" };

  const nomesPorPersona = new Map<string, Set<string>>();
  const recentePorPersona = new Map<string, { ordem: number; nome: string | null }>();
  for (const l of linhas) {
    const nomes = nomesPorPersona.get(l.personaId) ?? new Set<string>();
    if (ehNomeReal(l.playername)) nomes.add(limparTexto(l.playername).toLowerCase());
    nomesPorPersona.set(l.personaId, nomes);
    const ordem = ordemPorPartida.get(l.matchId) ?? Number.MAX_SAFE_INTEGER;
    const atual = recentePorPersona.get(l.personaId);
    if (!atual || (ehNomeReal(l.playername) && (atual.nome === null || ordem < atual.ordem))) {
      recentePorPersona.set(l.personaId, {
        ordem,
        nome: ehNomeReal(l.playername) ? l.playername : (atual?.nome ?? null),
      });
    }
  }
  const nomeDe = (id: string) => nomeExibicao(recentePorPersona.get(id)?.nome, id);
  const todos = [...nomesPorPersona.keys()];
  const nomesDe = (id: string) => {
    const s = new Set(nomesPorPersona.get(id));
    s.add(nomeDe(id).toLowerCase());
    return s;
  };
  const exatos = todos.filter((id) => nomesDe(id).has(alvo));
  const achados =
    exatos.length > 0
      ? exatos
      : todos.filter((id) => [...nomesDe(id)].some((n) => n.includes(alvo)));
  if (achados.length === 0) return { tipo: "nenhum" };
  if (achados.length === 1) return { tipo: "ok", personaId: achados[0] };
  return {
    tipo: "ambiguo",
    candidatos: achados
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
      .slice(0, 10)
      .map((id) => ({ persona_id: id, nome: nomeDe(id) })),
  };
}

/** Distribuicao de posicoes (partidas e %) das linhas de um jogador. */
export function distribuicaoPosicoes(
  linhas: JogadorLinha[],
): { posicao: string; partidas: number; pct: number }[] {
  const cont = new Map<string, number>();
  for (const l of linhas) {
    const p = l.pos && l.pos.trim() !== "" ? l.pos : "desconhecida";
    cont.set(p, (cont.get(p) ?? 0) + 1);
  }
  return [...cont.entries()]
    .map(([posicao, partidas]) => ({ posicao, partidas, pct: pct(partidas, linhas.length) }))
    .sort((a, b) => b.partidas - a.partidas || a.posicao.localeCompare(b.posicao));
}

export type PontoPerfil = {
  match_id: string;
  data_local: string;
  hora_local: string;
  adversario_nome: string | null;
  resultado: Resultado;
  placar: string;
  posicao: string | null;
  nota: number | null;
  gols: number;
  assistencias: number;
  chutes: number;
  passes_certos: number;
  passes_tentados: number;
  desarmes_certos: number;
  defesas: number;
  craque: boolean;
  minutos_jogados: number;
};

/** Serie do jogador por partida, da mais antiga para a mais recente (so as partidas em que jogou). */
export function seriePerfil(
  linhas: JogadorLinha[],
  partidaPorId: Map<string, PartidaMcp>,
): PontoPerfil[] {
  const pontos: { epoch: number; ponto: PontoPerfil }[] = [];
  for (const l of linhas) {
    const p = partidaPorId.get(l.matchId);
    if (!p) continue;
    const dl = formatarLocal(p.timestampEpoch);
    pontos.push({
      epoch: p.timestampEpoch,
      ponto: {
        match_id: p.matchId,
        data_local: dl.data_local,
        hora_local: dl.hora_local,
        adversario_nome: p.adversarioNome,
        resultado: p.resultado,
        placar: `${p.golsPro} x ${p.golsContra}`,
        posicao: l.pos,
        nota: l.rating,
        gols: l.gols,
        assistencias: l.assistencias,
        chutes: l.chutes,
        passes_certos: l.passesCertos,
        passes_tentados: l.passesTentados,
        desarmes_certos: l.desarmesCertos,
        defesas: l.defesas,
        craque: l.mom > 0,
        minutos_jogados: Math.round(l.secondsPlayed / 60),
      },
    });
  }
  pontos.sort(
    (a, b) => a.epoch - b.epoch || a.ponto.match_id.localeCompare(b.ponto.match_id),
  );
  return pontos.map((x) => x.ponto);
}

/** Nomes reais usados pela persona, exceto o atual (mais recentes primeiro), ate 10. */
export function nomesAnteriores(
  linhas: JogadorLinha[],
  ordemPorPartida: Map<string, number>,
  nomeAtual: string,
): string[] {
  const ordenadas = [...linhas].sort(
    (a, b) =>
      (ordemPorPartida.get(a.matchId) ?? Number.MAX_SAFE_INTEGER) -
      (ordemPorPartida.get(b.matchId) ?? Number.MAX_SAFE_INTEGER),
  );
  const vistos = new Set<string>([nomeAtual]);
  const saida: string[] = [];
  for (const l of ordenadas) {
    if (!ehNomeReal(l.playername)) continue;
    const nome = limparTexto(l.playername);
    if (nome === "" || vistos.has(nome)) continue;
    vistos.add(nome);
    saida.push(nome);
    if (saida.length >= 10) break;
  }
  return saida;
}

// ---------------------------------------------------------------------------
// Adversarios (etapa D)
// ---------------------------------------------------------------------------

export type AgregadoAdversario = {
  adversario: { nome: string | null; club_id_ea: number | null };
  jogos: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  aproveitamento_pct: number;
  gols_pro: number;
  gols_contra: number;
  saldo_gols: number;
  media_gols_pro: number;
  media_gols_contra: number;
  ultimo_jogo_em: string;
  amostra_pequena: boolean;
};

export const CRITERIOS_ORDEM_ADVERSARIOS = [
  "jogos",
  "aproveitamento_pct",
  "saldo_gols",
  "gols_pro",
  "gols_contra",
  "ultimo_jogo",
] as const;

export type CriterioOrdemAdversarios = (typeof CRITERIOS_ORDEM_ADVERSARIOS)[number];

export const AMOSTRA_PEQUENA_ATE = 2;

type AccAdv = {
  nome: string | null;
  clubId: number | null;
  ultimoEpoch: number;
  jogos: number;
  v: number;
  e: number;
  d: number;
  golsPro: number;
  golsContra: number;
};

/**
 * Agrupa por `adversario_club_id` (quando existe) ou, sem ele, pelo nome em
 * minusculas (como a pagina publica). Do adversario so nome e club_id da EA;
 * o nome exibido e o da partida mais recente.
 */
export function agruparPorAdversario(
  partidas: PartidaMcp[],
  p: {
    minJogos: number;
    ordenarPor: CriterioOrdemAdversarios;
    ordem: OrdemLista;
    limite: number;
  },
): { total: number; itens: AgregadoAdversario[] } {
  const mapa = new Map<string, AccAdv>();
  for (const x of partidas) {
    const chave =
      x.adversarioClubId !== null
        ? `id:${x.adversarioClubId}`
        : `nome:${(x.adversarioNome ?? "").toLowerCase()}`;
    let a = mapa.get(chave);
    if (!a) {
      a = {
        nome: null,
        clubId: x.adversarioClubId,
        ultimoEpoch: -1,
        jogos: 0,
        v: 0,
        e: 0,
        d: 0,
        golsPro: 0,
        golsContra: 0,
      };
      mapa.set(chave, a);
    }
    a.jogos += 1;
    a.golsPro += x.golsPro;
    a.golsContra += x.golsContra;
    if (x.resultado === "V") a.v += 1;
    else if (x.resultado === "E") a.e += 1;
    else a.d += 1;
    if (x.timestampEpoch > a.ultimoEpoch) {
      a.ultimoEpoch = x.timestampEpoch;
      a.nome = x.adversarioNome;
    }
  }

  const lista = [...mapa.values()]
    .filter((a) => a.jogos >= p.minJogos)
    .map((a) => ({
      epoch: a.ultimoEpoch,
      item: {
        adversario: { nome: a.nome, club_id_ea: a.clubId },
        jogos: a.jogos,
        vitorias: a.v,
        empates: a.e,
        derrotas: a.d,
        aproveitamento_pct: aproveitamentoPct(a.v, a.e, a.jogos),
        gols_pro: a.golsPro,
        gols_contra: a.golsContra,
        saldo_gols: a.golsPro - a.golsContra,
        media_gols_pro: media(a.golsPro, a.jogos),
        media_gols_contra: media(a.golsContra, a.jogos),
        ultimo_jogo_em: formatarLocal(a.ultimoEpoch).data_local,
        amostra_pequena: a.jogos <= AMOSTRA_PEQUENA_ATE,
      } satisfies AgregadoAdversario,
    }));
  const valor = (x: (typeof lista)[number]) =>
    p.ordenarPor === "ultimo_jogo" ? x.epoch : x.item[p.ordenarPor];
  const sinal = p.ordem === "asc" ? 1 : -1;
  lista.sort(
    (a, b) =>
      sinal * (valor(a) - valor(b)) ||
      b.item.jogos - a.item.jogos ||
      (a.item.adversario.nome ?? "").localeCompare(b.item.adversario.nome ?? "", "pt-BR"),
  );
  return { total: lista.length, itens: lista.slice(0, p.limite).map((x) => x.item) };
}

// ---------------------------------------------------------------------------
// Serie temporal (etapa D)
// ---------------------------------------------------------------------------

export type PontoSerie = {
  indice: number;
  match_id: string;
  jogada_em_utc: string;
  data_local: string;
  adversario_nome: string | null;
  resultado: Resultado;
  gols_pro: number;
  gols_contra: number;
  saldo: number;
  pontos_acumulados: number;
  aproveitamento_acumulado_pct: number;
  media_movel_gols_pro: number;
  media_movel_gols_contra: number;
  media_movel_saldo: number;
  media_movel_aproveitamento_pct: number;
  nota_media_time: number | null;
  jogadores_humanos: number;
};

/**
 * `cronologicas`: da mais antiga para a mais recente. Media movel com janela
 * parcial no inicio (mesma regra do site). `nota_media_time` = media das notas
 * dos jogadores humanos da partida (null sem jogadores).
 */
export function construirSerie(
  cronologicas: PartidaMcp[],
  jogadores: JogadorLinha[],
  janela: number,
): PontoSerie[] {
  const porPartida = new Map<string, { soma: number; qtd: number }>();
  for (const l of jogadores) {
    const a = porPartida.get(l.matchId) ?? { soma: 0, qtd: 0 };
    a.soma += l.rating ?? 0;
    a.qtd += 1;
    porPartida.set(l.matchId, a);
  }
  const pontos = (r: Resultado) => (r === "V" ? 3 : r === "E" ? 1 : 0);
  let acumulado = 0;
  return cronologicas.map((p, i) => {
    acumulado += pontos(p.resultado);
    const ini = Math.max(0, i - janela + 1);
    const jan = cronologicas.slice(ini, i + 1);
    const n = jan.length;
    const somaPro = jan.reduce((t, x) => t + x.golsPro, 0);
    const somaContra = jan.reduce((t, x) => t + x.golsContra, 0);
    const pontosJan = jan.reduce((t, x) => t + pontos(x.resultado), 0);
    const h = porPartida.get(p.matchId);
    return {
      indice: i + 1,
      match_id: p.matchId,
      jogada_em_utc: formatarLocal(p.timestampEpoch).jogada_em_utc,
      data_local: formatarLocal(p.timestampEpoch).data_local,
      adversario_nome: p.adversarioNome,
      resultado: p.resultado,
      gols_pro: p.golsPro,
      gols_contra: p.golsContra,
      saldo: p.golsPro - p.golsContra,
      pontos_acumulados: acumulado,
      aproveitamento_acumulado_pct: arredondar((acumulado / (3 * (i + 1))) * 100, 1),
      media_movel_gols_pro: media(somaPro, n),
      media_movel_gols_contra: media(somaContra, n),
      media_movel_saldo: media(somaPro - somaContra, n),
      media_movel_aproveitamento_pct: arredondar((pontosJan / (3 * n)) * 100, 1),
      nota_media_time: h && h.qtd > 0 ? media(h.soma, h.qtd) : null,
      jogadores_humanos: h?.qtd ?? 0,
    };
  });
}
