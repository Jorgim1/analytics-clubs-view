"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui";
import { validarNovaSenha } from "@/lib/auth-rules";
import { redefinirSenha, type RedefinirState } from "./actions";

const estadoInicial: RedefinirState = {};

const inputClass =
  "rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? "Salvando..." : "Redefinir senha"}
    </Button>
  );
}

export function RedefinirForm() {
  const [state, formAction] = useFormState(redefinirSenha, estadoInicial);
  const [erroLocal, setErroLocal] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    const data = new FormData(e.currentTarget);
    const erro = validarNovaSenha(data.get("senha"), data.get("confirmacao"));
    if (erro) {
      e.preventDefault();
      setErroLocal(erro);
      return;
    }
    setErroLocal(null);
  }

  const erro = erroLocal ?? state.erro;

  return (
    <form action={formAction} onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm text-muted">
        Nova senha
        <input
          type="password"
          name="senha"
          required
          autoComplete="new-password"
          className={inputClass}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted">
        Confirmar nova senha
        <input
          type="password"
          name="confirmacao"
          required
          autoComplete="new-password"
          className={inputClass}
        />
      </label>
      <p className="text-xs text-muted">Use pelo menos 8 caracteres.</p>
      {erro ? (
        <p role="alert" className="text-sm text-brand-3">
          {erro}
        </p>
      ) : null}
      <SubmitButton />
    </form>
  );
}
