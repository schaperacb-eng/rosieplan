-- Add debt_type for user-facing debt classification.
-- Keeps loans table name unchanged.

alter table public.loans
  add column if not exists debt_type text;

update public.loans
set debt_type = case
  when loan_type = 'mortgage' then 'mortgage'
  when loan_type in ('vehicle', 'camper_rv') then 'auto_loan'
  when loan_type = 'personal_loan' then 'personal_loan'
  when loan_type = 'student_loan' then 'student_loan'
  when loan_type = 'credit_line' then 'line_of_credit'
  else 'other'
end
where debt_type is null;

alter table public.loans
  alter column debt_type set default 'other';

do $$
begin
  if not exists (select 1 from public.loans where debt_type is null) then
    alter table public.loans alter column debt_type set not null;
  end if;
exception when others then
  raise notice 'Skipping NOT NULL enforcement on loans.debt_type: %', sqlerrm;
end;
$$;

alter table public.loans drop constraint if exists loans_debt_type_check;
alter table public.loans
  add constraint loans_debt_type_check
  check (debt_type in (
    'mortgage',
    'auto_loan',
    'personal_loan',
    'student_loan',
    'credit_card',
    'heloc',
    'line_of_credit',
    'medical',
    'tax_debt',
    'other'
  ));
