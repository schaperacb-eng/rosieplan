-- =============================================================================
-- Asset ↔ Loan many-to-many junction (asset_loans)
-- Migrates legacy assets.loan_id and loans.asset_id relationships.
-- Safe to run multiple times.
-- =============================================================================

create table if not exists public.asset_loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  asset_id uuid not null references public.assets(id) on delete cascade,
  loan_id uuid not null references public.loans(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (asset_id, loan_id)
);

create index if not exists asset_loans_user_id_idx
  on public.asset_loans (user_id);

create index if not exists asset_loans_asset_id_idx
  on public.asset_loans (asset_id);

create index if not exists asset_loans_loan_id_idx
  on public.asset_loans (loan_id);

-- Ownership validation on insert/update
create or replace function public.validate_asset_loan_ownership()
returns trigger
language plpgsql
as $$
begin
  if not exists (
    select 1
    from public.assets
    where id = new.asset_id
      and user_id = new.user_id
  ) then
    raise exception 'Asset not found or access denied.';
  end if;

  if not exists (
    select 1
    from public.loans
    where id = new.loan_id
      and user_id = new.user_id
  ) then
    raise exception 'Loan not found or access denied.';
  end if;

  return new;
end;
$$;

drop trigger if exists asset_loans_validate_ownership on public.asset_loans;
create trigger asset_loans_validate_ownership
before insert or update on public.asset_loans
for each row execute function public.validate_asset_loan_ownership();

-- Migrate legacy assets.loan_id → asset_loans
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'assets'
      and column_name = 'loan_id'
  ) then
    insert into public.asset_loans (user_id, asset_id, loan_id)
    select a.user_id, a.id, a.loan_id
    from public.assets a
    where a.loan_id is not null
      and exists (
        select 1 from public.loans l
        where l.id = a.loan_id
          and l.user_id = a.user_id
      )
    on conflict (asset_id, loan_id) do nothing;
  end if;
end;
$$;

-- Migrate legacy loans.asset_id → asset_loans
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'loans'
      and column_name = 'asset_id'
  ) then
    insert into public.asset_loans (user_id, asset_id, loan_id)
    select l.user_id, l.asset_id, l.id
    from public.loans l
    where l.asset_id is not null
      and exists (
        select 1 from public.assets a
        where a.id = l.asset_id
          and a.user_id = l.user_id
      )
    on conflict (asset_id, loan_id) do nothing;
  end if;
end;
$$;

alter table public.asset_loans enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'asset_loans'
      and policyname = 'Users can view their own asset loans'
  ) then
    create policy "Users can view their own asset loans"
    on public.asset_loans for select to authenticated
    using ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'asset_loans'
      and policyname = 'Users can create their own asset loans'
  ) then
    create policy "Users can create their own asset loans"
    on public.asset_loans for insert to authenticated
    with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'asset_loans'
      and policyname = 'Users can update their own asset loans'
  ) then
    create policy "Users can update their own asset loans"
    on public.asset_loans for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'asset_loans'
      and policyname = 'Users can delete their own asset loans'
  ) then
    create policy "Users can delete their own asset loans"
    on public.asset_loans for delete to authenticated
    using ((select auth.uid()) = user_id);
  end if;
end;
$$;
