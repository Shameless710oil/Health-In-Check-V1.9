-- Beta Tester Allowlist, Invite Access Code & Per-User Manual Cutoff Switch
-- All access control tables are service_role-only (zero anon/authenticated grants)
-- and profiles.access_enabled / profiles.beta_approved are NOT updatable by end users.

alter table public.profiles
  add column if not exists access_enabled boolean not null default true,
  add column if not exists beta_approved boolean not null default false;

-- Preselected beta testers email allowlist (managed by founder in Supabase Table Editor)
create table if not exists public.beta_testers (
  id bigint generated always as identity primary key,
  email text not null unique,
  enabled boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create or replace function private.normalize_beta_tester_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := lower(trim(coalesce(new.email, '')));
  return new;
end;
$$;

drop trigger if exists trg_beta_testers_normalize_email on public.beta_testers;
create trigger trg_beta_testers_normalize_email
  before insert or update on public.beta_testers
  for each row
  execute function private.normalize_beta_tester_email();

alter table public.beta_testers enable row level security;
revoke all on table public.beta_testers from public, anon, authenticated;
grant select, insert, update, delete on table public.beta_testers to service_role;
grant usage, select on sequence public.beta_testers_id_seq to service_role;

-- Global Beta Gate & Invite Access Code control row (1 row, managed in Supabase Table Editor)
create table if not exists public.app_access_settings (
  id integer primary key default 1 check (id = 1),
  beta_gate_enabled boolean not null default true,
  beta_access_code text not null default 'HIC-BETA-2026',
  updated_at timestamptz not null default now()
);

alter table public.app_access_settings enable row level security;
revoke all on table public.app_access_settings from public, anon, authenticated;
grant select, insert, update, delete on table public.app_access_settings to service_role;

insert into public.app_access_settings (id, beta_gate_enabled, beta_access_code)
values (1, true, 'HIC-BETA-2026')
on conflict (id) do nothing;
