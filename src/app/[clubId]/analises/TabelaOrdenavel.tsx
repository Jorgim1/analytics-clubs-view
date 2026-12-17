"use client";

import { useMemo, useState } from "react";

import { Table, TBody, TD, TH, THead, TR } from "@/components/ui";

/**
 * Formato de exibicao (serializavel, pois esta tabela e um Client Component e
 * nao pode receber funcoes do server):
 *  - "texto": exibe o valor como esta (padrao)
 *  - "porcentagem": acrescenta "%"
 *  - "sinal": prefixa "+" para positivos
 */
export type FormatoCelula = "texto" | "porcentagem" | "sinal";

export type ColunaDef = {
  chave: string;
  rotulo: string;
  numerica?: boolean;
  formato?: FormatoCelula;
};

export type LinhaTabela = Record<string, unknown> & {
  _id: string;
  _aviso?: boolean;
};

type Props = {
  colunas: ColunaDef[];
  linhas: LinhaTabela[];
  ordenarPorInicial?: string;
  descInicial?: boolean;
  legendaAviso?: string;
};

function formatarCelula(valor: unknown, formato?: FormatoCelula): string {
  const texto = String(valor ?? "");
  switch (formato) {
    case "porcentagem":
      return `${texto}%`;
    case "sinal":
      return Number(valor) > 0 ? `+${texto}` : texto;
    default:
      return texto;
  }
}

export function TabelaOrdenavel({
  colunas,
  linhas,
  ordenarPorInicial,
  descInicial = true,
  legendaAviso,
}: Props) {
  const [ordenarPor, setOrdenarPor] = useState<string>(
    ordenarPorInicial ?? colunas[0]?.chave ?? "",
  );
  const [desc, setDesc] = useState(descInicial);

  const ordenadas = useMemo(() => {
    const col = colunas.find((c) => c.chave === ordenarPor);
    const arr = [...linhas];
    arr.sort((a, b) => {
      const va = a[ordenarPor];
      const vb = b[ordenarPor];
      if (col?.numerica) {
        return desc ? Number(vb) - Number(va) : Number(va) - Number(vb);
      }
      return desc
        ? String(vb ?? "").localeCompare(String(va ?? ""))
        : String(va ?? "").localeCompare(String(vb ?? ""));
    });
    return arr;
  }, [colunas, linhas, ordenarPor, desc]);

  function aoClicar(chave: string) {
    if (chave === ordenarPor) setDesc((d) => !d);
    else {
      setOrdenarPor(chave);
      setDesc(true);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Table>
        <THead>
          <TR>
            {colunas.map((c) => (
              <TH key={c.chave}>
                <button
                  type="button"
                  onClick={() => aoClicar(c.chave)}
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
          {ordenadas.map((linha) => (
            <TR key={linha._id}>
              {colunas.map((c) => (
                <TD key={c.chave}>
                  {formatarCelula(linha[c.chave], c.formato)}
                  {c.chave === colunas[0].chave && linha._aviso ? (
                    <span title="Amostra pequena" className="ml-1 text-amber-300">
                      *
                    </span>
                  ) : null}
                </TD>
              ))}
            </TR>
          ))}
        </TBody>
      </Table>
      {legendaAviso ? (
        <p className="text-xs text-muted">* {legendaAviso}</p>
      ) : null}
    </div>
  );
}
