import type { ReactNode } from "react";

import { Header } from "@/components/ui";
import { LogoutButton } from "@/components/admin/LogoutButton";
import { requireAdmin } from "@/lib/auth";

/**
 * Casca das paginas administrativas protegidas. Garante admin (requireAdmin)
 * e monta o cabecalho comum. A tela de login NAO usa esta casca, evitando o
 * loop de redirect.
 */
export async function AdminShell({ children }: { children: ReactNode }) {
  const user = await requireAdmin();
  return (
    <>
      <Header
        title="Administracao"
        subtitle={user.email ?? undefined}
        actions={<LogoutButton />}
      />
      <div className="mx-auto max-w-5xl p-6">{children}</div>
    </>
  );
}
