import type { ReactNode } from "react";
import Link from "next/link";

import type { DashboardClube } from "@/lib/club-stats";
import type { ClubePublico } from "@/lib/public-club";

type IconeProps = { className?: string };

function IconeTrofeu({ className }: IconeProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4Z" />
      <path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
    </svg>
  );
}

function IconeCheck({ className }: IconeProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="m20 6-11 11-5-5" />
    </svg>
  );
}

function IconeIgual({ className }: IconeProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M5 9h14M5 15h14" />
    </svg>
  );
}

function IconeX({ className }: IconeProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

function IconePasse({ className }: IconeProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M3 12h12m0 0-4-4m4 4-4 4" />
      <circle cx={20} cy={12} r={1.5} />
    </svg>
  );
}

function IconeBola({ className }: IconeProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <circle cx={12} cy={12} r={9} />
      <path d="m12 7 2.6 1.9-1 3.1h-3.2l-1-3.1L12 7Z" />
    </svg>
  );
}

function IconeEscudo({ className }: IconeProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M12 3 5 6v5c0 4 3 7 7 9 4-2 7-5 7-9V6l-7-3Z" />
    </svg>
  );
}

function IconeSaldo({ className }: IconeProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M3 17 9 11l4 4 8-8" />
      <path d="M21 7v5h-5" />
    </svg>
  );
}

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).slice(0, 2);
  return partes.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

function KpiHero({
  icone,
  rotulo,
  valor,
  cor,
}: {
  icone: ReactNode;
  rotulo: string;
  valor: string | number;
  cor: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{ color: cor, backgroundColor: `${cor}1f` }}
      >
        <span className="[&>svg]:h-5 [&>svg]:w-5">{icone}</span>
      </span>
      <span className="flex flex-col leading-tight">
        <span
          className="text-[10px] font-bold uppercase tracking-wider"
          style={{ color: cor }}
        >
          {rotulo}
        </span>
        <span className="text-xl font-extrabold text-brand-2">{valor}</span>
      </span>
    </div>
  );
}

/**
 * HERO completo da pagina publica do clube: card com escudo + nome + KPIs.
 * Fica na page (nao no layout) para respeitar o filtro "ultimos N jogos",
 * recebendo o dashboard JA carregado (chamada unica compartilhada com a Visao
 * Geral). O card e seu fundo (escudo marca-dagua) ficam aqui para manter o
 * visual original de bloco unico.
 */
export function HeroKpis({
  clube,
  dashboard,
}: {
  clube: ClubePublico;
  dashboard: DashboardClube;
}) {
  const corWin = "#3be37a";
  const corPasse = "#3be37a";
  const corFeitos = "#fbbf24";
  const corContra = "#f87171";
  const corSaldo = "#60a5fa";
  const corNeutra = "#9ca3af";

  return (
    <header className="relative overflow-hidden rounded-2xl border border-app surface">
      {/* Escudo como marca-dagua no fundo (direita), com transparencia */}
      {clube.escudoUrl ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat opacity-[0.06]"
          style={{ backgroundImage: `url(${clube.escudoUrl})` }}
        />
      ) : null}

      <div className="relative flex flex-col gap-6 p-6">
        <Link
          href="/"
          className="self-start text-xs text-muted hover:text-brand-3"
        >
          Analytics Clubs
        </Link>

        {/* Linha de cima: escudo + nome */}
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl surface-2 border border-app">
            {clube.escudoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={clube.escudoUrl}
                alt={`Escudo do ${clube.nome}`}
                className="h-full w-full object-contain"
              />
            ) : (
              <span className="text-2xl font-bold text-brand-3">
                {iniciais(clube.nome)}
              </span>
            )}
          </div>
          <h1 className="text-2xl font-extrabold uppercase leading-tight tracking-wide text-brand-2 sm:text-3xl">
            {clube.nome}
          </h1>
        </div>

        {/* KPIs em grade 4x2 com icone + label colorida + valor branco */}
        {dashboard.temPartidas ? (
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
            <KpiHero
              icone={<IconeTrofeu />}
              rotulo="Win rate"
              valor={`${dashboard.aproveitamento}%`}
              cor={corWin}
            />
            <KpiHero
              icone={<IconeCheck />}
              rotulo="Vitorias"
              valor={dashboard.vitorias}
              cor={corNeutra}
            />
            <KpiHero
              icone={<IconeIgual />}
              rotulo="Empates"
              valor={dashboard.empates}
              cor={corNeutra}
            />
            <KpiHero
              icone={<IconeX />}
              rotulo="Derrotas"
              valor={dashboard.derrotas}
              cor={corNeutra}
            />
            <KpiHero
              icone={<IconePasse />}
              rotulo="% Passes"
              valor={`${dashboard.precisaoPasse}%`}
              cor={corPasse}
            />
            <KpiHero
              icone={<IconeBola />}
              rotulo="Gols feitos"
              valor={dashboard.golsPro}
              cor={corFeitos}
            />
            <KpiHero
              icone={<IconeEscudo />}
              rotulo="Gols contra"
              valor={dashboard.golsContra}
              cor={corContra}
            />
            <KpiHero
              icone={<IconeSaldo />}
              rotulo="Saldo"
              valor={dashboard.saldo > 0 ? `+${dashboard.saldo}` : dashboard.saldo}
              cor={corSaldo}
            />
          </div>
        ) : (
          <p className="text-sm text-muted">
            Sem partidas contabilizadas ainda.
          </p>
        )}
      </div>
    </header>
  );
}
