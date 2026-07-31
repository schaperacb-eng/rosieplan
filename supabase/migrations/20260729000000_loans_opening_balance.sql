-- Add opening_balance as the RosiePlan calculation baseline.
-- Safe to run multiple times. Does not overwrite current_balance.

alter table public.loans
  add column if not exists opening_balance numeric(14, 2);

-- Prefer the balance captured when the loan was first entered into RosiePlan.
-- Legacy setup corrections encoded that baseline as original_balance + adjustment.
update public.loans l
set opening_balance = round(
  (
    l.original_balance + coalesce(
      (
        select la.adjustment_amount
        from public.loan_adjustments la
        where la.loan_id = l.id
          and la.adjustment_type = 'correction'
          and la.description = 'Opening balance adjustment for existing loan setup.'
        order by la.created_at asc
        limit 1
      ),
      0
    )
  )::numeric,
  2
)
where l.opening_balance is null
  and exists (
    select 1
    from public.loan_adjustments la
    where la.loan_id = l.id
      and la.adjustment_type = 'correction'
      and la.description = 'Opening balance adjustment for existing loan setup.'
  );

-- Preserve existing user-entered balances for all other loans.
update public.loans
set opening_balance = current_balance
where opening_balance is null;

-- Remove legacy opening-gap corrections so they are not double-counted against opening_balance.
delete from public.loan_adjustments
where adjustment_type = 'correction'
  and description = 'Opening balance adjustment for existing loan setup.';

alter table public.loans
  alter column opening_balance set default 0;

do $$
begin
  if not exists (select 1 from public.loans where opening_balance is null) then
    alter table public.loans alter column opening_balance set not null;
  end if;
exception when others then
  raise notice 'Skipping NOT NULL enforcement on loans.opening_balance: %', sqlerrm;
end;
$$;

alter table public.loans drop constraint if exists loans_opening_balance_non_negative;
alter table public.loans
  add constraint loans_opening_balance_non_negative
  check (opening_balance >= 0);
