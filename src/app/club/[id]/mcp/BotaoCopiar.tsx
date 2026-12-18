"use client";

import { useState } from "react";

import { Button } from "@/components/ui";

export function BotaoCopiar({
  texto,
  rotulo,
}: {
  texto: string;
  rotulo: string;
}) {
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button
        type="button"
        variant="secondary"
        onClick={copiar}
        aria-label={rotulo}
        className="px-3 py-1"
      >
        Copiar
      </Button>
      <span aria-live="polite" className="text-xs text-brand-3">
        {copiado ? "Copiado" : ""}
      </span>
    </span>
  );
}
