import Link from "next/link";

import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { AdminShell } from "../../AdminShell";
import { NovoDonoForm, type EquipeOpcao } from "../NovoDonoForm";

export const dynamic = "force-dynamic";

export default async function NovoDonoPage() {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("equipes")
    .select("id, nome_cadastro, nome_oficial")
    .eq("excluida", false)
    .order("nome_cadastro");

  const equipes: EquipeOpcao[] = (data ?? []).map((e) => ({
    id: e.id as string,
    nome: (e.nome_oficial as string | null) ?? (e.nome_cadastro as string),
  }));

  return (
    <AdminShell>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-brand-3">Criar login do dono</h1>
          <Link href="/admin/equipes">
            <Button variant="ghost">Voltar</Button>
          </Link>
        </div>
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Novo dono</CardTitle>
          </CardHeader>
          <CardContent>
            {equipes.length === 0 ? (
              <p className="text-sm text-muted">
                Cadastre uma equipe antes de criar o login do dono.
              </p>
            ) : (
              <NovoDonoForm equipes={equipes} />
            )}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
