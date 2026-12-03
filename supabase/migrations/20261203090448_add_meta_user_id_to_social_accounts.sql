alter table public.social_accounts
  add column if not exists meta_user_id text;

create index if not exists social_accounts_meta_user_id_idx
  on public.social_accounts (meta_user_id)
  where meta_user_id is not null;
