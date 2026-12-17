import { cn } from "@/lib/cn";

export type PontoLinha = { label: string; valor: number };

type LineChartProps = {
  pontos: PontoLinha[];
  min?: number;
  max?: number;
  altura?: number;
  className?: string;
  ariaLabel?: string;
};

/** Grafico de linha simples (SVG). Usa os tokens do tema (brand-3). */
export function LineChart({
  pontos,
  min,
  max,
  altura = 120,
  className,
  ariaLabel = "Gráfico de linha",
}: LineChartProps) {
  const largura = 480;
  const padX = 8;
  const padY = 10;
  if (pontos.length === 0) {
    return <p className="text-sm text-muted">Sem dados.</p>;
  }
  const valores = pontos.map((p) => p.valor);
  const lo = min ?? Math.min(...valores);
  const hi = max ?? Math.max(...valores);
  const range = hi - lo || 1;
  const n = pontos.length;
  const passo = n > 1 ? (largura - padX * 2) / (n - 1) : 0;

  const coords = pontos.map((p, i) => {
    const x = padX + i * passo;
    const y =
      padY + (1 - (p.valor - lo) / range) * (altura - padY * 2);
    return { x, y };
  });
  const d = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${largura} ${altura}`}
      className={cn("w-full text-brand-3", className)}
      role="img"
      aria-label={ariaLabel}
      preserveAspectRatio="none"
    >
      <path d={d} fill="none" stroke="currentColor" strokeWidth={2} />
      {coords.map((c, i) => (
        <circle key={i} cx={c.x} cy={c.y} r={2.5} fill="currentColor" />
      ))}
    </svg>
  );
}

export type BarraDupla = { label: string; a: number; b: number };

type BarsChartProps = {
  itens: BarraDupla[];
  altura?: number;
  className?: string;
  ariaLabel?: string;
};

/**
 * Barras agrupadas (duas series por item), SVG. Serie A em brand-3 e serie B
 * em brand-2 (com opacidade), tematizadas pelos tokens.
 */
export function BarsChart({
  itens,
  altura = 120,
  className,
  ariaLabel = "Gráfico de barras",
}: BarsChartProps) {
  const largura = 480;
  const padY = 10;
  if (itens.length === 0) {
    return <p className="text-sm text-muted">Sem dados.</p>;
  }
  const maxVal = Math.max(1, ...itens.map((i) => Math.max(i.a, i.b)));
  const n = itens.length;
  const larguraGrupo = largura / n;
  const larguraBarra = Math.min(14, larguraGrupo / 3);

  function alturaBarra(v: number): number {
    return (v / maxVal) * (altura - padY * 2);
  }

  return (
    <svg
      viewBox={`0 0 ${largura} ${altura}`}
      className={cn("w-full", className)}
      role="img"
      aria-label={ariaLabel}
      preserveAspectRatio="none"
    >
      {itens.map((it, i) => {
        const cx = i * larguraGrupo + larguraGrupo / 2;
        const ha = alturaBarra(it.a);
        const hb = alturaBarra(it.b);
        const base = altura - padY;
        return (
          <g key={i}>
            <rect
              x={cx - larguraBarra - 1}
              y={base - ha}
              width={larguraBarra}
              height={ha}
              className="fill-brand-3"
            />
            <rect
              x={cx + 1}
              y={base - hb}
              width={larguraBarra}
              height={hb}
              className="fill-brand-2"
              opacity={0.5}
            />
          </g>
        );
      })}
    </svg>
  );
}

export type SerieLinha = {
  nome: string;
  valores: number[];
  /** Classe de cor do traco (ex.: 'text-brand-3'). Default brand-3. */
  corClasse?: string;
  /** Espessura do traco. */
  largura?: number;
  /** Traco pontilhado. */
  tracejado?: boolean;
};

type MultiLineChartProps = {
  series: SerieLinha[];
  min?: number;
  max?: number;
  altura?: number;
  className?: string;
  ariaLabel?: string;
};

/**
 * Varias linhas numa mesma area (SVG). Escala compartilhada. Cada serie usa
 * currentColor via corClasse (tokens do tema).
 */
export function MultiLineChart({
  series,
  min,
  max,
  altura = 140,
  className,
  ariaLabel = "Gráfico de linhas",
}: MultiLineChartProps) {
  const largura = 480;
  const padX = 8;
  const padY = 10;
  const todos = series.flatMap((s) => s.valores);
  if (todos.length === 0) {
    return <p className="text-sm text-muted">Sem dados.</p>;
  }
  const lo = min ?? Math.min(...todos);
  const hi = max ?? Math.max(...todos);
  const range = hi - lo || 1;
  const n = Math.max(...series.map((s) => s.valores.length));
  const passo = n > 1 ? (largura - padX * 2) / (n - 1) : 0;

  function pathDe(valores: number[]): string {
    return valores
      .map((v, i) => {
        const x = padX + i * passo;
        const y = padY + (1 - (v - lo) / range) * (altura - padY * 2);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }

  return (
    <svg
      viewBox={`0 0 ${largura} ${altura}`}
      className={cn("w-full", className)}
      role="img"
      aria-label={ariaLabel}
      preserveAspectRatio="none"
    >
      {series.map((s, idx) => (
        <path
          key={idx}
          d={pathDe(s.valores)}
          fill="none"
          stroke="currentColor"
          strokeWidth={s.largura ?? 2}
          strokeDasharray={s.tracejado ? "4 3" : undefined}
          className={s.corClasse ?? "text-brand-3"}
        />
      ))}
    </svg>
  );
}
