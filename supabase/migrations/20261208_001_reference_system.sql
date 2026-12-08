-- Project Check reference system (8 Dec 2026). Additive only: new columns,
-- new tables, new functions and triggers. Nothing existing is dropped or altered.

-- 1. Short project ref PC-YY-XXXX
alter table public.projects add column if not exists ref text;
create unique index if not exists projects_ref_key on public.projects (ref);

create or replace function public.pc_random_code(n int default 4)
returns text language plpgsql volatile set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no I, O, 0, 1
  out text := '';
begin
  for i in 1..n loop
    out := out || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return out;
end $$;

create or replace function public.pc_new_project_ref()
returns text language plpgsql volatile set search_path = public as $$
declare candidate text; tries int := 0;
begin
  loop
    candidate := 'PC-' || to_char(now() at time zone 'Europe/London', 'YY') || '-' || public.pc_random_code(4);
    exit when not exists (select 1 from public.projects where ref = candidate);
    tries := tries + 1;
    if tries > 50 then raise exception 'Could not generate a unique project ref'; end if;
  end loop;
  return candidate;
end $$;

-- The ref is always made by the database on insert and can never be changed by a client.
create or replace function public.pc_projects_ref_trigger()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.ref := public.pc_new_project_ref();
  elsif tg_op = 'UPDATE' then
    new.ref := coalesce(old.ref, public.pc_new_project_ref());
  end if;
  return new;
end $$;

drop trigger if exists pc_projects_ref on public.projects;
create trigger pc_projects_ref before insert or update on public.projects
  for each row execute function public.pc_projects_ref_trigger();

-- Give the existing rows a ref (only fills the new empty column).
update public.projects set ref = public.pc_new_project_ref() where ref is null;
alter table public.projects alter column ref set not null;
alter table public.projects add constraint projects_ref_format
  check (ref ~ '^PC-[0-9]{2}-[A-HJ-NP-Z2-9]{4}$');

-- 2. Admin flag (only the service role / SQL editor can set it)
alter table public.profiles add column if not exists is_admin boolean not null default false;

create or replace function public.pc_profiles_admin_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then new.is_admin := false;
    else new.is_admin := old.is_admin; end if;
  end if;
  return new;
end $$;

drop trigger if exists pc_profiles_admin_guard on public.profiles;
create trigger pc_profiles_admin_guard before insert or update on public.profiles
  for each row execute function public.pc_profiles_admin_guard();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- 3. Stage 2 supplier quote refs (team only)
create table if not exists public.supplier_quotes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  stage2_ref text not null unique check (stage2_ref ~ '^PC-[0-9]{2}-[A-HJ-NP-Z2-9]{4}-2[A-Z]$'),
  supplier_name text,
  sent_at timestamptz,
  received_at timestamptz,
  price numeric(12,2),
  notes text,
  created_at timestamptz not null default now()
);

-- stage2_ref is made from the project ref plus the next suffix: -2A, -2B, -2C ...
create or replace function public.pc_supplier_quotes_ref_trigger()
returns trigger language plpgsql set search_path = public as $$
declare base text; n int;
begin
  if new.stage2_ref is null then
    select ref into base from public.projects where id = new.project_id;
    perform pg_advisory_xact_lock(hashtext(new.project_id::text));
    select count(*) into n from public.supplier_quotes where project_id = new.project_id;
    if n >= 26 then raise exception 'Too many supplier quotes for one project'; end if;
    new.stage2_ref := base || '-2' || chr(65 + n);
  end if;
  return new;
end $$;

drop trigger if exists pc_supplier_quotes_ref on public.supplier_quotes;
create trigger pc_supplier_quotes_ref before insert on public.supplier_quotes
  for each row execute function public.pc_supplier_quotes_ref_trigger();

alter table public.supplier_quotes enable row level security;
revoke all on table public.supplier_quotes from anon;
grant select, insert, update, delete on table public.supplier_quotes to authenticated;
create policy "admin only supplier quotes" on public.supplier_quotes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- 4. Client questions log (team only)
create table if not exists public.client_questions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  ref text,
  question text not null,
  asked_at timestamptz not null default now(),
  answer text,
  answered_at timestamptz
);

create or replace function public.pc_client_questions_ref_trigger()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.ref is null then
    select ref into new.ref from public.projects where id = new.project_id;
  end if;
  return new;
end $$;

drop trigger if exists pc_client_questions_ref on public.client_questions;
create trigger pc_client_questions_ref before insert on public.client_questions
  for each row execute function public.pc_client_questions_ref_trigger();

create index if not exists client_questions_ref_idx on public.client_questions (ref);
alter table public.client_questions enable row level security;
revoke all on table public.client_questions from anon;
grant select, insert, update, delete on table public.client_questions to authenticated;
create policy "admin only client questions" on public.client_questions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
