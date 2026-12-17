import Link from "next/link";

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
import {
  listarHistoricoPublico,
  type PartidaResumo,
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
  V: "Vitória",
  E: "Empate",
  D: "Derrota",
};

function Placar({ p }: { p: PartidaResumo }) {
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

export async function SecaoHistorico({
  equipeId,
  clubId,
  ultimosN,
}: {
  equipeId: string;
  clubId: number;
  ultimosN?: number | null;
}) {
  const comFiltro = Boolean(ultimosN && ultimosN > 0);
  const porPagina = comFiltro ? (ultimosN as number) : 10;
  const historico = await listarHistoricoPublico(equipeId, {
    pagina: 1,
    porPagina,
  });
  const base = `/${clubId}/partidas`;
  const titulo = comFiltro ? `Últimas ${ultimosN} partidas` : "Últimas partidas";

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-brand-3">{titulo}</h2>
        {historico.total > 0 ? (
          <Link
            href={base}
            className="rounded-md surface-2 border border-app px-3 py-1 text-sm text-brand-2 hover:text-brand-3"
          >
            Ver todas ({historico.total})
          </Link>
        ) : null}
      </div>

      {historico.total === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            Este clube ainda não tem partidas contabilizadas.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>Data</TH>
                <TH>Adversário</TH>
                <TH>Placar</TH>
                <TH>Resultado</TH>
                <TH>Selos</TH>
              </TR>
            </THead>
            <TBody>
              {historico.partidas.map((p) => (
                <TR
                  key={p.matchId}
                  className="transition-colors hover:bg-white/5"
                >
                  <TD>
                    <Link href={`${base}/${p.matchId}`} className="block">
                      {formatarData(p.jogadaEm)}
                    </Link>
                  </TD>
                  <TD>
                    <Link href={`${base}/${p.matchId}`} className="block">
                      {p.adversarioNome ?? "Adversário desconhecido"}
                    </Link>
                  </TD>
                  <TD>
                    <Placar p={p} />
                  </TD>
                  <TD className="text-muted">{rotuloResultado[p.resultado]}</TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      {p.editado ? (
                        <Badge variant="neutral">Corrigida</Badge>
                      ) : null}
                      {p.abandonoConfirmado ? (
                        <Badge className="bg-red-500/20 text-red-300 border border-red-500/40">
                          Abandono confirmado
                        </Badge>
                      ) : null}
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      )}
    </section>
  );
}
