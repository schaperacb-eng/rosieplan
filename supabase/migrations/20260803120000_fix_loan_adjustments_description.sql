-- =============================================================================
-- Align public.loan_adjustments with RosiePlan application and repo migrations.
--
-- Mismatch: some live databases (including production) were shaped with a legacy
-- `notes text` column on loan_adjustments, while the app and migrations from
-- 20260728100000 onward use `description text` for adjustment labels (e.g.
-- manual balance corrections and opening-balance migration filters).
--
-- This migration adds `description` when missing, backfills from `notes` only
-- where description is still null, and intentionally retains `notes` so
-- nothing is dropped and older tooling or ad-hoc queries keep working.
-- Idempotent; safe when `notes` does not exist or the table is empty.
-- Does not modify any other table.
-- =============================================================================

alter table public.loan_adjustments
  add column if not exists description text;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'loan_adjustments'
      and column_name = 'notes'
  ) then
    update public.loan_adjustments
    set description = notes
    where description is null
      and notes is not null;
  end if;
end;
$$;

notify pgrst, 'reload schema';
