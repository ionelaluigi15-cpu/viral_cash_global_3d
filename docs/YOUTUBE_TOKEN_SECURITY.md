# YouTube OAuth token security — TEST

## Required environment variable

Create a 32-byte encryption key locally:

```bash
openssl rand -base64 32
```

Add the output to the Vercel **TEST project only** as:

- Name: `YOUTUBE_TOKEN_ENCRYPTION_KEY`
- Environment: Preview (and Production only if the TEST project deploys to Production)
- Value: the generated base64 string

Do not commit the value, paste it into chat, or expose it with a `NEXT_PUBLIC_` prefix.

## Database migration

Apply `supabase/migrations/202612010001_youtube_oauth_token_vault.sql` to the TEST Supabase project before deploying this branch. The migration creates a separate token table, enables RLS, revokes browser-role privileges, grants access only to `service_role`, and adds a provider account ID column to social profiles.

## Verification

1. Deploy the feature branch to a Vercel Preview deployment.
2. Connect YouTube again and confirm the callback returns `youtube=connected`.
3. Verify that one row exists in `public.social_oauth_tokens` for the authenticated user and platform.
4. Confirm token columns contain encrypted values (prefix `v1.`), never raw OAuth tokens.
5. Confirm the authenticated browser role cannot select from `social_oauth_tokens`.

Do not copy OAuth tokens or encryption-key values into logs, screenshots, issues, or chat.
