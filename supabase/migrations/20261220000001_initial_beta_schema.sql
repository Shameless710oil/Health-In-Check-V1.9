-- Health-In-Check Beta Database Schema (Postgres 17 / Supabase)
-- Strict least-privilege grants, RLS on every public table, zero anon grants,
-- and column-scoped profile updates to prevent client-side tier tampering.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Helper Trigger Functions (isolated in non-exposed private schema)
-- ---------------------------------------------------------------------------

create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.set_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  username text not null default 'User' check (char_length(username) <= 60),
  tier text not null default 'FREE'
    check (tier in ('FREE', 'PASS', 'STANDARD', 'ULTRA')),
  tier_expires_at timestamptz,
  stripe_session_id text,
  age smallint check (age is null or (age >= 0 and age <= 150)),
  weight numeric(6, 2) check (weight is null or (weight >= 0 and weight <= 1000)),
  height text not null default '' check (char_length(height) <= 20),
  allergies text not null default '' check (char_length(allergies) <= 500),
  medications text not null default '' check (char_length(medications) <= 500),
  activity_level text not null default 'Moderately Active'
    check (activity_level in ('Sedentary', 'Lightly Active', 'Moderately Active', 'Very Active')),
  goal text not null default 'General Health'
    check (goal in ('General Health', 'Weight Loss', 'Muscle Gain', 'Endurance', 'Tone & Sculpt')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function private.set_updated_at();

create table public.scan_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_scan_id text,
  product_name text not null default 'Scanned Product' check (char_length(product_name) <= 200),
  overall_score smallint not null default 0 check (overall_score >= 0 and overall_score <= 100),
  report_json jsonb not null,
  created_at timestamptz not null default now()
);

create index scan_history_user_created_idx
  on public.scan_history (user_id, created_at desc);

create unique index scan_history_user_client_id_uidx
  on public.scan_history (user_id, client_scan_id)
  where client_scan_id is not null;

create table public.food_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  log_date date not null,
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, log_date)
);

create trigger food_logs_set_updated_at
  before update on public.food_logs
  for each row
  execute function private.set_updated_at();

create table public.daily_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_date date not null default current_date,
  scans_count integer not null default 0 check (scans_count >= 0),
  generations_count integer not null default 0 check (generations_count >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, usage_date)
);

create trigger daily_usage_set_updated_at
  before update on public.daily_usage
  for each row
  execute function private.set_updated_at();

create table public.beta_feedback (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  source text not null default 'authenticated'
    check (source in ('authenticated', 'guest')),
  type text not null check (type in ('BUG', 'FEATURE', 'OTHER')),
  message text not null check (char_length(trim(message)) between 1 and 2000),
  rating smallint not null default 5 check (rating between 1 and 5),
  app_version text not null default '2.0',
  created_at timestamptz not null default now()
);

create index beta_feedback_user_id_idx
  on public.beta_feedback (user_id)
  where user_id is not null;

create index beta_feedback_created_at_idx
  on public.beta_feedback (created_at desc);

create table public.account_deletion_requests (
  id bigint generated always as identity primary key,
  email text not null check (char_length(trim(email)) between 3 and 320),
  reason text not null default '' check (char_length(reason) <= 1000),
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'not_found')),
  created_at timestamptz not null default now()
);

create index account_deletion_requests_status_created_idx
  on public.account_deletion_requests (status, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. Auto-provision Profile on Supabase Auth Signup
-- ---------------------------------------------------------------------------

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  resolved_username text;
begin
  resolved_username := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'User'
  );

  insert into public.profiles (id, email, username)
  values (
    new.id,
    coalesce(new.email, ''),
    left(resolved_username, 60)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- 4. Atomic Daily Usage Increment RPC (SECURITY INVOKER — respects RLS)
-- ---------------------------------------------------------------------------

create or replace function public.increment_daily_usage(
  p_action text,
  p_usage_date date default current_date
)
returns table (scans_count integer, generations_count integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_action not in ('SCAN', 'GENERATE') then
    raise exception 'Invalid usage action: %', p_action using errcode = '22023';
  end if;

  insert into public.daily_usage as du (user_id, usage_date, scans_count, generations_count)
  values (
    v_uid,
    coalesce(p_usage_date, current_date),
    case when p_action = 'SCAN' then 1 else 0 end,
    case when p_action = 'GENERATE' then 1 else 0 end
  )
  on conflict (user_id, usage_date) do update
  set
    scans_count = du.scans_count + case when p_action = 'SCAN' then 1 else 0 end,
    generations_count = du.generations_count + case when p_action = 'GENERATE' then 1 else 0 end,
    updated_at = now()
  returning du.scans_count, du.generations_count
  into scans_count, generations_count;

  return next;
end;
$$;

revoke all on function public.increment_daily_usage(text, date) from public, anon, authenticated;
grant execute on function public.increment_daily_usage(text, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Least-Privilege Grants & Row Level Security
-- ---------------------------------------------------------------------------

-- profiles
alter table public.profiles enable row level security;
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (username, age, weight, height, allergies, medications, activity_level, goal) on table public.profiles to authenticated;
grant select, insert, update, delete on table public.profiles to service_role;

create policy profiles_select_own
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- scan_history
alter table public.scan_history enable row level security;
revoke all on table public.scan_history from public, anon, authenticated;
grant select, insert, delete on table public.scan_history to authenticated;
grant usage, select on sequence public.scan_history_id_seq to authenticated;
grant select, insert, update, delete on table public.scan_history to service_role;
grant usage, select on sequence public.scan_history_id_seq to service_role;

create policy scan_history_select_own
  on public.scan_history
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy scan_history_insert_own
  on public.scan_history
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy scan_history_delete_own
  on public.scan_history
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- food_logs
alter table public.food_logs enable row level security;
revoke all on table public.food_logs from public, anon, authenticated;
grant select, insert, update, delete on table public.food_logs to authenticated;
grant usage, select on sequence public.food_logs_id_seq to authenticated;
grant select, insert, update, delete on table public.food_logs to service_role;
grant usage, select on sequence public.food_logs_id_seq to service_role;

create policy food_logs_select_own
  on public.food_logs
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy food_logs_insert_own
  on public.food_logs
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy food_logs_update_own
  on public.food_logs
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy food_logs_delete_own
  on public.food_logs
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- daily_usage
alter table public.daily_usage enable row level security;
revoke all on table public.daily_usage from public, anon, authenticated;
grant select, insert, update on table public.daily_usage to authenticated;
grant usage, select on sequence public.daily_usage_id_seq to authenticated;
grant select, insert, update, delete on table public.daily_usage to service_role;
grant usage, select on sequence public.daily_usage_id_seq to service_role;

create policy daily_usage_select_own
  on public.daily_usage
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy daily_usage_insert_own
  on public.daily_usage
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy daily_usage_update_own
  on public.daily_usage
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- beta_feedback
alter table public.beta_feedback enable row level security;
revoke all on table public.beta_feedback from public, anon, authenticated;
grant select, insert on table public.beta_feedback to authenticated;
grant usage, select on sequence public.beta_feedback_id_seq to authenticated;
grant select, insert, update, delete on table public.beta_feedback to service_role;
grant usage, select on sequence public.beta_feedback_id_seq to service_role;

create policy beta_feedback_select_own
  on public.beta_feedback
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy beta_feedback_insert_own
  on public.beta_feedback
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id and source = 'authenticated');

-- account_deletion_requests (service_role only — zero anon/authenticated grants)
alter table public.account_deletion_requests enable row level security;
revoke all on table public.account_deletion_requests from public, anon, authenticated;
grant select, insert, update, delete on table public.account_deletion_requests to service_role;
grant usage, select on sequence public.account_deletion_requests_id_seq to service_role;
