"use client";

import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui";
import { confirmarAbandono, type CorrigirState } from "./actions";

type Props = {
  equipeId: string;
  matchId: string;
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? "Confirmando..." : "Confirmar partida"}
    </Button>
  );
}

export function ConfirmarAbandonoForm({ equipeId, matchId }: Props) {
  const [state, action] = useFormState<CorrigirState, FormData>(
    confirmarAbandono,
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="equipeId" value={equipeId} />
      <input type="hidden" name="matchId" value={matchId} />
      <div>
        <SubmitButton />
      </div>
      {state.erro ? (
        <p role="alert" className="text-sm text-red-400">
          {state.erro}
        </p>
      ) : null}
      {state.ok ? (
        <p className="text-sm text-brand-3">
          Partida confirmada. Agora ela conta nas estatisticas.
        </p>
      ) : null}
    </form>
  );
}
