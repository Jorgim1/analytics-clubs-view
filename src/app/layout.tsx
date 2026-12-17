import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Analytics Clubs",
  description:
    "Estatísticas e histórico de clubes do Modo Clubs do EA FC 27, além das 10 últimas partidas da EA.",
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
