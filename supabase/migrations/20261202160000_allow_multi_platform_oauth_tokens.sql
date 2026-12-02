alter table public.social_oauth_tokens
  drop constraint if exists social_oauth_tokens_platform_check;

alter table public.social_oauth_tokens
  add constraint social_oauth_tokens_platform_check
  check (platform in ('youtube', 'instagram', 'tiktok', 'facebook'));
