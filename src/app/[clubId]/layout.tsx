import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";

import { ThemeProvider } from "@/components/ThemeProvider";
import { resolverClubePublico } from "@/lib/public-club";

export const dynamic = "force-dynamic";

export default async function ClubIdLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: { clubId: string };
}) {
  const resolucao = await resolverClubePublico(params.clubId);
  if (resolucao.tipo === "redirect") {
    redirect(`/${resolucao.clubIdAtual}`);
  }
  if (resolucao.tipo === "nao_encontrado") {
    notFound();
  }

  const { clube } = resolucao;

  // O HERO (escudo + nome + KPIs) vive na page, nao aqui, para respeitar o
  // filtro "ultimos N jogos" (layouts nao recebem searchParams). O layout
  // cuida apenas do tema por clube e do container.
  return (
    <ThemeProvider colors={clube.cores} className="min-h-screen bg-brand-1">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</div>
    </ThemeProvider>
  );
}
