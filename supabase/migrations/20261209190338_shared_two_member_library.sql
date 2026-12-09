alter table concur_private.catalog_claims
  drop constraint catalog_claims_pkey,
  add primary key (contest_id, email),
  add unique (contest_id, claimed_by);

create function concur_private.restrict_concur_accounts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if lower(old.email) is distinct from lower(new.email) then
      raise exception 'Este e-mail não está autorizado a acessar o Concur.' using errcode = '42501';
    end if;
  end if;
  if not exists (
    select 1 from concur_private.catalog_claims
    where contest_id = 'c0c0c0c0-2026-1220-0000-000000000001' and email = lower(new.email)
  ) then
    raise exception 'Este e-mail não está autorizado a acessar o Concur.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function concur_private.restrict_concur_accounts() from public, anon, authenticated;
create trigger concur_restrict_accounts
before insert or update of email on auth.users
for each row execute function concur_private.restrict_concur_accounts();

create function public.concur_has_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from concur_private.catalog_claims c
    join auth.users u on u.id = c.claimed_by and lower(u.email) = c.email
    where c.contest_id = 'c0c0c0c0-2026-1220-0000-000000000001'
      and u.id = (select auth.uid()) and u.email_confirmed_at is not null
  );
$$;
revoke all on function public.concur_has_access() from public, anon, authenticated;
grant execute on function public.concur_has_access() to authenticated;

create table public.agenda_progress (
  agenda_id uuid not null references public.agenda_items(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  done boolean not null,
  primary key (agenda_id, user_id)
);
alter table public.agenda_progress enable row level security;
grant select, insert, update on public.agenda_progress to authenticated;
create policy "own agenda progress" on public.agenda_progress for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
insert into public.agenda_progress (agenda_id, user_id, done)
select id, user_id, true from public.agenda_items where done;

-- Gate the library, contest catalog and shared agenda on a confirmed invitation.
do $$
declare target text;
begin
  foreach target in array array[
    'materials', 'contests', 'contest_subjects', 'topics', 'wallpapers',
    'user_contests', 'agenda_templates', 'agenda_items', 'agenda_progress'
  ]
  loop
    execute format('create policy "confirmed Concur members" on public.%I
      as restrictive for all to authenticated
      using ((select public.concur_has_access()))
      with check ((select public.concur_has_access()))', target);
  end loop;
end;
$$;

drop policy "cuiaba package requires ownership" on public.materials;
alter policy "materials catalog or owner read" on public.materials using ((select public.concur_has_access()));
create policy "shared contest plans" on public.user_contests for select to authenticated
  using ((select public.concur_has_access()));
create policy "shared agenda entries" on public.agenda_items for select to authenticated
  using ((select public.concur_has_access()));

create or replace function public.copy_contest_agenda()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.contest_id::text, 0));
  insert into public.agenda_items(user_id, contest_id, day, title, details, template_key)
  select new.user_id, t.contest_id, t.day, t.title, t.details, t.id::text
  from public.agenda_templates t
  where t.contest_id = new.contest_id
    and not exists (
      select 1 from public.agenda_items i
      where i.contest_id = t.contest_id and i.template_key = t.id::text
    );
  return new;
end;
$$;

create policy "confirmed members for Concur storage" on storage.objects
  as restrictive for all to authenticated
  using (bucket_id <> 'materiais' or (select public.concur_has_access()))
  with check (bucket_id <> 'materiais' or (select public.concur_has_access()));
create policy "shared Concur material objects" on storage.objects for select to authenticated
  using (
    bucket_id = 'materiais' and (select public.concur_has_access())
    and exists (select 1 from public.materials m where m.storage_path = storage.objects.name)
  );
