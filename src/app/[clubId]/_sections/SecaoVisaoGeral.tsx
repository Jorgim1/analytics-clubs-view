import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatCard,
} from "@/components/ui";
import {
  type DashboardClube,
  type ResultadoPartida,
} from "@/lib/club-stats";

function formatarData(iso: string | null): string {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

const rotuloResultado: Record<ResultadoPartida, string> = {
  V: "V",
  E: "E",
  D: "D",
};

function SeloResultado({ r }: { r: ResultadoPartida }) {
  const cor =
    r === "V"
      ? "bg-brand-3 text-on-3"
      : r === "D"
        ? "bg-red-500/20 text-red-300 border border-red-500/40"
        : "surface-2 text-muted border border-app";
  return (
    <span
      className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${cor}`}
    >
      {rotuloResultado[r]}
    </span>
  );
}

function Destaque({
  titulo,
  nome,
  valor,
}: {
  titulo: string;
  nome: string | null;
  valor: string | null;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs uppercase tracking-wide text-muted">
        {titulo}
      </span>
      {nome ? (
        <>
          <span className="text-brand-2">{nome}</span>
          {valor ? <span className="text-sm text-brand-3">{valor}</span> : null}
        </>
      ) : (
        <span className="text-sm text-muted">--</span>
      )}
    </div>
  );
}

export function SecaoVisaoGeral({ dashboard }: { dashboard: DashboardClube }) {
  const d = dashboard;

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-brand-3">Visao geral</h2>
        <div className="flex flex-wrap gap-4 text-sm text-muted">
          <span>
            Divisao:{" "}
            <span className="text-brand-2">
              {d.identidade.divisaoAtual ?? "--"}
            </span>
          </span>
          <span>
            Skill rating:{" "}
            <span className="text-brand-2">
              {d.identidade.skillRating ?? "--"}
            </span>
          </span>
        </div>
      </div>

      {!d.temPartidas ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            Este clube ainda nao tem partidas contabilizadas.
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Numeros gerais */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Jogos" value={d.jogos} />
            <StatCard
              label="Vitorias / Empates / Derrotas"
              value={`${d.vitorias} / ${d.empates} / ${d.derrotas}`}
            />
            <StatCard label="Aproveitamento" value={`${d.aproveitamento}%`} />
            <StatCard
              label="Saldo de gols"
              value={d.saldo > 0 ? `+${d.saldo}` : d.saldo}
              hint={`${d.golsPro} pro / ${d.golsContra} contra`}
            />
            <StatCard
              label="Gols pro / jogo"
              value={d.golsProPorJogo.toFixed(2)}
            />
            <StatCard
              label="Gols contra / jogo"
              value={d.golsContraPorJogo.toFixed(2)}
            />
            <StatCard
              label="Clean sheets"
              value={d.cleanSheets}
              hint={`${d.jogos > 0 ? Math.round((d.cleanSheets / d.jogos) * 100) : 0}% dos jogos`}
            />
            <StatCard label="% Passes" value={`${d.precisaoPasse}%`} />
          </div>

          {/* Forma e sequencias */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Forma e sequencias</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <span className="text-xs uppercase tracking-wide text-muted">
                    Ultimos 5 (recente -&gt; antigo)
                  </span>
                  <div className="flex gap-1">
                    {d.ultimos5.length === 0 ? (
                      <span className="text-sm text-muted">--</span>
                    ) : (
                      d.ultimos5.map((r, i) => <SeloResultado key={i} r={r} />)
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div className="flex flex-col">
                    <span className="text-xs uppercase tracking-wide text-muted">
                      Sequencia atual
                    </span>
                    <span className="text-brand-2">
                      {d.sequenciaAtual
                        ? `${d.sequenciaAtual.qtd} ${rotuloResultado[d.sequenciaAtual.tipo]}`
                        : "--"}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs uppercase tracking-wide text-muted">
                      Maior seq. vitorias
                    </span>
                    <span className="text-brand-2">
                      {d.maiorSequenciaVitorias}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs uppercase tracking-wide text-muted">
                      Maior invencibilidade
                    </span>
                    <span className="text-brand-2">
                      {d.maiorInvencibilidade}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Ultima partida</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-sm">
                {d.ultimaPartida ? (
                  <>
                    <div className="flex items-center gap-2">
                      <SeloResultado r={d.ultimaPartida.resultado} />
                      <span className="text-brand-2">
                        {d.ultimaPartida.gols} x {d.ultimaPartida.golsContra}
                      </span>
                      <span className="text-muted">
                        vs {d.ultimaPartida.adversarioNome ?? "Adversario"}
                      </span>
                    </div>
                    <span className="text-muted">
                      {formatarData(d.ultimaPartida.jogadaEm)}
                    </span>
                    {d.ultimaPartida.craque ? (
                      <span className="text-muted">
                        Craque:{" "}
                        <span className="text-brand-3">
                          {d.ultimaPartida.craque}
                        </span>
                      </span>
                    ) : null}
                    <div className="flex gap-1">
                      {d.ultimaPartida.editado ? (
                        <Badge variant="neutral">Editada</Badge>
                      ) : null}
                      {d.ultimaPartida.abandonoConfirmado ? (
                        <Badge className="bg-red-500/20 text-red-300 border border-red-500/40">
                          Abandono confirmado
                        </Badge>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <span className="text-muted">--</span>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Destaques */}
          <Card>
            <CardHeader>
              <CardTitle>Destaques</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Destaque
                titulo="Artilheiro"
                nome={d.artilheiro?.playername ?? null}
                valor={d.artilheiro ? `${d.artilheiro.valor} gols` : null}
              />
              <Destaque
                titulo="Lider de assistencias"
                nome={d.liderAssistencias?.playername ?? null}
                valor={
                  d.liderAssistencias
                    ? `${d.liderAssistencias.valor} assist.`
                    : null
                }
              />
              <Destaque
                titulo="Mais craque da partida"
                nome={d.maisCraque?.playername ?? null}
                valor={d.maisCraque ? `${d.maisCraque.valor}x` : null}
              />
              <Destaque
                titulo="Melhor nota media (min. 5 jogos)"
                nome={d.melhorNotaMedia?.playername ?? null}
                valor={
                  d.melhorNotaMedia ? d.melhorNotaMedia.valor.toFixed(1) : null
                }
              />
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}
