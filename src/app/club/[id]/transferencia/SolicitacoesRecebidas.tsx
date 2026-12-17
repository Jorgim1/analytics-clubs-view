"use client";

import { useFormState, useFormStatus } from "react-dom";

import { Button, Card, CardContent } from "@/components/ui";
import {
  aceitarTransferencia,
  recusarTransferencia,
  type TransferenciaState,
} from "./actions";

export type SolicitacaoItem = {
  id: string;
  equipeNome: string;
  donoAtualEmail: string | null;
};

function BotaoAceitar() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? "..." : "Aceitar"}
    </Button>
  );
}

function BotaoRecusar() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="ghost" disabled={pending}>
      {pending ? "..." : "Recusar"}
    </Button>
  );
}

function Linha({ s }: { s: SolicitacaoItem }) {
  const [aceitarState, aceitarAction] = useFormState<
    TransferenciaState,
    FormData
  >(aceitarTransferencia, {});
  const [recusarState, recusarAction] = useFormState<
    TransferenciaState,
    FormData
  >(recusarTransferencia, {});
  const erro = aceitarState.erro ?? recusarState.erro;

  return (
    <div className="flex flex-col gap-2 border-b border-app pb-3 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="text-brand-2">{s.equipeNome}</span>
          <span className="text-xs text-muted">
            De: {s.donoAtualEmail ?? "dono atual"}
          </span>
        </div>
        <div className="flex gap-2">
          <form action={aceitarAction}>
            <input type="hidden" name="transferenciaId" value={s.id} />
            <BotaoAceitar />
          </form>
          <form action={recusarAction}>
            <input type="hidden" name="transferenciaId" value={s.id} />
            <BotaoRecusar />
          </form>
        </div>
      </div>
      {erro ? (
        <p role="alert" className="text-sm text-red-400">
          {erro}
        </p>
      ) : null}
    </div>
  );
}

export function SolicitacoesRecebidas({
  solicitacoes,
}: {
  solicitacoes: SolicitacaoItem[];
}) {
  if (solicitacoes.length === 0) return null;
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-brand-3">
          Transferencias recebidas ({solicitacoes.length})
        </h2>
        {solicitacoes.map((s) => (
          <Linha key={s.id} s={s} />
        ))}
      </CardContent>
    </Card>
  );
}
