import Link from "next/link";

import { ThemeProvider } from "@/components/ThemeProvider";

export default function ClubeNaoEncontrado() {
  return (
    <ThemeProvider className="flex min-h-screen items-center justify-center bg-brand-1 p-6">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <h1 className="text-3xl font-bold text-brand-3">
          Clube não encontrado
        </h1>
        <p className="text-sm text-muted">
          Este endereço não corresponde a nenhum clube identificado. O clube
          pode não estar cadastrado, ainda não ter sido identificado ou ter
          sido removido.
        </p>
        <Link
          href="/"
          className="rounded-md bg-brand-3 px-4 py-2 text-sm font-medium text-on-3"
        >
          Voltar para a página inicial
        </Link>
      </div>
    </ThemeProvider>
  );
}
