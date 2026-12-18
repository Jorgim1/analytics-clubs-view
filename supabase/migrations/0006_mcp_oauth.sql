-- =====================================================================
-- Acesso por IA (MCP) com OAuth 2.1: clientes, codigos e tokens
--
-- O site passa a ser tambem um servidor de autorizacao OAuth para o MCP
-- (ChatGPT, Gemini, Claude). O manager continua usando o token do clube
-- (mcp_tokens) como "senha": ele o cola na pagina de autorizacao e o grant
-- OAuth fica atrelado a "geracao" desse token (o token_hash da epoca).
--
-- - oauth_clientes: clientes registrados por DCR (RFC 7591), globais.
-- - oauth_codigos:  codigos de autorizacao, uso unico, so o hash.
-- - oauth_tokens:   um registro por par (access, refresh); rotacao do
--                   refresh = nova linha na mesma familia (deteccao de reuso).
-- - oauth_limites:  contadores de limite de taxa (janela fixa) por chave.
-- - Nenhum segredo (code, access, refresh, client_secret) e gravado em claro:
--   so o SHA-256 em hexadecimal.
-- - Uso exclusivo do servidor (service role). RLS habilitado SEM nenhuma
--   policy e privilegios revogados de anon/authenticated (mesmo padrao da
--   0005). As funcoes so podem ser chamadas pela service role.
-- - Nao altera nenhuma tabela existente.
-- - Idempotente: pode ser executada mais de uma vez.
--
-- COMO APLICAR: cole este arquivo inteiro no SQL Editor do Supabase e
-- execute (ou use `supabase db push`). Veja supabase/README.md.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Clientes OAuth registrados por DCR (globais, nao ligados a um clube)
-- ---------------------------------------------------------------------
create table if not exists public.oauth_clientes (
  client_id           text primary key
                      check (client_id ~ '^acmcli_[A-Za-z0-9_-]{22}$'),
  -- SHA-256 do client_secret; nulo para clientes publicos (metodo 'none').
  client_secret_hash  text check (client_secret_hash is null or client_secret_hash ~ '^[0-9a-f]{64}$'),
  metodo_auth         text not null
                      check (metodo_auth in ('none', 'client_secret_post', 'client_secret_basic')),
  -- Nome autodeclarado pelo aplicativo (nao verificado).
  client_name         text not null check (char_length(client_name) between 1 and 100),
  redirect_uris       text[] not null check (cardinality(redirect_uris) between 1 and 5),
  criado_em           timestamptz not null default now(),
  -- Preenchido na primeira troca de code bem-sucedida; atualizado no maximo 1x por dia.
  ultimo_uso_em       timestamptz,
  -- Cliente publico nao tem segredo; cliente confidencial sempre tem.
  check ((metodo_auth = 'none') = (client_secret_hash is null))
);

comment on table public.oauth_clientes is 'Clientes OAuth registrados por DCR (RFC 7591). Nunca usado: removido em 24 h; sem uso por 180 dias: removido.';
comment on column public.oauth_clientes.client_secret_hash is 'SHA-256 (hex) do client_secret; nulo em clientes publicos.';
comment on column public.oauth_clientes.client_name is 'Nome autodeclarado pelo aplicativo; nao e identidade verificada.';
comment on column public.oauth_clientes.ultimo_uso_em is 'Ultima troca de code/refresh bem-sucedida (gravada no maximo 1x por dia).';

create index if not exists oauth_clientes_criado_idx
  on public.oauth_clientes (criado_em);

-- ---------------------------------------------------------------------
-- Codigos de autorizacao: uso unico, guardados so como hash
-- ---------------------------------------------------------------------
create table if not exists public.oauth_codigos (
  code_hash       text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  client_id       text not null references public.oauth_clientes (client_id) on delete cascade,
  equipe_id       uuid not null references public.equipes (id) on delete cascade,
  -- Geracao do token do clube na autorizacao (sem FK: mcp_tokens e um upsert
  -- por equipe_id, a linha e reescrita, nao recriada).
  token_hash      text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  -- Todos os tokens nascidos deste code compartilham a familia.
  familia_id      uuid not null,
  redirect_uri    text not null,
  code_challenge  text not null check (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  escopo          text not null,
  recurso         text not null,
  criado_em       timestamptz not null default now(),
  expira_em       timestamptz not null,
  usado_em        timestamptz
);

comment on table public.oauth_codigos is 'Codigos de autorizacao OAuth (5 minutos, uso unico). Guarda so o hash do code.';
comment on column public.oauth_codigos.token_hash is 'Geracao do token do clube (mcp_tokens.token_hash) que autorizou o grant.';
comment on column public.oauth_codigos.familia_id is 'Familia de tokens que nasce deste code; reuso do code revoga a familia.';

create index if not exists oauth_codigos_equipe_idx
  on public.oauth_codigos (equipe_id);
create index if not exists oauth_codigos_expira_idx
  on public.oauth_codigos (expira_em);

-- ---------------------------------------------------------------------
-- Tokens OAuth: um registro por par (access, refresh)
-- ---------------------------------------------------------------------
create table if not exists public.oauth_tokens (
  id                 uuid primary key default gen_random_uuid(),
  familia_id         uuid not null,
  client_id          text not null references public.oauth_clientes (client_id) on delete cascade,
  equipe_id          uuid not null references public.equipes (id) on delete cascade,
  -- Geracao do token do clube (ver oauth_codigos.token_hash).
  token_hash         text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  access_hash        text not null unique check (access_hash ~ '^[0-9a-f]{64}$'),
  refresh_hash       text not null unique check (refresh_hash ~ '^[0-9a-f]{64}$'),
  escopo             text not null,
  recurso            text not null,
  -- Inicio da familia (mostrado no painel); preservado na rotacao.
  conectado_em       timestamptz not null,
  criado_em          timestamptz not null default now(),
  access_expira_em   timestamptz not null,
  refresh_expira_em  timestamptz not null,
  -- Preenchido ao rotacionar; reapresentar o refresh = reuso (derruba a familia).
  refresh_usado_em   timestamptz,
  revogado_em        timestamptz
);

comment on table public.oauth_tokens is 'Access/refresh tokens OAuth do MCP (so hashes). Rotacao = nova linha na mesma familia.';
comment on column public.oauth_tokens.token_hash is 'Geracao do token do clube; o grant so vale enquanto mcp_tokens tiver o mesmo hash.';
comment on column public.oauth_tokens.refresh_usado_em is 'Preenchido ao rotacionar o refresh; reapresentacao e tratada como reuso.';

create index if not exists oauth_tokens_equipe_ativos_idx
  on public.oauth_tokens (equipe_id) where revogado_em is null;
create index if not exists oauth_tokens_familia_idx
  on public.oauth_tokens (familia_id);
create index if not exists oauth_tokens_client_idx
  on public.oauth_tokens (client_id);

-- ---------------------------------------------------------------------
-- Limite de taxa: contador por chave (janela fixa)
-- ---------------------------------------------------------------------
create table if not exists public.oauth_limites (
  chave          text primary key,
  janela_inicio  timestamptz not null default now(),
  contagem       integer not null default 0
);

comment on table public.oauth_limites is 'Contadores de limite de taxa dos endpoints OAuth (janela fixa por chave; o IP nunca e gravado em claro).';

-- ---------------------------------------------------------------------
-- RLS: habilitado e SEM policies (so a service role acessa)
-- ---------------------------------------------------------------------
alter table public.oauth_clientes enable row level security;
alter table public.oauth_codigos  enable row level security;
alter table public.oauth_tokens   enable row level security;
alter table public.oauth_limites  enable row level security;

-- Defesa em profundidade: o Supabase concede privilegios por padrao a
-- anon/authenticated em tabelas novas do schema public.
revoke all on table public.oauth_clientes from anon, authenticated;
revoke all on table public.oauth_codigos  from anon, authenticated;
revoke all on table public.oauth_tokens   from anon, authenticated;
revoke all on table public.oauth_limites  from anon, authenticated;

-- ---------------------------------------------------------------------
-- Geracao do token do clube ainda vale?
--
-- Regra unica (espelha tokenValeParaEquipe em src/lib/mcp-token.ts): o
-- mcp_tokens da equipe tem o mesmo hash do grant, nao esta revogado, a
-- equipe nao foi excluida e o dono atual e o dono da emissao.
-- ---------------------------------------------------------------------
create or replace function public.oauth_geracao_valida(
  p_equipe_id uuid,
  p_token_hash text
)
returns boolean
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.mcp_tokens m
      join public.equipes e on e.id = m.equipe_id
     where m.equipe_id = p_equipe_id
       and m.token_hash = p_token_hash
       and m.revogado_em is null
       and e.excluida = false
       and e.dono_id is not distinct from m.dono_id_emissao
  );
$$;

-- ---------------------------------------------------------------------
-- Limite de taxa: um upsert atomico por chave (janela fixa)
--
-- A janela vira quando expira. Devolve se a tentativa e permitida e
-- quantos segundos faltam para a janela virar.
-- ---------------------------------------------------------------------
create or replace function public.oauth_registrar_tentativa(
  p_chave text,
  p_limite integer,
  p_janela_seg integer
)
returns table (permitido boolean, retry_after_seg integer)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_agora timestamptz := now();
  v_contagem integer;
  v_inicio timestamptz;
begin
  insert into public.oauth_limites as l (chave, janela_inicio, contagem)
  values (p_chave, v_agora, 1)
  on conflict (chave) do update set
    contagem = case
      when l.janela_inicio <= v_agora - make_interval(secs => p_janela_seg)
      then 1 else l.contagem + 1 end,
    janela_inicio = case
      when l.janela_inicio <= v_agora - make_interval(secs => p_janela_seg)
      then v_agora else l.janela_inicio end
  returning l.contagem, l.janela_inicio into v_contagem, v_inicio;

  return query select
    v_contagem <= p_limite,
    greatest(1, ceil(extract(epoch from (v_inicio + make_interval(secs => p_janela_seg) - v_agora)))::integer);
end;
$$;

-- ---------------------------------------------------------------------
-- Troca do code por tokens, atomica
--
-- Devolve jsonb {resultado: 'ok' | 'reuso' | 'invalido', ...}.
--  - ok:      code valido e nao usado, geracao do token do clube ainda vale;
--             marca o code como usado e grava o par de tokens.
--  - reuso:   code ja usado; revoga tudo que nasceu dele (familia).
--  - invalido: inexistente, expirado ou geracao do token do clube morta.
-- O UPDATE condicional e o que garante o uso unico, mesmo com duas
-- trocas simultaneas do mesmo code.
-- ---------------------------------------------------------------------
create or replace function public.oauth_consumir_codigo(
  p_code_hash text,
  p_access_hash text,
  p_refresh_hash text,
  p_access_expira timestamptz,
  p_refresh_expira timestamptz
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  c public.oauth_codigos%rowtype;
begin
  update public.oauth_codigos oc
     set usado_em = now()
   where oc.code_hash = p_code_hash
     and oc.usado_em is null
     and oc.expira_em > now()
     and public.oauth_geracao_valida(oc.equipe_id, oc.token_hash)
  returning oc.* into c;

  if found then
    insert into public.oauth_tokens (
      familia_id, client_id, equipe_id, token_hash, access_hash, refresh_hash,
      escopo, recurso, conectado_em, access_expira_em, refresh_expira_em
    ) values (
      c.familia_id, c.client_id, c.equipe_id, c.token_hash, p_access_hash, p_refresh_hash,
      c.escopo, c.recurso, now(), p_access_expira, p_refresh_expira
    );

    update public.oauth_clientes
       set ultimo_uso_em = now()
     where client_id = c.client_id
       and (ultimo_uso_em is null or ultimo_uso_em < now() - interval '1 day');

    return jsonb_build_object(
      'resultado', 'ok',
      'equipe_id', c.equipe_id,
      'client_id', c.client_id,
      'familia_id', c.familia_id,
      'escopo', c.escopo,
      'recurso', c.recurso
    );
  end if;

  select * into c from public.oauth_codigos where code_hash = p_code_hash;
  if found and c.usado_em is not null then
    -- Reuso: derruba tudo que nasceu deste code.
    update public.oauth_tokens
       set revogado_em = now()
     where familia_id = c.familia_id and revogado_em is null;
    return jsonb_build_object('resultado', 'reuso', 'familia_id', c.familia_id);
  end if;

  return jsonb_build_object('resultado', 'invalido');
end;
$$;

-- ---------------------------------------------------------------------
-- Rotacao do refresh token, atomica
--
-- O SELECT ... FOR UPDATE serializa refreshes concorrentes do mesmo
-- token: o segundo ve refresh_usado_em preenchido e e tratado como reuso.
-- Devolve jsonb {resultado: 'ok' | 'reuso' | 'invalido', ...}.
-- ---------------------------------------------------------------------
create or replace function public.oauth_rotar_refresh(
  p_refresh_hash text,
  p_client_id text,
  p_novo_access_hash text,
  p_novo_refresh_hash text,
  p_access_expira timestamptz,
  p_refresh_expira timestamptz
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  t public.oauth_tokens%rowtype;
begin
  select * into t
    from public.oauth_tokens
   where refresh_hash = p_refresh_hash
   for update;

  if not found or t.client_id <> p_client_id or t.revogado_em is not null then
    return jsonb_build_object('resultado', 'invalido');
  end if;

  if t.refresh_usado_em is not null then
    -- Refresh ja usado: reuso, derruba a familia inteira.
    update public.oauth_tokens
       set revogado_em = now()
     where familia_id = t.familia_id and revogado_em is null;
    return jsonb_build_object('resultado', 'reuso', 'familia_id', t.familia_id);
  end if;

  if t.refresh_expira_em <= now() then
    return jsonb_build_object('resultado', 'invalido');
  end if;

  if not public.oauth_geracao_valida(t.equipe_id, t.token_hash) then
    -- O token do clube foi trocado, revogado ou mudou de dono.
    update public.oauth_tokens
       set revogado_em = now()
     where familia_id = t.familia_id and revogado_em is null;
    return jsonb_build_object('resultado', 'invalido');
  end if;

  update public.oauth_tokens set refresh_usado_em = now() where id = t.id;

  insert into public.oauth_tokens (
    familia_id, client_id, equipe_id, token_hash, access_hash, refresh_hash,
    escopo, recurso, conectado_em, access_expira_em, refresh_expira_em
  ) values (
    t.familia_id, t.client_id, t.equipe_id, t.token_hash, p_novo_access_hash, p_novo_refresh_hash,
    t.escopo, t.recurso, t.conectado_em, p_access_expira, p_refresh_expira
  );

  update public.oauth_clientes
     set ultimo_uso_em = now()
   where client_id = t.client_id
     and (ultimo_uso_em is null or ultimo_uso_em < now() - interval '1 day');

  return jsonb_build_object(
    'resultado', 'ok',
    'equipe_id', t.equipe_id,
    'client_id', t.client_id,
    'familia_id', t.familia_id,
    'escopo', t.escopo,
    'recurso', t.recurso
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Cascata: revoga todos os grants da equipe
--
-- Usada pelo card do painel ("Desconectar aplicativos") e pelos pontos
-- que revogam o token do clube.
--
-- ORDEM IMPORTA: primeiro apaga os codes, depois revoga os tokens. Se uma
-- troca de code estiver em andamento, o DELETE espera o lock da linha do
-- code; quando a troca confirma (e cria o token), o UPDATE seguinte
-- (READ COMMITTED) ja enxerga o token novo e o revoga.
--
-- CORRIDA COM A ROTACAO: em READ COMMITTED o primeiro UPDATE nao enxerga
-- a linha que uma rotacao em andamento esta inserindo (ainda nao
-- confirmada quando o comando comecou): a linha antiga e revogada (o
-- UPDATE espera o lock que oauth_rotar_refresh mantem com FOR UPDATE e
-- reavalia a linha), mas a nova sobreviveria. Por isso o UPDATE dos
-- tokens e REPETIDO no fim: o segundo comando comeca depois da
-- confirmacao da rotacao e enxerga a linha nova. Rotacoes que comecarem
-- depois do primeiro UPDATE ja encontram a linha antiga revogada.
-- ---------------------------------------------------------------------
create or replace function public.oauth_revogar_equipe(p_equipe_id uuid)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.oauth_codigos where equipe_id = p_equipe_id;

  update public.oauth_tokens
     set revogado_em = now()
   where equipe_id = p_equipe_id and revogado_em is null;

  -- Repeticao proposital (ver o comentario acima).
  update public.oauth_tokens
     set revogado_em = now()
   where equipe_id = p_equipe_id and revogado_em is null;
end;
$$;

-- ---------------------------------------------------------------------
-- Limpeza de clientes vencidos (lote de 500). Devolve quantas linhas apagou.
--
-- Nunca usado: some apos 24 h. Usado: some apos 180 dias sem uso.
-- Regra de projeto: teto de clientes (5000) > limite global de registros
-- (190 por hora) x 25 janelas de 1 h tocadas por 24 h = 4750.
-- Apagar o cliente apaga seus codes e tokens (on delete cascade).
-- ---------------------------------------------------------------------
create or replace function public.oauth_limpar_clientes_expirados()
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_apagados integer;
begin
  delete from public.oauth_clientes
   where ctid in (
     select ctid from public.oauth_clientes
      where (ultimo_uso_em is null and criado_em < now() - interval '24 hours')
         or ultimo_uso_em < now() - interval '180 days'
      limit 500
   );
  get diagnostics v_apagados = row_count;
  return v_apagados;
end;
$$;

-- ---------------------------------------------------------------------
-- Limpeza oportunista (sem job agendado): lotes de 500 por tabela.
-- Tokens substituidos por rotacao ficam 30 dias (deteccao de reuso).
-- ---------------------------------------------------------------------
create or replace function public.oauth_limpar_expirados()
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.oauth_codigos
   where ctid in (
     select ctid from public.oauth_codigos
      where expira_em < now() - interval '1 hour'
      limit 500
   );

  delete from public.oauth_tokens
   where ctid in (
     select ctid from public.oauth_tokens
      where refresh_expira_em < now() - interval '7 days'
         or refresh_usado_em < now() - interval '30 days'
         or revogado_em < now() - interval '30 days'
      limit 500
   );

  delete from public.oauth_limites
   where ctid in (
     select ctid from public.oauth_limites
      where janela_inicio < now() - interval '1 day'
      limit 500
   );

  perform public.oauth_limpar_clientes_expirados();
end;
$$;

-- ---------------------------------------------------------------------
-- Ninguem alem da service role pode chamar (nem via /rest/v1/rpc).
-- ---------------------------------------------------------------------
revoke all on function public.oauth_geracao_valida(uuid, text) from public, anon, authenticated;
grant execute on function public.oauth_geracao_valida(uuid, text) to service_role;

revoke all on function public.oauth_registrar_tentativa(text, integer, integer) from public, anon, authenticated;
grant execute on function public.oauth_registrar_tentativa(text, integer, integer) to service_role;

revoke all on function public.oauth_consumir_codigo(text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.oauth_consumir_codigo(text, text, text, timestamptz, timestamptz) to service_role;

revoke all on function public.oauth_rotar_refresh(text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.oauth_rotar_refresh(text, text, text, text, timestamptz, timestamptz) to service_role;

revoke all on function public.oauth_revogar_equipe(uuid) from public, anon, authenticated;
grant execute on function public.oauth_revogar_equipe(uuid) to service_role;

revoke all on function public.oauth_limpar_clientes_expirados() from public, anon, authenticated;
grant execute on function public.oauth_limpar_clientes_expirados() to service_role;

revoke all on function public.oauth_limpar_expirados() from public, anon, authenticated;
grant execute on function public.oauth_limpar_expirados() to service_role;

-- PostgREST passa a enxergar as tabelas e funcoes novas sem esperar.
notify pgrst, 'reload schema';
