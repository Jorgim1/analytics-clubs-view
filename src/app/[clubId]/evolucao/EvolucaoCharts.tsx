"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type PontoEvolucaoUI = {
  rotulo: string;
  golsPro: number;
  golsContra: number;
  mmGolsPro: number;
  mmGolsContra: number;
  aproveitamentoAcum: number;
  notaMediaTime: number;
};

export type PontoSnapshotUI = {
  rotulo: string;
  skillRating: number;
};

type Cores = {
  /** Cor de destaque do clube (hex). */
  destaque: string;
  /** Cor de conteudo/linha secundaria (hex). */
  conteudo: string;
};

const COR_ADVERSARIO = "#f87171"; // vermelho suave, fixo (gols contra)
const EIXO = "rgba(148, 163, 184, 0.6)";
const GRID = "rgba(148, 163, 184, 0.15)";

const tooltipStyle = {
  backgroundColor: "rgba(17, 24, 20, 0.95)",
  border: "1px solid rgba(148,163,184,0.25)",
  borderRadius: 8,
  color: "#f5f7f5",
  fontSize: 12,
} as const;

function eixoProps() {
  return {
    stroke: EIXO,
    tick: { fill: EIXO, fontSize: 11 },
    tickLine: false,
    axisLine: { stroke: GRID },
  } as const;
}

/** Gols pro x contra por partida, com media movel de 5 (area + linhas). */
export function GraficoGols({
  dados,
  cores,
}: {
  dados: PontoEvolucaoUI[];
  cores: Cores;
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={dados} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id="gradPro" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={cores.destaque} stopOpacity={0.5} />
            <stop offset="100%" stopColor={cores.destaque} stopOpacity={0} />
          </linearGradient>
          <linearGradient id="gradContra" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COR_ADVERSARIO} stopOpacity={0.35} />
            <stop offset="100%" stopColor={COR_ADVERSARIO} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey="rotulo" {...eixoProps()} minTickGap={24} />
        <YAxis allowDecimals={false} {...eixoProps()} width={28} />
        <Tooltip contentStyle={tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Area
          type="monotone"
          name="Gols pro"
          dataKey="golsPro"
          stroke={cores.destaque}
          fill="url(#gradPro)"
          strokeWidth={2}
        />
        <Area
          type="monotone"
          name="Gols contra"
          dataKey="golsContra"
          stroke={COR_ADVERSARIO}
          fill="url(#gradContra)"
          strokeWidth={2}
        />
        <Line
          type="monotone"
          name="Media movel (pro)"
          dataKey="mmGolsPro"
          stroke={cores.destaque}
          strokeWidth={3}
          dot={false}
          strokeDasharray="5 3"
        />
        <Line
          type="monotone"
          name="Media movel (contra)"
          dataKey="mmGolsContra"
          stroke={COR_ADVERSARIO}
          strokeWidth={3}
          dot={false}
          strokeDasharray="5 3"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Aproveitamento acumulado (area 0-100%). */
export function GraficoAproveitamento({
  dados,
  cores,
}: {
  dados: PontoEvolucaoUI[];
  cores: Cores;
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={dados} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id="gradAprov" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={cores.destaque} stopOpacity={0.5} />
            <stop offset="100%" stopColor={cores.destaque} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey="rotulo" {...eixoProps()} minTickGap={24} />
        <YAxis domain={[0, 100]} {...eixoProps()} width={32} unit="%" />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${v}%`} />
        <Area
          type="monotone"
          name="Aproveitamento"
          dataKey="aproveitamentoAcum"
          stroke={cores.destaque}
          fill="url(#gradAprov)"
          strokeWidth={2}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Nota media do time por partida (linha 0-10). */
export function GraficoNota({
  dados,
  cores,
}: {
  dados: PontoEvolucaoUI[];
  cores: Cores;
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={dados} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey="rotulo" {...eixoProps()} minTickGap={24} />
        <YAxis domain={[0, 10]} {...eixoProps()} width={28} />
        <Tooltip contentStyle={tooltipStyle} />
        <Line
          type="monotone"
          name="Nota media"
          dataKey="notaMediaTime"
          stroke={cores.conteudo}
          strokeWidth={2}
          dot={{ r: 3, fill: cores.destaque }}
          activeDot={{ r: 5 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Skill rating ao longo do tempo (area). */
export function GraficoSkill({
  dados,
  cores,
}: {
  dados: PontoSnapshotUI[];
  cores: Cores;
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={dados} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id="gradSkill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={cores.destaque} stopOpacity={0.5} />
            <stop offset="100%" stopColor={cores.destaque} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey="rotulo" {...eixoProps()} minTickGap={24} />
        <YAxis {...eixoProps()} width={44} domain={["auto", "auto"]} />
        <Tooltip contentStyle={tooltipStyle} />
        <Area
          type="monotone"
          name="Skill rating"
          dataKey="skillRating"
          stroke={cores.destaque}
          fill="url(#gradSkill)"
          strokeWidth={2}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
