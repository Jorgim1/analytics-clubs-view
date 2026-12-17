"use client";

import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui";
import { salvarEscudoAction, type EscudoState } from "./actions";

type Props = {
  equipeId: string;
  escudoAtual: string | null;
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? "Enviando..." : "Salvar escudo"}
    </Button>
  );
}

export function EscudoForm({ equipeId, escudoAtual }: Props) {
  const [state, action] = useFormState<EscudoState, FormData>(
    salvarEscudoAction,
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="equipeId" value={equipeId} />

      <div className="flex items-center gap-4">
        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-lg surface-2 border border-app">
          {escudoAtual ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={escudoAtual}
              alt="Escudo atual do clube"
              className="h-full w-full object-contain"
            />
          ) : (
            <span className="text-xs text-muted">sem escudo</span>
          )}
        </div>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Imagem do escudo (PNG, JPG ou WebP, ate 2 MB)
          <input
            type="file"
            name="arquivo"
            accept="image/png,image/jpeg,image/webp"
            required
            className="text-sm text-brand-2 file:mr-3 file:rounded-md file:border-0 file:bg-brand-3 file:px-3 file:py-1 file:text-on-3"
          />
        </label>
      </div>

      {state.erro ? (
        <p role="alert" className="text-sm text-red-400">
          {state.erro}
        </p>
      ) : null}
      {state.ok ? (
        <p className="text-sm text-brand-3">Escudo salvo.</p>
      ) : null}

      <div>
        <SubmitButton />
      </div>
    </form>
  );
}
