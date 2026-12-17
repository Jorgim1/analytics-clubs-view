-- =====================================================================
-- Seed do primeiro administrador (rodar manualmente no SQL Editor)
--
-- COMO USAR:
-- 1. Crie o usuario no painel do Supabase: Authentication > Users > Add user
--    (defina email e senha). Isso ja cria o perfil com papel 'dono'.
-- 2. Troque o email abaixo pelo email desse usuario.
-- 3. Rode este script. O usuario passa a ter papel 'admin'.
-- =====================================================================

do $$
declare
  v_email text := 'jorgegb2@gmail.com';
  v_id uuid;
begin
  select id into v_id from auth.users where email = v_email;

  if v_id is null then
    raise exception 'Nenhum usuario em auth.users com email %. Crie o usuario primeiro (Authentication > Users).', v_email;
  end if;

  -- Garante o perfil (caso o trigger nao tenha rodado) e promove a admin.
  insert into public.perfis (id, email, papel)
  values (v_id, v_email, 'admin')
  on conflict (id) do update set papel = 'admin';

  raise notice 'Usuario % promovido a admin.', v_email;
end $$;
