create table if not exists public.meta_data_deletion_requests (
  confirmation_code text primary key,
  status text not null check (status in ('completed')),
  created_at timestamptz not null default now()
);

alter table public.meta_data_deletion_requests enable row level security;
revoke all on table public.meta_data_deletion_requests from anon, authenticated;
