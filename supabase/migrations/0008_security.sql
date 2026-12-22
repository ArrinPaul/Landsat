-- Session revocation, shared rate limits and case-insensitive emails.
-- Safe to re-run. Apply BEFORE deploying the code that reads session_version.

-- Raised on password change or when an admin disables or re-roles an account;
-- tokens carrying an older version are refused.
alter table users add column if not exists session_version int not null default 0;

-- Fixed-window counters shared by every server instance.
create table if not exists rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 0
);
alter table rate_limits enable row level security;

-- Counts one hit and returns true while the caller is within the limit. A single
-- upsert, so concurrent requests cannot both read the old count.
create or replace function hit_rate_limit(p_key text, p_max int, p_window_seconds int)
returns boolean
language sql
set search_path = public
as $$
  insert into rate_limits as r (key, window_start, hits)
  values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window_seconds)
                then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds)
                        then now() else r.window_start end
  returning hits <= p_max;
$$;
revoke execute on function hit_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function hit_rate_limit(text, int, int) to service_role;

-- Stops A@x.com and a@x.com becoming two accounts. Fails, changing nothing, if
-- such duplicates already exist: resolve those by hand first. Find them with
--   select lower(email), count(*) from users group by 1 having count(*) > 1;
update users set email = lower(trim(email)) where email <> lower(trim(email));
create unique index if not exists users_email_lower_idx on users (lower(email));

-- The approved deletion of the rows shared by every signed-out visitor is kept out
-- of this file on purpose: it is run once, after the code that wrote them is gone.
