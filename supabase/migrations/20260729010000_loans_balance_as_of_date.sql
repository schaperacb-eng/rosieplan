-- Track when the current balance was last confirmed in RosiePlan.
-- Safe to run multiple times. Does not alter balance columns.

alter table public.loans
  add column if not exists balance_as_of_date date;

update public.loans
set balance_as_of_date = current_date
where balance_as_of_date is null;
