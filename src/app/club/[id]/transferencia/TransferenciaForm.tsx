"use client";

import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui";
import {
  cancelarTransferencia,
  solicitarTransferencia,
  type TransferenciaState,
} from "./actions";

type Props = {
  equipeId: string;
  pendente: { destinatarioEmail: string | null } | null;
};

function Botao({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? pendingLabel : label}
    </Button>
  );
}

export function TransferenciaForm({ equipeId, pendente }: Props) {
  const [solState, solAction] = useFormState<TransferenciaState, FormData>(
    solicitarTransferencia,
    {},
  );
  const [canState, canAction] = useFormState<TransferenciaState, FormData>(
    cancelarTransferencia,
    {},
  );

  if (pendente) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-brand-2">
          Ha uma solicitacao pendente para{" "}
          <span className="text-brand-3">
            {pendente.destinatarioEmail ?? "outro dono"}
          </span>
          . Voce continua gerenciando a equipe ate o aceite. Pode cancelar
          enquanto estiver pendente.
        </p>
        <form action={canAction}>
          <input type="hidden" name="equipeId" value={equipeId} />
          <Botao label="Cancelar solicitacao" pendingLabel="Cancelando..." />
        </form>
        {canState.erro ? (
          <p role="alert" className="text-sm text-red-400">
            {canState.erro}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <form action={solAction} className="flex flex-col gap-3">
      <input type="hidden" name="equipeId" value={equipeId} />
      <label className="flex flex-col gap-1 text-sm text-muted">
        E-mail do novo dono (ja cadastrado)
        <input
          type="email"
          name="email"
          required
          placeholder="dono@exemplo.com"
          className="rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
        />
      </label>
      <p className="text-xs text-muted">
        A transferencia so vale depois que a outra pessoa aceitar.
      </p>
      {solState.erro ? (
        <p role="alert" className="text-sm text-red-400">
          {solState.erro}
        </p>
      ) : null}
      {solState.ok ? (
        <p className="text-sm text-brand-3">Solicitacao enviada.</p>
      ) : null}
      <div>
        <Botao label="Solicitar transferencia" pendingLabel="Enviando..." />
      </div>
    </form>
  );
}
