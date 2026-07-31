-- Extend assets for loan linking and lifecycle status
alter table public.assets
  add column if not exists loan_id uuid,
  add column if not exists status text;

update public.assets
set status = coalesce(nullif(status, ''), 'active')
where status is null;

alter table public.assets
  alter column status set default 'active';

do $$
begin
  if not exists (select 1 from public.assets where status is null) then
    alter table public.assets alter column status set not null;
  end if;
exception
  when others then
    raise notice 'Skipping NOT NULL enforcement on assets.status: %', sqlerrm;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'assets_loan_id_fkey'
  ) then
    alter table public.assets
      add constraint assets_loan_id_fkey
      foreign key (loan_id) references public.loans(id) on delete set null;
  end if;
end;
$$;

alter table public.assets drop constraint if exists assets_status_check;
alter table public.assets
  add constraint assets_status_check
  check (status in ('active', 'sold', 'archived'));

alter table public.assets drop constraint if exists assets_current_value_non_negative;
alter table public.assets
  add constraint assets_current_value_non_negative
  check (current_value >= 0);

drop trigger if exists assets_set_updated_at on public.assets;
create trigger assets_set_updated_at
before update on public.assets
for each row execute function public.set_updated_at();
