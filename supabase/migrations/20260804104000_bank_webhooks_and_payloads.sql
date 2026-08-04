-- Phase A: webhooks, provider payloads (service-only), and sync audit events.
-- Raw JSON is for debugging/reconciliation; not exposed to authenticated users.

create table if not exists public.plaid_webhook_events (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null,
  plaid_item_id text null,
  internal_plaid_item_id uuid null references public.plaid_items (id) on delete set null,
  webhook_type text not null,
  webhook_code text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz null,
  processing_error text null
);

comment on table public.plaid_webhook_events is
  'Idempotent Plaid webhook log; service_role only (no authenticated policies).';

create unique index if not exists plaid_webhook_events_idempotency_uidx
  on public.plaid_webhook_events (idempotency_key);

create index if not exists plaid_webhook_events_internal_plaid_item_id_idx
  on public.plaid_webhook_events (internal_plaid_item_id)
  where internal_plaid_item_id is not null;

alter table public.plaid_webhook_events enable row level security;

create table if not exists public.imported_transaction_provider_payloads (
  imported_transaction_id uuid primary key references public.imported_transactions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null,
  payload jsonb not null,
  payload_sha256 text not null,
  received_at timestamptz not null default now(),
  redacted boolean not null default true
);

comment on table public.imported_transaction_provider_payloads is
  'Redacted provider JSON for support/sync debugging; service_role reads only.';

alter table public.imported_transaction_provider_payloads drop constraint if exists imported_transaction_provider_payloads_provider_check;
alter table public.imported_transaction_provider_payloads
  add constraint imported_transaction_provider_payloads_provider_check
  check (provider in ('plaid', 'fixture', 'manual_import'));

create index if not exists imported_transaction_provider_payloads_user_id_idx
  on public.imported_transaction_provider_payloads (user_id);

alter table public.imported_transaction_provider_payloads enable row level security;

create table if not exists public.imported_transaction_sync_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  imported_transaction_id uuid not null references public.imported_transactions (id) on delete cascade,
  event_kind text not null,
  provider_lifecycle_before text null,
  provider_lifecycle_after text null,
  amount_before numeric(14, 2) null,
  amount_after numeric(14, 2) null,
  occurred_at timestamptz not null default now(),
  sync_batch_id uuid null
);

comment on table public.imported_transaction_sync_events is
  'Provider sync history including post-commit amount changes (needs_review workflow).';

alter table public.imported_transaction_sync_events drop constraint if exists imported_transaction_sync_events_event_kind_check;
alter table public.imported_transaction_sync_events
  add constraint imported_transaction_sync_events_event_kind_check
  check (
    event_kind in (
      'upserted',
      'modified',
      'removed',
      'superseded',
      'amount_changed_after_commit'
    )
  );

create index if not exists imported_transaction_sync_events_txn_idx
  on public.imported_transaction_sync_events (imported_transaction_id, occurred_at desc);

create index if not exists imported_transaction_sync_events_user_id_idx
  on public.imported_transaction_sync_events (user_id);

alter table public.imported_transaction_sync_events enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transaction_sync_events'
      and policyname = 'Users can view their own imported transaction sync events'
  ) then
    create policy "Users can view their own imported transaction sync events"
    on public.imported_transaction_sync_events for select to authenticated
    using (user_id = (select auth.uid()));
  end if;
end;
$$;

-- Inserts/updates: service_role only (sync jobs). No authenticated INSERT policy.

-- No authenticated policies on plaid_webhook_events or imported_transaction_provider_payloads.
