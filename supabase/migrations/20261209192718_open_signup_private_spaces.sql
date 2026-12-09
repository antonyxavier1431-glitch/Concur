drop trigger concur_restrict_accounts on auth.users;
drop function concur_private.restrict_concur_accounts();

create function public.concur_email_confirmed()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users
    where id = (select auth.uid()) and email_confirmed_at is not null
  );
$$;
revoke all on function public.concur_email_confirmed() from public, anon, authenticated;
grant execute on function public.concur_email_confirmed() to authenticated;

-- The owner and the two confirmed members may read their respective spaces.
-- A null owner identifies content curated for the shared library.
create function public.concur_can_read_owner(owner_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(owner_id = (select auth.uid()), false) or (
    (select public.concur_has_access()) and (
      owner_id is null or exists (
        select 1 from concur_private.catalog_claims c
        join auth.users u on u.id = c.claimed_by and lower(u.email) = c.email
        where c.contest_id = 'c0c0c0c0-2026-1220-0000-000000000001'
          and c.claimed_by = owner_id and u.email_confirmed_at is not null
      )
    )
  );
$$;
revoke all on function public.concur_can_read_owner(uuid) from public, anon, authenticated;
grant execute on function public.concur_can_read_owner(uuid) to authenticated;

alter table public.contests
  add column owner_id uuid references auth.users(id) on delete set null,
  add column shared_catalog boolean not null default false;
alter table public.contests alter column owner_id set default auth.uid();
update public.contests set shared_catalog = true
where id = 'c0c0c0c0-2026-1220-0000-000000000001';

do $$
declare target text;
begin
  foreach target in array array[
    'materials', 'contests', 'contest_subjects', 'topics', 'wallpapers',
    'user_contests', 'agenda_templates', 'agenda_items', 'agenda_progress'
  ] loop
    execute format('alter policy "confirmed Concur members" on public.%I
      using ((select public.concur_email_confirmed()))
      with check ((select public.concur_email_confirmed()))', target);
  end loop;
end;
$$;

alter policy "contests read" on public.contests using (
  (owner_id is not null and public.concur_can_read_owner(owner_id))
  or (shared_catalog and (select public.concur_has_access()))
);
create policy "create personal contests" on public.contests for insert to authenticated
  with check (owner_id = (select auth.uid()) and not shared_catalog);
alter policy "contest_subjects read" on public.contest_subjects using (
  exists (select 1 from public.contests c where c.id = contest_id)
);
alter policy "topics read" on public.topics using (
  exists (select 1 from public.contest_subjects s where s.id = subject_id)
);
alter policy "wallpapers read" on public.wallpapers using (
  exists (select 1 from public.contests c where c.id = contest_id)
);
alter policy "agenda templates read" on public.agenda_templates using (
  exists (select 1 from public.contests c where c.id = contest_id)
);

alter policy "materials catalog or owner read" on public.materials using (
  public.concur_can_read_owner(user_id)
  and (contest_id is null or exists (select 1 from public.contests c where c.id = contest_id))
);
alter policy "shared contest plans" on public.user_contests using (public.concur_can_read_owner(user_id));
alter policy "user_contests owner" on public.user_contests with check (
  user_id = (select auth.uid()) and exists (select 1 from public.contests c where c.id = contest_id)
);
alter policy "shared agenda entries" on public.agenda_items using (public.concur_can_read_owner(user_id));
alter policy "own agenda progress" on public.agenda_progress with check (
  user_id = (select auth.uid()) and exists (select 1 from public.agenda_items a where a.id = agenda_id)
);

alter policy "confirmed members for Concur storage" on storage.objects
  using (bucket_id <> 'materiais' or (select public.concur_email_confirmed()))
  with check (bucket_id <> 'materiais' or (select public.concur_email_confirmed()));
alter policy "materials storage read" on storage.objects using (
  bucket_id = 'materiais' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or ((storage.foldername(name))[1] = 'catalog' and (select public.concur_has_access()))
  )
);
alter policy "shared Concur material objects" on storage.objects using (
  bucket_id = 'materiais' and exists (
    select 1 from public.materials m
    where m.storage_path = storage.objects.name and m.user_id is not null
      and (storage.foldername(storage.objects.name))[1] = m.user_id::text
  )
);
