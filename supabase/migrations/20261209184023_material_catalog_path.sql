alter table public.materials
  add column if not exists catalog_path text[] not null default '{}';

-- The paid Cuiabá package is visible only to its assigned owner.
create policy "cuiaba package requires ownership" on public.materials
  as restrictive for select to authenticated
  using (
    contest_id is distinct from 'c0c0c0c0-2026-1220-0000-000000000001'::uuid
    or user_id = (select auth.uid())
  );
