-- Family Profiles (Household Members) for Health-In-Check
-- Strict least-privilege grants, RLS on public.family_members, zero anon grants,
-- and per-operation owner-scoped policies matching initial_beta_schema.sql.

create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  relationship text not null default 'Child'
    check (relationship in ('Child', 'Partner', 'Parent', 'Other')),
  avatar_color text not null default 'sky'
    check (avatar_color in ('emerald', 'sky', 'violet', 'amber', 'rose', 'teal')),
  age smallint check (age is null or (age >= 0 and age <= 130)),
  weight numeric(6, 2) check (weight is null or (weight >= 0 and weight <= 1500)),
  height text not null default '' check (char_length(height) <= 20),
  allergies text not null default '' check (char_length(allergies) <= 500),
  medications text not null default '' check (char_length(medications) <= 500),
  disliked_foods text not null default '' check (char_length(disliked_foods) <= 500),
  activity_level text not null default 'Moderately Active'
    check (activity_level in ('Sedentary', 'Lightly Active', 'Moderately Active', 'Very Active')),
  goal text not null default 'General Health'
    check (goal in ('General Health', 'Weight Loss', 'Muscle Gain', 'Endurance', 'Tone & Sculpt')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists family_members_user_created_idx
  on public.family_members (user_id, created_at asc);

drop trigger if exists family_members_set_updated_at on public.family_members;
create trigger family_members_set_updated_at
  before update on public.family_members
  for each row
  execute function private.set_updated_at();

alter table public.family_members enable row level security;
revoke all on table public.family_members from public, anon, authenticated;
grant select, insert, update, delete on table public.family_members to authenticated;
grant select, insert, update, delete on table public.family_members to service_role;

drop policy if exists family_members_select_own on public.family_members;
create policy family_members_select_own
  on public.family_members
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists family_members_insert_own on public.family_members;
create policy family_members_insert_own
  on public.family_members
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists family_members_update_own on public.family_members;
create policy family_members_update_own
  on public.family_members
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists family_members_delete_own on public.family_members;
create policy family_members_delete_own
  on public.family_members
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
