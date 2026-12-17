import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Analytics Clubs",
  description:
    "Estatisticas e historico de clubes do Modo Clubs do EA FC 27, alem das 10 ultimas partidas da EA.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
