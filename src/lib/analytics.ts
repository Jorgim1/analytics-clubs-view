import "server-only";

import { createSupabaseAnonClient } from "@/lib/supabase/server";

export type Resultado = "V" | "E" | "D";

function aprov(v: number, e: number, j: number): number {
  if (j === 0) return 0;
  return Math.round(((3 * v + e) / (3 * j)) * 100);
}

function pct(n: number, d: number): number {
  if (d <= 0) return 0;
  return Math.round((n / d) * 100);
}

/** Categoria de posicao a partir do valor cru da EA. */
function categoriaPos(pos: string | null): "Ataque" | "Meio" | "Defesa" | "Goleiro" | "Outro" {
  switch ((pos ?? "").toLowerCase()) {
    case "forward":
      return "Ataque";
    case "midfielder":
      return "Meio";
    case "defender":
      return "Defesa";
    case "goalkeeper":
      return "Goleiro";
    default:
      return "Outro";
  }
}

type PartidaRow = {
  match_id: string;
  gols: number | null;
  gols_contra: number | null;
  resultado: Resultado | null;
  adversario_club_id: number | null;
  adversario_nome: string | null;
  status_abandono: string | null;
  partidas: { timestamp_epoch: number | null } | null;
};

type JogRow = {
  match_id: string;
  club_id: number;
  persona_id: number | string;
  playername: string | null;
  pos: string | null;
  gols: number | null;
  assistencias: number | null;
  chutes: number | null;
  passes_certos: number | null;
  passes_tentados: number | null;
  desarmes_certos: number | null;
};

type PartidaBase = {
  matchId: string;
  ts: number;
  gols: number;
  golsContra: number;
  resultado: Resultado;
  adversarioClubId: number | null;
  adversarioNome: string | null;
  abandonoConfirmado: boolean;
};

export type ConfrontoAdversario = {
  clubId: number | null;
  nome: string;
  jogos: number;
  v: number;
  e: number;
  d: number;
  golsPro: number;
  golsContra: number;
  aproveitamento: number;
  amostraPequena: boolean;
};

export type FaixaDesempenho = {
  rotulo: string;
  jogos: number;
  aproveitamento: number;
};

export type LinhaNumJogadores = {
  qtd: number;
  jogos: number;
  v: number;
  e: number;
  d: number;
  aproveitamento: number;
  amostraPequena: boolean;
};

export type ImpactoJogador = {
  personaId: string;
  playername: string;
  jogosCom: number;
  jogosSem: number;
  aprovCom: number;
  aprovSem: number;
  saldoJogoCom: number;
  saldoJogoSem: number;
  difAprov: number;
};

export type Dupla = {
  nomes: string;
  jogos: number;
  aproveitamento: number;
  saldo: number;
};

export type DistribuicaoItem = { categoria: string; valor: number; pctValor: number };

export type Eficiencia = {
  conversaoChutesClube: number;
  conversaoChutesAdv: number;
  precisaoPasseClube: number;
  precisaoPasseAdv: number;
  desarmesClube: number;
  desarmesAdv: number;
};

export type Abandonos = {
  total: number;
  pctSobreJogos: number;
  comVitoria: number;
  comEmpate: number;
  comDerrota: number;
};

export type AnalisesClube = {
  temPartidas: boolean;
  jogos: number;
  confrontos: ConfrontoAdversario[];
  porHorario: FaixaDesempenho[];
  porDia: FaixaDesempenho[];
  porNumeroJogadores: LinhaNumJogadores[];
  impacto: ImpactoJogador[];
  duplas: Dupla[];
  distribuicaoGols: DistribuicaoItem[];
  distribuicaoAssist: DistribuicaoItem[];
  eficienciaTotal: Eficiencia;
  eficienciaUltimas10: Eficiencia;
  janelaEficienciaRecente: number;
  abandonos: Abandonos;
};

const MIN_AMOSTRA = 3;
const MIN_IMPACTO = 5;
const MIN_DUPLA = 5;

const FAIXAS: { rotulo: string; de: number; ate: number }[] = [
  { rotulo: "Madrugada (0-5h)", de: 0, ate: 5 },
  { rotulo: "Manhã (6-11h)", de: 6, ate: 11 },
  { rotulo: "Tarde (12-17h)", de: 12, ate: 17 },
  { rotulo: "Noite (18-23h)", de: 18, ate: 23 },
];
const DIAS = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];

/** Hora e dia da semana no fuso de Brasilia a partir do epoch (s) UTC. */
function horaDiaBrasilia(epochSeg: number): { hora: number; dia: number } {
  const d = new Date(epochSeg * 1000);
  const fmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    hour12: false,
    weekday: "short",
  });
  const partes = fmt.formatToParts(d);
  const horaStr = partes.find((p) => p.type === "hour")?.value ?? "0";
  let hora = Number(horaStr) % 24;
  if (Number.isNaN(hora)) hora = 0;
  // Dia da semana: recalcula via getUTC + offset -3h de forma simples.
  const local = new Date((epochSeg - 3 * 3600) * 1000);
  const dia = local.getUTCDay();
  return { hora, dia };
}

function resultadoDe(gols: number, golsContra: number): Resultado {
  if (gols > golsContra) return "V";
  if (gols < golsContra) return "D";
  return "E";
}

function eficienciaDe(rows: JogRow[]): {
  gols: number;
  chutes: number;
  passesCertos: number;
  passesTentados: number;
  desarmes: number;
} {
  return rows.reduce(
    (acc, r) => {
      acc.gols += r.gols ?? 0;
      acc.chutes += r.chutes ?? 0;
      acc.passesCertos += r.passes_certos ?? 0;
      acc.passesTentados += r.passes_tentados ?? 0;
      acc.desarmes += r.desarmes_certos ?? 0;
      return acc;
    },
    { gols: 0, chutes: 0, passesCertos: 0, passesTentados: 0, desarmes: 0 },
  );
}

function montarEficiencia(clube: JogRow[], adv: JogRow[]): Eficiencia {
  const c = eficienciaDe(clube);
  const a = eficienciaDe(adv);
  return {
    conversaoChutesClube: pct(c.gols, c.chutes),
    conversaoChutesAdv: pct(a.gols, a.chutes),
    precisaoPasseClube: pct(c.passesCertos, c.passesTentados),
    precisaoPasseAdv: pct(a.passesCertos, a.passesTentados),
    desarmesClube: c.desarmes,
    desarmesAdv: a.desarmes,
  };
}

/**
 * Carrega todas as analises do clube (HU031-HU038) a partir das partidas
 * contabilizadas e dos jogadores dos dois clubes. Leitura anon.
 */
export async function carregarAnalises(
  equipeId: string,
  clubId: number,
  ultimosN?: number | null,
): Promise<AnalisesClube> {
  const db = createSupabaseAnonClient();

  const { data: pcData } = await db
    .from("partida_clube")
    .select(
      "match_id, gols, gols_contra, resultado, adversario_club_id, adversario_nome, status_abandono, partidas!inner(timestamp_epoch)",
    )
    .eq("equipe_id", equipeId)
    .eq("removido", false)
    .in("status_abandono", ["sem_indicio", "confirmada"]);

  const partidas: PartidaBase[] = ((pcData ?? []) as unknown as PartidaRow[])
    .map((l) => {
      const gols = l.gols ?? 0;
      const golsContra = l.gols_contra ?? 0;
      return {
        matchId: l.match_id,
        ts: l.partidas?.timestamp_epoch ?? 0,
        gols,
        golsContra,
        resultado: l.resultado ?? resultadoDe(gols, golsContra),
        adversarioClubId: l.adversario_club_id,
        adversarioNome: l.adversario_nome,
        abandonoConfirmado: (l.status_abandono ?? "") === "confirmada",
      };
    })
    .sort((a, b) => a.ts - b.ts);

  // Corte "ultimos N jogos": pega os N mais recentes (desc) e reordena asc.
  const partidasFiltradas =
    ultimosN && ultimosN > 0
      ? [...partidas]
          .sort((a, b) => b.ts - a.ts)
          .slice(0, ultimosN)
          .sort((a, b) => a.ts - b.ts)
      : partidas;

  const vazio: AnalisesClube = {
    temPartidas: false,
    jogos: 0,
    confrontos: [],
    porHorario: FAIXAS.map((f) => ({ rotulo: f.rotulo, jogos: 0, aproveitamento: 0 })),
    porDia: DIAS.map((d) => ({ rotulo: d, jogos: 0, aproveitamento: 0 })),
    porNumeroJogadores: [],
    impacto: [],
    duplas: [],
    distribuicaoGols: [],
    distribuicaoAssist: [],
    eficienciaTotal: montarEficiencia([], []),
    eficienciaUltimas10: montarEficiencia([], []),
    janelaEficienciaRecente: 0,
    abandonos: { total: 0, pctSobreJogos: 0, comVitoria: 0, comEmpate: 0, comDerrota: 0 },
  };
  if (partidasFiltradas.length === 0) return vazio;

  const matchIds = partidasFiltradas.map((p) => p.matchId);
  const partidaPorId = new Map(partidasFiltradas.map((p) => [p.matchId, p]));

  const { data: jgData } = await db
    .from("partida_jogador")
    .select(
      "match_id, club_id, persona_id, playername, pos, gols, assistencias, chutes, passes_certos, passes_tentados, desarmes_certos",
    )
    .in("match_id", matchIds);

  const todos = (jgData ?? []) as JogRow[];
  const jogClube = todos.filter((j) => j.club_id === clubId);
  const jogAdv = todos.filter((j) => j.club_id !== clubId);

  const jogos = partidasFiltradas.length;

  // HU031 - Confronto por adversario
  const porAdv = new Map<
    string,
    ConfrontoAdversario & { ultimoTs: number }
  >();
  for (const p of partidasFiltradas) {
    const chave = p.adversarioClubId != null ? String(p.adversarioClubId) : `nome:${p.adversarioNome ?? "?"}`;
    const atual =
      porAdv.get(chave) ??
      {
        clubId: p.adversarioClubId,
        nome: p.adversarioNome ?? "Adversário",
        jogos: 0,
        v: 0,
        e: 0,
        d: 0,
        golsPro: 0,
        golsContra: 0,
        aproveitamento: 0,
        amostraPequena: false,
        ultimoTs: 0,
      };
    atual.jogos += 1;
    if (p.resultado === "V") atual.v += 1;
    else if (p.resultado === "E") atual.e += 1;
    else atual.d += 1;
    atual.golsPro += p.gols;
    atual.golsContra += p.golsContra;
    if (p.ts >= atual.ultimoTs) {
      atual.ultimoTs = p.ts;
      if (p.adversarioNome) atual.nome = p.adversarioNome;
    }
    porAdv.set(chave, atual);
  }
  const confrontos: ConfrontoAdversario[] = [...porAdv.values()]
    .map((c) => ({
      clubId: c.clubId,
      nome: c.nome,
      jogos: c.jogos,
      v: c.v,
      e: c.e,
      d: c.d,
      golsPro: c.golsPro,
      golsContra: c.golsContra,
      aproveitamento: aprov(c.v, c.e, c.jogos),
      amostraPequena: c.jogos < MIN_AMOSTRA,
    }))
    .sort((a, b) => b.jogos - a.jogos || b.aproveitamento - a.aproveitamento);

  // HU032 - Horario e dia
  const horAgg = FAIXAS.map(() => ({ j: 0, v: 0, e: 0 }));
  const diaAgg = DIAS.map(() => ({ j: 0, v: 0, e: 0 }));
  for (const p of partidasFiltradas) {
    const { hora, dia } = horaDiaBrasilia(p.ts);
    const fIdx = FAIXAS.findIndex((f) => hora >= f.de && hora <= f.ate);
    if (fIdx >= 0) {
      horAgg[fIdx].j += 1;
      if (p.resultado === "V") horAgg[fIdx].v += 1;
      else if (p.resultado === "E") horAgg[fIdx].e += 1;
    }
    diaAgg[dia].j += 1;
    if (p.resultado === "V") diaAgg[dia].v += 1;
    else if (p.resultado === "E") diaAgg[dia].e += 1;
  }
  const porHorario: FaixaDesempenho[] = FAIXAS.map((f, i) => ({
    rotulo: f.rotulo,
    jogos: horAgg[i].j,
    aproveitamento: aprov(horAgg[i].v, horAgg[i].e, horAgg[i].j),
  }));
  const porDia: FaixaDesempenho[] = DIAS.map((d, i) => ({
    rotulo: d,
    jogos: diaAgg[i].j,
    aproveitamento: aprov(diaAgg[i].v, diaAgg[i].e, diaAgg[i].j),
  }));

  // Personas do clube por partida (para HU033/034/035)
  const personasPorMatch = new Map<string, Set<string>>();
  const nomePorPersona = new Map<string, { nome: string; ts: number }>();
  for (const j of jogClube) {
    const set = personasPorMatch.get(j.match_id) ?? new Set<string>();
    const pid = String(j.persona_id);
    set.add(pid);
    personasPorMatch.set(j.match_id, set);
    const ts = partidaPorId.get(j.match_id)?.ts ?? 0;
    const cur = nomePorPersona.get(pid);
    if (!cur || ts >= cur.ts) {
      nomePorPersona.set(pid, { nome: j.playername ?? "Jogador", ts });
    }
  }

  // HU033 - por numero de jogadores humanos
  const porQtd = new Map<number, { j: number; v: number; e: number; d: number }>();
  for (const p of partidasFiltradas) {
    const qtd = personasPorMatch.get(p.matchId)?.size ?? 0;
    if (qtd === 0) continue;
    const a = porQtd.get(qtd) ?? { j: 0, v: 0, e: 0, d: 0 };
    a.j += 1;
    if (p.resultado === "V") a.v += 1;
    else if (p.resultado === "E") a.e += 1;
    else a.d += 1;
    porQtd.set(qtd, a);
  }
  const porNumeroJogadores: LinhaNumJogadores[] = [...porQtd.entries()]
    .map(([qtd, a]) => ({
      qtd,
      jogos: a.j,
      v: a.v,
      e: a.e,
      d: a.d,
      aproveitamento: aprov(a.v, a.e, a.j),
      amostraPequena: a.j < MIN_AMOSTRA,
    }))
    .sort((a, b) => a.qtd - b.qtd);

  // HU034 - impacto (com x sem)
  const todasPersonas = [...nomePorPersona.keys()];
  const impacto: ImpactoJogador[] = [];
  for (const pid of todasPersonas) {
    let jc = 0;
    let vc = 0;
    let ec = 0;
    let saldoCom = 0;
    let js = 0;
    let vs = 0;
    let es = 0;
    let saldoSem = 0;
    for (const p of partidasFiltradas) {
      const jogou = personasPorMatch.get(p.matchId)?.has(pid) ?? false;
      const saldo = p.gols - p.golsContra;
      if (jogou) {
        jc += 1;
        saldoCom += saldo;
        if (p.resultado === "V") vc += 1;
        else if (p.resultado === "E") ec += 1;
      } else {
        js += 1;
        saldoSem += saldo;
        if (p.resultado === "V") vs += 1;
        else if (p.resultado === "E") es += 1;
      }
    }
    if (jc >= MIN_IMPACTO && js >= MIN_IMPACTO) {
      const aprovCom = aprov(vc, ec, jc);
      const aprovSem = aprov(vs, es, js);
      impacto.push({
        personaId: pid,
        playername: nomePorPersona.get(pid)?.nome ?? "Jogador",
        jogosCom: jc,
        jogosSem: js,
        aprovCom,
        aprovSem,
        saldoJogoCom: Math.round((saldoCom / jc) * 100) / 100,
        saldoJogoSem: Math.round((saldoSem / js) * 100) / 100,
        difAprov: aprovCom - aprovSem,
      });
    }
  }
  impacto.sort((a, b) => b.difAprov - a.difAprov);

  // HU035 - duplas
  const parAgg = new Map<string, { j: number; v: number; e: number; saldo: number }>();
  for (const p of partidasFiltradas) {
    const set = personasPorMatch.get(p.matchId);
    if (!set || set.size < 2) continue;
    const arr = [...set].sort();
    const saldo = p.gols - p.golsContra;
    for (let i = 0; i < arr.length; i += 1) {
      for (let k = i + 1; k < arr.length; k += 1) {
        const chave = `${arr[i]}|${arr[k]}`;
        const a = parAgg.get(chave) ?? { j: 0, v: 0, e: 0, saldo: 0 };
        a.j += 1;
        a.saldo += saldo;
        if (p.resultado === "V") a.v += 1;
        else if (p.resultado === "E") a.e += 1;
        parAgg.set(chave, a);
      }
    }
  }
  const duplas: Dupla[] = [...parAgg.entries()]
    .filter(([, a]) => a.j >= MIN_DUPLA)
    .map(([chave, a]) => {
      const [p1, p2] = chave.split("|");
      const n1 = nomePorPersona.get(p1)?.nome ?? "Jogador";
      const n2 = nomePorPersona.get(p2)?.nome ?? "Jogador";
      return {
        nomes: `${n1} + ${n2}`,
        jogos: a.j,
        aproveitamento: aprov(a.v, a.e, a.j),
        saldo: a.saldo,
      };
    })
    .sort((a, b) => b.jogos - a.jogos || b.aproveitamento - a.aproveitamento);

  // HU036 - distribuicao de gols/assist por posicao
  const golsPorCat = new Map<string, number>();
  const assistPorCat = new Map<string, number>();
  let somaGolsJog = 0;
  for (const j of jogClube) {
    const cat = categoriaPos(j.pos);
    golsPorCat.set(cat, (golsPorCat.get(cat) ?? 0) + (j.gols ?? 0));
    assistPorCat.set(cat, (assistPorCat.get(cat) ?? 0) + (j.assistencias ?? 0));
    somaGolsJog += j.gols ?? 0;
  }
  const totalGolsClube = partidasFiltradas.reduce((s, p) => s + p.gols, 0);
  const naoAtribuidos = Math.max(0, totalGolsClube - somaGolsJog);
  const totalGolsDistrib = somaGolsJog + naoAtribuidos;
  const cats = ["Ataque", "Meio", "Defesa", "Goleiro"];
  const distribuicaoGols: DistribuicaoItem[] = [
    ...cats.map((c) => ({
      categoria: c,
      valor: golsPorCat.get(c) ?? 0,
      pctValor: pct(golsPorCat.get(c) ?? 0, totalGolsDistrib),
    })),
    {
      categoria: "Não atribuídos (IA/contra)",
      valor: naoAtribuidos,
      pctValor: pct(naoAtribuidos, totalGolsDistrib),
    },
  ];
  const totalAssist = [...assistPorCat.values()].reduce((s, v) => s + v, 0);
  const distribuicaoAssist: DistribuicaoItem[] = cats.map((c) => ({
    categoria: c,
    valor: assistPorCat.get(c) ?? 0,
    pctValor: pct(assistPorCat.get(c) ?? 0, totalAssist),
  }));

  // HU037 - eficiencia (total e ultimas 10)
  const eficienciaTotal = montarEficiencia(jogClube, jogAdv);
  // Com filtro ativo, a janela "recente" acompanha o recorte das ultimas N
  // (no maximo o total disponivel); sem filtro, mantem o corte fixo de 10.
  const janelaEficienciaRecente =
    ultimosN && ultimosN > 0
      ? Math.min(ultimosN, partidasFiltradas.length)
      : Math.min(10, partidasFiltradas.length);
  const recenteIds = new Set(
    [...partidasFiltradas]
      .sort((a, b) => b.ts - a.ts)
      .slice(0, janelaEficienciaRecente)
      .map((p) => p.matchId),
  );
  const eficienciaUltimas10 = montarEficiencia(
    jogClube.filter((j) => recenteIds.has(j.match_id)),
    jogAdv.filter((j) => recenteIds.has(j.match_id)),
  );

  // HU038 - abandonos
  let abTotal = 0;
  let abV = 0;
  let abE = 0;
  let abD = 0;
  for (const p of partidasFiltradas) {
    if (p.abandonoConfirmado) {
      abTotal += 1;
      if (p.resultado === "V") abV += 1;
      else if (p.resultado === "E") abE += 1;
      else abD += 1;
    }
  }

  return {
    temPartidas: true,
    jogos,
    confrontos,
    porHorario,
    porDia,
    porNumeroJogadores,
    impacto,
    duplas,
    distribuicaoGols,
    distribuicaoAssist,
    eficienciaTotal,
    eficienciaUltimas10,
    janelaEficienciaRecente,
    abandonos: {
      total: abTotal,
      pctSobreJogos: pct(abTotal, jogos),
      comVitoria: abV,
      comEmpate: abE,
      comDerrota: abD,
    },
  };
}
