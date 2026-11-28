-- ==============================================================================
-- CINE SPARTAN - SCRIPT DE SINCRONIZAÇÃO TOTAL DO ADMIN COM SUPABASE
-- 1. Garante que qualquer visitante (anon) possa LER (SELECT) as configurações
--    ativas de planos (preços, telas, dias de teste) na tabela system_settings
-- 2. Garante constraint UNIQUE no email de profiles para upserts perfeitos
-- 3. Garante controle total (SELECT, INSERT, UPDATE, DELETE) em system_settings,
--    profiles, signup_requests e used_trials
-- ==============================================================================

-- 1. Adicionar constraint UNIQUE em profiles(email) se ainda não existir
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_email_key'
  ) then
    alter table public.profiles add constraint profiles_email_key unique (email);
  end if;
exception when others then
  null;
end $$;

-- 2. Conceder permissões explícitas a anon, authenticated e service_role
grant usage on schema public to anon, authenticated, service_role;

grant all on table public.system_settings to anon, authenticated, service_role;
grant all on table public.profiles to anon, authenticated, service_role;
grant all on table public.signup_requests to anon, authenticated, service_role;
grant all on table public.used_trials to anon, authenticated, service_role;

-- 3. Garantir políticas RLS limpas e não recursivas
alter table public.system_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.signup_requests enable row level security;
alter table public.used_trials enable row level security;

drop policy if exists "allow_all_system_settings" on public.system_settings;
create policy "allow_all_system_settings" on public.system_settings for all using (true) with check (true);

drop policy if exists "allow_all_profiles" on public.profiles;
create policy "allow_all_profiles" on public.profiles for all using (true) with check (true);

drop policy if exists "allow_all_signup_requests" on public.signup_requests;
create policy "allow_all_signup_requests" on public.signup_requests for all using (true) with check (true);

drop policy if exists "allow_all_used_trials" on public.used_trials;
create policy "allow_all_used_trials" on public.used_trials for all using (true) with check (true);
