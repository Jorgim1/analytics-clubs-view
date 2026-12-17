"use client";

import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui";
import { cadastrarEquipe, type CadastroState } from "./actions";

const estadoInicial: CadastroState = {};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? "Salvando..." : "Cadastrar equipe"}
    </Button>
  );
}

export function NovaEquipeForm() {
  const [state, formAction] = useFormState(cadastrarEquipe, estadoInicial);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm text-muted">
        Nome do clube (como aparece na EA)
        <input
          type="text"
          name="nome"
          required
          autoComplete="off"
          className="rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
        />
      </label>
      {state.erro ? (
        <p role="alert" className="text-sm text-brand-3">
          {state.erro}
        </p>
      ) : null}
      <p className="text-xs text-muted">
        A equipe fica aguardando identificacao ate a rotina local encontrar o
        clube na EA pelo nome.
      </p>
      <SubmitButton />
    </form>
  );
}
