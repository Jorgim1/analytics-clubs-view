-- =====================================================================
-- Conexao OAuth do clube SEM token (a credencial e o ID e a chave do cliente)
--
-- Ate a 0007, todo grant OAuth (code e par de tokens) ficava preso a
-- "geracao" do token do clube (oauth_codigos.token_hash e
-- oauth_tokens.token_hash, NOT NULL): gerar outro token ou revoga-lo derrubava
-- todos os grants. Os clientes criados no painel (0007) passam a autorizar
-- sem colar o token: o grant deles fica preso ao CLIENTE e ao clube, nao ao
-- token. Os clientes do registro automatico (DCR) continuam presos a geracao.
--
-- - token_hash passa a aceitar NULL em oauth_codigos e oauth_tokens. NULL so
--   vale para cliente do clube (oauth_clientes.equipe_id preenchido).
-- - oauth_clientes ganha dono_id_emissao: o dono do clube quando o cliente foi
--   criado (como mcp_tokens.dono_id_emissao, SEM FK de proposito: com
--   "on delete set null" a emissao viraria NULL junto com equipes.dono_id e a
--   comparacao passaria). Clientes ja existentes recebem o dono atual UMA vez
--   (o cascade garante que todo cliente existente e do dono atual).
-- - oauth_grant_valido(equipe, client_id, token_hash): com token_hash, a regra
--   de sempre (oauth_geracao_valida); sem token_hash, vale se o cliente existe
--   com equipe_id = equipe, o clube nao foi excluido e o dono atual e o dono da
--   emissao.
-- - oauth_consumir_codigo e oauth_rotar_refresh: redefinidas por inteiro (copia
--   da 0006), trocando so a chamada de oauth_geracao_valida por
--   oauth_grant_valido. Uso unico do code, rotacao, deteccao de reuso e
--   atomicidade nao mudam.
-- - oauth_revogar_equipe: passa a revogar so os grants presos ao token
--   (token_hash nao nulo). Gerar outro token, revogar o token e "Desconectar
--   aplicativos" nao derrubam as conexoes do painel; elas saem pelo "Remover"
--   do cliente ou pela cascata do clube (oauth_apagar_clientes_equipe).
-- - oauth_criar_cliente_equipe: redefinida por inteiro (copia da 0007), gravando
--   dono_id_emissao.
-- - Nenhuma tabela nova: RLS continua habilitado SEM policies e os privilegios
--   revogados de anon/authenticated. As funcoes so podem ser chamadas pela
--   service role. Nenhum dado existente e apagado: os grants atuais (todos com
--   token_hash) continuam validos.
-- - Idempotente: pode ser executada mais de uma vez. Tudo dentro de uma unica
--   transacao (begin/commit). Se o seu fluxo ja envolver cada migration numa
--   transacao, remova o par begin/commit.
--
-- ORDEM: aplique depois da 0007 e ANTES do deploy do codigo que usa estes
-- recursos. Sem a 0008, o codigo novo continua funcionando no fluxo antigo
-- (o manager cola o token na pagina de autorizacao).
--
-- ATENCAO: a 0006 define oauth_consumir_codigo, oauth_rotar_refresh e
-- oauth_revogar_equipe; a 0007 define oauth_criar_cliente_equipe. Se reexecutar
-- a 0006, reexecute a 0007 e a 0008 em seguida. Se reexecutar a 0007, reexecute
-- a 0008 em seguida. Esquecer isso falha fechado: as versoes antigas chamam
-- oauth_geracao_valida(equipe, NULL), que da false (grants sem token deixam de
-- trocar e renovar), e oauth_revogar_equipe volta a revogar tudo.
--
-- COMO APLICAR: cole este arquivo inteiro no SQL Editor do Supabase e
-- execute (ou use `supabase db push`). Veja supabase/README.md.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Dono da emissao do cliente do clube (sem FK, de proposito)
--
-- A coluna e o backfill ficam no mesmo bloco: o backfill so roda quando a
-- coluna e criada, entao reexecutar a migration nao regrava nada.
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'oauth_clientes'
       and column_name = 'dono_id_emissao'
  ) then
    alter table public.oauth_clientes add column dono_id_emissao uuid;

    update public.oauth_clientes c
       set dono_id_emissao = e.dono_id
      from public.equipes e
     where e.id = c.equipe_id;
  end if;
end;
$$;

comment on column public.oauth_clientes.dono_id_emissao is 'Dono do clube quando o cliente do painel foi criado (sem FK). O grant sem token so vale enquanto equipes.dono_id for igual a este valor.';

-- ---------------------------------------------------------------------
-- token_hash passa a aceitar NULL (grant de cliente do clube, sem token)
--
-- O check de formato ja existente aceita NULL (um CHECK so reprova quando
-- avalia false), entao nao precisa ser trocado.
-- ---------------------------------------------------------------------
alter table public.oauth_codigos alter column token_hash drop not null;
alter table public.oauth_tokens  alter column token_hash drop not null;

comment on column public.oauth_codigos.token_hash is 'Geracao do token do clube (mcp_tokens.token_hash) que autorizou o grant; NULL no grant de cliente do clube criado no painel (preso ao cliente, nao ao token).';
comment on column public.oauth_tokens.token_hash is 'Geracao do token do clube; o grant so vale enquanto mcp_tokens tiver o mesmo hash. NULL no grant de cliente do clube criado no painel (preso ao cliente).';

-- ---------------------------------------------------------------------
-- O grant ainda vale?
--
-- Com p_token_hash: a regra da geracao do token do clube (0006). Sem
-- p_token_hash: so vale para cliente do clube (equipe_id = p_equipe_id; um
-- cliente DCR tem equipe_id nulo e nunca casa), com o clube nao excluido e o
-- dono atual igual ao dono da emissao.
-- ---------------------------------------------------------------------
create or replace function public.oauth_grant_valido(
  p_equipe_id uuid,
  p_client_id text,
  p_token_hash text
)
returns boolean
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select case
    when p_token_hash is not null then
      public.oauth_geracao_valida(p_equipe_id, p_token_hash)
    else
      exists (
        select 1
          from public.oauth_clientes c
          join public.equipes e on e.id = c.equipe_id
         where c.client_id = p_client_id
           and c.equipe_id = p_equipe_id
           and e.excluida = false
           and c.dono_id_emissao is not distinct from e.dono_id
      )
  end;
$$;

-- ---------------------------------------------------------------------
-- Troca do code por tokens, atomica (copia da 0006)
--
-- Unica mudanca: oauth_geracao_valida(oc.equipe_id, oc.token_hash) vira
-- oauth_grant_valido(oc.equipe_id, oc.client_id, oc.token_hash). O INSERT copia
-- token_hash (agora possivelmente NULL).
-- Devolve jsonb {resultado: 'ok' | 'reuso' | 'invalido', ...}.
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
     and public.oauth_grant_valido(oc.equipe_id, oc.client_id, oc.token_hash)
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
-- Rotacao do refresh token, atomica (copia da 0006)
--
-- Unica mudanca: oauth_geracao_valida(t.equipe_id, t.token_hash) vira
-- oauth_grant_valido(t.equipe_id, t.client_id, t.token_hash). O INSERT copia
-- token_hash (agora possivelmente NULL).
-- O SELECT ... FOR UPDATE serializa refreshes concorrentes do mesmo token: o
-- segundo ve refresh_usado_em preenchido e e tratado como reuso.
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

  if not public.oauth_grant_valido(t.equipe_id, t.client_id, t.token_hash) then
    -- O token do clube foi trocado, revogado ou mudou de dono (grant com
    -- token), ou o cliente do clube deixou de valer (grant sem token).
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
-- Cascata: revoga os grants da equipe PRESOS AO TOKEN do clube
--
-- Mesma assinatura da 0006. Agora so toca grants com token_hash nao nulo
-- (clientes DCR e clientes do clube criados antes da 0008). Os grants sem token
-- (clientes do clube criados no painel) NAO sao tocados: gerar outro token,
-- revogar o token e "Desconectar aplicativos" nao os derrubam. Eles saem
-- quando o cliente e removido, o clube e excluido/transferido ou o dono muda
-- (oauth_apagar_clientes_equipe + validacao em oauth_grant_valido).
-- O nome fica por compatibilidade com o codigo existente.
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
  delete from public.oauth_codigos
   where equipe_id = p_equipe_id and token_hash is not null;

  update public.oauth_tokens
     set revogado_em = now()
   where equipe_id = p_equipe_id and token_hash is not null and revogado_em is null;

  -- Repeticao proposital (ver o comentario acima).
  update public.oauth_tokens
     set revogado_em = now()
   where equipe_id = p_equipe_id and token_hash is not null and revogado_em is null;
end;
$$;

-- ---------------------------------------------------------------------
-- Criacao atomica de um cliente do clube, com limite por clube (copia da 0007)
--
-- Unica mudanca: o INSERT grava dono_id_emissao = v_dono (o dono lido sob o
-- lock da linha do clube; no papel dono ele ja foi conferido contra
-- p_dono_esperado). Trava a linha do clube (for no key update) ANTES de
-- contar: duas criacoes simultaneas do mesmo clube (e uma troca de dono) se
-- serializam. O count(*) seguinte e uma nova instrucao (READ COMMITTED), entao
-- enxerga o cliente que a criacao anterior acabou de confirmar.
--
-- p_dono_esperado: o usuario, quando o papel e dono; nulo quando o papel e admin.
-- Devolve jsonb {resultado: 'ok' | 'limite' | 'equipe_invalida' | 'sem_permissao'}.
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
    redirect_uris, equipe_id, criado_por, dono_id_emissao
  ) values (
    p_client_id, p_segredo_hash, 'client_secret_post', p_nome,
    array[p_redirect_uri], p_equipe_id,
    -- Nulo se o perfil nao existir (a FK nao derruba a criacao).
    (select p.id from public.perfis p where p.id = p_criado_por),
    v_dono
  );

  return jsonb_build_object('resultado', 'ok');
end;
$$;

-- ---------------------------------------------------------------------
-- Ninguem alem da service role pode chamar (nem via /rest/v1/rpc).
-- ---------------------------------------------------------------------
revoke all on function public.oauth_grant_valido(uuid, text, text) from public, anon, authenticated;
grant execute on function public.oauth_grant_valido(uuid, text, text) to service_role;

revoke all on function public.oauth_consumir_codigo(text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.oauth_consumir_codigo(text, text, text, timestamptz, timestamptz) to service_role;

revoke all on function public.oauth_rotar_refresh(text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.oauth_rotar_refresh(text, text, text, text, timestamptz, timestamptz) to service_role;

revoke all on function public.oauth_revogar_equipe(uuid) from public, anon, authenticated;
grant execute on function public.oauth_revogar_equipe(uuid) to service_role;

revoke all on function public.oauth_criar_cliente_equipe(uuid, uuid, uuid, text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.oauth_criar_cliente_equipe(uuid, uuid, uuid, text, text, text, text, integer) to service_role;

-- RLS continua habilitado e sem policies; reafirma por idempotencia.
alter table public.oauth_clientes enable row level security;
revoke all on table public.oauth_clientes from anon, authenticated;

-- PostgREST passa a enxergar a coluna e as funcoes novas sem esperar.
notify pgrst, 'reload schema';

commit;
