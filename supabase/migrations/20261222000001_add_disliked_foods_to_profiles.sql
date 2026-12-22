-- Add disliked_foods column to public.profiles and grant authenticated users column-scoped UPDATE access.

alter table public.profiles
  add column if not exists disliked_foods text not null default ''
  check (char_length(disliked_foods) <= 500);

grant update (disliked_foods) on table public.profiles to authenticated;
