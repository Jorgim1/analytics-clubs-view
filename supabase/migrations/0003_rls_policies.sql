-- =====================================================================
-- HT008 - Row Level Security: policies + view publica (RISCO ALTO)
--
-- Modelo:
--  - anon (visitante): le SO dados contabilizados/publicos; nunca emails,
--    donos, partidas removidas ou com abandono pendente (CA1/CA2).
--  - dono (authenticated papel dono): le tudo dos clubes dele e escreve
--    apenas neles (CA3/RN01).
--  - admin: le e altera tudo (CA4) via is_admin().
--  - service_role (coleta): IGNORA RLS automaticamente (CA5) - sem policy.
--
-- Opcao A: os visitantes leem clubes por uma VIEW publica que expoe apenas
-- colunas seguras (sem dono_id/email/motivo). A tabela `equipes` fica com
-- leitura restrita a dono/admin.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Helper: o usuario logado e dono da equipe? (SECURITY DEFINER)
-- ---------------------------------------------------------------------
create or replace function public.dono_da_equipe(eq uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.equipes
    where id = eq and dono_id = auth.uid() and excluida = false
  );
$$;

grant execute on function public.dono_da_equipe(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- VIEW publica de equipes (Opcao A): so colunas seguras, so identificadas
-- e nao excluidas. Sem dono_id, sem email, sem motivo_pendencia.
-- Views executam com privilegios do owner (contornam RLS da tabela base),
-- por isso a view ja aplica os filtros de visibilidade publica aqui.
-- ---------------------------------------------------------------------
drop view if exists public.equipes_publicas;
create view public.equipes_publicas as
  select
    id,
    club_id,
    nome_oficial,
    nome_cadastro,
    crest_asset_id,
    cor1,
    cor2,
    cor3,
    kit_color1,
    kit_color2,
    kit_color3,
    status_identificacao
  from public.equipes
  where excluida = false
    and status_identificacao = 'identificada';

grant select on public.equipes_publicas to anon, authenticated;

-- =====================================================================
-- perfis
-- =====================================================================
drop policy if exists perfis_select_proprio on public.perfis;
create policy perfis_select_proprio on public.perfis
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists perfis_update_proprio on public.perfis;
create policy perfis_update_proprio on public.perfis
  for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());
-- (anon nao le perfis => emails protegidos - CA2)

-- =====================================================================
-- equipes (tabela): leitura so dono/admin; publico usa a view
-- =====================================================================
drop policy if exists equipes_select_dono_admin on public.equipes;
create policy equipes_select_dono_admin on public.equipes
  for select to authenticated
  using (dono_id = auth.uid() or public.is_admin());

drop policy if exists equipes_update_dono_admin on public.equipes;
create policy equipes_update_dono_admin on public.equipes
  for update to authenticated
  using (public.dono_da_equipe(id) or public.is_admin())
  with check (public.dono_da_equipe(id) or public.is_admin());

drop policy if exists equipes_insert_admin on public.equipes;
create policy equipes_insert_admin on public.equipes
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists equipes_delete_admin on public.equipes;
create policy equipes_delete_admin on public.equipes
  for delete to authenticated
  using (public.is_admin());

-- =====================================================================
-- equipe_club_ids: leitura publica (redirect de /club-id); escrita admin
-- =====================================================================
drop policy if exists equipe_club_ids_select_publico on public.equipe_club_ids;
create policy equipe_club_ids_select_publico on public.equipe_club_ids
  for select to anon, authenticated
  using (true);

drop policy if exists equipe_club_ids_write_admin on public.equipe_club_ids;
create policy equipe_club_ids_write_admin on public.equipe_club_ids
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- =====================================================================
-- partidas (raw): publico le as que tem ao menos um clube contabilizado
-- =====================================================================
drop policy if exists partidas_select_publico on public.partidas;
create policy partidas_select_publico on public.partidas
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.partida_clube pc
      where pc.match_id = partidas.match_id
        and pc.removido = false
        and pc.status_abandono in ('sem_indicio', 'confirmada')
    )
    or public.is_admin()
  );

-- =====================================================================
-- partida_clube
-- =====================================================================
-- Publico: so partidas contabilizadas (CA1/CA2)
drop policy if exists partida_clube_select_publico on public.partida_clube;
create policy partida_clube_select_publico on public.partida_clube
  for select to anon, authenticated
  using (
    removido = false
    and status_abandono in ('sem_indicio', 'confirmada')
  );

-- Dono: ve TODAS as do clube dele (inclui pendentes/removidas para gerenciar)
drop policy if exists partida_clube_select_dono on public.partida_clube;
create policy partida_clube_select_dono on public.partida_clube
  for select to authenticated
  using (public.dono_da_equipe(equipe_id) or public.is_admin());

-- Dono/admin: alteram (corrigir/remover/confirmar - HU007/008/023)
drop policy if exists partida_clube_update_dono_admin on public.partida_clube;
create policy partida_clube_update_dono_admin on public.partida_clube
  for update to authenticated
  using (public.dono_da_equipe(equipe_id) or public.is_admin())
  with check (public.dono_da_equipe(equipe_id) or public.is_admin());
-- insert/delete: so service role (coleta) / nao exposto a authenticated

-- =====================================================================
-- partida_jogador
-- =====================================================================
-- Publico: jogadores das partidas contabilizadas visiveis
drop policy if exists partida_jogador_select_publico on public.partida_jogador;
create policy partida_jogador_select_publico on public.partida_jogador
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.partida_clube pc
      where pc.match_id = partida_jogador.match_id
        and pc.club_id = partida_jogador.club_id
        and pc.removido = false
        and pc.status_abandono in ('sem_indicio', 'confirmada')
    )
  );

-- Dono: ve os jogadores dos clubes dele
drop policy if exists partida_jogador_select_dono on public.partida_jogador;
create policy partida_jogador_select_dono on public.partida_jogador
  for select to authenticated
  using (public.dono_da_equipe(equipe_id) or public.is_admin());

-- Dono/admin: alteram gols/assist por jogador (HU007)
drop policy if exists partida_jogador_update_dono_admin on public.partida_jogador;
create policy partida_jogador_update_dono_admin on public.partida_jogador
  for update to authenticated
  using (public.dono_da_equipe(equipe_id) or public.is_admin())
  with check (public.dono_da_equipe(equipe_id) or public.is_admin());

-- =====================================================================
-- snapshots: leitura publica; escrita so service role
-- =====================================================================
drop policy if exists snapshot_clube_select_publico on public.snapshot_clube;
create policy snapshot_clube_select_publico on public.snapshot_clube
  for select to anon, authenticated
  using (true);

drop policy if exists snapshot_ranking_select_publico on public.snapshot_ranking;
create policy snapshot_ranking_select_publico on public.snapshot_ranking
  for select to anon, authenticated
  using (true);

-- =====================================================================
-- transferencias: envolvidos e admin (HU025/HU039 detalham depois)
-- =====================================================================
drop policy if exists transferencias_select_envolvidos on public.transferencias;
create policy transferencias_select_envolvidos on public.transferencias
  for select to authenticated
  using (
    dono_atual_id = auth.uid()
    or destinatario_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists transferencias_write_envolvidos on public.transferencias;
create policy transferencias_write_envolvidos on public.transferencias
  for all to authenticated
  using (
    dono_atual_id = auth.uid()
    or destinatario_id = auth.uid()
    or public.is_admin()
  )
  with check (
    dono_atual_id = auth.uid()
    or destinatario_id = auth.uid()
    or public.is_admin()
  );
