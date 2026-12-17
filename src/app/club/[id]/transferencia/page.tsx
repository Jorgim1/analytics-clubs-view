import Link from "next/link";
import { notFound } from "next/navigation";

import { Card, CardContent } from "@/components/ui";
import { requireDono } from "@/lib/auth";
import { equipeEhDoDono, listarEquipesDoDono } from "@/lib/owner";
import { transferenciaPendenteDaEquipe } from "@/lib/transfers";
import { ClubShell } from "../../ClubShell";
import { TransferenciaForm } from "./TransferenciaForm";

export const dynamic = "force-dynamic";

export default async function TransferenciaPage({
  params,
}: {
  params: { id: string };
}) {
  const user = await requireDono();
  if (!(await equipeEhDoDono(params.id, user.id))) notFound();

  const equipe = (await listarEquipesDoDono(user.id)).find(
    (e) => e.id === params.id,
  );
  const pendente = await transferenciaPendenteDaEquipe(params.id);

  return (
    <ClubShell subtitle={equipe?.nome}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <Link
            href={`/club/${params.id}`}
            className="text-sm text-muted hover:text-brand-3"
          >
            &larr; Voltar
          </Link>
          <h1 className="text-2xl font-bold text-brand-3">
            Transferir clube
          </h1>
          <p className="text-sm text-muted">
            Passe a gestao deste clube para outro dono ja cadastrado.
          </p>
        </div>

        <Card className="max-w-lg">
          <CardContent>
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
