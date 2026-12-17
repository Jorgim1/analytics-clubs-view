"use client";

import { useFormState, useFormStatus } from "react-dom";

import { Badge, Button } from "@/components/ui";
import {
  definirClubId,
  editarNome,
  type ClubIdState,
  type EditNomeState,
} from "./actions";

type Props = {
  id: string;
  nomeCadastro: string;
  nomeOficial: string | null;
  clubId: number | null;
  status: string;
  totalPartidas: number;
};

function SubmitButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? pendingLabel : label}
    </Button>
  );
}

export function EditarEquipeForm({
  id,
  nomeCadastro,
  nomeOficial,
  clubId,
  status,
  totalPartidas,
}: Props) {
  const [nomeState, nomeAction] = useFormState<EditNomeState, FormData>(
    editarNome,
    {},
  );
  const [clubState, clubAction] = useFormState<ClubIdState, FormData>(
    definirClubId,
    {},
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-3">
        <span className="text-sm text-muted">Status:</span>
        {status === "identificada" ? (
          <Badge variant="highlight">identificada</Badge>
        ) : (
          <Badge variant="neutral">aguardando identificacao</Badge>
        )}
        {nomeOficial ? (
          <span className="text-sm text-muted">Nome oficial: {nomeOficial}</span>
        ) : null}
      </div>

      {/* Bloco 1: nome (CA1) */}
      <form action={nomeAction} className="flex flex-col gap-3">
        <input type="hidden" name="id" value={id} />
        <label className="flex flex-col gap-1 text-sm text-muted">
          Nome de cadastro
          <input
            type="text"
            name="nome"
            required
            defaultValue={nomeCadastro}
            className="rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
          />
        </label>
        {nomeState.erro ? (
          <p role="alert" className="text-sm text-brand-3">
            {nomeState.erro}
          </p>
        ) : null}
        {nomeState.ok ? (
          <p className="text-sm text-muted">Nome salvo.</p>
        ) : null}
        <SubmitButton label="Salvar nome" pendingLabel="Salvando..." />
      </form>

      {/* Bloco 2: clubId (CA2/CA3/CA5) */}
      <form action={clubAction} className="flex flex-col gap-3 border-t border-app pt-6">
        <input type="hidden" name="id" value={id} />
        {/* Confirmacao de troca com partidas (CA3) */}
        {clubState.precisaConfirmar ? (
          <input type="hidden" name="confirmar" value="1" />
        ) : null}
        <label className="flex flex-col gap-1 text-sm text-muted">
          clubId (numerico)
          <input
            type="text"
            name="clubId"
            inputMode="numeric"
            pattern="[0-9]*"
            required
            defaultValue={clubId ?? ""}
            className="rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
          />
        </label>
        <p className="text-xs text-muted">
          {totalPartidas > 0
            ? `Esta equipe tem ${totalPartidas} registro(s) de partida.`
            : "Esta equipe ainda nao tem partidas."}
        </p>
        {clubState.alerta ? (
          <p className="rounded-md surface-2 p-3 text-sm text-brand-2">
            {clubState.alerta}
          </p>
        ) : null}
        {clubState.erro ? (
          <p role="alert" className="text-sm text-brand-3">
            {clubState.erro}
          </p>
        ) : null}
        {clubState.ok ? (
          <p className="text-sm text-muted">clubId salvo. Equipe identificada.</p>
        ) : null}
        <SubmitButton
          label={clubState.precisaConfirmar ? "Confirmar troca" : "Salvar clubId"}
          pendingLabel="Salvando..."
        />
      </form>
    </div>
  );
}
