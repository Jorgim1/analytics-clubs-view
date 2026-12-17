import { Card, CardContent } from "@/components/ui";
import { carregarEstatisticasJogadores } from "@/lib/player-stats";
import { JogadoresTable } from "../jogadores/JogadoresTable";

export async function SecaoJogadores({
  equipeId,
  clubId,
  ultimosN,
}: {
  equipeId: string;
  clubId: number;
  ultimosN?: number | null;
}) {
  const jogadores = await carregarEstatisticasJogadores(equipeId, ultimosN);
  const goleiros = jogadores.filter((j) => j.ehGoleiro);
  const linha = jogadores.filter((j) => !j.ehGoleiro);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-brand-3">Jogadores</h2>
        <p className="text-sm text-muted">
          Estatísticas acumuladas por jogador nas partidas contabilizadas.
          Clique numa coluna para ordenar ou no nome para ver o perfil.
        </p>
      </div>

      {jogadores.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            Ainda não há estatísticas de jogadores para este clube.
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Jogadores de linha */}
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-semibold text-brand-2">
              Jogadores de linha
            </h3>
            <Card>
              <CardContent>
                <JogadoresTable
                  jogadores={linha}
                  clubId={clubId}
                  variante="linha"
                />
              </CardContent>
            </Card>
          </div>

          {/* Goleiros */}
          {goleiros.length > 0 ? (
            <div className="flex flex-col gap-3">
              <h3 className="text-base font-semibold text-brand-2">Goleiros</h3>
              <Card>
                <CardContent>
                  <JogadoresTable
                    jogadores={goleiros}
                    clubId={clubId}
                    variante="goleiro"
                  />
                </CardContent>
              </Card>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
