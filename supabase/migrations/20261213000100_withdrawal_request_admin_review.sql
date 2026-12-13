-- Administrative review history for withdrawal requests.
-- This migration does not execute or confirm any payout.

create table if not exists public.withdrawal_request_events (
  id uuid primary key default gen_random_uuid(),
  withdrawal_request_id uuid not null references public.withdrawal_requests(id) on delete cascade,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  from_status text not null
    check (from_status in ('pending','processing','paid','rejected','failed')),
  to_status text not null
    check (to_status in ('pending','processing','paid','rejected','failed')),
  note text
    check (note is null or length(note) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists withdrawal_request_events_request_created_idx
  on public.withdrawal_request_events (withdrawal_request_id, created_at desc);

alter table public.withdrawal_request_events enable row level security;
revoke all on public.withdrawal_request_events from public, anon, authenticated;
grant select, insert on public.withdrawal_request_events to service_role;

-- The server-side service client needs these exact privileges for the invoker RPC.
grant select on public.withdrawal_requests to service_role;
grant update (status, admin_note, updated_at) on public.withdrawal_requests to service_role;

create or replace function public.admin_review_withdrawal_request(
  p_request_id uuid,
  p_actor_user_id uuid,
  p_to_status text,
  p_note text default null
) returns public.withdrawal_requests
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_request public.withdrawal_requests;
  v_from_status text;
  v_note text;
begin
  if p_request_id is null or p_actor_user_id is null then
    raise exception 'request_and_actor_required' using errcode = '22023';
  end if;
  if p_to_status is null or p_to_status not in ('processing','rejected','failed') then
    raise exception 'invalid_review_status' using errcode = '22023';
  end if;

  v_note := nullif(btrim(coalesce(p_note, '')), '');
  if v_note is not null and length(v_note) > 1000 then
    raise exception 'review_note_too_long' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.admin_users a where a.user_id = p_actor_user_id
  ) then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  select * into v_request
  from public.withdrawal_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'withdrawal_request_not_found' using errcode = 'P0002';
  end if;

  v_from_status := v_request.status;
  if not (
    (v_from_status = 'pending' and p_to_status in ('processing','rejected'))
    or
    (v_from_status = 'processing' and p_to_status in ('rejected','failed'))
  ) then
    raise exception 'invalid_status_transition' using errcode = '22023';
  end if;

  update public.withdrawal_requests
  set status = p_to_status,
      admin_note = v_note,
      updated_at = now()
  where id = p_request_id
  returning * into v_request;

  insert into public.withdrawal_request_events (
    withdrawal_request_id, actor_user_id, from_status, to_status, note
  ) values (
    p_request_id, p_actor_user_id, v_from_status, p_to_status, v_note
  );

  return v_request;
end;
$function$;

revoke all on function public.admin_review_withdrawal_request(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_review_withdrawal_request(uuid, uuid, text, text)
  to service_role;
