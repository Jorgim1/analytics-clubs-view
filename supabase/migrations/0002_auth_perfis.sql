-- =====================================================================
-- Auth e perfis (fundacao da Fase 3 - pre-requisito de HU001/HU004)
--
-- - Todo usuario criado em auth.users ganha automaticamente um registro
--   em public.perfis com papel 'dono' (CA1).
-- - is_admin() fica disponivel para policies RLS (HT008) e checagens (CA2).
-- - Nao ha caminho de auto-promocao a admin: so o seed (seed_admin.sql) ou
--   um admin ja existente promove alguem.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Cria o perfil quando um usuario e criado no Auth (CA1)
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.perfis (id, email, papel)
  values (new.id, new.email, 'dono')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- is_admin(): true se o usuario logado tem papel admin (CA2)
-- Usada nas policies RLS (HT008) e em checagens server-side.
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.perfis
    where id = auth.uid() and papel = 'admin'
  );
$$;

grant execute on function public.is_admin() to authenticated, anon;

-- ---------------------------------------------------------------------
-- papel_do_usuario(): papel do usuario logado (util no app)
-- ---------------------------------------------------------------------
create or replace function public.papel_do_usuario()
returns papel_usuario
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select papel from public.perfis where id = auth.uid();
$$;

grant execute on function public.papel_do_usuario() to authenticated;

-- ---------------------------------------------------------------------
-- Mantem perfis.atualizado_em em cada update
-- ---------------------------------------------------------------------
create or replace function public.touch_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists perfis_touch_atualizado on public.perfis;
create trigger perfis_touch_atualizado
  before update on public.perfis
  for each row execute function public.touch_atualizado_em();
