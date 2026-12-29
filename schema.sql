-- Run in the Supabase SQL editor for a new project.
create table if not exists public.worship_libraries (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 1 check (revision > 0),
  document jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.worship_libraries enable row level security;
revoke all on public.worship_libraries from anon;
grant select, insert, update, delete on public.worship_libraries to authenticated;
create policy "Read own library" on public.worship_libraries
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Create own library" on public.worship_libraries
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own library" on public.worship_libraries
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Delete own library" on public.worship_libraries
  for delete to authenticated using ((select auth.uid()) = user_id);
create or replace function public.touch_worship_library()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end;
$$;
drop trigger if exists touch_worship_library on public.worship_libraries;
create trigger touch_worship_library before update on public.worship_libraries
  for each row execute function public.touch_worship_library();
