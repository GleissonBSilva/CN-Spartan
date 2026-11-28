-- ==============================================================================
-- CINE SPARTAN - SCRIPT DEFINITIVO DE LIMPEZA E CORREÇÃO DO SUPABASE
-- Remove 100% de qualquer policy existente (com ou sem acento) via loop dinâmico
-- Elimina a recursão 42P17 e libera leitura/escrita para o Painel Admin e APK
-- ==============================================================================

-- 1. Dropar DINAMICAMENTE todas as políticas existentes nas tabelas do sistema
do $$
declare
  pol record;
begin
  for pol in (
    select policyname, tablename 
    from pg_policies 
    where schemaname = 'public' 
      and tablename in ('profiles', 'system_settings', 'signup_requests', 'used_trials')
  ) loop
    execute format('drop policy if exists %I on public.%I', pol.policyname, pol.tablename);
  end loop;
end $$;

-- 2. Corrigir a função is_admin() para checar apenas o e-mail do JWT (SEM consultar profiles)
-- Isso elimina na raiz qualquer possibilidade futura de recursão infinita
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'gleisson1984@gmail.com';
$$;

-- 3. Garantir a tabela signup_requests para o fluxo de cadastro do APK
create table if not exists public.signup_requests (
  id uuid default gen_random_uuid() primary key,
  full_name text not null,
  email text not null,
  phone text,
  password_hash_or_temp text,
  plan_id text,
  status text default 'pending',
  created_at timestamptz default now()
);

-- 4. Remover a trava de chave estrangeira que impedia criar perfis diretamente
alter table public.profiles alter column id set default gen_random_uuid();
alter table public.profiles drop constraint if exists profiles_id_fkey;

-- 5. Criar políticas limpas SEM recursão
create policy "allow_all_profiles" on public.profiles for all using (true) with check (true);
create policy "allow_all_system_settings" on public.system_settings for all using (true) with check (true);
create policy "allow_all_signup_requests" on public.signup_requests for all using (true) with check (true);

-- 6. Ativar RLS e conceder permissões aos papéis da aplicação
alter table public.profiles enable row level security;
alter table public.system_settings enable row level security;
alter table public.signup_requests enable row level security;

grant usage on schema public to anon, authenticated, service_role;
grant all on table public.profiles to anon, authenticated, service_role;
grant all on table public.system_settings to anon, authenticated, service_role;
grant all on table public.signup_requests to anon, authenticated, service_role;
