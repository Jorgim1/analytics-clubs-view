import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { carregarEvolucaoDoClube } from "@/lib/club-stats";
import { DEFAULT_THEME } from "@/lib/theme/palette";
import {
  GraficoAproveitamento,
  GraficoGols,
  GraficoNota,
  GraficoSkill,
  type PontoEvolucaoUI,
  type PontoSnapshotUI,
} from "../evolucao/EvolucaoCharts";

/** Rotulo curto da data (dd/mm) para os eixos. */
function rotuloData(iso: string | null, indice: number): string {
  if (!iso) return `#${indice + 1}`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return `#${indice + 1}`;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export async function SecaoEvolucao({
  equipeId,
  clubId,
  ultimosN,
  cor3,
  cor2,
}: {
  equipeId: string;
  clubId: number;
  ultimosN?: number | null;
  cor3?: string | null;
  cor2?: string | null;
}) {
  const evo = await carregarEvolucaoDoClube(equipeId, clubId, ultimosN);

  const cores = {
    destaque: cor3 ?? DEFAULT_THEME.cor3,
    conteudo: cor2 ?? DEFAULT_THEME.cor2,
  };

  if (!evo.temPartidas && !evo.temSnapshots) {
    return (
      <section className="flex flex-col gap-6">
        <h2 className="text-lg font-semibold text-brand-3">Evolução</h2>
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            Ainda não há dados suficientes para exibir a evolução do clube.
          </CardContent>
        </Card>
      </section>
    );
  }

  const dados: PontoEvolucaoUI[] = evo.porPartida.map((x, i) => ({
    rotulo: rotuloData(x.data, i),
    golsPro: x.golsPro,
    golsContra: x.golsContra,
    mmGolsPro: x.mmGolsPro,
    mmGolsContra: x.mmGolsContra,
    aproveitamentoAcum: x.aproveitamentoAcum,
    notaMediaTime: x.notaMediaTime,
  }));

  const dadosSkill: PontoSnapshotUI[] = evo.snapshots.map((s) => ({
    rotulo: rotuloData(s.data, 0),
    skillRating: s.skillRating ?? 0,
  }));

  return (
    <section className="flex flex-col gap-6">
      <h2 className="text-lg font-semibold text-brand-3">Evolução</h2>

      {evo.temPartidas ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Gols pró x contra por partida</CardTitle>
            </CardHeader>
            <CardContent>
              <GraficoGols dados={dados} cores={cores} />
              <p className="mt-1 text-xs text-muted">
                Linha pontilhada: média móvel de 5 jogos.
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Aproveitamento acumulado</CardTitle>
              </CardHeader>
              <CardContent>
                <GraficoAproveitamento dados={dados} cores={cores} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Nota média do time por partida</CardTitle>
              </CardHeader>
              <CardContent>
                <GraficoNota dados={dados} cores={cores} />
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Skill rating</CardTitle>
        </CardHeader>
        <CardContent>
          {evo.temSnapshots ? (
            <>
              <GraficoSkill dados={dadosSkill} cores={cores} />
              <p className="mt-1 text-xs text-muted">
                Divisão atual:{" "}
                <span className="text-brand-2">
                  {evo.snapshots[evo.snapshots.length - 1]?.divisao ?? "--"}
                </span>{" "}
                &middot; {evo.snapshots.length} snapshot(s) diários
              </p>
            </>
          ) : (
            <p className="py-6 text-center text-sm text-muted">
              Ainda não há snapshots diários coletados para este clube.
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
