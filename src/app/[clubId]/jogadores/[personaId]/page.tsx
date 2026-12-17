import Link from "next/link";
import { notFound } from "next/navigation";

import {
  BarsChart,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  LineChart,
  StatCard,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { carregarPerfilJogador } from "@/lib/player-stats";
import { resolverClubePublico } from "@/lib/public-club";

export const dynamic = "force-dynamic";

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

export default async function PerfilJogadorPage({
  params,
}: {
  params: { clubId: string; personaId: string };
}) {
  const resolucao = await resolverClubePublico(params.clubId);
  if (resolucao.tipo !== "ok") notFound();
  const { clube } = resolucao;

  const perfil = await carregarPerfilJogador(clube.equipeId, params.personaId);
  if (!perfil) notFound();

  const { agregado: a, serie, distribuicao, ultimas } = perfil;
  const maxPos = Math.max(1, ...distribuicao.map((d) => d.qtd));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={`/${clube.clubId}/jogadores`}
          className="text-sm text-muted hover:text-brand-3"
        >
          &larr; Voltar para os jogadores
        </Link>
        <h2 className="text-2xl font-bold text-brand-3">{a.playername}</h2>
        <p className="text-sm text-muted">
          {traduzPos(a.posicaoMaisJogada)} &middot; {a.jogos} jogos
        </p>
      </div>

      {/* Indicadores (CA1) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Gols" value={a.gols} />
        <StatCard label="Assistencias" value={a.assistencias} />
        <StatCard label="G+A / jogo" value={a.gaPorJogo.toFixed(2)} />
        <StatCard label="Nota media" value={a.notaMedia ? a.notaMedia.toFixed(1) : "--"} />
        <StatCard label="Craque" value={`${a.craque}x`} />
        <StatCard label="Conversao de chutes" value={`${a.conversaoChutes}%`} />
        <StatCard label="Precisao de passe" value={`${a.precisaoPasse}%`} />
        <StatCard label="Aproveitamento" value={`${a.aproveitamento}%`} />
        {a.ehGoleiro ? (
          <>
            <StatCard label="Defesas" value={a.defesas} />
            <StatCard label="Gols sofridos" value={a.golsSofridos} />
            <StatCard label="Clean sheets" value={a.cleanSheets} />
            <StatCard label="Defesas / jogo" value={a.defesasPorJogo.toFixed(2)} />
          </>
        ) : (
          <StatCard label="Desarmes certos" value={a.desarmesCertos} />
        )}
      </div>

      {/* Graficos (CA2) */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Nota por partida</CardTitle>
          </CardHeader>
          <CardContent>
            <LineChart
              pontos={serie.map((p, i) => ({
                label: p.data ?? String(i),
                valor: p.rating,
              }))}
              min={0}
              max={10}
              ariaLabel="Nota do jogador por partida"
            />
            <p className="mt-2 text-xs text-muted">
              Escala 0 a 10, da partida mais antiga para a mais recente.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Gols e assistencias por partida</CardTitle>
          </CardHeader>
          <CardContent>
            <BarsChart
              itens={serie.map((p, i) => ({
                label: p.data ?? String(i),
                a: p.gols,
                b: p.assistencias,
              }))}
              ariaLabel="Gols e assistencias do jogador por partida"
            />
            <p className="mt-2 flex gap-4 text-xs text-muted">
              <span className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 bg-brand-3" /> Gols
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 bg-brand-2 opacity-50" />{" "}
                Assistencias
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Distribuicao de posicoes (CA3) */}
      <Card>
        <CardHeader>
          <CardTitle>Posicoes jogadas</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {distribuicao.map((d) => (
            <div key={d.pos} className="flex items-center gap-3 text-sm">
              <span className="w-20 text-muted">{traduzPos(d.pos)}</span>
              <div className="h-3 flex-1 rounded surface-2">
                <div
                  className="h-3 rounded bg-brand-3"
                  style={{ width: `${(d.qtd / maxPos) * 100}%` }}
                />
              </div>
              <span className="w-8 text-right text-brand-2">{d.qtd}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Ultimas partidas (CA4) */}
      <Card>
        <CardHeader>
          <CardTitle>Ultimas partidas</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <THead>
              <TR>
                <TH>Data</TH>
                <TH>Adversario</TH>
                <TH>Placar</TH>
                <TH>Nota</TH>
                <TH>Gols</TH>
                <TH>Assist.</TH>
              </TR>
            </THead>
            <TBody>
              {ultimas.map((u) => (
                <TR key={u.matchId} className="transition-colors hover:bg-white/5">
                  <TD>
                    <Link
                      href={`/${clube.clubId}/partidas/${u.matchId}`}
                      className="block"
                    >
                      {formatarData(u.data)}
                    </Link>
                  </TD>
                  <TD>{u.adversarioNome ?? "--"}</TD>
                  <TD>{u.placar}</TD>
                  <TD>{u.rating ? u.rating.toFixed(1) : "--"}</TD>
                  <TD>{u.gols}</TD>
                  <TD>{u.assistencias}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
