import Link from "next/link";
import { notFound } from "next/navigation";

import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatCard,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui";
import {
  buscarDetalhePublico,
  type JogadorPartida,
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
    hour: "2-digit",
    minute: "2-digit",
  });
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

function LinhaJogador({ j }: { j: JogadorPartida }) {
  return (
    <TR>
      <TD>
        <div className="flex items-center gap-1">
          {j.playername}
          {j.craque ? <span title="Craque da partida">*</span> : null}
          {j.cartaoVermelho ? (
            <span
              title="Cartão vermelho"
              className="inline-block h-3 w-2 rounded-sm bg-red-500"
            />
          ) : null}
        </div>
      </TD>
      <TD className="text-muted">{traduzPos(j.pos)}</TD>
      <TD>{j.rating ? j.rating.toFixed(1) : "--"}</TD>
      <TD>{j.gols}</TD>
      <TD>{j.assistencias}</TD>
      <TD>{j.chutes}</TD>
      <TD>
        {j.passesCertos}/{j.passesTentados}
      </TD>
      <TD>
        {j.desarmesCertos}/{j.desarmesTentados}
      </TD>
      <TD>{j.ehGoleiro ? j.defesas : "--"}</TD>
    </TR>
  );
}

export default async function DetalhePublicoPartidaPage({
  params,
}: {
  params: { clubId: string; matchId: string };
}) {
  const resolucao = await resolverClubePublico(params.clubId);
  if (resolucao.tipo !== "ok") notFound();
  const { clube } = resolucao;

  const detalhe = await buscarDetalhePublico(clube.equipeId, params.matchId);
  if (!detalhe) notFound();

  const corPlacar =
    detalhe.resultado === "V"
      ? "text-brand-3"
      : detalhe.resultado === "D"
        ? "text-red-400"
        : "text-brand-2";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={`/${clube.clubId}/partidas`}
          className="text-sm text-muted hover:text-brand-3"
        >
          &larr; Voltar para as partidas
        </Link>
      </div>

      {/* Cabecalho (CA1) */}
      <Card>
        <CardContent className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`text-2xl font-bold ${corPlacar}`}>
              {detalhe.gols} x {detalhe.golsContra}
            </span>
            <span className="text-muted">
              vs {detalhe.adversarioNome ?? "Adversário desconhecido"}
            </span>
          </div>
          <span className="text-sm text-muted">
            {formatarData(detalhe.jogadaEm)}
          </span>
          <div className="flex flex-wrap gap-1">
            {detalhe.editado ? <Badge variant="neutral">Corrigida</Badge> : null}
            {detalhe.abandonoConfirmado ? (
              <Badge className="bg-red-500/20 text-red-300 border border-red-500/40">
                Abandono confirmado
              </Badge>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Totais do time (CA2) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Chutes" value={detalhe.totais.chutes} />
        <StatCard
          label="Passes certos / tentados"
          value={`${detalhe.totais.passesCertos}/${detalhe.totais.passesTentados}`}
          hint={`${detalhe.totais.precisaoPasse}% de precisão`}
        />
        <StatCard
          label="Desarmes certos / tentados"
          value={`${detalhe.totais.desarmesCertos}/${detalhe.totais.desarmesTentados}`}
          hint={`${detalhe.totais.precisaoDesarme}% de precisão`}
        />
        <StatCard label="Defesas" value={detalhe.totais.defesas} />
      </div>

      {/* Tabela por jogador (CA3) */}
      <Card>
        <CardHeader>
          <CardTitle>Jogadores</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {detalhe.jogadores.length === 0 ? (
            <p className="text-sm text-muted">
              Nenhum jogador humano registrado nesta partida.
            </p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Jogador</TH>
                  <TH>Posição</TH>
                  <TH>Nota</TH>
                  <TH>Gols</TH>
                  <TH>Assist.</TH>
                  <TH>Chutes</TH>
                  <TH>Passes</TH>
                  <TH>Desarmes</TH>
                  <TH>Defesas</TH>
                </TR>
              </THead>
              <TBody>
                {detalhe.jogadores.map((j) => (
                  <LinhaJogador key={j.personaId} j={j} />
                ))}
              </TBody>
            </Table>
          )}
          <p className="text-xs text-muted">
            * craque da partida. Defesas contam para goleiros.
          </p>
          {/* Gols nao atribuidos (CA4) */}
          {detalhe.golsNaoAtribuidos > 0 ? (
            <p className="text-sm text-muted">
              {detalhe.golsNaoAtribuidos} gol(s) não atribuído(s) (IA ou contra).
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
