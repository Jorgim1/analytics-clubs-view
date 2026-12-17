"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { cn } from "@/lib/cn";

type Opcao = { rotulo: string; valor: string | null };

const ATALHOS: Opcao[] = [
  { rotulo: "Ultimos 5", valor: "5" },
  { rotulo: "Ultimos 10", valor: "10" },
  { rotulo: "Ultimos 20", valor: "20" },
  { rotulo: "Todos", valor: null },
];

/** Normaliza o parametro da URL para um inteiro positivo ou null (Todos). */
function parseAtual(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Seletor do filtro "ultimos N jogos" da pagina publica. Reflete o valor atual
 * lido da URL (?jogos=<inteiro>; ausente/invalido = Todos), com atalhos
 * (5/10/20/Todos) e um campo para digitar qualquer numero. Navega preservando
 * os demais parametros.
 */
export function FiltroJogos() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const atual = parseAtual(searchParams.get("jogos"));

  // Campo de digitacao: espelha o valor atual da URL.
  const [texto, setTexto] = useState(atual ? String(atual) : "");
  useEffect(() => {
    setTexto(atual ? String(atual) : "");
  }, [atual]);

  function navegar(valor: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (valor === null) params.delete("jogos");
    else params.set("jogos", valor);
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  function aplicarTexto() {
    const limpo = texto.trim();
    if (limpo === "") {
      navegar(null);
      return;
    }
    const n = Number(limpo);
    if (!/^\d+$/.test(limpo) || !Number.isInteger(n) || n <= 0) {
      // Valor invalido: volta ao que esta na URL.
      setTexto(atual ? String(atual) : "");
      return;
    }
    navegar(String(n));
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm text-muted">
        Recorte do dashboard (ultimas partidas)
      </span>

      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex flex-wrap gap-1 rounded-lg surface-2 border border-app p-1"
          role="group"
          aria-label="Filtrar por numero de jogos"
        >
          {ATALHOS.map((o) => {
            const ativo =
              o.valor === null ? atual === null : atual === Number(o.valor);
            return (
              <button
                key={o.rotulo}
                type="button"
                onClick={() => navegar(o.valor)}
                aria-pressed={ativo}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  "focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3",
                  ativo ? "bg-brand-3 text-on-3" : "text-brand-2 hover:surface",
                )}
              >
                {o.rotulo}
              </button>
            );
          })}
        </div>

        {/* Campo para digitar um numero qualquer de jogos. */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            aplicarTexto();
          }}
          className="flex items-center gap-1"
        >
          <input
            type="number"
            min={1}
            inputMode="numeric"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onBlur={aplicarTexto}
            placeholder="Nº"
            aria-label="Numero de jogos"
            className="w-20 rounded-md surface-2 border border-app px-2 py-1.5 text-sm text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
          />
          <button
            type="submit"
            className="rounded-md surface-2 border border-app px-3 py-1.5 text-sm font-medium text-brand-2 hover:surface focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
          >
            Aplicar
          </button>
        </form>
      </div>
    </div>
  );
}
