import Link from "next/link";

export function VoltarInicioLink() {
  return (
    <Link
      href="/"
      className="self-start rounded-md text-sm text-muted underline-offset-4 hover:text-brand-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
    >
      ← Voltar para a página inicial
    </Link>
  );
}
