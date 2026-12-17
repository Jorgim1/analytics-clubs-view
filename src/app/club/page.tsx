import Link from "next/link";
import { redirect } from "next/navigation";

import { Card, CardContent, CardTitle } from "@/components/ui";
import { requireDono } from "@/lib/auth";
import { listarEquipesDoDono } from "@/lib/owner";
import { solicitacoesRecebidas } from "@/lib/transfers";
import { ClubShell } from "./ClubShell";
import { SolicitacoesRecebidas } from "./[id]/transferencia/SolicitacoesRecebidas";

export const dynamic = "force-dynamic";

export default async function ClubIndexPage() {
  const user = await requireDono();
  const equipes = await listarEquipesDoDono(user.id);
  const solicitacoes = await solicitacoesRecebidas(user.id);

  // 1 clube e sem solicitacoes recebidas: vai direto para a gestao (HU005 CA1).
  // Se ha solicitacoes pendentes, mostra a lista para o destinatario tratar.
  if (equipes.length === 1 && solicitacoes.length === 0) {
    redirect(`/club/${equipes[0].id}`);
  }

  return (
    <ClubShell>
      <div className="flex flex-col gap-6">
        <SolicitacoesRecebidas solicitacoes={solicitacoes} />

        <h1 className="text-2xl font-bold text-brand-3">Meus clubes</h1>
        {equipes.length === 0 ? (
          <Card>
            <CardContent className="text-sm text-muted">
              Voce ainda nao tem nenhum clube vinculado. Fale com o
              administrador.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {equipes.map((e) => (
              <Link key={e.id} href={`/club/${e.id}`}>
                <Card className="h-full transition-opacity hover:opacity-90">
                  <CardContent className="flex flex-col gap-1">
                    <CardTitle>{e.nome}</CardTitle>
                    <span className="text-sm text-muted">
                      {e.status === "identificada"
                        ? "Gerenciar partidas e cores"
                        : "Aguardando identificacao"}
                    </span>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </ClubShell>
  );
}
