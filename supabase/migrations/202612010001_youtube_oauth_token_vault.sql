-- Store provider credentials separately from user-readable social profile rows.
-- Access is restricted to the service_role; never grant browser roles access.
create table if not exists public.social_oauth_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null,
  encrypted_access_token text not null,
  encrypted_refresh_token text,
  token_type text,
  scope text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint social_oauth_tokens_user_platform_key unique (user_id, platform),
  constraint social_oauth_tokens_platform_check check (platform in ('youtube'))
);

alter table public.social_oauth_tokens enable row level security;
revoke all on table public.social_oauth_tokens from anon, authenticated;
grant all on table public.social_oauth_tokens to service_role;

alter table public.social_accounts
  add column if not exists provider_account_id text;

create index if not exists social_accounts_provider_account_id_idx
  on public.social_accounts (platform, provider_account_id)
  where provider_account_id is not null;
