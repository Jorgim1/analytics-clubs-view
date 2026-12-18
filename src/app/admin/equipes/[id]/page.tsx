import Link from "next/link";
import { notFound } from "next/navigation";

import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { buscarCoresDaEquipe } from "@/lib/owner";
import { escudoAtualDaEquipe } from "@/lib/escudo";
import { buscarStatusTokenMcp } from "@/lib/mcp-token";
import { listarClientesDoClube } from "@/lib/oauth/clientes-painel";
import { listarAplicativosOauth } from "@/lib/oauth/grants";
import { getSiteOrigin } from "@/lib/site-url";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { AdminShell } from "../../AdminShell";
import { EditarEquipeForm } from "../EditarEquipeForm";
import { DefinirDonoForm, type DonoOpcao } from "../DefinirDonoForm";
import { ExcluirEquipeForm } from "../ExcluirEquipeForm";
import { ReativarButton } from "../ReativarButton";
import { CoresForm } from "../../../club/[id]/cores/CoresForm";
import { EscudoForm } from "../../../club/[id]/escudo/EscudoForm";
import { McpTokenCard } from "../../../club/[id]/mcp/McpTokenCard";

export const dynamic = "force-dynamic";

export default async function EditarEquipePage({
  params,
}: {
  params: { id: string };
}) {
  const db = createSupabaseAdminClient();

  const { data: equipe } = await db
    .from("equipes")
    .select(
      "id, nome_cadastro, nome_oficial, club_id, status_identificacao, dono_id, excluida",
    )
    .eq("id", params.id)
    .single();

  if (!equipe) notFound();
  const excluida = (equipe.excluida as boolean) ?? false;

  const { count } = await db
    .from("partida_clube")
    .select("*", { count: "exact", head: true })
    .eq("equipe_id", params.id);

  // Donos disponiveis (perfis com papel dono).
  const { data: perfis } = await db
    .from("perfis")
    .select("id, email")
    .eq("papel", "dono")
    .order("email");
  const donos: DonoOpcao[] = (perfis ?? []).map((p) => ({
    id: p.id as string,
    email: p.email as string,
  }));

  // Cores/escudo atuais sem depender de dono_id (admin gerencia qualquer clube).
  const cores = excluida ? null : await buscarCoresDaEquipe(params.id);
  const escudoAtual = excluida ? null : await escudoAtualDaEquipe(params.id);
  const [statusMcp, aplicativosMcp, clientesOauth] = excluida
    ? [null, null, null]
    : await Promise.all([
        buscarStatusTokenMcp(params.id),
        listarAplicativosOauth(params.id),
        listarClientesDoClube(params.id),
      ]);
  const origem = getSiteOrigin();
  const mcpUrl = origem ? `${origem}/api/mcp` : null;

  return (
    <AdminShell>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-brand-3">Gerenciar equipe</h1>
          <Link href="/admin/equipes">
            <Button variant="ghost">Voltar</Button>
          </Link>
        </div>

        {excluida ? (
          <Card className="max-w-lg">
            <CardHeader>
              <CardTitle>
                {equipe.nome_oficial ?? equipe.nome_cadastro} (excluida)
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-sm text-muted">
                Esta equipe esta excluida: nao e coletada e a pagina publica
                fica fora do ar. O historico foi preservado.
              </p>
              <ReativarButton equipeId={equipe.id as string} />
            </CardContent>
          </Card>
        ) : (
          <>
            <Card className="max-w-lg">
              <CardHeader>
                <CardTitle>
                  {equipe.nome_oficial ?? equipe.nome_cadastro}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <EditarEquipeForm
                  id={equipe.id as string}
                  nomeCadastro={equipe.nome_cadastro as string}
                  nomeOficial={(equipe.nome_oficial as string | null) ?? null}
                  clubId={(equipe.club_id as number | null) ?? null}
                  status={equipe.status_identificacao as string}
                  totalPartidas={count ?? 0}
                />
              </CardContent>
            </Card>

            <Card className="max-w-lg">
              <CardHeader>
                <CardTitle>Dono da equipe</CardTitle>
              </CardHeader>
              <CardContent>
                <DefinirDonoForm
                  equipeId={equipe.id as string}
                  donos={donos}
                  donoAtualId={(equipe.dono_id as string | null) ?? null}
                />
              </CardContent>
            </Card>

            <Card className="max-w-lg">
              <CardHeader>
                <CardTitle>Cores do clube</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="text-xs text-muted">
                  As 3 cores que formam a base da pagina publica do clube.
                </p>
                {cores ? (
                  <CoresForm
                    equipeId={equipe.id as string}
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

            <Card className="max-w-lg">
              <CardHeader>
                <CardTitle>Escudo do clube</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="text-xs text-muted">
                  O escudo aparece no cabecalho da pagina publica do clube.
                </p>
                <EscudoForm
                  equipeId={equipe.id as string}
                  escudoAtual={escudoAtual}
                />
              </CardContent>
            </Card>

            {statusMcp && aplicativosMcp && clientesOauth ? (
              <McpTokenCard
                equipeId={equipe.id as string}
                status={statusMcp}
                aplicativos={aplicativosMcp}
                clientesOauth={clientesOauth}
                mcpUrl={mcpUrl}
              />
            ) : null}

            <Card className="max-w-lg">
              <CardHeader>
                <CardTitle>Excluir equipe</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <p className="text-xs text-muted">
                  Exclusao logica: a equipe sai da coleta e das paginas
                  publicas, mas o historico e mantido.
                </p>
                <ExcluirEquipeForm equipeId={equipe.id as string} />
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AdminShell>
  );
}
