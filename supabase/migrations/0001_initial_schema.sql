-- =====================================================================
-- Analytics Clubs - Schema inicial (HT002)
-- Modo Clubs EA FC 27. Modelo baseado em docs/ea-endpoints.md.
--
-- Convencoes:
--  - Exclusao logica via flags (RN02): nada e apagado fisicamente.
--  - match_id da EA e o identificador unico da partida (RN01).
--  - O JSON bruto da EA e preservado em colunas jsonb (CA4).
--  - RLS e HABILITADO em todas as tabelas, mas as POLICIES ficam para
--    a HT008 (Fase 4). Sem policy, a anon key fica bloqueada por padrao
--    e a service role (rotina de coleta) ignora RLS.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tipos enumerados
-- ---------------------------------------------------------------------
create type status_identificacao as enum ('aguardando_identificacao', 'identificada');
create type status_abandono as enum ('sem_indicio', 'pendente', 'confirmada');
create type tipo_partida as enum ('friendly', 'league', 'playoff');
create type status_transferencia as enum ('pendente', 'aceita', 'recusada', 'cancelada');
create type autor_alteracao as enum ('dono', 'admin', 'rotina');
create type papel_usuario as enum ('admin', 'dono');
create type tipo_ranking as enum ('temporada', 'historico');
create type resultado_partida as enum ('V', 'E', 'D');

-- ---------------------------------------------------------------------
-- perfis: espelha auth.users com o papel na plataforma
-- (o vinculo/trigger de signup fica para HU001/HU004)
-- ---------------------------------------------------------------------
create table perfis (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  papel       papel_usuario not null default 'dono',
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table perfis is 'Perfis de usuario (admin ou dono), espelhando auth.users.';

-- ---------------------------------------------------------------------
-- equipes: cadastradas pelo nome; club_id vem depois (HT011)
-- ---------------------------------------------------------------------
create table equipes (
  id                    uuid primary key default gen_random_uuid(),
  nome_cadastro         text not null,
  club_id               bigint,
  platform              text not null default 'common-gen5',
  status_identificacao  status_identificacao not null default 'aguardando_identificacao',
  motivo_pendencia      text,
  nome_oficial          text,
  crest_asset_id        bigint,
  -- Cores do uniforme principal da EA (hex), gravadas na identificacao (HT011)
  kit_color1            text,
  kit_color2            text,
  kit_color3            text,
  -- Cores configuraveis do clube (hex), base do tema (HU009). Default = kit.
  cor1                  text,
  cor2                  text,
  cor3                  text,
  dono_id               uuid references perfis (id) on delete set null,
  excluida              boolean not null default false,
  ultima_coleta_em      timestamptz,
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now()
);
comment on table equipes is 'Equipes cadastradas. club_id fica nulo ate a rotina identificar (HT011). Um unico dono por equipe (RN).';

-- Nome unico entre equipes ativas, ignorando maiusculas (HU002 CA3)
create unique index equipes_nome_ativo_uidx
  on equipes (lower(nome_cadastro))
  where excluida = false;

-- club_id unico entre equipes ativas identificadas (HT011 CA4 / HU019 CA5)
create unique index equipes_club_id_ativo_uidx
  on equipes (club_id)
  where club_id is not null and excluida = false;

-- ---------------------------------------------------------------------
-- equipe_club_ids: historico de club_id da equipe
-- (mantem partidas antigas e permite redirecionar URLs - HU019/HT009)
-- ---------------------------------------------------------------------
create table equipe_club_ids (
  id         uuid primary key default gen_random_uuid(),
  equipe_id  uuid not null references equipes (id) on delete cascade,
  club_id    bigint not null,
  ativo      boolean not null default true,
  criado_em  timestamptz not null default now()
);
create index equipe_club_ids_equipe_idx on equipe_club_ids (equipe_id);
create index equipe_club_ids_club_idx on equipe_club_ids (club_id);
comment on table equipe_club_ids is 'Historico de club_id de cada equipe, para preservar partidas e redirecionar /club-id antigos.';

-- ---------------------------------------------------------------------
-- partidas: uma linha por partida (match_id unico), com o JSON bruto
-- ---------------------------------------------------------------------
create table partidas (
  match_id        text primary key,
  match_type      tipo_partida not null default 'friendly',
  timestamp_epoch bigint not null,
  jogada_em       timestamptz generated always as (to_timestamp(timestamp_epoch)) stored,
  raw             jsonb not null,
  criado_em       timestamptz not null default now()
);
create index partidas_timestamp_idx on partidas (timestamp_epoch);
comment on table partidas is 'Partida da EA. match_id e o identificador unico (RN01). raw preserva o JSON original (CA4).';

-- ---------------------------------------------------------------------
-- partida_clube: dados por clube na partida (o que o dono edita/remove)
-- ---------------------------------------------------------------------
create table partida_clube (
  match_id              text not null references partidas (match_id) on delete cascade,
  club_id               bigint not null,
  equipe_id             uuid references equipes (id) on delete set null,
  gols                  integer not null default 0,
  gols_contra           integer not null default 0,
  resultado             resultado_partida,
  adversario_club_id    bigint,
  adversario_nome       text,
  editado               boolean not null default false,
  removido              boolean not null default false,
  status_abandono       status_abandono not null default 'sem_indicio',
  autor_ultima_alteracao autor_alteracao,
  alterado_em           timestamptz,
  raw_clube             jsonb,
  criado_em             timestamptz not null default now(),
  primary key (match_id, club_id)
);
create index partida_clube_equipe_idx on partida_clube (equipe_id);
create index partida_clube_club_idx on partida_clube (club_id);
create index partida_clube_status_idx on partida_clube (status_abandono);
comment on table partida_clube is 'Dados de um clube em uma partida. Flags editado/removido (RN02) e status de abandono. A edicao de um dono nao afeta o outro clube.';

-- ---------------------------------------------------------------------
-- partida_jogador: estatisticas por jogador humano (dos dois times)
-- ---------------------------------------------------------------------
create table partida_jogador (
  match_id            text not null references partidas (match_id) on delete cascade,
  club_id             bigint not null,
  persona_id          bigint not null,
  equipe_id           uuid references equipes (id) on delete set null,
  playername          text,
  pos                 text,
  rating              numeric(4,1),
  gols                integer not null default 0,
  assistencias        integer not null default 0,
  chutes              integer not null default 0,
  passes_tentados     integer not null default 0,
  passes_certos       integer not null default 0,
  desarmes_tentados   integer not null default 0,
  desarmes_certos     integer not null default 0,
  defesas             integer not null default 0,
  gols_sofridos       integer not null default 0,
  clean_sheet_def     integer not null default 0,
  clean_sheet_gk      integer not null default 0,
  mom                 integer not null default 0,
  cartoes_vermelhos   integer not null default 0,
  seconds_played      integer not null default 0,
  editado             boolean not null default false,
  removido            boolean not null default false,
  raw_jogador         jsonb,
  criado_em           timestamptz not null default now(),
  primary key (match_id, club_id, persona_id)
);
create index partida_jogador_persona_idx on partida_jogador (persona_id);
create index partida_jogador_equipe_persona_idx on partida_jogador (equipe_id, persona_id);
create index partida_jogador_club_idx on partida_jogador (club_id);
comment on table partida_jogador is 'Estatisticas por jogador humano dos dois times (HT006). Agrupamento por persona_id (playername pode mudar).';

-- ---------------------------------------------------------------------
-- transferencias: passagem de equipe entre donos (HU025/HU039)
-- ---------------------------------------------------------------------
create table transferencias (
  id                uuid primary key default gen_random_uuid(),
  equipe_id         uuid not null references equipes (id) on delete cascade,
  dono_atual_id     uuid references perfis (id) on delete set null,
  destinatario_id   uuid references perfis (id) on delete set null,
  status            status_transferencia not null default 'pendente',
  criado_em         timestamptz not null default now(),
  resolvido_em      timestamptz
);
create index transferencias_equipe_idx on transferencias (equipe_id);
-- Apenas uma transferencia pendente por equipe (HU025 CA3)
create unique index transferencias_pendente_uidx
  on transferencias (equipe_id)
  where status = 'pendente';
comment on table transferencias is 'Solicitacoes de transferencia de equipe entre donos. So uma pendente por equipe.';

-- ---------------------------------------------------------------------
-- snapshot_clube: cópia diaria de clubs/info + overallStats (HT010)
-- ---------------------------------------------------------------------
create table snapshot_clube (
  club_id         bigint not null,
  data            date not null,
  skill_rating    integer,
  divisao_atual   integer,
  melhor_divisao  integer,
  promocoes       integer,
  rebaixamentos   integer,
  nome            text,
  crest_asset_id  bigint,
  raw             jsonb,
  atualizado_em   timestamptz not null default now(),
  primary key (club_id, data)
);
comment on table snapshot_clube is 'Snapshot diario do clube (skill rating, divisao). Upsert por (club_id, data): nova execucao no mesmo dia atualiza (HT010 CA1).';

-- ---------------------------------------------------------------------
-- snapshot_ranking: top 100 temporada e historico (HT010/HU017)
-- ---------------------------------------------------------------------
create table snapshot_ranking (
  tipo            tipo_ranking not null,
  data            date not null,
  rank            integer not null,
  club_id         bigint not null,
  club_name       text,
  skill_rating    integer,
  divisao         integer,
  wins            integer,
  ties            integer,
  losses          integer,
  goals           integer,
  goals_against   integer,
  raw             jsonb,
  atualizado_em   timestamptz not null default now(),
  primary key (tipo, data, rank)
);
create index snapshot_ranking_club_idx on snapshot_ranking (club_id);
comment on table snapshot_ranking is 'Snapshot diario do top 100 (temporada e historico) coletado pela rotina local.';

-- ---------------------------------------------------------------------
-- Row Level Security: HABILITADO sem policies.
-- As policies (leitura publica + escrita por dono + admin) sao a HT008.
-- Sem policy: anon/authenticated ficam bloqueados; service role ignora RLS.
-- ---------------------------------------------------------------------
alter table perfis            enable row level security;
alter table equipes           enable row level security;
alter table equipe_club_ids   enable row level security;
alter table partidas          enable row level security;
alter table partida_clube     enable row level security;
alter table partida_jogador   enable row level security;
alter table transferencias    enable row level security;
alter table snapshot_clube    enable row level security;
alter table snapshot_ranking  enable row level security;
