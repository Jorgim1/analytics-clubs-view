import Link from "next/link";
import { notFound } from "next/navigation";

import {
  Badge,
  Card,
  CardContent,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { requireDono } from "@/lib/auth";
import { equipeEhDoDono, listarEquipesDoDono } from "@/lib/owner";
import {
  listarPartidasDoClube,
  type PartidaDoClube,
} from "@/lib/matches-query";
import { ClubShell } from "../../ClubShell";

export const dynamic = "force-dynamic";

function formatarData(iso: string | null): string {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatarDuracao(segundos: number): string {
  if (!segundos || segundos <= 0) return "--";
  const min = Math.floor(segundos / 60);
  const seg = segundos % 60;
  return `${min}m ${String(seg).padStart(2, "0")}s`;
}

function Placar({ p }: { p: PartidaDoClube }) {
  const cor =
    p.resultado === "V"
      ? "text-brand-3"
      : p.resultado === "D"
        ? "text-red-400"
        : "text-brand-2";
  return (
    <span className={`font-semibold ${cor}`}>
      {p.gols} x {p.golsContra}
    </span>
  );
}

function Selos({ p }: { p: PartidaDoClube }) {
  return (
    <div className="flex flex-wrap gap-1">
      {p.statusAbandono === "pendente" && (
        <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/40">
          Abandono pendente
        </Badge>
      )}
      {p.statusAbandono === "confirmada" && (
        <Badge className="bg-red-500/20 text-red-300 border border-red-500/40">
          Abandono confirmado
        </Badge>
      )}
      {p.editado && <Badge variant="neutral">Editada</Badge>}
    </div>
  );
}

function LinhaPartida({
  equipeId,
  p,
}: {
  equipeId: string;
  p: PartidaDoClube;
}) {
  return (
    <TR className="transition-colors hover:bg-white/5">
      <TD>
        <Link
          href={`/club/${equipeId}/partidas/${p.matchId}`}
          className="block"
        >
          {formatarData(p.jogadaEm)}
        </Link>
      </TD>
      <TD>
        <Link
          href={`/club/${equipeId}/partidas/${p.matchId}`}
          className="block"
        >
          {p.adversarioNome ?? "Adversario desconhecido"}
        </Link>
      </TD>
      <TD>
        <Placar p={p} />
      </TD>
      <TD>{formatarDuracao(p.maiorTempoJogado)}</TD>
      <TD>
        <Selos p={p} />
      </TD>
    </TR>
  );
}

export default async function PartidasDoClubePage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { filtro?: string };
}) {
  const user = await requireDono();

  const ehDoDono = await equipeEhDoDono(params.id, user.id);
  if (!ehDoDono) notFound();

  const equipe = (await listarEquipesDoDono(user.id)).find(
    (e) => e.id === params.id,
  );

  const todas = await listarPartidasDoClube(params.id);
  const soPendentes = searchParams.filtro === "pendentes";

  const pendentes = todas.filter((p) => p.statusAbandono === "pendente");
  const listagem = soPendentes ? pendentes : todas;

  return (
    <ClubShell subtitle={equipe?.nome}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <Link
              href={`/club/${params.id}`}
              className="text-sm text-muted hover:text-brand-3"
            >
              &larr; Voltar
            </Link>
            <h1 className="text-2xl font-bold text-brand-3">Partidas</h1>
          </div>
          <div className="flex gap-2">
            <Link
              href={`/club/${params.id}/partidas`}
              className={`rounded-full px-3 py-1 text-sm ${
                soPendentes
                  ? "surface-2 text-muted border border-app"
                  : "bg-brand-3 text-on-3 font-medium"
              }`}
            >
              Todas ({todas.length})
            </Link>
            <Link
              href={`/club/${params.id}/partidas?filtro=pendentes`}
              className={`rounded-full px-3 py-1 text-sm ${
                soPendentes
                  ? "bg-brand-3 text-on-3 font-medium"
                  : "surface-2 text-muted border border-app"
              }`}
            >
              Pendentes ({pendentes.length})
            </Link>
          </div>
        </div>

        {!soPendentes && pendentes.length > 0 && (
          <Card>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold text-amber-300">
                Partidas com abandono pendente ({pendentes.length})
              </h2>
              <Table>
                <THead>
                  <TR>
                    <TH>Data</TH>
                    <TH>Adversario</TH>
                    <TH>Placar</TH>
                    <TH>Maior tempo</TH>
                    <TH>Situacao</TH>
                  </TR>
                </THead>
                <TBody>
                  {pendentes.map((p) => (
                    <LinhaPartida
                      key={p.matchId}
                      equipeId={params.id}
                      p={p}
                    />
                  ))}
                </TBody>
              </Table>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-brand-2">
              {soPendentes ? "Partidas pendentes" : "Todas as partidas"}
            </h2>
            {listagem.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">
                {soPendentes
                  ? "Nenhuma partida com abandono pendente."
                  : "Nenhuma partida encontrada para este clube ainda."}
              </p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Data</TH>
                    <TH>Adversario</TH>
                    <TH>Placar</TH>
                    <TH>Maior tempo</TH>
                    <TH>Situacao</TH>
                  </TR>
                </THead>
                <TBody>
                  {listagem.map((p) => (
                    <LinhaPartida
                      key={p.matchId}
                      equipeId={params.id}
                      p={p}
                    />
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </ClubShell>
  );
}
