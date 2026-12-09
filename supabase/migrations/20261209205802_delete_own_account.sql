create function public.concur_delete_own_account(confirmation text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare account uuid := auth.uid();
begin
  if account is null or confirmation is distinct from 'EXCLUIR' or not exists (
    select 1 from auth.sessions s where s.user_id = account
    and s.id::text = auth.jwt()->>'session_id'
    and s.created_at >= now() - interval '5 minutes'
  ) then
    raise exception 'Entre novamente e confirme a exclusão da sua conta.';
  end if;
  if exists (select 1 from storage.objects o where o.owner_id = account::text) then
    raise exception 'Remova seus arquivos do armazenamento antes de excluir a conta.';
  end if;

  -- Preserve only the structural contest if another user still references it.
  -- Erase its personal description and prevent it from entering the shared catalog.
  update public.contests set title = 'Concurso excluído', role = '', organizer = null, area = null,
    exam_at = null, salary = null, details = '{}', owner_id = null
  where owner_id = account and not shared_catalog;
  delete from auth.users where id = account;
end;
$$;
revoke all on function public.concur_delete_own_account(text) from public, anon, authenticated;
grant execute on function public.concur_delete_own_account(text) to authenticated;
