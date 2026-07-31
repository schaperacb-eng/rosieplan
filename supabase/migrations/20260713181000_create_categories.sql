create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category_type text not null
    check (category_type in ('income', 'expense', 'both')),
  created_at timestamp with time zone not null default now(),
  unique (user_id, name)
);

alter table public.categories enable row level security;

create policy "Users can view their own categories"
on public.categories
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create their own categories"
on public.categories
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own categories"
on public.categories
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own categories"
on public.categories
for delete
to authenticated
using ((select auth.uid()) = user_id);
