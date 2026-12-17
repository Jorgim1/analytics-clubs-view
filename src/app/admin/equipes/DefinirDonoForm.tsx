"use client";

import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui";
import { definirDono, type DefinirDonoState } from "./actions";

export type DonoOpcao = { id: string; email: string };

type Props = {
  equipeId: string;
  donos: DonoOpcao[];
  donoAtualId: string | null;
};

function SubmitButton({ precisaConfirmar }: { precisaConfirmar?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending
        ? "Salvando..."
        : precisaConfirmar
          ? "Confirmar troca"
          : "Salvar dono"}
    </Button>
  );
}

export function DefinirDonoForm({ equipeId, donos, donoAtualId }: Props) {
  const [state, action] = useFormState<DefinirDonoState, FormData>(
    definirDono,
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={equipeId} />
      {state.precisaConfirmar ? (
        <input type="hidden" name="confirmar" value="1" />
      ) : null}
      <label className="flex flex-col gap-1 text-sm text-muted">
        Dono da equipe
        <select
          name="donoId"
          defaultValue={donoAtualId ?? ""}
          className="rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
        >
          <option value="">Sem dono</option>
          {donos.map((d) => (
            <option key={d.id} value={d.id}>
              {d.email}
            </option>
          ))}
        </select>
      </label>
      {donos.length === 0 ? (
        <p className="text-xs text-muted">
          Nenhum usuario dono cadastrado ainda. Crie um em &quot;Criar login
          do dono&quot;.
        </p>
      ) : null}
      {state.alerta ? (
        <p className="rounded-md surface-2 p-3 text-sm text-brand-2">
          {state.alerta}
        </p>
      ) : null}
      {state.erro ? (
        <p role="alert" className="text-sm text-red-400">
          {state.erro}
        </p>
      ) : null}
      {state.ok ? <p className="text-sm text-brand-3">Dono salvo.</p> : null}
      <div>
        <SubmitButton precisaConfirmar={state.precisaConfirmar} />
      </div>
    </form>
  );
}
