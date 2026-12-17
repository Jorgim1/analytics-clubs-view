"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui";
import { salvarCores, type CoresState } from "./actions";

type Props = {
  equipeId: string;
  cor1: string;
  cor2: string;
  cor3: string;
};

const HEX = /^#[0-9a-fA-F]{6}$/;

function SubmitButton({ desabilitado }: { desabilitado: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending || desabilitado}>
      {pending ? "Salvando..." : "Salvar cores"}
    </Button>
  );
}

function SeletorCor({
  label,
  name,
  valor,
  onChange,
}: {
  label: string;
  name: string;
  valor: string;
  onChange: (v: string) => void;
}) {
  const valido = HEX.test(valor);
  // input type=color exige #rrggbb valido; usa preto como fallback visual.
  const corSeletor = valido ? valor : "#000000";
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm text-muted" htmlFor={`${name}-hex`}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} (seletor)`}
          value={corSeletor}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          className="h-9 w-12 cursor-pointer rounded border border-app bg-transparent"
        />
        <input
          id={`${name}-hex`}
          type="text"
          name={name}
          value={valor}
          inputMode="text"
          pattern="#[0-9a-fA-F]{6}"
          maxLength={7}
          onChange={(e) => onChange(e.target.value)}
          className="w-28 rounded-md surface-2 border border-app px-2 py-1 font-mono text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
        />
        {!valido ? (
          <span className="text-xs text-red-400">hex invalido</span>
        ) : null}
      </div>
    </div>
  );
}

export function CoresForm({ equipeId, cor1, cor2, cor3 }: Props) {
  const [state, action] = useFormState<CoresState, FormData>(salvarCores, {});
  const [c1, setC1] = useState(cor1);
  const [c2, setC2] = useState(cor2);
  const [c3, setC3] = useState(cor3);

  const todasValidas = HEX.test(c1) && HEX.test(c2) && HEX.test(c3);

  return (
    <form action={action} className="flex flex-col gap-6">
      <input type="hidden" name="equipeId" value={equipeId} />

      <div className="grid gap-4 sm:grid-cols-3">
        <SeletorCor label="Cor 1" name="cor1" valor={c1} onChange={setC1} />
        <SeletorCor label="Cor 2" name="cor2" valor={c2} onChange={setC2} />
        <SeletorCor label="Cor 3" name="cor3" valor={c3} onChange={setC3} />
      </div>

      {/* Previa ao vivo (CA4) */}
      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-brand-2">Previa</span>
        <div
          className="flex items-center justify-between rounded-lg border p-6"
          style={{
            backgroundColor: HEX.test(c1) ? c1 : undefined,
            borderColor: HEX.test(c2) ? c2 : undefined,
          }}
        >
          <span
            className="text-lg font-bold"
            style={{ color: HEX.test(c2) ? c2 : undefined }}
          >
            Pagina do clube
          </span>
          <span
            className="rounded-full px-3 py-1 text-sm font-semibold"
            style={{
              backgroundColor: HEX.test(c3) ? c3 : undefined,
              color: HEX.test(c1) ? c1 : undefined,
            }}
          >
            Destaque
          </span>
        </div>
      </div>

      {state.erro ? (
        <p role="alert" className="text-sm text-red-400">
          {state.erro}
        </p>
      ) : null}
      {state.ok ? (
        <p className="text-sm text-brand-3">Cores salvas.</p>
      ) : null}

      <div>
        <SubmitButton desabilitado={!todasValidas} />
      </div>
    </form>
  );
}
