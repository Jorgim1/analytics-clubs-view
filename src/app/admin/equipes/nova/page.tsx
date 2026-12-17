import Link from "next/link";

import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { AdminShell } from "../../AdminShell";
import { NovaEquipeForm } from "../NovaEquipeForm";

export default function NovaEquipePage() {
  return (
    <AdminShell>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-brand-3">Cadastrar equipe</h1>
          <Link href="/admin/equipes">
            <Button variant="ghost">Voltar</Button>
          </Link>
        </div>
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Nova equipe</CardTitle>
          </CardHeader>
          <CardContent>
            <NovaEquipeForm />
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
