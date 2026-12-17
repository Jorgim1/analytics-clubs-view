"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui";
import { removerPartida, type RemoverState } from "./actions";

type Props = {
  equipeId: string;
  matchId: string;
  /** Caminho relativo para onde voltar apos remover (default: lista do dono). */
  retorno?: string;
};

function ConfirmarButton() {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="primary"
      disabled={pending}
      className="bg-red-500 text-white hover:bg-red-600"
    >
      {pending ? "Removendo..." : "Confirmar remocao"}
    </Button>
  );
}

export function RemoverPartidaForm({ equipeId, matchId, retorno }: Props) {
  const [state, action] = useFormState<RemoverState, FormData>(
    removerPartida,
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
          Remover partida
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
      <input type="hidden" name="equipeId" value={equipeId} />
      <input type="hidden" name="matchId" value={matchId} />
      <input type="hidden" name="confirmar" value="1" />
      {retorno ? (
        <input type="hidden" name="retorno" value={retorno} />
      ) : null}
      <p className="text-sm text-brand-2">
        Tem certeza? A partida sai da lista e dos calculos do clube. Esta acao
        pode ser desfeita apenas pelo suporte.
      </p>
      <div className="flex gap-2">
        <ConfirmarButton />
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
