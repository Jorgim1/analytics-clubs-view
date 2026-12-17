"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import type { JogadorAgregado } from "@/lib/player-stats";

const rotuloPos: Record<string, string> = {
  goalkeeper: "Goleiro",
  defender: "Defesa",
  midfielder: "Meio",
  forward: "Ataque",
};

function traduzPos(pos: string | null): string {
  if (!pos) return "--";
  return rotuloPos[pos.toLowerCase()] ?? pos;
}

type ColunaChave =
  | "playername"
  | "posicaoMaisJogada"
  | "jogos"
  | "gols"
  | "assistencias"
  | "gaPorJogo"
  | "notaMedia"
  | "craque"
  | "conversaoChutes"
  | "precisaoPasse"
  | "desarmesCertos"
  | "aproveitamento"
  | "defesas"
  | "golsSofridos"
  | "cleanSheets"
  | "defesasPorJogo";

type Coluna = {
  chave: ColunaChave;
  rotulo: string;
  numerica: boolean;
};

// Colunas da tabela de jogadores de linha (sem stats de goleiro).
const COLUNAS_LINHA: Coluna[] = [
  { chave: "playername", rotulo: "Jogador", numerica: false },
  { chave: "posicaoMaisJogada", rotulo: "Posição", numerica: false },
  { chave: "jogos", rotulo: "Jogos", numerica: true },
  { chave: "gols", rotulo: "Gols", numerica: true },
  { chave: "assistencias", rotulo: "Assist.", numerica: true },
  { chave: "gaPorJogo", rotulo: "G+A/jogo", numerica: true },
  { chave: "notaMedia", rotulo: "Nota média", numerica: true },
  { chave: "craque", rotulo: "Craque", numerica: true },
  { chave: "conversaoChutes", rotulo: "Conv. chutes %", numerica: true },
  { chave: "precisaoPasse", rotulo: "Passe %", numerica: true },
  { chave: "desarmesCertos", rotulo: "Desarmes", numerica: true },
  { chave: "aproveitamento", rotulo: "Aproveit. %", numerica: true },
];

// Colunas da tabela de goleiros (sem stats ofensivas que nao se aplicam).
const COLUNAS_GOLEIRO: Coluna[] = [
  { chave: "playername", rotulo: "Goleiro", numerica: false },
  { chave: "jogos", rotulo: "Jogos", numerica: true },
  { chave: "notaMedia", rotulo: "Nota média", numerica: true },
  { chave: "craque", rotulo: "Craque", numerica: true },
  { chave: "defesas", rotulo: "Defesas", numerica: true },
  { chave: "defesasPorJogo", rotulo: "Defesas/jogo", numerica: true },
  { chave: "golsSofridos", rotulo: "Gols sofr.", numerica: true },
  { chave: "cleanSheets", rotulo: "Clean sheets", numerica: true },
  { chave: "precisaoPasse", rotulo: "Passe %", numerica: true },
  { chave: "aproveitamento", rotulo: "Aproveit. %", numerica: true },
];

type FiltroPos = "todas" | "defender" | "midfielder" | "forward";

function valorCelula(j: JogadorAgregado, chave: ColunaChave): string {
  switch (chave) {
    case "playername":
      return j.playername;
    case "posicaoMaisJogada":
      return traduzPos(j.posicaoMaisJogada);
    case "gaPorJogo":
      return j.gaPorJogo.toFixed(2);
    case "notaMedia":
      return j.notaMedia ? j.notaMedia.toFixed(1) : "--";
    case "defesasPorJogo":
      return j.defesasPorJogo.toFixed(2);
    case "conversaoChutes":
    case "precisaoPasse":
    case "aproveitamento":
      return `${j[chave]}%`;
    default:
      return String(j[chave]);
  }
}

export function JogadoresTable({
  jogadores,
  clubId,
  variante,
}: {
  jogadores: JogadorAgregado[];
  clubId: number;
  /** "linha" mostra jogadores de campo; "goleiro" mostra goleiros. */
  variante: "linha" | "goleiro";
}) {
  const ehGoleiro = variante === "goleiro";
  const colunas = ehGoleiro ? COLUNAS_GOLEIRO : COLUNAS_LINHA;

  const [ordenarPor, setOrdenarPor] = useState<ColunaChave>("jogos");
  const [desc, setDesc] = useState(true);
  const [filtro, setFiltro] = useState<FiltroPos>("todas");

  const linhas = useMemo(() => {
    // Na tabela de linha, o filtro ainda permite recortar por posicao de campo.
    const filtradas =
      ehGoleiro || filtro === "todas"
        ? jogadores
        : jogadores.filter(
            (j) => (j.posicaoMaisJogada ?? "").toLowerCase() === filtro,
          );
    const col = colunas.find((c) => c.chave === ordenarPor);
    const ordenadas = [...filtradas].sort((a, b) => {
      if (col && !col.numerica) {
        const va = String(a[ordenarPor] ?? "");
        const vb = String(b[ordenarPor] ?? "");
        return desc ? vb.localeCompare(va) : va.localeCompare(vb);
      }
      const va = Number(a[ordenarPor] ?? 0);
      const vb = Number(b[ordenarPor] ?? 0);
      return desc ? vb - va : va - vb;
    });
    return ordenadas;
  }, [jogadores, ordenarPor, desc, filtro, ehGoleiro, colunas]);

  function aoClicarColuna(chave: ColunaChave) {
    if (chave === ordenarPor) {
      setDesc((d) => !d);
    } else {
      setOrdenarPor(chave);
      setDesc(true);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {!ehGoleiro ? (
        <div className="flex items-center gap-2">
          <label htmlFor="filtro-pos" className="text-sm text-muted">
            Filtrar por posição:
          </label>
          <select
            id="filtro-pos"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value as FiltroPos)}
            className="rounded-md surface-2 border border-app px-2 py-1 text-sm text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
          >
            <option value="todas">Todas</option>
            <option value="defender">Defesa</option>
            <option value="midfielder">Meio</option>
            <option value="forward">Ataque</option>
          </select>
        </div>
      ) : null}

      <Table>
        <THead>
          <TR>
            {colunas.map((c) => (
              <TH key={c.chave}>
                <button
                  type="button"
                  onClick={() => aoClicarColuna(c.chave)}
                  className="flex items-center gap-1 font-medium hover:text-brand-3"
                >
                  {c.rotulo}
                  {ordenarPor === c.chave ? (
                    <span aria-hidden>{desc ? "v" : "^"}</span>
                  ) : null}
                </button>
              </TH>
            ))}
          </TR>
        </THead>
        <TBody>
          {linhas.length === 0 ? (
            <TR>
              <TD
                colSpan={colunas.length}
                className="py-6 text-center text-muted"
              >
                {ehGoleiro
                  ? "Nenhum goleiro para este clube."
                  : "Nenhum jogador para este filtro."}
              </TD>
            </TR>
          ) : (
            linhas.map((j) => (
              <TR key={j.personaId}>
                {colunas.map((c) =>
                  c.chave === "playername" ? (
                    <TD key={c.chave}>
                      <Link
                        href={`/${clubId}/jogadores/${j.personaId}`}
                        className="text-brand-3 hover:underline"
                      >
                        {j.playername}
                      </Link>
                    </TD>
                  ) : (
                    <TD key={c.chave}>{valorCelula(j, c.chave)}</TD>
                  ),
                )}
              </TR>
            ))
          )}
        </TBody>
      </Table>
    </div>
  );
}
