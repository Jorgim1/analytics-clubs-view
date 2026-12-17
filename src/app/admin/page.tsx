import Link from "next/link";

import { Card, CardContent, CardTitle } from "@/components/ui";
import { AdminShell } from "./AdminShell";

export default function AdminHome() {
  return (
    <AdminShell>
      <div className="flex flex-col gap-6">
        <h1 className="text-2xl font-bold text-brand-3">
          Area do administrador
        </h1>
        <div className="grid gap-4 sm:grid-cols-2">
          <Link href="/admin/equipes">
            <Card className="h-full transition-opacity hover:opacity-90">
              <CardContent className="flex flex-col gap-1">
                <CardTitle>Equipes</CardTitle>
                <span className="text-sm text-muted">
                  Cadastrar e gerenciar as equipes da plataforma.
                </span>
              </CardContent>
            </Card>
          </Link>
          <Link href="/admin/usuarios/novo">
            <Card className="h-full transition-opacity hover:opacity-90">
              <CardContent className="flex flex-col gap-1">
                <CardTitle>Criar login do dono</CardTitle>
                <span className="text-sm text-muted">
                  Criar o acesso de um dono e vincula-lo a uma equipe.
                </span>
              </CardContent>
            </Card>
          </Link>
        </div>
      </div>
    </AdminShell>
  );
}
