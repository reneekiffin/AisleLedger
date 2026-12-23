-- ============================================================================
--  The Wedding Edit: accounts, invitation list and syncing
--
--  Run this once in Supabase: SQL Editor > New query > paste > Run.
--  It is safe to run again later; nothing is duplicated or wiped.
--
--  >>> BEFORE YOU RUN IT: put your own sign in email on the line marked
--  >>> "YOUR EMAIL" just below. That email becomes the owner, the only
--  >>> person who can open the admin page and approve other people.
-- ============================================================================

create table if not exists public.app_admins (
  email text primary key check (email = lower(email))
);

insert into public.app_admins (email)
values (lower('you@example.com'))          -- <<< YOUR EMAIL
on conflict do nothing;

-- ----------------------------------------------------------------------------
--  Who is allowed in
-- ----------------------------------------------------------------------------

-- The invitation list. Someone can sign in with any email, but only emails on
-- this list (or the owner) can read or save anything.
create table if not exists public.approved_emails (
  email    text primary key check (email = lower(email)),
  name     text not null default '',
  note     text not null default '',
  added_at timestamptz not null default now()
);

-- "Request access" submissions from signed in people who are not on the list.
create table if not exists public.access_requests (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  name       text not null default '' check (char_length(name) <= 120),
  message    text not null default '' check (char_length(message) <= 500),
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
--  The planner data
--
--  One row per record in the app (a vendor, a payment, a guest...). The app
--  keeps its own copy on the device and reconciles with these rows, so the
--  shape of the planner can change without ever touching this table.
-- ----------------------------------------------------------------------------

create table if not exists public.planner_rows (
  user_id    uuid not null references auth.users (id) on delete cascade,
  tbl        text not null,
  id         text not null check (char_length(id) <= 80),
  data       jsonb not null default '{}'::jsonb,
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, tbl, id),
  -- Only the stores the app actually has, and no oversized records, so an
  -- approved account cannot be used to fill the database with something else.
  constraint planner_rows_known_table check (tbl in (
    'weddings', 'categories', 'vendors', 'payments', 'paymentSchedule', 'guests',
    'tasks', 'seatingTables', 'weddingParty', 'shopLinks', 'timeline', 'moodboard'
  )),
  constraint planner_rows_size check (octet_length(data::text) <= 100000)
);

create index if not exists planner_rows_feed on public.planner_rows (user_id, updated_at, tbl, id);

-- Stamp every write with the server's clock. Devices read "everything after
-- time X", so the time has to come from one place, not from each phone.
create or replace function public.planner_rows_stamp()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists planner_rows_stamp on public.planner_rows;
create trigger planner_rows_stamp
  before insert or update on public.planner_rows
  for each row execute function public.planner_rows_stamp();

-- A single row that the scheduled "keep awake" ping touches, so a quiet month
-- never lets the free project pause.
create table if not exists public.keep_awake (
  id        int primary key check (id = 1),
  pinged_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
--  Helper checks used by the security rules
-- ----------------------------------------------------------------------------

create or replace function public.current_email()
returns text
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.app_admins a where a.email = public.current_email());
$$;

create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
      or exists (select 1 from public.approved_emails e where e.email = public.current_email());
$$;

-- ----------------------------------------------------------------------------
--  Security rules (row level security)
--
--  Everything is locked by default. The only things opened up are:
--    * an approved person can read and write their OWN planner rows
--    * a signed in person can file and see their OWN access request
--  The invitation list and the owner list have no rules at all, which means
--  nobody can read or change them directly; the owner goes through the
--  admin_* functions further down, which check is_admin() first.
-- ----------------------------------------------------------------------------

alter table public.app_admins      enable row level security;
alter table public.approved_emails enable row level security;
alter table public.access_requests enable row level security;
alter table public.planner_rows    enable row level security;
alter table public.keep_awake      enable row level security;

revoke all on public.app_admins, public.approved_emails, public.access_requests,
              public.planner_rows, public.keep_awake
  from anon, authenticated;

grant select, insert, update, delete on public.planner_rows to authenticated;
grant select, insert, update on public.access_requests to authenticated;

drop policy if exists planner_rows_own on public.planner_rows;
create policy planner_rows_own on public.planner_rows
  for all to authenticated
  using      (user_id = (select auth.uid()) and (select public.is_approved()))
  with check (user_id = (select auth.uid()) and (select public.is_approved()));

drop policy if exists access_requests_own_select on public.access_requests;
create policy access_requests_own_select on public.access_requests
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists access_requests_own_insert on public.access_requests;
create policy access_requests_own_insert on public.access_requests
  for insert to authenticated
  with check (user_id = (select auth.uid()) and email = public.current_email());

drop policy if exists access_requests_own_update on public.access_requests;
create policy access_requests_own_update on public.access_requests
  for update to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and email = public.current_email());

-- ----------------------------------------------------------------------------
--  Functions the app calls
-- ----------------------------------------------------------------------------

-- "Am I allowed in?" Asked right after sign in.
create or replace function public.my_access()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'email',     public.current_email(),
    'approved',  public.is_approved(),
    'admin',     public.is_admin(),
    'requested', exists (select 1 from public.access_requests r where r.user_id = auth.uid())
  );
$$;

-- The change feed: everything of mine after a given point, oldest first.
-- Runs with the caller's own permissions, so the rules above still apply.
create or replace function public.pull_changes(
  p_since timestamptz default null,
  p_tbl   text default null,
  p_id    text default null,
  p_limit int  default 500
)
returns setof public.planner_rows
language sql
stable
as $$
  select *
  from public.planner_rows r
  where r.user_id = auth.uid()
    and (
      p_since is null
      or (r.updated_at, r.tbl, r.id) > (p_since, coalesce(p_tbl, ''), coalesce(p_id, ''))
    )
  order by r.updated_at, r.tbl, r.id
  limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;

-- "Delete my account": removes the sign in and, through the cascades above,
-- every planner row and access request that belonged to it.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- Touched by the scheduled ping. Needs no sign in, and can do nothing else.
create or replace function public.keep_awake()
returns timestamptz
language sql
security definer
set search_path = public
as $$
  insert into public.keep_awake (id, pinged_at) values (1, now())
  on conflict (id) do update set pinged_at = excluded.pinged_at
  returning pinged_at;
$$;

-- ----------------------------------------------------------------------------
--  Owner only functions (the admin page)
-- ----------------------------------------------------------------------------

create or replace function public.admin_overview()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Owner only';
  end if;
  return json_build_object(
    'people', coalesce((
      select json_agg(p order by p.added_at desc)
      from (
        select e.email, e.name, e.note, e.added_at,
               u.id is not null   as has_signed_in,
               u.last_sign_in_at  as last_sign_in_at,
               (select count(*) from public.planner_rows r
                 where r.user_id = u.id and r.tbl = 'weddings' and not r.deleted) as weddings
        from public.approved_emails e
        left join auth.users u on lower(u.email) = e.email
      ) p
    ), '[]'::json),
    'requests', coalesce((
      select json_agg(q order by q.created_at desc)
      from (
        select r.user_id, r.email, r.name, r.message, r.created_at
        from public.access_requests r
        where not exists (select 1 from public.approved_emails e where e.email = lower(r.email))
      ) q
    ), '[]'::json),
    'owners', coalesce((select json_agg(a.email order by a.email) from public.app_admins a), '[]'::json)
  );
end;
$$;

create or replace function public.admin_approve(p_email text, p_name text default '', p_note text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  if not public.is_admin() then
    raise exception 'Owner only';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That does not look like an email address';
  end if;
  insert into public.approved_emails (email, name, note)
  values (v_email, left(coalesce(p_name, ''), 120), left(coalesce(p_note, ''), 300))
  on conflict (email) do update
    set name = case when excluded.name <> '' then excluded.name else public.approved_emails.name end,
        note = case when excluded.note <> '' then excluded.note else public.approved_emails.note end;
  delete from public.access_requests where lower(email) = v_email;
end;
$$;

-- Take someone off the list. Their access stops immediately. With
-- p_erase = true their saved planner is deleted as well; otherwise it is kept
-- (unreachable) in case you approve them again.
create or replace function public.admin_remove(p_email text, p_erase boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  if not public.is_admin() then
    raise exception 'Owner only';
  end if;
  delete from public.approved_emails where email = v_email;
  if p_erase then
    delete from public.planner_rows r
    using auth.users u
    where u.id = r.user_id and lower(u.email) = v_email
      and not exists (select 1 from public.app_admins a where a.email = v_email);
  end if;
end;
$$;

create or replace function public.admin_dismiss_request(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Owner only';
  end if;
  delete from public.access_requests where user_id = p_user_id;
end;
$$;

-- Functions are callable by everyone unless told otherwise, so close them and
-- then open each one to exactly who needs it.
revoke execute on function
  public.current_email(), public.is_admin(), public.is_approved(), public.my_access(),
  public.pull_changes(timestamptz, text, text, int), public.delete_my_account(),
  public.keep_awake(), public.admin_overview(), public.admin_approve(text, text, text),
  public.admin_remove(text, boolean), public.admin_dismiss_request(uuid)
from public, anon, authenticated;

grant execute on function
  public.current_email(), public.is_admin(), public.is_approved(), public.my_access(),
  public.pull_changes(timestamptz, text, text, int), public.delete_my_account(),
  public.admin_overview(), public.admin_approve(text, text, text),
  public.admin_remove(text, boolean), public.admin_dismiss_request(uuid)
to authenticated;

grant execute on function public.keep_awake() to anon, authenticated;

-- Pin where these three look names up, so nothing a caller sets can redirect
-- them. (The others declare it inline above.)
alter function public.current_email() set search_path = public;
alter function public.pull_changes(timestamptz, text, text, int) set search_path = public;
alter function public.planner_rows_stamp() set search_path = public;
