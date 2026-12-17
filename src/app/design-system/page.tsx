"use client";

import { useState } from "react";

import { ThemeProvider } from "@/components/ThemeProvider";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Header,
  StatCard,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { contrastRatio, hexToRgb, WCAG_AA_NORMAL } from "@/lib/theme/contrast";
import { DEFAULT_THEME } from "@/lib/theme/palette";

function ratioLabel(bgHex: string): string {
  const bg = hexToRgb(bgHex);
  if (!bg) return "-";
  const white = { r: 245, g: 245, b: 245 };
  const black = { r: 10, g: 10, b: 10 };
  const best = Math.max(contrastRatio(white, bg), contrastRatio(black, bg));
  return `${best.toFixed(1)}:1 ${best >= WCAG_AA_NORMAL ? "OK" : "baixo"}`;
}

export default function DesignSystemPage() {
  const [cor1, setCor1] = useState(DEFAULT_THEME.cor1);
  const [cor2, setCor2] = useState(DEFAULT_THEME.cor2);
  const [cor3, setCor3] = useState(DEFAULT_THEME.cor3);

  return (
    <ThemeProvider
      colors={{ cor1, cor2, cor3 }}
      className="min-h-screen bg-brand-1 text-brand-2"
    >
      <Header
        title="Design System"
        subtitle="Componentes usando somente tokens de cor (cor 1, 2 e 3)"
        actions={<Button variant="primary">Acao</Button>}
      />

      <div className="mx-auto max-w-5xl p-6 flex flex-col gap-8">
        <Card>
          <CardHeader>
            <CardTitle>Trocar as 3 cores (prova o CA2)</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-6">
            {[
              { label: "Cor 1 (fundo)", value: cor1, set: setCor1 },
              { label: "Cor 2 (conteudo)", value: cor2, set: setCor2 },
              { label: "Cor 3 (destaque)", value: cor3, set: setCor3 },
            ].map((c) => (
              <label key={c.label} className="flex flex-col gap-1 text-sm">
                <span className="text-muted">{c.label}</span>
                <input
                  type="color"
                  value={c.value}
                  onChange={(e) => c.set(e.target.value)}
                  className="h-10 w-16 cursor-pointer rounded border border-app bg-transparent"
                />
                <span className="text-xs text-muted">
                  contraste texto: {ratioLabel(c.value)}
                </span>
              </label>
            ))}
          </CardContent>
        </Card>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase text-muted">Botoes</h2>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary">Primario</Button>
            <Button variant="secondary">Secundario</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="primary" disabled>
              Desabilitado
            </Button>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase text-muted">Selos</h2>
          <div className="flex flex-wrap gap-3">
            <Badge variant="neutral">editada</Badge>
            <Badge variant="highlight">abandono confirmado</Badge>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase text-muted">
            Indicadores
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <StatCard label="Jogos" value={27} />
            <StatCard label="Aproveitamento" value="63%" hint="ultimos 5: VVEDV" />
            <StatCard label="Gols pro" value={54} />
            <StatCard label="Clean sheets" value={9} />
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase text-muted">Tabela</h2>
          <Card>
            <Table>
              <THead>
                <TR>
                  <TH>Jogador</TH>
                  <TH>Jogos</TH>
                  <TH>Gols</TH>
                  <TH>Nota</TH>
                </TR>
              </THead>
              <TBody>
                <TR>
                  <TD>zPhenomenon9</TD>
                  <TD>27</TD>
                  <TD>18</TD>
                  <TD>7.9</TD>
                </TR>
                <TR>
                  <TD>Craque10</TD>
                  <TD>25</TD>
                  <TD>12</TD>
                  <TD>7.6</TD>
                </TR>
              </TBody>
            </Table>
          </Card>
        </section>
      </div>
    </ThemeProvider>
  );
}
