-- Durable, cross-instance rate limiting (replaces in-memory Maps that do not
-- survive or share state across serverless instances).
create table if not exists public.rate_limits (
  bucket text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from public, anon, authenticated;

-- Counts one hit. Returns true while the bucket is still within its limit.
create or replace function public.rate_limit_hit(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_hits integer;
begin
  if p_bucket is null or length(p_bucket) > 200 or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'INVALID_RATE_LIMIT';
  end if;
  insert into public.rate_limits as r (bucket, window_start, hits)
  values (p_bucket, now(), 1)
  on conflict (bucket) do update set
    window_start = case when r.window_start <= now() - make_interval(secs => p_window_seconds) then now() else r.window_start end,
    hits = case when r.window_start <= now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end
  returning hits into v_hits;
  -- Best-effort cleanup of stale buckets (about 1% of calls).
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_limit;
end;
$$;

-- Read-only check, used by the admin login to count only failed attempts.
create or replace function public.rate_limit_blocked(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean language sql security definer set search_path = '' stable as $$
  select exists (
    select 1 from public.rate_limits
    where bucket = p_bucket
      and window_start > now() - make_interval(secs => p_window_seconds)
      and hits >= p_limit
  );
$$;

create or replace function public.rate_limit_clear(p_bucket text)
returns void language sql security definer set search_path = '' as $$
  delete from public.rate_limits where bucket = p_bucket;
$$;

revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
revoke all on function public.rate_limit_blocked(text, integer, integer) from public, anon, authenticated;
revoke all on function public.rate_limit_clear(text) from public, anon, authenticated;
