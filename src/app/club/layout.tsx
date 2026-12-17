import type { ReactNode } from "react";

import { ThemeProvider } from "@/components/ThemeProvider";

/**
 * Layout base da area do dono: aplica apenas o tema. A verificacao de dono
 * fica no ClubShell (paginas protegidas), para o login nao entrar em loop.
 */
export default function ClubLayout({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider className="min-h-screen bg-brand-1 text-brand-2">
      {children}
    </ThemeProvider>
  );
}
