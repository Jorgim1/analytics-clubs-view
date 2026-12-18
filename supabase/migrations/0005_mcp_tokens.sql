-- =====================================================================
-- Acesso por IA (MCP): tokens de acesso por clube
--
-- - Um unico token por clube (equipe_id e a chave primaria). Gerar outro
--   token substitui o anterior (upsert), que deixa de funcionar na hora.
-- - Guarda APENAS o hash SHA-256 (hex) do token, nunca o token em claro.
-- - Uso exclusivo do servidor (service role). RLS habilitado SEM nenhuma
--   policy: anon e authenticated nao enxergam nem alteram nada (mesmo
--   padrao das tabelas de uso interno da 0001; a 0003 so cria policies
--   para o que anon/dono/admin precisam).
-- - Idempotente: pode ser executada mais de uma vez.
--
-- COMO APLICAR: cole este arquivo inteiro no SQL Editor do Supabase e
-- execute (ou use `supabase db push`). Veja supabase/README.md.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tabela de tokens
-- ---------------------------------------------------------------------
create table if not exists public.mcp_tokens (
  -- Um token por clube: a chave primaria garante a unicidade.
  equipe_id        uuid primary key references public.equipes (id) on delete cascade,
  -- SHA-256 do token em hexadecimal (64 caracteres minusculos).
  token_hash       text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  -- Primeiros caracteres do token, para o usuario reconhecer qual e o dele.
  token_prefixo    text,
  -- Dono ESPERADO da equipe na emissao (o proprio dono que gerou, ou o dono
  -- lido pelo admin). Sem FK de proposito: se o dono da equipe mudar, o
  -- token deixa de valer mesmo que a revogacao explicita tenha sido esquecida.
  dono_id_emissao  uuid,
  criado_em        timestamptz not null default now(),
  criado_por       uuid references public.perfis (id) on delete set null,
  ultimo_uso_em    timestamptz,
  revogado_em      timestamptz,
  -- Limite de requisicoes: inicio da janela de 1 minuto e contagem nela.
  janela_inicio    timestamptz,
  janela_contagem  integer not null default 0
);

comment on table public.mcp_tokens is 'Tokens de acesso do servidor MCP (um por clube). Guarda so o hash SHA-256; acessivel apenas pela service role.';
comment on column public.mcp_tokens.token_hash is 'SHA-256 (hex) do token. O token em claro nunca e gravado.';
comment on column public.mcp_tokens.token_prefixo is 'Primeiros caracteres do token, so para identificacao visual.';
comment on column public.mcp_tokens.dono_id_emissao is 'Dono esperado da equipe na emissao; se equipes.dono_id for diferente, o token e rejeitado.';
comment on column public.mcp_tokens.revogado_em is 'Preenchido quando o token e revogado; gerar um novo token limpa o campo.';
comment on column public.mcp_tokens.janela_inicio is 'Inicio da janela de 1 minuto do limite de requisicoes.';
comment on column public.mcp_tokens.janela_contagem is 'Requisicoes contadas na janela atual.';

-- Busca na validacao do token (unico: dois clubes nunca compartilham hash).
create unique index if not exists mcp_tokens_token_hash_uidx
  on public.mcp_tokens (token_hash);

-- ---------------------------------------------------------------------
-- RLS: habilitado e SEM policies (so a service role acessa)
-- ---------------------------------------------------------------------
alter table public.mcp_tokens enable row level security;

-- Defesa em profundidade: o Supabase concede privilegios por padrao a
-- anon/authenticated em tabelas novas do schema public.
revoke all on table public.mcp_tokens from anon, authenticated;

-- ---------------------------------------------------------------------
-- Limite de requisicoes por token (janela fixa de 1 minuto)
--
-- Um unico UPDATE atomico incrementa o contador. p_limite e obrigatorio
-- (o valor vive so no codigo da aplicacao). p_token_hash amarra a cota ao
-- token ja validado na requisicao: token substituido ou revogado nao acha
-- a linha e a funcao devolve permitido = false com retry_after_seg = 0
-- (a aplicacao responde 401). ultimo_uso_em so e gravado quando a janela
-- vira (no maximo 1 vez por minuto).
-- ---------------------------------------------------------------------
create or replace function public.mcp_registrar_uso(
  p_equipe_id uuid,
  p_token_hash text,
  p_limite integer
)
returns table (permitido boolean, restantes integer, retry_after_seg integer)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_agora timestamptz := now();
  v_contagem integer;
  v_inicio timestamptz;
begin
  update public.mcp_tokens t
     set janela_contagem = case
           when t.janela_inicio is null or t.janela_inicio <= v_agora - interval '1 minute'
           then 1 else t.janela_contagem + 1 end,
         ultimo_uso_em = case
           when t.janela_inicio is null or t.janela_inicio <= v_agora - interval '1 minute'
           then v_agora else t.ultimo_uso_em end,
         janela_inicio = case
           when t.janela_inicio is null or t.janela_inicio <= v_agora - interval '1 minute'
           then v_agora else t.janela_inicio end
   where t.equipe_id = p_equipe_id
     and t.token_hash = p_token_hash
     and t.revogado_em is null
  returning t.janela_contagem, t.janela_inicio into v_contagem, v_inicio;

  if not found then
    -- Token revogado, substituido ou inexistente.
    return query select false, 0, 0;
    return;
  end if;

  return query select
    v_contagem <= p_limite,
    greatest(p_limite - v_contagem, 0),
    greatest(1, ceil(extract(epoch from (v_inicio + interval '1 minute' - v_agora)))::integer);
end;
$$;

-- Ninguem alem da service role pode chamar (nem via /rest/v1/rpc).
revoke all on function public.mcp_registrar_uso(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.mcp_registrar_uso(uuid, text, integer) to service_role;

-- PostgREST passa a enxergar a tabela e a funcao novas sem esperar.
notify pgrst, 'reload schema';
