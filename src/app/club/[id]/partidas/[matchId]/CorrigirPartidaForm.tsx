"use client";

import { useFormState, useFormStatus } from "react-dom";

import { Button, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { corrigirPartida, type CorrigirState } from "./actions";

export type JogadorForm = {
  personaId: string;
  playername: string | null;
  pos: string | null;
  gols: number;
  assistencias: number;
};

type Props = {
  equipeId: string;
  matchId: string;
  gols: number;
  golsContra: number;
  jogadores: JogadorForm[];
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending}>
      {pending ? "Salvando..." : "Salvar correcao"}
    </Button>
  );
}

const inputClasses =
  "w-20 rounded-md surface-2 border border-app px-2 py-1 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3";

export function CorrigirPartidaForm({
  equipeId,
  matchId,
  gols,
  golsContra,
  jogadores,
}: Props) {
  const [state, action] = useFormState<CorrigirState, FormData>(
    corrigirPartida,
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-6">
      <input type="hidden" name="equipeId" value={equipeId} />
      <input type="hidden" name="matchId" value={matchId} />

      {/* Placar do clube (CA1) */}
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-semibold text-brand-2">Placar</legend>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-sm text-muted">
            Gols pro
            <input
              type="number"
              name="gols"
              min={0}
              step={1}
              required
              defaultValue={gols}
              className={inputClasses}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted">
            Gols contra
            <input
              type="number"
              name="golsContra"
              min={0}
              step={1}
              required
              defaultValue={golsContra}
              className={inputClasses}
            />
          </label>
        </div>
      </fieldset>

      {/* Jogadores do clube (CA2/CA3) */}
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-semibold text-brand-2">
          Jogadores do clube
        </legend>
        {jogadores.length === 0 ? (
          <p className="text-sm text-muted">
            Nenhum jogador humano registrado nesta partida.
          </p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Jogador</TH>
                <TH>Posicao</TH>
                <TH>Gols</TH>
                <TH>Assistencias</TH>
              </TR>
            </THead>
            <TBody>
              {jogadores.map((j) => (
                <TR key={j.personaId}>
                  <TD>
                    <input
                      type="hidden"
                      name="personaId"
                      value={j.personaId}
                    />
                    {j.playername ?? "Jogador"}
                  </TD>
                  <TD className="text-muted">{j.pos ?? "--"}</TD>
                  <TD>
                    <input
                      type="number"
                      name={`gols_${j.personaId}`}
                      min={0}
                      step={1}
                      required
                      defaultValue={j.gols}
                      aria-label={`Gols de ${j.playername ?? "jogador"}`}
                      className={inputClasses}
                    />
                  </TD>
                  <TD>
                    <input
                      type="number"
                      name={`assist_${j.personaId}`}
                      min={0}
                      step={1}
                      required
                      defaultValue={j.assistencias}
                      aria-label={`Assistencias de ${j.playername ?? "jogador"}`}
                      className={inputClasses}
                    />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <p className="text-xs text-muted">
          A soma de gols e assistencias dos jogadores nao e limitada pelo
          placar.
        </p>
      </fieldset>

      {state.erro ? (
        <p role="alert" className="text-sm text-red-400">
          {state.erro}
        </p>
      ) : null}
      {state.ok ? (
        <p className="text-sm text-brand-3">Correcao salva.</p>
      ) : null}

      <div>
        <SubmitButton />
      </div>
    </form>
  );
}
