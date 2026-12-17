import { notFound } from "next/navigation";

import { carregarDashboardDoClube, parseJogosParam } from "@/lib/club-stats";
import { resolverClubePublico } from "@/lib/public-club";
import { FiltroJogos } from "./_sections/FiltroJogos";
import { HeroKpis } from "./_sections/HeroKpis";
import { SecaoAnalises } from "./_sections/SecaoAnalises";
import { SecaoEvolucao } from "./_sections/SecaoEvolucao";
import { SecaoHistorico } from "./_sections/SecaoHistorico";
import { SecaoJogadores } from "./_sections/SecaoJogadores";
import { SecaoVisaoGeral } from "./_sections/SecaoVisaoGeral";

export const dynamic = "force-dynamic";

export default async function ClubePublicoPage({
  params,
  searchParams,
}: {
  params: { clubId: string };
  searchParams: { jogos?: string };
}) {
  const resolucao = await resolverClubePublico(params.clubId);
  if (resolucao.tipo !== "ok") notFound();
  const { clube } = resolucao;

  const ultimosN = parseJogosParam(searchParams.jogos);

  // Chamada unica do dashboard, compartilhada entre o HERO e a Visao Geral,
  // garantindo numeros identicos sob o mesmo filtro.
  const dashboard = await carregarDashboardDoClube(
    clube.equipeId,
    clube.clubId,
    ultimosN,
  );

  const comum = { equipeId: clube.equipeId, clubId: clube.clubId };

  return (
    <div className="flex flex-col gap-10">
      <FiltroJogos />

      <HeroKpis clube={clube} dashboard={dashboard} />

      <SecaoVisaoGeral dashboard={dashboard} />
      <hr className="border-app" />
      <SecaoEvolucao
        {...comum}
        ultimosN={ultimosN}
        cor3={clube.cores.cor3}
        cor2={clube.cores.cor2}
      />
      <hr className="border-app" />
      <SecaoJogadores {...comum} ultimosN={ultimosN} />
      <hr className="border-app" />
      <SecaoAnalises {...comum} ultimosN={ultimosN} />
      <hr className="border-app" />
      <SecaoHistorico {...comum} ultimosN={ultimosN} />
    </div>
  );
}
