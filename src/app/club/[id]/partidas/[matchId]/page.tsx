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
import { buscarPartidaDoClube } from "@/lib/matches-query";
import { ClubShell } from "../../../ClubShell";
import { ConfirmarAbandonoForm } from "./ConfirmarAbandonoForm";
import { CorrigirPartidaForm } from "./CorrigirPartidaForm";
import { RemoverPartidaForm } from "./RemoverPartidaForm";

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

const rotuloPos: Record<string, string> = {
  goalkeeper: "Goleiro",
  defender: "Defesa",
  midfielder: "Meio",
  forward: "Ataque",
};

function traduzPos(pos: string | null): string {
  if (!pos) return "--";
  return rotuloPos[pos.toLowerCase()] ?? pos;
}

// A EA nao expoe o nome dos jogadores do time adversario (vem "-" ou vazio).
// Nesse caso mostramos um rotulo sequencial para dar referencia na linha.
function nomeAdversario(playername: string | null, indice: number): string {
  const nome = (playername ?? "").trim();
  if (nome && nome !== "-") return nome;
  return `Adversario ${indice + 1}`;
}

export default async function DetalhePartidaPage({
  params,
}: {
  params: { id: string; matchId: string };
}) {
  const user = await requireDono();

  const ehDoDono = await equipeEhDoDono(params.id, user.id);
  if (!ehDoDono) notFound();

  const equipe = (await listarEquipesDoDono(user.id)).find(
    (e) => e.id === params.id,
  );

  const partida = await buscarPartidaDoClube(params.id, params.matchId);
  if (!partida) notFound();

  const totalAdversario = partida.jogadoresAdversario.reduce(
    (acc, j) => ({
      gols: acc.gols + j.gols,
      assistencias: acc.assistencias + j.assistencias,
    }),
    { gols: 0, assistencias: 0 },
  );

  return (
    <ClubShell subtitle={equipe?.nome}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <Link
            href={`/club/${params.id}/partidas`}
            className="text-sm text-muted hover:text-brand-3"
          >
            &larr; Voltar para as partidas
          </Link>
          <h1 className="text-2xl font-bold text-brand-3">
            {partida.adversarioNome
              ? `vs ${partida.adversarioNome}`
              : "Partida"}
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
                  como esta, ou corrija o placar no formulario abaixo. Salvar
                  uma correcao tambem confirma a partida.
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

        {/* Jogadores do adversario: ajuda a conferir o placar (gols contra). */}
        <Card>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-sm font-semibold text-brand-2">
                Jogadores do adversario
                {partida.adversarioNome ? ` (${partida.adversarioNome})` : ""}
              </h2>
              <p className="text-xs text-muted">
                Gols e assistencias do outro time, para conferir o placar. A
                soma dos gols deles e o que deveria ser o seu{" "}
                <strong>gols contra</strong>. A EA nao informa o nome dos
                jogadores adversarios, por isso aparecem como &quot;Adversario
                N&quot;.
              </p>
            </div>

            {partida.jogadoresAdversario.length === 0 ? (
              <p className="text-sm text-muted">
                Nao ha dados de jogadores do adversario para esta partida.
              </p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Jogador</TH>
                    <TH>Posicao</TH>
                    <TH>Gols</TH>
                    <TH>Assist.</TH>
                  </TR>
                </THead>
                <TBody>
                  {partida.jogadoresAdversario.map((j, i) => (
                    <TR key={j.personaId}>
                      <TD>{nomeAdversario(j.playername, i)}</TD>
                      <TD>{traduzPos(j.pos)}</TD>
                      <TD>{j.gols}</TD>
                      <TD>{j.assistencias}</TD>
                    </TR>
                  ))}
                  <TR className="surface-2 font-semibold text-brand-2">
                    <TD>Total</TD>
                    <TD>--</TD>
                    <TD>{totalAdversario.gols}</TD>
                    <TD>{totalAdversario.assistencias}</TD>
                  </TR>
                </TBody>
              </Table>
            )}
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
            />
          </CardContent>
        </Card>
      </div>
    </ClubShell>
  );
}
