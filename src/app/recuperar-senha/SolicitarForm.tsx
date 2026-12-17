"use client";

import Link from "next/link";
import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui";
import { solicitarRecuperacao, type SolicitarState } from "./actions";

const estadoInicial: SolicitarState = {};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? "Enviando..." : "Enviar link de recuperação"}
    </Button>
  );
}

export function SolicitarForm({ loginHref }: { loginHref: string }) {
  const [state, formAction] = useFormState(solicitarRecuperacao, estadoInicial);

  return (
    <div className="flex flex-col gap-4">
      {state.ok ? (
        <p role="status" className="rounded-md surface-2 p-3 text-sm text-brand-2">
          Se este e-mail estiver cadastrado, enviamos um link de recuperação.
        </p>
      ) : (
        <form action={formAction} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm text-muted">
            E-mail
            <input
              type="email"
              name="email"
              required
              autoComplete="email"
              className="rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
            />
          </label>
          {state.erro ? (
            <p role="alert" className="text-sm text-brand-3">
              {state.erro}
            </p>
          ) : null}
          <SubmitButton />
        </form>
      )}
      <Link
        href={loginHref}
        className="self-start rounded-md text-sm text-muted underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
      >
        Voltar ao login
      </Link>
    </div>
  );
}
