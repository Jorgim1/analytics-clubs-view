import { notFound } from "next/navigation";

import { Card, CardContent } from "@/components/ui";
import { carregarEstatisticasJogadores } from "@/lib/player-stats";
import { resolverClubePublico } from "@/lib/public-club";
import { JogadoresTable } from "./JogadoresTable";

export const dynamic = "force-dynamic";

export default async function JogadoresPublicoPage({
  params,
}: {
  params: { clubId: string };
}) {
  const resolucao = await resolverClubePublico(params.clubId);
  if (resolucao.tipo !== "ok") notFound();
  const { clube } = resolucao;

  const jogadores = await carregarEstatisticasJogadores(clube.equipeId);
  const goleiros = jogadores.filter((j) => j.ehGoleiro);
  const linha = jogadores.filter((j) => !j.ehGoleiro);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-brand-3">Jogadores</h2>
        <p className="text-sm text-muted">
          Estatisticas acumuladas por jogador nas partidas contabilizadas.
          Clique numa coluna para ordenar ou no nome para ver o perfil.
        </p>
      </div>

      {jogadores.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            Ainda nao ha estatisticas de jogadores para este clube.
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-semibold text-brand-2">
              Jogadores de linha
            </h3>
            <Card>
              <CardContent>
                <JogadoresTable
                  jogadores={linha}
                  clubId={clube.clubId}
                  variante="linha"
                />
              </CardContent>
            </Card>
          </div>

          {goleiros.length > 0 ? (
            <div className="flex flex-col gap-3">
              <h3 className="text-base font-semibold text-brand-2">Goleiros</h3>
              <Card>
                <CardContent>
                  <JogadoresTable
                    jogadores={goleiros}
                    clubId={clube.clubId}
                    variante="goleiro"
                  />
                </CardContent>
              </Card>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
