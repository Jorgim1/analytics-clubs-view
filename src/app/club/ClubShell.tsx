import type { ReactNode } from "react";
import Link from "next/link";

import { Button, Header } from "@/components/ui";
import { ThemeProvider } from "@/components/ThemeProvider";
import { LogoutButton } from "@/components/admin/LogoutButton";
import { requireDono } from "@/lib/auth";
import { listarEquipesDoDono } from "@/lib/owner";
import type { ClubColors } from "@/lib/theme/contrast";

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).slice(0, 2);
  return partes.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

/**
 * Casca das paginas do dono. Garante papel dono (requireDono) e monta o
 * cabecalho comum. A tela de login NAO usa esta casca, evitando loop.
 *
 * Quando um clube esta em gestao (subtitle) e o dono tem mais de um clube,
 * mostra o link "Trocar clube" no cabecalho (HU022 CA3).
 *
 * Quando recebe `cores`, aplica o tema do clube ao escopo do painel; quando
 * recebe `escudoUrl`, mostra o escudo no cabecalho (ao lado do titulo).
 */
export async function ClubShell({
  children,
  subtitle,
  cores,
  escudoUrl,
}: {
  children: ReactNode;
  subtitle?: string;
  cores?: Partial<ClubColors> | null;
  escudoUrl?: string | null;
}) {
  const user = await requireDono();

  // Só precisa consultar os clubes quando ha um clube em gestao (subtitle).
  let podeTrocar = false;
  if (subtitle) {
    const equipes = await listarEquipesDoDono(user.id);
    podeTrocar = equipes.length > 1;
  }

  const leading =
    escudoUrl || subtitle ? (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg surface-2 border border-app">
        {escudoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={escudoUrl}
            alt={subtitle ? `Escudo do ${subtitle}` : "Escudo do clube"}
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="text-sm font-bold text-brand-3">
            {iniciais(subtitle ?? "?")}
          </span>
        )}
      </div>
    ) : undefined;

  const conteudo = (
    <>
      <Header
        title="Painel do clube"
        subtitle={subtitle ?? user.email ?? undefined}
        leading={leading}
        actions={
          <>
            {podeTrocar ? (
              <Link href="/club">
                <Button variant="ghost">Trocar clube</Button>
              </Link>
            ) : null}
            <LogoutButton redirectTo="/club/login" />
          </>
        }
      />
      <div className="mx-auto max-w-5xl p-6">{children}</div>
    </>
  );

  // Aplica o tema do clube ao escopo do painel quando ha cores.
  if (cores) {
    return (
      <ThemeProvider colors={cores} className="min-h-screen bg-brand-1">
        {conteudo}
      </ThemeProvider>
    );
  }

  return conteudo;
}
