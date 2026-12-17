"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui";
import { excluirEquipe, type ExclusaoState } from "./actions";

function Confirmar() {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="primary"
      disabled={pending}
      className="bg-red-500 text-white hover:bg-red-600"
    >
      {pending ? "Excluindo..." : "Confirmar exclusao"}
    </Button>
  );
}

export function ExcluirEquipeForm({ equipeId }: { equipeId: string }) {
  const [state, action] = useFormState<ExclusaoState, FormData>(
    excluirEquipe,
    {},
  );
  const [confirmando, setConfirmando] = useState(false);

  if (!confirmando) {
    return (
      <div className="flex flex-col gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setConfirmando(true)}
          className="self-start text-red-400 hover:text-red-300"
        >
          Excluir equipe
        </Button>
        {state.erro ? (
          <p role="alert" className="text-sm text-red-400">
            {state.erro}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={equipeId} />
      <input type="hidden" name="confirmar" value="1" />
      <p className="text-sm text-brand-2">
        Tem certeza? A equipe deixa de ser coletada e sua pagina sai do ar. O
        historico e preservado e ela pode ser reativada depois.
      </p>
      <div className="flex gap-2">
        <Confirmar />
        <Button
          type="button"
          variant="ghost"
          onClick={() => setConfirmando(false)}
        >
          Cancelar
        </Button>
      </div>
      {state.erro ? (
        <p role="alert" className="text-sm text-red-400">
          {state.erro}
        </p>
      ) : null}
    </form>
  );
}
