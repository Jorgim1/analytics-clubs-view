import Link from "next/link";
import { notFound } from "next/navigation";

import { Card, CardContent } from "@/components/ui";
import { requireDono } from "@/lib/auth";
import {
  buscarCoresDoClube,
  equipeEhDoDono,
  listarEquipesDoDono,
} from "@/lib/owner";
import { ClubShell } from "../../ClubShell";
import { CoresForm } from "./CoresForm";

export const dynamic = "force-dynamic";

export default async function CoresDoClubePage({
  params,
}: {
  params: { id: string };
}) {
  const user = await requireDono();

  const ehDoDono = await equipeEhDoDono(params.id, user.id);
  if (!ehDoDono) notFound();

  const equipe = (await listarEquipesDoDono(user.id)).find(
    (e) => e.id === params.id,
  );
  const cores = await buscarCoresDoClube(params.id, user.id);
  if (!cores) notFound();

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
          <h1 className="text-2xl font-bold text-brand-3">Cores do clube</h1>
          <p className="text-sm text-muted">
            Escolha as 3 cores que formam a base da pagina publica do clube.
          </p>
        </div>

        <Card>
          <CardContent>
            <CoresForm
              equipeId={params.id}
              cor1={cores.cor1}
              cor2={cores.cor2}
              cor3={cores.cor3}
            />
          </CardContent>
        </Card>
      </div>
    </ClubShell>
  );
}
