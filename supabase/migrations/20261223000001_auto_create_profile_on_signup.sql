-- Automatically create a public.profiles row whenever a new auth.users account is created
-- (covers both Google OAuth and Email/Password signups) and backfill any missing rows.

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  resolved_name text;
begin
  resolved_name := left(
    coalesce(
      nullif(trim(coalesce(new.raw_user_meta_data->>'username', '')), ''),
      nullif(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), ''),
      nullif(trim(coalesce(new.raw_user_meta_data->>'name', '')), ''),
      'User'
    ),
    60
  );

  insert into public.profiles (id, email, username)
  values (
    new.id,
    lower(trim(coalesce(new.email, ''))),
    resolved_name
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_auth_user();

-- Backfill any existing auth.users who signed up before this trigger existed
insert into public.profiles (id, email, username)
select
  u.id,
  lower(trim(coalesce(u.email, ''))),
  left(
    coalesce(
      nullif(trim(coalesce(u.raw_user_meta_data->>'username', '')), ''),
      nullif(trim(coalesce(u.raw_user_meta_data->>'full_name', '')), ''),
      nullif(trim(coalesce(u.raw_user_meta_data->>'name', '')), ''),
      'User'
    ),
    60
  )
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;
