import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge, Card, CardContent } from "@/components/ui";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { buscarPartidaDoClube } from "@/lib/matches-query";
import { AdminShell } from "../../../../AdminShell";
import { ConfirmarAbandonoForm } from "@/app/club/[id]/partidas/[matchId]/ConfirmarAbandonoForm";
import { CorrigirPartidaForm } from "@/app/club/[id]/partidas/[matchId]/CorrigirPartidaForm";
import { RemoverPartidaForm } from "@/app/club/[id]/partidas/[matchId]/RemoverPartidaForm";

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

export default async function AdminDetalhePartidaPage({
  params,
}: {
  params: { id: string; matchId: string };
}) {
  const db = createSupabaseAdminClient();
  const { data: equipe } = await db
    .from("equipes")
    .select("id, nome_cadastro, nome_oficial")
    .eq("id", params.id)
    .maybeSingle();
  if (!equipe) notFound();

  const nome =
    (equipe.nome_oficial as string | null) ??
    (equipe.nome_cadastro as string);

  const partida = await buscarPartidaDoClube(params.id, params.matchId);
  if (!partida) notFound();

  const retorno = `/admin/equipes/${params.id}/partidas`;

  return (
    <AdminShell>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <Link
            href={retorno}
            className="text-sm text-muted hover:text-brand-3"
          >
            &larr; Voltar para as partidas
          </Link>
          <h1 className="text-2xl font-bold text-brand-3">
            {nome} &middot;{" "}
            {partida.adversarioNome ? `vs ${partida.adversarioNome}` : "Partida"}
          </h1>
        </div>

        <Card>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
              <span>Data: {formatarData(partida.jogadaEm)}</span>
              <span>
                Placar atual:{" "}
                <span className="font-semibold text-brand-2">
                  {partida.gols} x {partida.golsContra}
                </span>
              </span>
              <span>Maior tempo: {formatarDuracao(partida.maiorTempoJogado)}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {partida.statusAbandono === "pendente" && (
                <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  Abandono pendente
                </Badge>
              )}
              {partida.statusAbandono === "confirmada" && (
                <Badge className="bg-red-500/20 text-red-300 border border-red-500/40">
                  Abandono confirmado
                </Badge>
              )}
              {partida.editado && <Badge variant="neutral">Editada</Badge>}
            </div>
            {partida.statusAbandono === "pendente" && (
              <div className="flex flex-col gap-3 rounded-md surface-2 p-3">
                <p className="text-sm text-brand-2">
                  Esta partida tem indicio de abandono. Confirme para ela contar
                  como esta, ou corrija o placar no formulario abaixo.
                </p>
                <ConfirmarAbandonoForm
                  equipeId={params.id}
                  matchId={partida.matchId}
                />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <CorrigirPartidaForm
              equipeId={params.id}
              matchId={partida.matchId}
              gols={partida.gols}
              golsContra={partida.golsContra}
              jogadores={partida.jogadores}
            />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-brand-2">
              Remover partida
            </h2>
            <p className="text-xs text-muted">
              Tira a partida da lista, das paginas publicas e dos calculos do
              clube.
            </p>
            <RemoverPartidaForm
              equipeId={params.id}
              matchId={partida.matchId}
              retorno={retorno}
            />
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
