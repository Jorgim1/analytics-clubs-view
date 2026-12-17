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
import {
  listarHistoricoPublico,
  type PartidaResumo,
  type ResultadoPartida,
} from "@/lib/club-stats";
import { resolverClubePublico } from "@/lib/public-club";

export const dynamic = "force-dynamic";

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
  V: "Vitoria",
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

export default async function HistoricoPublicoPage({
  params,
  searchParams,
}: {
  params: { clubId: string };
  searchParams: { pagina?: string };
}) {
  const resolucao = await resolverClubePublico(params.clubId);
  if (resolucao.tipo !== "ok") notFound();
  const { clube } = resolucao;

  const paginaParam = Number(searchParams.pagina ?? "1");
  const pagina = Number.isFinite(paginaParam) && paginaParam > 0 ? paginaParam : 1;

  const historico = await listarHistoricoPublico(clube.equipeId, { pagina });
  const base = `/${clube.clubId}/partidas`;

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-lg font-semibold text-brand-3">Historico de partidas</h2>

      {historico.total === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            Este clube ainda nao tem partidas contabilizadas.
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <Table>
              <THead>
                <TR>
                  <TH>Data</TH>
                  <TH>Adversario</TH>
                  <TH>Placar</TH>
                  <TH>Resultado</TH>
                  <TH>Selos</TH>
                </TR>
              </THead>
              <TBody>
                {historico.partidas.map((p) => (
                  <TR key={p.matchId} className="transition-colors hover:bg-white/5">
                    <TD>
                      <Link
                        href={`${base}/${p.matchId}`}
                        className="block"
                      >
                        {formatarData(p.jogadaEm)}
                      </Link>
                    </TD>
                    <TD>
                      <Link
                        href={`${base}/${p.matchId}`}
                        className="block"
                      >
                        {p.adversarioNome ?? "Adversario desconhecido"}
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

          {/* Paginacao (CA4) */}
          {historico.totalPaginas > 1 ? (
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">
                Pagina {historico.pagina} de {historico.totalPaginas} (
                {historico.total} partidas)
              </span>
              <div className="flex gap-2">
                {historico.pagina > 1 ? (
                  <Link
                    href={`${base}?pagina=${historico.pagina - 1}`}
                    className="rounded-md surface-2 border border-app px-3 py-1 text-brand-2"
                  >
                    Anterior
                  </Link>
                ) : (
                  <span className="rounded-md surface-2 border border-app px-3 py-1 text-muted opacity-50">
                    Anterior
                  </span>
                )}
                {historico.pagina < historico.totalPaginas ? (
                  <Link
                    href={`${base}?pagina=${historico.pagina + 1}`}
                    className="rounded-md bg-brand-3 px-3 py-1 font-medium text-on-3"
                  >
                    Proxima
                  </Link>
                ) : (
                  <span className="rounded-md surface-2 border border-app px-3 py-1 text-muted opacity-50">
                    Proxima
                  </span>
                )}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
