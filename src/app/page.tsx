import Link from "next/link";

import { ThemeProvider } from "@/components/ThemeProvider";
import { Button } from "@/components/ui";
import { publicEnv } from "@/lib/env";

// Numero do admin (so digitos) e link do WhatsApp com mensagem pre-preenchida.
const WHATSAPP = publicEnv.whatsappAdmin;
const WHATSAPP_DISPLAY = "(31) 99535-8993";
const WHATSAPP_MSG =
  "Ola! Quero cadastrar meu clube no Analytics Clubs. Nome do clube na EA: ___ / E-mail do dono: ___";
const whatsappHref = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(
  WHATSAPP_MSG,
)}`;

/* ---------------------------------------------------------------- dados */

const heroStats = [
  { valor: "100%", rotulo: "das partidas salvas" },
  { valor: "10+", rotulo: "metricas por jogador" },
  { valor: "24/7", rotulo: "coleta automatica" },
  { valor: "0", rotulo: "planilha manual" },
];

const funcionalidades = [
  {
    icone: "📊",
    titulo: "Dashboard do clube",
    descricao:
      "Numeros gerais, aproveitamento, sequencias, forma e destaques num so lugar.",
    previa: ["32 jogos", "68% aprov.", "+41 saldo"],
  },
  {
    icone: "🗂️",
    titulo: "Historico completo",
    descricao:
      "Todas as partidas salvas, com placar, resultado e correcoes - alem das 10 da EA.",
    previa: ["3 x 1", "2 x 2", "4 x 0"],
  },
  {
    icone: "⭐",
    titulo: "Stats dos jogadores",
    descricao:
      "Gols, assistencias, notas, craque e fundamentos por jogador, com filtros.",
    previa: ["52 gols", "nota 8.4", "13x craque"],
  },
  {
    icone: "🔎",
    titulo: "Scouting de adversarios",
    descricao:
      "Puxe os dados recentes de um rival e veja pontos fortes e fracos antes do jogo.",
    previa: ["win rate", "ofensividade", "divididas"],
  },
  {
    icone: "🎨",
    titulo: "Identidade do clube",
    descricao:
      "Suba o escudo, troque as cores e deixe a plataforma inteira com a cara do seu time.",
    previa: ["escudo", "cores", "tema"],
  },
  {
    icone: "📈",
    titulo: "Analises e evolucao",
    descricao:
      "Evolucao ao longo do tempo, confrontos, duplas e eficiencia (em breve).",
    previa: ["tendencias", "confrontos", "duplas"],
  },
];

const rankingPreview = [
  { pos: "#1", nota: "7.62", nome: "NXS_MONTES", info: "DEF · 14J", mvp: false },
  { pos: "#2", nota: "7.58", nome: "DIEGOCARIOCA90", info: "MEI · 15J", mvp: true },
  { pos: "#3", nota: "7.46", nome: "NXS_HANS", info: "MEI · 20J", mvp: false },
  { pos: "#4", nota: "7.39", nome: "NXS_ALMADA", info: "MEI · 15J", mvp: false },
];

const scoutMetrics = [
  { rotulo: "WIN RATE", valor: 60 },
  { rotulo: "% PASSES", valor: 80 },
  { rotulo: "OFENSIVIDADE", valor: 69 },
  { rotulo: "% DIVIDIDAS", valor: 21 },
];

// Recursos do plano unico (os mesmos em qualquer periodicidade).
const planoRecursos = [
  "Pagina publica do clube",
  "Historico completo e editavel",
  "Dashboard e estatisticas avancadas",
  "Stats e notas por jogador",
  "Scouting de adversarios",
  "Identidade visual do clube",
  "Elenco ilimitado",
];

// Preco base mensal e descontos por periodicidade.
const PRECO_MENSAL = 30;

const brl = (v: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Cobranca = {
  periodo: string;
  meses: number;
  desconto: number; // 0..1
  destaque?: boolean;
  selo?: string;
};

const cobrancas: Cobranca[] = [
  { periodo: "Mensal", meses: 1, desconto: 0 },
  { periodo: "Trimestral", meses: 3, desconto: 0.15, selo: "-15%" },
  {
    periodo: "Anual",
    meses: 12,
    desconto: 0.25,
    selo: "-25%",
    destaque: true,
  },
];

const faq = [
  {
    q: "De onde vem os dados?",
    r: "Direto da EA. O coletor sincroniza as partidas do Modo Clubs do seu time automaticamente, sem planilha manual.",
  },
  {
    q: "A EA nao mostra so as 10 ultimas partidas?",
    r: "Sim, por isso o Analytics Clubs guarda o historico completo. Nada se perde depois da 11a partida.",
  },
  {
    q: "Posso corrigir uma partida bugada?",
    r: "Pode. O historico e editavel: ajuste placar, remova um W.O. e mantenha os indicadores confiaveis.",
  },
  {
    q: "Como coloco meu clube na plataforma?",
    r: "Fale com o admin no WhatsApp com o nome do clube na EA e o e-mail do dono. O cadastro e feito na hora.",
  },
];

/* ----------------------------------------------------------- componentes */

function SectionTitle({
  eyebrow,
  titulo,
  subtitulo,
}: {
  eyebrow: string;
  titulo: React.ReactNode;
  subtitulo?: string;
}) {
  return (
    <div className="mx-auto mb-10 max-w-2xl text-center">
      <span className="chip mb-4">{eyebrow}</span>
      <h2 className="text-3xl font-bold text-brand-2 sm:text-4xl">{titulo}</h2>
      {subtitulo ? (
        <p className="mt-3 text-brand-2/70">{subtitulo}</p>
      ) : null}
    </div>
  );
}

function FeatureCard({
  icone,
  titulo,
  descricao,
  previa,
}: (typeof funcionalidades)[number]) {
  return (
    <div className="group surface border border-app rounded-xl p-5 transition hover:ring-brand hover:-translate-y-1">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg surface-2 text-xl">
        {icone}
      </div>
      <h3 className="text-base font-semibold text-brand-2">{titulo}</h3>
      <p className="mt-1.5 text-sm text-muted">{descricao}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {previa.map((p) => (
          <span
            key={p}
            className="rounded-full surface-2 border border-app px-2 py-0.5 text-xs text-brand-3"
          >
            {p}
          </span>
        ))}
      </div>
    </div>
  );
}

function ScoutMock() {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <div className="surface border border-app rounded-2xl p-5 ring-brand">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="live-dot" />
            <span className="text-xs font-semibold uppercase tracking-wide text-brand-3">
              Scout ao vivo
            </span>
          </div>
          <span className="text-xs text-muted">vs. rival</span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {scoutMetrics.map((m) => (
            <div key={m.rotulo} className="surface-2 rounded-lg p-3">
              <div className="flex items-end justify-between">
                <span className="text-[10px] font-medium uppercase tracking-wide text-muted">
                  {m.rotulo}
                </span>
                <span className="text-sm font-bold text-brand-2">
                  {m.valor}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-brand-2/10">
                <div
                  className="h-full rounded-full bg-brand-3"
                  style={{ width: `${m.valor}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 space-y-2">
          {rankingPreview.map((j) => (
            <div
              key={j.nome}
              className="flex items-center gap-3 rounded-lg surface-2 px-3 py-2"
            >
              <span className="text-xs font-bold text-brand-3">{j.pos}</span>
              <span className="w-10 text-sm font-bold text-brand-2">
                {j.nota}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-brand-2">
                    {j.nome}
                  </span>
                  {j.mvp ? (
                    <span className="rounded bg-brand-3 px-1.5 text-[10px] font-bold text-on-3">
                      MVP
                    </span>
                  ) : null}
                </div>
                <span className="text-[11px] text-muted">{j.info}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CobrancaCard({ periodo, meses, desconto, destaque, selo }: Cobranca) {
  const cheio = PRECO_MENSAL * meses; // valor sem desconto no periodo
  const total = cheio * (1 - desconto); // valor cobrado no periodo
  const porMes = total / meses; // equivalente mensal
  const temDesconto = desconto > 0;

  return (
    <div
      className={
        "relative flex flex-col rounded-2xl border p-6 transition " +
        (destaque
          ? "surface-2 border-app ring-brand lg:-translate-y-2"
          : "surface border-app hover:-translate-y-1")
      }
    >
      {selo ? (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-3 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-on-3">
          {destaque ? "Melhor valor · " : ""}
          {selo}
        </span>
      ) : null}

      <h3 className="text-lg font-bold text-brand-2">{periodo}</h3>
      <p className="mt-1 text-sm text-muted">
        {meses === 1
          ? "Cobrado todo mes"
          : `Cobrado a cada ${meses} meses`}
      </p>

      <div className="mt-5 flex items-end gap-1">
        <span className="text-sm text-muted">R$</span>
        <span className="text-4xl font-bold text-brand-3">{brl(porMes)}</span>
        <span className="mb-1 text-sm text-muted">/mes</span>
      </div>

      <div className="mt-1 min-h-[1.25rem] text-sm">
        {temDesconto ? (
          <span className="text-muted">
            <span className="line-through">R$ {brl(cheio)}</span>{" "}
            <span className="font-semibold text-brand-2">
              R$ {brl(total)}
            </span>{" "}
            no total
          </span>
        ) : (
          <span className="text-muted">R$ {brl(total)} no total</span>
        )}
      </div>

      <ul className="mt-5 flex-1 space-y-2.5">
        {planoRecursos.map((r) => (
          <li key={r} className="flex items-start gap-2 text-sm text-brand-2/85">
            <span className="mt-0.5 text-brand-3">✓</span>
            <span>{r}</span>
          </li>
        ))}
      </ul>

      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-6"
      >
        <Button
          variant={destaque ? "primary" : "secondary"}
          className="w-full"
        >
          Assinar {periodo.toLowerCase()}
        </Button>
      </a>
    </div>
  );
}

/* ------------------------------------------------------------------ page */

export default function HomePage() {
  return (
    <ThemeProvider className="min-h-screen bg-brand-1 text-brand-2">
      {/* Navbar */}
      <header className="sticky top-0 z-30 border-b border-app surface/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-3 text-sm font-black text-on-3">
              AC
            </span>
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-bold text-brand-2">
                Analytics Clubs
              </span>
              <span className="text-[11px] text-muted">Modo Clubs · EA FC 27</span>
            </div>
          </div>
          <nav className="hidden items-center gap-6 text-sm text-brand-2/70 md:flex">
            <a href="#funcionalidades" className="hover:text-brand-3">
              Funcionalidades
            </a>
            <a href="#planos" className="hover:text-brand-3">
              Planos
            </a>
            <a href="#faq" className="hover:text-brand-3">
              FAQ
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/club/login">
              <Button variant="ghost">Painel do clube</Button>
            </Link>
            <Link href="/admin/login">
              <Button variant="primary">Admin</Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex flex-col">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-grid" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[520px] glow-brand" />

          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-6 py-20 lg:grid-cols-2 lg:py-28">
            <div className="animate-fade-up">
              <span className="chip mb-5">
                <span className="live-dot" />
                Sincroniza direto da EA
              </span>
              <h1 className="text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">
                O historico completo do seu{" "}
                <span className="text-gradient">Pro Clubs</span>
              </h1>
              <p className="mt-5 max-w-prose text-lg text-brand-2/75">
                A EA mostra so as 10 ultimas partidas. O Analytics Clubs guarda
                tudo e transforma os dados do seu time em dashboard, stats de
                jogadores, scouting de adversarios e analises.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                  <Button variant="primary" className="px-6 py-3 text-base">
                    Quero meu clube aqui
                  </Button>
                </a>
                <Link href="#funcionalidades">
                  <Button variant="secondary" className="px-6 py-3 text-base">
                    Ver funcionalidades
                  </Button>
                </Link>
              </div>

              <dl className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4">
                {heroStats.map((s) => (
                  <div key={s.rotulo}>
                    <dt className="text-2xl font-bold text-brand-3">
                      {s.valor}
                    </dt>
                    <dd className="text-xs text-muted">{s.rotulo}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="animate-fade-up animate-float [animation-delay:0.15s]">
              <ScoutMock />
            </div>
          </div>
        </section>

        {/* Funcionalidades */}
        <section
          id="funcionalidades"
          className="mx-auto w-full max-w-6xl scroll-mt-20 px-6 py-20"
        >
          <SectionTitle
            eyebrow="Poder visual"
            titulo="Tudo que o seu time precisa"
            subtitulo="Ferramentas que transformam as partidas do Modo Clubs em decisao."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {funcionalidades.map((f) => (
              <FeatureCard key={f.titulo} {...f} />
            ))}
          </div>
        </section>

        {/* Planos */}
        <section
          id="planos"
          className="relative scroll-mt-20 overflow-hidden py-20"
        >
          <div className="pointer-events-none absolute inset-0 bg-grid opacity-60" />
          <div className="relative mx-auto w-full max-w-6xl px-6">
            <SectionTitle
              eyebrow="Planos & precos"
              titulo="Um plano, todas as ferramentas"
              subtitulo="O plano completo e sempre o mesmo. Quanto maior a periodicidade, maior o desconto. Cancela quando quiser."
            />
            <div className="grid items-stretch gap-6 lg:grid-cols-3">
              {cobrancas.map((c) => (
                <CobrancaCard key={c.periodo} {...c} />
              ))}
            </div>
            <p className="mt-6 text-center text-xs text-muted">
              Valores por clube. No trimestral voce economiza 15% e no anual 25%
              sobre o mensal de R$ {brl(PRECO_MENSAL)}. Cadastro e ativacao
              feitos pelo WhatsApp do administrador.
            </p>
          </div>
        </section>

        {/* FAQ */}
        <section
          id="faq"
          className="mx-auto w-full max-w-3xl scroll-mt-20 px-6 py-20"
        >
          <SectionTitle
            eyebrow="Perguntas frequentes"
            titulo="Ainda com duvidas?"
          />
          <div className="space-y-3">
            {faq.map((item) => (
              <details
                key={item.q}
                className="group surface border border-app rounded-xl p-5 open:ring-brand"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-brand-2">
                  {item.q}
                  <span className="text-brand-3 transition group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm text-muted">{item.r}</p>
              </details>
            ))}
          </div>
        </section>

        {/* CTA final */}
        <section id="participar" className="scroll-mt-20 px-6 pb-20">
          <div className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl surface-2 border border-app p-10 text-center ring-brand">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-64 glow-brand" />
            <div className="relative">
              <h2 className="text-3xl font-bold text-brand-2 sm:text-4xl">
                Coloque o seu clube na plataforma
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-brand-2/75">
                Fale com o administrador pelo WhatsApp. Informe o{" "}
                <strong>nome do clube na EA</strong> e o{" "}
                <strong>e-mail do dono</strong> que vai gerenciar o time.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button variant="primary" className="px-6 py-3 text-base">
                    Falar no WhatsApp {WHATSAPP_DISPLAY}
                  </Button>
                </a>
                <Link href="/club/login">
                  <Button variant="secondary" className="px-6 py-3 text-base">
                    Ja sou dono de um clube
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Rodape */}
        <footer className="border-t border-app">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-6 text-xs text-muted">
            <span>Analytics Clubs - Modo Clubs EA FC 27</span>
            <Link href="/design-system" className="hover:text-brand-3">
              Design system
            </Link>
          </div>
        </footer>
      </main>
    </ThemeProvider>
  );
}
