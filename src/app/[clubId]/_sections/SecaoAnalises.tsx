import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatCard,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui";
import {
  carregarAnalises,
  type DistribuicaoItem,
  type Eficiencia,
} from "@/lib/analytics";
import { TabelaOrdenavel, type LinhaTabela } from "../analises/TabelaOrdenavel";

function Distribuicao({ itens }: { itens: DistribuicaoItem[] }) {
  return (
    <div className="flex flex-col gap-2">
      {itens.map((it) => (
        <div key={it.categoria} className="flex items-center gap-3 text-sm">
          <span className="w-40 text-muted">{it.categoria}</span>
          <div className="h-3 flex-1 rounded surface-2">
            <div
              className="h-3 rounded bg-brand-3"
              style={{ width: `${it.pctValor}%` }}
            />
          </div>
          <span className="w-24 text-right text-brand-2">
            {it.valor} ({it.pctValor}%)
          </span>
        </div>
      ))}
    </div>
  );
}

function EficienciaTabela({ e }: { e: Eficiencia }) {
  const linhas = [
    {
      m: "Conversão de chutes",
      clube: `${e.conversaoChutesClube}%`,
      adv: `${e.conversaoChutesAdv}%`,
    },
    {
      m: "Precisão de passe",
      clube: `${e.precisaoPasseClube}%`,
      adv: `${e.precisaoPasseAdv}%`,
    },
    {
      m: "Desarmes certos",
      clube: String(e.desarmesClube),
      adv: String(e.desarmesAdv),
    },
  ];
  return (
    <Table>
      <THead>
        <TR>
          <TH>Métrica</TH>
          <TH>Clube</TH>
          <TH>Média adversários</TH>
        </TR>
      </THead>
      <TBody>
        {linhas.map((l) => (
          <TR key={l.m}>
            <TD>{l.m}</TD>
            <TD className="font-semibold text-brand-3">{l.clube}</TD>
            <TD className="text-muted">{l.adv}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

export async function SecaoAnalises({
  equipeId,
  clubId,
  ultimosN,
}: {
  equipeId: string;
  clubId: number;
  ultimosN?: number | null;
}) {
  const a = await carregarAnalises(equipeId, clubId, ultimosN);

  if (!a.temPartidas) {
    return (
      <section className="flex flex-col gap-6">
        <h2 className="text-lg font-semibold text-brand-3">Análises</h2>
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            Ainda não há partidas contabilizadas para gerar análises.
          </CardContent>
        </Card>
      </section>
    );
  }

  // HU031 - confronto por adversario
  const linhasConfronto: LinhaTabela[] = a.confrontos.map((c, i) => ({
    _id: `${c.clubId ?? c.nome}-${i}`,
    _aviso: c.amostraPequena,
    nome: c.nome,
    jogos: c.jogos,
    ved: `${c.v}/${c.e}/${c.d}`,
    gols: `${c.golsPro}-${c.golsContra}`,
    aproveitamento: c.aproveitamento,
  }));

  return (
    <section className="flex flex-col gap-6">
      <h2 className="text-lg font-semibold text-brand-3">Análises</h2>

      {/* HU031 */}
      <Card>
        <CardHeader>
          <CardTitle>Confronto por adversário</CardTitle>
        </CardHeader>
        <CardContent>
          <TabelaOrdenavel
            ordenarPorInicial="jogos"
            legendaAviso="Menos de 3 jogos: amostra pequena."
            colunas={[
              { chave: "nome", rotulo: "Adversário" },
              { chave: "jogos", rotulo: "Jogos", numerica: true },
              { chave: "ved", rotulo: "V/E/D" },
              { chave: "gols", rotulo: "Gols" },
              {
                chave: "aproveitamento",
                rotulo: "Aproveit. %",
                numerica: true,
                formato: "porcentagem",
              },
            ]}
            linhas={linhasConfronto}
          />
        </CardContent>
      </Card>

      {/* HU036 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Distribuição de gols por posição</CardTitle>
          </CardHeader>
          <CardContent>
            <Distribuicao itens={a.distribuicaoGols} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Distribuição de assistências por posição</CardTitle>
          </CardHeader>
          <CardContent>
            <Distribuicao itens={a.distribuicaoAssist} />
          </CardContent>
        </Card>
      </div>

      {/* HU037 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Eficiência - total</CardTitle>
          </CardHeader>
          <CardContent>
            <EficienciaTabela e={a.eficienciaTotal} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              Eficiência - últimas {a.janelaEficienciaRecente} partidas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <EficienciaTabela e={a.eficienciaUltimas10} />
          </CardContent>
        </Card>
      </div>

      {/* HU038 */}
      <Card>
        <CardHeader>
          <CardTitle>Abandonos</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Abandonos confirmados"
              value={a.abandonos.total}
              hint={`${a.abandonos.pctSobreJogos}% dos ${a.jogos} jogos`}
            />
            <StatCard label="Com vitória" value={a.abandonos.comVitoria} />
            <StatCard label="Com empate" value={a.abandonos.comEmpate} />
            <StatCard label="Com derrota" value={a.abandonos.comDerrota} />
          </div>
          <p className="text-xs text-muted">
            Partidas removidas não entram. Abandono pendente não conta até ser
            tratado.
          </p>
        </CardContent>
      </Card>
    </section>
  );
}
