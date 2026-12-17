import { redirect } from "next/navigation";

import { ThemeProvider } from "@/components/ThemeProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { getSessionUser } from "@/lib/auth";
import { RedefinirForm } from "./RedefinirForm";

export const dynamic = "force-dynamic";

export default async function RedefinirSenhaPage() {
  const user = await getSessionUser();
  if (!user) redirect("/recuperar-senha?erro=link_invalido");

  return (
    <ThemeProvider className="text-brand-2">
      <main className="flex min-h-screen items-center justify-center bg-brand-1 p-6">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <CardTitle>Redefinir senha</CardTitle>
          </CardHeader>
          <CardContent>
            <RedefinirForm />
          </CardContent>
        </Card>
      </main>
    </ThemeProvider>
  );
}
