import Link from "next/link";
import { notFound } from "next/navigation";

import { Card, CardContent } from "@/components/ui";
import { requireDono } from "@/lib/auth";
import { equipeEhDoDono, listarEquipesDoDono } from "@/lib/owner";
import { escudoAtualDaEquipe } from "@/lib/escudo";
import { ClubShell } from "../../ClubShell";
import { EscudoForm } from "./EscudoForm";

export const dynamic = "force-dynamic";

export default async function EscudoPage({
  params,
}: {
  params: { id: string };
}) {
  const user = await requireDono();
  if (!(await equipeEhDoDono(params.id, user.id))) notFound();

  const equipe = (await listarEquipesDoDono(user.id)).find(
    (e) => e.id === params.id,
  );
  const escudoAtual = await escudoAtualDaEquipe(params.id);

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
          <h1 className="text-2xl font-bold text-brand-3">Escudo do clube</h1>
          <p className="text-sm text-muted">
            O escudo aparece no cabecalho da pagina publica do clube.
          </p>
        </div>

        <Card className="max-w-lg">
          <CardContent>
            <EscudoForm equipeId={params.id} escudoAtual={escudoAtual} />
          </CardContent>
        </Card>
      </div>
    </ClubShell>
  );
}
