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
  type FaixaDesempenho,
} from "@/lib/analytics";
import { TabelaOrdenavel, type LinhaTabela } from "../analises/TabelaOrdenavel";

function BarraAproveitamento({ pct }: { pct: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 rounded surface-2">
        <div className="h-2 rounded bg-brand-3" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-brand-2">{pct}%</span>
    </div>
  );
}

function FaixasTabela({ faixas }: { faixas: FaixaDesempenho[] }) {
  return (
    <Table>
      <THead>
        <TR>
          <TH>Faixa</TH>
          <TH>Jogos</TH>
          <TH>Aproveitamento</TH>
        </TR>
      </THead>
      <TBody>
        {faixas.map((f) => (
          <TR key={f.rotulo}>
            <TD>{f.rotulo}</TD>
            <TD>{f.jogos}</TD>
            <TD>
              {f.jogos > 0 ? (
                <BarraAproveitamento pct={f.aproveitamento} />
              ) : (
                "--"
              )}
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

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
      m: "Conversao de chutes",
      clube: `${e.conversaoChutesClube}%`,
      adv: `${e.conversaoChutesAdv}%`,
    },
    {
      m: "Precisao de passe",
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
          <TH>Metrica</TH>
          <TH>Clube</TH>
          <TH>Media adversarios</TH>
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
        <h2 className="text-lg font-semibold text-brand-3">Analises</h2>
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            Ainda nao ha partidas contabilizadas para gerar analises.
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

  // HU033 - por numero de jogadores
  const linhasNum: LinhaTabela[] = a.porNumeroJogadores.map((n) => ({
    _id: `q${n.qtd}`,
    _aviso: n.amostraPequena,
    qtd: n.qtd,
    jogos: n.jogos,
    ved: `${n.v}/${n.e}/${n.d}`,
    aproveitamento: n.aproveitamento,
  }));

  // HU034 - impacto
  const linhasImpacto: LinhaTabela[] = a.impacto.map((im) => ({
    _id: im.personaId,
    jogador: im.playername,
    com: `${im.aprovCom}% (${im.saldoJogoCom > 0 ? "+" : ""}${im.saldoJogoCom})`,
    sem: `${im.aprovSem}% (${im.saldoJogoSem > 0 ? "+" : ""}${im.saldoJogoSem})`,
    difAprov: im.difAprov,
  }));

  // HU035 - duplas
  const linhasDuplas: LinhaTabela[] = a.duplas.map((d, i) => ({
    _id: `d${i}`,
    dupla: d.nomes,
    jogos: d.jogos,
    aproveitamento: d.aproveitamento,
    saldo: d.saldo,
  }));

  return (
    <section className="flex flex-col gap-6">
      <h2 className="text-lg font-semibold text-brand-3">Analises</h2>

      {/* HU031 */}
      <Card>
        <CardHeader>
          <CardTitle>Confronto por adversario</CardTitle>
        </CardHeader>
        <CardContent>
          <TabelaOrdenavel
            ordenarPorInicial="jogos"
            legendaAviso="Menos de 3 jogos: amostra pequena."
            colunas={[
              { chave: "nome", rotulo: "Adversario" },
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

      {/* HU032 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Desempenho por horario (Brasilia)</CardTitle>
          </CardHeader>
          <CardContent>
            <FaixasTabela faixas={a.porHorario} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Desempenho por dia da semana</CardTitle>
          </CardHeader>
          <CardContent>
            <FaixasTabela faixas={a.porDia} />
          </CardContent>
        </Card>
      </div>

      {/* HU033 */}
      <Card>
        <CardHeader>
          <CardTitle>Desempenho por numero de jogadores humanos</CardTitle>
        </CardHeader>
        <CardContent>
          {linhasNum.length === 0 ? (
            <p className="text-sm text-muted">Sem dados de jogadores.</p>
          ) : (
            <TabelaOrdenavel
              ordenarPorInicial="qtd"
              descInicial={false}
              legendaAviso="Menos de 3 jogos: amostra pequena."
              colunas={[
                { chave: "qtd", rotulo: "Jogadores", numerica: true },
                { chave: "jogos", rotulo: "Jogos", numerica: true },
                { chave: "ved", rotulo: "V/E/D" },
                {
                  chave: "aproveitamento",
                  rotulo: "Aproveit. %",
                  numerica: true,
                  formato: "porcentagem",
                },
              ]}
              linhas={linhasNum}
            />
          )}
        </CardContent>
      </Card>

      {/* HU034 */}
      <Card>
        <CardHeader>
          <CardTitle>Impacto do jogador (com x sem)</CardTitle>
        </CardHeader>
        <CardContent>
          {linhasImpacto.length === 0 ? (
            <p className="text-sm text-muted">
              Nenhum jogador com no minimo 5 jogos com e 5 sem ainda.
            </p>
          ) : (
            <TabelaOrdenavel
              ordenarPorInicial="difAprov"
              colunas={[
                { chave: "jogador", rotulo: "Jogador" },
                { chave: "com", rotulo: "Com (aprov / saldo)" },
                { chave: "sem", rotulo: "Sem (aprov / saldo)" },
                {
                  chave: "difAprov",
                  rotulo: "Dif. aproveit. (pts)",
                  numerica: true,
                  formato: "sinal",
                },
              ]}
              linhas={linhasImpacto}
            />
          )}
        </CardContent>
      </Card>

      {/* HU035 */}
      <Card>
        <CardHeader>
          <CardTitle>Duplas (min. 5 jogos juntas)</CardTitle>
        </CardHeader>
        <CardContent>
          {linhasDuplas.length === 0 ? (
            <p className="text-sm text-muted">
              Nenhuma dupla com no minimo 5 jogos juntos ainda.
            </p>
          ) : (
            <TabelaOrdenavel
              ordenarPorInicial="jogos"
              colunas={[
                { chave: "dupla", rotulo: "Dupla" },
                { chave: "jogos", rotulo: "Jogos", numerica: true },
                {
                  chave: "aproveitamento",
                  rotulo: "Aproveit. %",
                  numerica: true,
                  formato: "porcentagem",
                },
                {
                  chave: "saldo",
                  rotulo: "Saldo",
                  numerica: true,
                  formato: "sinal",
                },
              ]}
              linhas={linhasDuplas}
            />
          )}
        </CardContent>
      </Card>

      {/* HU036 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Distribuicao de gols por posicao</CardTitle>
          </CardHeader>
          <CardContent>
            <Distribuicao itens={a.distribuicaoGols} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Distribuicao de assistencias por posicao</CardTitle>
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
            <CardTitle>Eficiencia - total</CardTitle>
          </CardHeader>
          <CardContent>
            <EficienciaTabela e={a.eficienciaTotal} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              Eficiencia - ultimas {a.janelaEficienciaRecente} partidas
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
            <StatCard label="Com vitoria" value={a.abandonos.comVitoria} />
            <StatCard label="Com empate" value={a.abandonos.comEmpate} />
            <StatCard label="Com derrota" value={a.abandonos.comDerrota} />
          </div>
          <p className="text-xs text-muted">
            Partidas removidas nao entram. Abandono pendente nao conta ate ser
            tratado.
          </p>
        </CardContent>
      </Card>
    </section>
  );
}
