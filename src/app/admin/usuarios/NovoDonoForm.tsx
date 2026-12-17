"use client";

import { useFormState, useFormStatus } from "react-dom";

import { Button, Card, CardContent } from "@/components/ui";
import { cadastrarDono, type NovoDonoState } from "./actions";

export type EquipeOpcao = { id: string; nome: string };

const estadoInicial: NovoDonoState = {};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? "Criando..." : "Criar login do dono"}
    </Button>
  );
}

export function NovoDonoForm({ equipes }: { equipes: EquipeOpcao[] }) {
  const [state, formAction] = useFormState(cadastrarDono, estadoInicial);

  if (state.ok) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3">
          <p className="text-brand-2">
            Login criado para <strong>{state.email}</strong>.
          </p>
          <div className="rounded-md surface-2 border border-app p-3">
            <span className="text-xs uppercase tracking-wide text-muted">
              Senha provisoria (mostrada uma unica vez)
            </span>
            <p className="mt-1 break-all font-mono text-brand-3">
              {state.senhaProvisoria}
            </p>
          </div>
          <p className="text-xs text-muted">
            Repasse esta senha ao dono por um canal seguro. Ele deve troca-la no
            primeiro acesso. Esta senha nao sera exibida novamente.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm text-muted">
        E-mail do dono
        <input
          type="email"
          name="email"
          required
          autoComplete="off"
          className="rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted">
        Equipe
        <select
          name="equipeId"
          required
          defaultValue=""
          className="rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
        >
          <option value="" disabled>
            Selecione a equipe
          </option>
          {equipes.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
        </select>
      </label>
      {state.erro ? (
        <p role="alert" className="text-sm text-brand-3">
          {state.erro}
        </p>
      ) : null}
      <SubmitButton />
    </form>
  );
}
