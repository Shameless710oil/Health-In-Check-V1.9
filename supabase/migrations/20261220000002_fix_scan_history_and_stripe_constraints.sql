-- Fix scan_history ON CONFLICT target for PostgREST (requires non-partial unique constraint)
-- and add partial unique index on profiles.stripe_session_id to prevent cross-account replay.

drop index if exists public.scan_history_user_client_id_uidx;

alter table public.scan_history
  add constraint scan_history_user_client_id_key unique (user_id, client_scan_id);

create unique index if not exists profiles_stripe_session_id_uidx
  on public.profiles (stripe_session_id)
  where stripe_session_id is not null;
