-- =====================================================================
-- Escudo do clube (evolutiva)
--
-- - equipes.escudo_url: URL publica do escudo (Supabase Storage).
-- - A view publica passa a expor escudo_url (coluna segura).
-- - Bucket publico 'escudos' + policies de Storage:
--     * leitura: publica (qualquer um ve a imagem pela URL).
--     * escrita: apenas dono/admin autenticado (defesa extra; o upload
--       pelo app roda via service role, que ignora RLS).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Coluna do escudo
-- ---------------------------------------------------------------------
alter table public.equipes
  add column if not exists escudo_url text;
comment on column public.equipes.escudo_url is 'URL publica do escudo do clube no Storage (bucket escudos).';

-- ---------------------------------------------------------------------
-- View publica: recria incluindo escudo_url (mantem as colunas seguras)
-- ---------------------------------------------------------------------
drop view if exists public.equipes_publicas;
create view public.equipes_publicas as
  select
    id,
    club_id,
    nome_oficial,
    nome_cadastro,
    crest_asset_id,
    escudo_url,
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

-- ---------------------------------------------------------------------
-- Bucket de escudos (publico para leitura)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('escudos', 'escudos', true)
on conflict (id) do update set public = true;

-- ---------------------------------------------------------------------
-- Policies de Storage (tabela storage.objects) para o bucket 'escudos'
-- ---------------------------------------------------------------------
-- Leitura publica das imagens do bucket.
drop policy if exists escudos_select_publico on storage.objects;
create policy escudos_select_publico on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'escudos');

-- Escrita (upload/substituir/remover) apenas por dono ou admin autenticado.
drop policy if exists escudos_insert_dono_admin on storage.objects;
create policy escudos_insert_dono_admin on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'escudos'
    and (public.is_admin() or public.papel_do_usuario() = 'dono')
  );

drop policy if exists escudos_update_dono_admin on storage.objects;
create policy escudos_update_dono_admin on storage.objects
  for update to authenticated
  using (
    bucket_id = 'escudos'
    and (public.is_admin() or public.papel_do_usuario() = 'dono')
  )
  with check (
    bucket_id = 'escudos'
    and (public.is_admin() or public.papel_do_usuario() = 'dono')
  );

drop policy if exists escudos_delete_dono_admin on storage.objects;
create policy escudos_delete_dono_admin on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'escudos'
    and (public.is_admin() or public.papel_do_usuario() = 'dono')
  );
