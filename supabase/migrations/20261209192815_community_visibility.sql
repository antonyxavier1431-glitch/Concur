alter table public.materials
  add column visibility text not null default 'private'
    check (visibility in ('private', 'public') and (visibility = 'private' or user_id is not null));
alter table public.contests
  add column visibility text not null default 'private'
    check (visibility in ('private', 'public') and (visibility = 'private' or not shared_catalog));
alter table public.agenda_items
  add column visibility text not null default 'private'
    check (visibility in ('private', 'public') and (visibility = 'private' or template_key is null));

-- Restrictive policies still require a confirmed Concur account.
alter policy "materials catalog or owner read" on public.materials using (
  (visibility = 'public' or public.concur_can_read_owner(user_id))
  and (contest_id is null or exists (select 1 from public.contests c where c.id = contest_id))
);
alter policy "contests read" on public.contests using (
  visibility = 'public'
  or (owner_id is not null and public.concur_can_read_owner(owner_id))
  or (shared_catalog and (select public.concur_has_access()))
);
alter policy "shared agenda entries" on public.agenda_items using (
  (visibility = 'public' or public.concur_can_read_owner(user_id))
  and (contest_id is null or exists (select 1 from public.contests c where c.id = contest_id))
);
