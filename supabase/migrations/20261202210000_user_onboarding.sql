-- Setup guide progress, one row per person.
--
-- Run this whole file in the Supabase SQL Editor (Dashboard → SQL → New query).
-- Paste the file, run it once, then refresh RosiePlan.
--
-- What it does:
--   * Creates public.user_onboarding so each person can pause, skip, and resume.
--   * Turns on row level security so people only see their own row.
--   * Records accounts that already exist as dismissed, with prompt_on_login false.
--     The guide does not pop up for them. They can still open Setup guide in the header.
--   * Adds a trigger so accounts created after this file runs are prompted on first login.
--
-- Safe to run again. A second run does not reset anyone who already started the guide.

create table if not exists public.user_onboarding (
  user_id uuid primary key references auth.users (id) on delete cascade,
  prompt_on_login boolean not null default false,
  status text not null default 'not_started',
  current_step text not null default 'welcome',
  acknowledged_steps text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.user_onboarding is
  'Per-person setup guide progress. prompt_on_login is true only for accounts created after the guide shipped.';

comment on column public.user_onboarding.prompt_on_login is
  'When true, the guide opens on its own until the person closes it, skips it, or finishes it.';

comment on column public.user_onboarding.status is
  'not_started, in_progress, paused, completed, or dismissed.';

comment on column public.user_onboarding.acknowledged_steps is
  'Step ids the person has moved past. Data-backed steps can also complete from their records.';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_onboarding_status_check'
  ) then
    alter table public.user_onboarding
      add constraint user_onboarding_status_check
      check (status in ('not_started', 'in_progress', 'paused', 'completed', 'dismissed'));
  end if;
end;
$$;

alter table public.user_onboarding enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'user_onboarding'
      and policyname = 'Users can view their own onboarding'
  ) then
    create policy "Users can view their own onboarding"
      on public.user_onboarding
      for select
      to authenticated
      using ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'user_onboarding'
      and policyname = 'Users can create their own onboarding'
  ) then
    create policy "Users can create their own onboarding"
      on public.user_onboarding
      for insert
      to authenticated
      with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'user_onboarding'
      and policyname = 'Users can update their own onboarding'
  ) then
    create policy "Users can update their own onboarding"
      on public.user_onboarding
      for update
      to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
end;
$$;

revoke all on table public.user_onboarding from anon;
grant select, insert, update on table public.user_onboarding to authenticated;

create or replace function public.set_user_onboarding_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists user_onboarding_set_updated_at on public.user_onboarding;
create trigger user_onboarding_set_updated_at
  before update on public.user_onboarding
  for each row
  execute function public.set_user_onboarding_updated_at();

create or replace function public.handle_new_user_onboarding()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_onboarding (user_id, prompt_on_login, status)
  values (new.id, true, 'not_started')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user_onboarding() from public;
revoke all on function public.handle_new_user_onboarding() from anon, authenticated;

drop trigger if exists on_auth_user_created_onboarding on auth.users;
create trigger on_auth_user_created_onboarding
  after insert on auth.users
  for each row
  execute function public.handle_new_user_onboarding();

-- People who already have an account are not prompted. on conflict does nothing,
-- so a later run will not overwrite someone who has already started the guide.
insert into public.user_onboarding (user_id, prompt_on_login, status, current_step)
select id, false, 'dismissed', 'welcome'
from auth.users
on conflict (user_id) do nothing;

notify pgrst, 'reload schema';
