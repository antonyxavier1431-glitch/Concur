alter table public.materials alter column user_id drop not null;
alter table public.materials add column contest_id uuid references public.contests(id);
drop policy "materials owner" on public.materials;
create policy "materials catalog or owner read" on public.materials for select to authenticated using (user_id=(select auth.uid()) or (user_id is null and contest_id is not null));
create policy "materials owner insert" on public.materials for insert to authenticated with check (user_id=(select auth.uid()));
create policy "materials owner update" on public.materials for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy "materials owner delete" on public.materials for delete to authenticated using (user_id=(select auth.uid()));
drop policy "materials storage read" on storage.objects;
create policy "materials storage read" on storage.objects for select to authenticated using (bucket_id='materiais' and ((storage.foldername(name))[1]=(select auth.uid())::text or (storage.foldername(name))[1]='catalog'));