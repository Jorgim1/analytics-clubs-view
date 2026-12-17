import Link from "next/link";

import {
  Badge,
  Button,
  Card,
  CardContent,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { AdminShell } from "../AdminShell";
import { ReativarButton } from "./ReativarButton";

export const dynamic = "force-dynamic";

type EquipeRow = {
  id: string;
  nome_cadastro: string;
  nome_oficial: string | null;
  club_id: number | null;
  status_identificacao: string;
  motivo_pendencia: string | null;
  dono_id: string | null;
  ultima_coleta_em: string | null;
  excluida: boolean;
};

function formatarData(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function EquipesPage({
  searchParams,
}: {
  searchParams: { excluidas?: string };
}) {
  const mostrarExcluidas = searchParams.excluidas === "1";
  const db = createSupabaseAdminClient();

  let query = db
    .from("equipes")
    .select(
      "id, nome_cadastro, nome_oficial, club_id, status_identificacao, motivo_pendencia, dono_id, ultima_coleta_em, excluida",
    )
    .order("criado_em", { ascending: false });
  if (!mostrarExcluidas) query = query.eq("excluida", false);

  const { data } = await query;
  const equipes = (data ?? []) as EquipeRow[];

  // Donos (email) por dono_id
  const donoIds = [...new Set(equipes.map((e) => e.dono_id).filter(Boolean))] as string[];
  const donoEmail = new Map<string, string>();
  if (donoIds.length > 0) {
    const { data: perfis } = await db
      .from("perfis")
      .select("id, email")
      .in("id", donoIds);
    for (const p of perfis ?? []) donoEmail.set(p.id as string, p.email as string);
  }

  // Contagem de abandono pendente por equipe
  const equipeIds = equipes.map((e) => e.id);
  const pendentePorEquipe = new Map<string, number>();
  if (equipeIds.length > 0) {
    const { data: pend } = await db
      .from("partida_clube")
      .select("equipe_id")
      .eq("status_abandono", "pendente")
      .eq("removido", false)
      .in("equipe_id", equipeIds);
    for (const row of pend ?? []) {
      const id = row.equipe_id as string;
      pendentePorEquipe.set(id, (pendentePorEquipe.get(id) ?? 0) + 1);
    }
  }

  return (
    <AdminShell>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-brand-3">Equipes</h1>
          <div className="flex items-center gap-2">
            <Link href={mostrarExcluidas ? "/admin/equipes" : "/admin/equipes?excluidas=1"}>
              <Button variant="ghost">
                {mostrarExcluidas ? "Ocultar excluidas" : "Mostrar excluidas"}
              </Button>
            </Link>
            <Link href="/admin/equipes/nova">
              <Button variant="primary">Cadastrar equipe</Button>
            </Link>
          </div>
        </div>

        {equipes.length === 0 ? (
          <Card>
            <CardContent className="text-sm text-muted">
              {mostrarExcluidas
                ? "Nenhuma equipe encontrada."
                : "Nenhuma equipe cadastrada ainda."}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <Table>
              <THead>
                <TR>
                  <TH>Nome</TH>
                  <TH>clubId</TH>
                  <TH>Status</TH>
                  <TH>Dono</TH>
                  <TH>Ultima coleta</TH>
                  <TH>Abandono pendente</TH>
                  <TH>Acoes</TH>
                </TR>
              </THead>
              <TBody>
                {equipes.map((e) => {
                  const pendentes = pendentePorEquipe.get(e.id) ?? 0;
                  const identificada = e.status_identificacao === "identificada";
                  return (
                    <TR key={e.id}>
                      <TD>
                        <div className="flex flex-col">
                          <span className="text-brand-2">
                            {e.nome_oficial ?? e.nome_cadastro}
                          </span>
                          {!identificada && e.motivo_pendencia ? (
                            <span className="text-xs text-muted">
                              {e.motivo_pendencia}
                            </span>
                          ) : null}
                          {e.excluida ? (
                            <span className="text-xs text-brand-3">excluida</span>
                          ) : null}
                        </div>
                      </TD>
                      <TD>{e.club_id ?? "-"}</TD>
                      <TD>
                        {identificada ? (
                          <Badge variant="highlight">identificada</Badge>
                        ) : (
                          <Badge variant="neutral">aguardando identificacao</Badge>
                        )}
                      </TD>
                      <TD>{e.dono_id ? donoEmail.get(e.dono_id) ?? "-" : "-"}</TD>
                      <TD>{formatarData(e.ultima_coleta_em)}</TD>
                      <TD>
                        {pendentes > 0 ? (
                          <Badge variant="highlight">{pendentes}</Badge>
                        ) : (
                          "0"
                        )}
                      </TD>
                      <TD>
                        <div className="flex gap-3 text-sm">
                          {e.excluida ? (
                            <ReativarButton equipeId={e.id} />
                          ) : (
                            <>
                              <Link
                                href={`/admin/equipes/${e.id}`}
                                className="text-brand-3 hover:underline"
                              >
                                Gerenciar
                              </Link>
                              <Link
                                href={`/admin/equipes/${e.id}/partidas`}
                                className="text-brand-3 hover:underline"
                              >
                                Partidas
                              </Link>
                              {identificada && e.club_id ? (
                                <Link
                                  href={`/${e.club_id}`}
                                  className="text-brand-3 hover:underline"
                                >
                                  Pagina
                                </Link>
                              ) : null}
                            </>
                          )}
                        </div>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </Card>
        )}
      </div>
    </AdminShell>
  );
}
