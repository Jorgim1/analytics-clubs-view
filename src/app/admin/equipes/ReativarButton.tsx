"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui";
import { reativarEquipe, type ExclusaoState } from "./actions";

function Confirmar() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? "..." : "Confirmar"}
    </Button>
  );
}

export function ReativarButton({ equipeId }: { equipeId: string }) {
  const [state, action] = useFormState<ExclusaoState, FormData>(
    reativarEquipe,
    {},
  );
  const [confirmando, setConfirmando] = useState(false);

  if (!confirmando) {
    return (
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={() => setConfirmando(true)}
          className="text-brand-3 hover:underline"
        >
          Reativar
        </button>
        {state.erro ? (
          <span role="alert" className="text-xs text-red-400">
            {state.erro}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="id" value={equipeId} />
      <input type="hidden" name="confirmar" value="1" />
      <Confirmar />
      <button
        type="button"
        onClick={() => setConfirmando(false)}
        className="text-xs text-muted hover:text-brand-3"
      >
        Cancelar
      </button>
      {state.erro ? (
        <span role="alert" className="text-xs text-red-400">
          {state.erro}
        </span>
      ) : null}
    </form>
  );
}
