-- Wiscape database schema
-- Run this once in Supabase: Dashboard → SQL Editor → New query → paste → Run.

create table if not exists public.notebooks (
  id          uuid primary key,
  user_id     uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title       text not null default 'Untitled notebook',
  icon        text default '📓',
  color       text default '#4e8c74',
  position    double precision not null default 0,
  deleted     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.pages (
  id          uuid primary key,
  user_id     uuid not null references auth.users(id) on delete cascade default auth.uid(),
  notebook_id uuid not null references public.notebooks(id) on delete cascade,
  parent_id   uuid references public.pages(id) on delete set null,
  title       text not null default 'Untitled',
  icon        text default '📄',
  content     text not null default '',
  position    double precision not null default 0,
  deleted     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- synced_at is stamped by the server on every write, so devices with
-- wrong clocks never miss each other's changes when syncing.
alter table public.notebooks add column if not exists synced_at timestamptz not null default now();
alter table public.pages     add column if not exists synced_at timestamptz not null default now();

create or replace function public.stamp_synced_at() returns trigger
language plpgsql as $$
begin
  new.synced_at := now();
  return new;
end $$;

drop trigger if exists notebooks_synced_at on public.notebooks;
create trigger notebooks_synced_at before insert or update on public.notebooks
  for each row execute function public.stamp_synced_at();

drop trigger if exists pages_synced_at on public.pages;
create trigger pages_synced_at before insert or update on public.pages
  for each row execute function public.stamp_synced_at();

create index if not exists pages_user_synced on public.pages(user_id, synced_at);
create index if not exists notebooks_user_synced on public.notebooks(user_id, synced_at);

-- Row Level Security: every user can only ever see and change their own rows.
alter table public.notebooks enable row level security;
alter table public.pages enable row level security;

drop policy if exists "own notebooks" on public.notebooks;
create policy "own notebooks" on public.notebooks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own pages" on public.pages;
create policy "own pages" on public.pages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Let signed-in users reach the tables through the API (row rules above still apply).
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.notebooks, public.pages to authenticated;

-- Private storage bucket for images and attachments.
insert into storage.buckets (id, name, public)
values ('attachments', 'attachments', false)
on conflict (id) do nothing;

-- Files live under attachments/<user_id>/..., only the owner can read or write them.
drop policy if exists "own files read" on storage.objects;
create policy "own files read" on storage.objects for select
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own files write" on storage.objects;
create policy "own files write" on storage.objects for insert
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own files delete" on storage.objects;
create policy "own files delete" on storage.objects for delete
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own files update" on storage.objects;
create policy "own files update" on storage.objects for update
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
