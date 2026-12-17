import type { ReactNode } from "react";

import { ThemeProvider } from "@/components/ThemeProvider";

/**
 * Layout base do /admin: aplica apenas o tema (paleta padrao) a toda a area,
 * inclusive a tela de login. A verificacao de admin fica no AdminShell, usado
 * pelas paginas protegidas (assim o login nao entra em loop de redirect).
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider className="min-h-screen bg-brand-1 text-brand-2">
      {children}
    </ThemeProvider>
  );
}
