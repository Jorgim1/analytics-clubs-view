import Link from "next/link";
import { notFound } from "next/navigation";

import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { requireDono } from "@/lib/auth";
import { escudoAtualDaEquipe } from "@/lib/escudo";
import {
  buscarCoresDoClube,
  equipeEhDoDono,
  listarEquipesDoDono,
} from "@/lib/owner";
import {
  listarPartidasDoClube,
  type PartidaDoClube,
} from "@/lib/matches-query";
import { buscarStatusTokenMcp } from "@/lib/mcp-token";
import { listarClientesDoClube } from "@/lib/oauth/clientes-painel";
import { listarAplicativosOauth } from "@/lib/oauth/grants";
import { getSiteOrigin } from "@/lib/site-url";
import { transferenciaPendenteDaEquipe } from "@/lib/transfers";
import { ClubShell } from "../ClubShell";
import { CoresForm } from "./cores/CoresForm";
import { EscudoForm } from "./escudo/EscudoForm";
import { McpTokenCard } from "./mcp/McpTokenCard";
import { TransferenciaForm } from "./transferencia/TransferenciaForm";

export const dynamic = "force-dynamic";

const RESUMO_PARTIDAS = 8;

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

function Placar({ p }: { p: PartidaDoClube }) {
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

function Selos({ p }: { p: PartidaDoClube }) {
  return (
    <div className="flex flex-wrap gap-1">
      {p.statusAbandono === "pendente" && (
        <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/40">
          Abandono pendente
        </Badge>
      )}
      {p.statusAbandono === "confirmada" && (
        <Badge className="bg-red-500/20 text-red-300 border border-red-500/40">
          Abandono confirmado
        </Badge>
      )}
      {p.editado && <Badge variant="neutral">Editada</Badge>}
    </div>
  );
}

function LinhaPartida({
  equipeId,
  p,
}: {
  equipeId: string;
  p: PartidaDoClube;
}) {
  const base = `/club/${equipeId}/partidas/${p.matchId}`;
  return (
    <TR className="transition-colors hover:bg-white/5">
      <TD>
        <Link href={base} className="block">
          {formatarData(p.jogadaEm)}
        </Link>
      </TD>
      <TD>
        <Link href={base} className="block">
          {p.adversarioNome ?? "Adversario desconhecido"}
        </Link>
      </TD>
      <TD>
        <Placar p={p} />
      </TD>
      <TD>
        <Selos p={p} />
      </TD>
      <TD>
        <Link href={base} className="text-sm text-brand-3 hover:underline">
          Gerenciar
        </Link>
      </TD>
    </TR>
  );
}

export default async function ClubGestaoPage({
  params,
}: {
  params: { id: string };
}) {
  const user = await requireDono();

  // Seguranca: a equipe precisa pertencer ao dono logado (por dono_id).
  const ehDoDono = await equipeEhDoDono(params.id, user.id);
  if (!ehDoDono) notFound();

  const equipe = (await listarEquipesDoDono(user.id)).find(
    (e) => e.id === params.id,
  );

  // Carrega tudo que o painel mostra numa tela so.
  const [
    cores,
    escudoAtual,
    pendente,
    partidas,
    statusMcp,
    aplicativosMcp,
    clientesOauth,
  ] = await Promise.all([
    buscarCoresDoClube(params.id, user.id),
    escudoAtualDaEquipe(params.id),
    transferenciaPendenteDaEquipe(params.id),
    listarPartidasDoClube(params.id),
    buscarStatusTokenMcp(params.id),
    listarAplicativosOauth(params.id),
    listarClientesDoClube(params.id),
  ]);
  const origem = getSiteOrigin();
  const mcpUrl = origem ? `${origem}/api/mcp` : null;

  const pendentes = partidas.filter((p) => p.statusAbandono === "pendente");
  const ultimas = partidas.slice(0, RESUMO_PARTIDAS);
  const base = `/club/${params.id}`;

  return (
    <ClubShell
      subtitle={equipe?.nome}
      cores={cores ?? undefined}
      escudoUrl={escudoAtual}
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-brand-3">{equipe?.nome}</h1>
          {equipe?.clubId != null ? (
            <Link
              href={`/${equipe.clubId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-md bg-brand-3 px-4 py-2 text-sm font-medium text-on-3 hover:opacity-90"
            >
              Ver pagina publica
              <span aria-hidden>&#8599;</span>
            </Link>
          ) : (
            <span className="rounded-md surface-2 border border-app px-3 py-2 text-xs text-muted">
              Pagina publica disponivel apos a 1a coleta do clube
            </span>
          )}
        </div>

        {/* Partidas */}
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Partidas</CardTitle>
            <Link
              href={`${base}/partidas`}
              className="rounded-md surface-2 border border-app px-3 py-1 text-sm text-brand-2 hover:text-brand-3"
            >
              Ver todas ({partidas.length})
            </Link>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm text-muted">
              Consultar, corrigir e remover partidas do clube. Clique numa
              partida para gerenciar.
            </p>

            {pendentes.length > 0 ? (
              <Link
                href={`${base}/partidas?filtro=pendentes`}
                className="inline-flex w-fit items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-sm text-amber-300 hover:bg-amber-500/20"
              >
                {pendentes.length} partida(s) com abandono pendente &rarr;
              </Link>
            ) : null}

            {ultimas.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">
                Nenhuma partida encontrada para este clube ainda.
              </p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Data</TH>
                    <TH>Adversario</TH>
                    <TH>Placar</TH>
                    <TH>Situacao</TH>
                    <TH>Acao</TH>
                  </TR>
                </THead>
                <TBody>
                  {ultimas.map((p) => (
                    <LinhaPartida key={p.matchId} equipeId={params.id} p={p} />
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Cores + Escudo lado a lado em telas largas */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Cores do clube</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-sm text-muted">
                Escolha as 3 cores que formam a base da pagina publica.
              </p>
              {cores ? (
                <CoresForm
                  equipeId={params.id}
                  cor1={cores.cor1}
                  cor2={cores.cor2}
                  cor3={cores.cor3}
                />
              ) : (
                <p className="text-sm text-muted">
                  Nao foi possivel carregar as cores.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Escudo do clube</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-sm text-muted">
                O escudo aparece no cabecalho da pagina publica do clube.
              </p>
              <EscudoForm equipeId={params.id} escudoAtual={escudoAtual} />
            </CardContent>
          </Card>
        </div>

        {/* Acesso por IA (MCP) */}
        <McpTokenCard
          equipeId={params.id}
          status={statusMcp}
          aplicativos={aplicativosMcp}
          clientesOauth={clientesOauth}
          mcpUrl={mcpUrl}
        />

        {/* Transferir clube */}
        <Card>
          <CardHeader>
            <CardTitle>Transferir clube</CardTitle>
          </CardHeader>
          <CardContent className="flex max-w-lg flex-col gap-3">
            <p className="text-sm text-muted">
              Passe a gestao deste clube para outro dono ja cadastrado.
            </p>
            <TransferenciaForm
              equipeId={params.id}
              pendente={
                pendente
                  ? { destinatarioEmail: pendente.destinatarioEmail }
                  : null
              }
            />
          </CardContent>
        </Card>
      </div>
    </ClubShell>
  );
}
