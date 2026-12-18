-- =====================================================================
-- Clientes OAuth do clube (ID e chave do cliente gerados no painel)
--
-- Alguns aplicativos (a tela "Conectar-se a um servidor MCP" do Gemini) nao
-- se registram sozinhos por DCR: pedem um ID e uma chave de cliente. O
-- manager passa a gera-los no painel do clube. Esses clientes ficam LIGADOS
-- A UM CLUBE (equipe_id); os clientes do registro automatico (DCR) continuam
-- globais (equipe_id nulo).
--
-- - oauth_clientes ganha equipe_id (cascata com o clube) e criado_por.
-- - Cliente do clube: sempre confidencial e com um unico redirect URI (check).
-- - Cliente do clube NAO expira (so o dono/admin remove, ou a cascata do
--   clube): oauth_limpar_clientes_expirados passa a ignora-lo.
-- - oauth_criar_cliente_equipe: criacao atomica com limite por clube (trava a
--   linha da equipe antes de contar e inserir; resiste a duas criacoes
--   simultaneas).
-- - oauth_apagar_clientes_equipe: apaga os clientes do clube (usada quando o
--   clube muda de dono, e excluido ou transferido). As FKs on delete cascade
--   apagam tambem os codigos e tokens desses clientes.
-- - Nenhuma tabela nova: RLS continua habilitado SEM policies e os privilegios
--   revogados de anon/authenticated. As funcoes so podem ser chamadas pela
--   service role.
-- - Idempotente: pode ser executada mais de uma vez.
--
-- ORDEM: aplique depois da 0006 e ANTES do deploy do codigo que usa estes
-- recursos (o painel de clientes). Sem a 0007, o DCR e o acesso por token do
-- clube continuam funcionando; so a secao de clientes do painel fica oculta.
--
-- ATENCAO: a 0006 tambem define oauth_limpar_clientes_expirados. Se a 0006
-- for executada de novo depois da 0007, a funcao volta a versao antiga (sem
-- o filtro equipe_id is null) e a proxima limpeza apagaria clientes do painel
-- nunca usados ha 24 h. Se reexecutar a 0006, reexecute a 0007 em seguida.
--
-- COMO APLICAR: cole este arquivo inteiro no SQL Editor do Supabase e
-- execute (ou use `supabase db push`). Veja supabase/README.md.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Colunas novas (nulas nos clientes DCR)
-- ---------------------------------------------------------------------
alter table public.oauth_clientes
  add column if not exists equipe_id uuid references public.equipes (id) on delete cascade;
alter table public.oauth_clientes
  add column if not exists criado_por uuid references public.perfis (id) on delete set null;

comment on column public.oauth_clientes.equipe_id is 'Clube dono do cliente criado no painel; nulo nos clientes de registro automatico (DCR).';
comment on column public.oauth_clientes.criado_por is 'Usuario (dono ou admin) que gerou o cliente no painel; nulo no DCR.';

comment on table public.oauth_clientes is 'Clientes OAuth. DCR (RFC 7591, equipe_id nulo): nunca usado, removido em 24 h; sem uso por 180 dias, removido. Clientes do clube (equipe_id preenchido): nunca expiram; so o dono/admin ou a cascata do clube os remove.';

-- Cliente do clube: sempre confidencial e com um unico redirect URI.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'oauth_clientes_equipe_check'
       and conrelid = 'public.oauth_clientes'::regclass
  ) then
    alter table public.oauth_clientes
      add constraint oauth_clientes_equipe_check
      check (
        equipe_id is null
        or (metodo_auth <> 'none' and cardinality(redirect_uris) = 1)
      );
  end if;
end;
$$;

create index if not exists oauth_clientes_equipe_idx
  on public.oauth_clientes (equipe_id) where equipe_id is not null;

-- ---------------------------------------------------------------------
-- RLS: continua habilitado e SEM policies (so a service role acessa)
-- ---------------------------------------------------------------------
alter table public.oauth_clientes enable row level security;
revoke all on table public.oauth_clientes from anon, authenticated;

-- ---------------------------------------------------------------------
-- Limpeza de clientes vencidos (lote de 500): so clientes DCR
--
-- Mesma assinatura da 0006. Clientes do clube (equipe_id preenchido) nunca
-- sao apagados aqui: nem os "nunca usados" (24 h) nem os sem uso (180 dias).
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
      where equipe_id is null
        and (
          (ultimo_uso_em is null and criado_em < now() - interval '24 hours')
          or ultimo_uso_em < now() - interval '180 days'
        )
      limit 500
   );
  get diagnostics v_apagados = row_count;
  return v_apagados;
end;
$$;

-- ---------------------------------------------------------------------
-- Criacao atomica de um cliente do clube, com limite por clube
--
-- Trava a linha do clube (for no key update) ANTES de contar: duas criacoes
-- simultaneas do mesmo clube (e uma troca de dono) se serializam. O count(*)
-- seguinte e uma nova instrucao (READ COMMITTED), entao enxerga o cliente que
-- a criacao anterior acabou de confirmar.
--
-- p_dono_esperado: o usuario, quando o papel e dono (a posse e conferida aqui,
-- sob o lock, e nao so antes); nulo quando o papel e admin.
-- Devolve jsonb {resultado: 'ok' | 'limite' | 'equipe_invalida' | 'sem_permissao'}.
-- O metodo de autenticacao e fixo (client_secret_post) e o redirect e unico.
-- ---------------------------------------------------------------------
create or replace function public.oauth_criar_cliente_equipe(
  p_equipe_id uuid,
  p_dono_esperado uuid,
  p_criado_por uuid,
  p_client_id text,
  p_segredo_hash text,
  p_nome text,
  p_redirect_uri text,
  p_limite integer
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_dono uuid;
  v_excluida boolean;
  v_total integer;
begin
  select e.dono_id, e.excluida
    into v_dono, v_excluida
    from public.equipes e
   where e.id = p_equipe_id
     for no key update;

  if not found or v_excluida then
    return jsonb_build_object('resultado', 'equipe_invalida');
  end if;

  if p_dono_esperado is not null and v_dono is distinct from p_dono_esperado then
    return jsonb_build_object('resultado', 'sem_permissao');
  end if;

  select count(*) into v_total
    from public.oauth_clientes
   where equipe_id = p_equipe_id;

  if v_total >= p_limite then
    return jsonb_build_object('resultado', 'limite');
  end if;

  insert into public.oauth_clientes (
    client_id, client_secret_hash, metodo_auth, client_name,
    redirect_uris, equipe_id, criado_por
  ) values (
    p_client_id, p_segredo_hash, 'client_secret_post', p_nome,
    array[p_redirect_uri], p_equipe_id,
    -- Nulo se o perfil nao existir (a FK nao derruba a criacao).
    (select p.id from public.perfis p where p.id = p_criado_por)
  );

  return jsonb_build_object('resultado', 'ok');
end;
$$;

-- ---------------------------------------------------------------------
-- Apaga os clientes do clube (troca de dono, transferencia, exclusao)
--
-- Trava a linha do clube para serializar com a criacao. As FKs on delete
-- cascade apagam os codigos e tokens dos clientes. Corrida com uma troca de
-- code em andamento: o insert em oauth_tokens segura FOR KEY SHARE na linha do
-- cliente; o delete espera esse commit e a acao referencial em cascata, que
-- roda como instrucao propria, enxerga o token novo e o apaga.
-- Devolve quantos clientes apagou.
-- ---------------------------------------------------------------------
create or replace function public.oauth_apagar_clientes_equipe(p_equipe_id uuid)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_apagados integer;
begin
  perform 1 from public.equipes e where e.id = p_equipe_id for no key update;

  delete from public.oauth_clientes where equipe_id = p_equipe_id;
  get diagnostics v_apagados = row_count;
  return v_apagados;
end;
$$;

-- ---------------------------------------------------------------------
-- Ninguem alem da service role pode chamar (nem via /rest/v1/rpc).
-- ---------------------------------------------------------------------
revoke all on function public.oauth_limpar_clientes_expirados() from public, anon, authenticated;
grant execute on function public.oauth_limpar_clientes_expirados() to service_role;

revoke all on function public.oauth_criar_cliente_equipe(uuid, uuid, uuid, text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.oauth_criar_cliente_equipe(uuid, uuid, uuid, text, text, text, text, integer) to service_role;

revoke all on function public.oauth_apagar_clientes_equipe(uuid) from public, anon, authenticated;
grant execute on function public.oauth_apagar_clientes_equipe(uuid) to service_role;

-- PostgREST passa a enxergar as colunas e funcoes novas sem esperar.
notify pgrst, 'reload schema';
