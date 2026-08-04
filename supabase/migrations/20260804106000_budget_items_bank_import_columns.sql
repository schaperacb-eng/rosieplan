-- Phase A: budget_items columns for bank import commit/match linkage.
-- Commit (app layer): actual_amount from imported signed amount, budget_amount = 0 for new rows.
-- Match: preserve existing budget_amount on matched budget_items (no column changes here).

alter table public.budget_items
  add column if not exists source text not null default 'manual',
  add column if not exists imported_transaction_id uuid null,
  add column if not exists imported_transaction_split_id uuid null;

comment on column public.budget_items.source is
  'manual or bank_import. Bank rows link back to imported_transactions for dedup.';
comment on column public.budget_items.imported_transaction_id is
  'Set for single-line commit from bank import. At most one budget_item per import.';
comment on column public.budget_items.imported_transaction_split_id is
  'Set for split commit lines. At most one budget_item per split.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'budget_items_imported_transaction_id_fkey'
  ) then
    alter table public.budget_items
      add constraint budget_items_imported_transaction_id_fkey
      foreign key (imported_transaction_id)
      references public.imported_transactions (id)
      on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'budget_items_imported_transaction_split_id_fkey'
  ) then
    alter table public.budget_items
      add constraint budget_items_imported_transaction_split_id_fkey
      foreign key (imported_transaction_split_id)
      references public.imported_transaction_splits (id)
      on delete set null;
  end if;
exception
  when others then
    raise notice 'Skipping budget_items bank import FKs: %', sqlerrm;
end;
$$;

alter table public.budget_items drop constraint if exists budget_items_source_check;
alter table public.budget_items
  add constraint budget_items_source_check
  check (source in ('manual', 'bank_import'));

alter table public.budget_items drop constraint if exists budget_items_bank_import_link_exclusive_check;
alter table public.budget_items
  add constraint budget_items_bank_import_link_exclusive_check
  check (
    not (
      imported_transaction_id is not null
      and imported_transaction_split_id is not null
    )
  );

create unique index if not exists budget_items_imported_transaction_uidx
  on public.budget_items (imported_transaction_id)
  where imported_transaction_id is not null;

create unique index if not exists budget_items_imported_transaction_split_uidx
  on public.budget_items (imported_transaction_split_id)
  where imported_transaction_split_id is not null;

create index if not exists budget_items_source_idx
  on public.budget_items (source)
  where source = 'bank_import';

notify pgrst, 'reload schema';
