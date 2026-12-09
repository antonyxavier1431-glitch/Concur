create schema if not exists concur_private;
revoke all on schema concur_private from public, anon, authenticated;

create table concur_private.catalog_claims (
  contest_id uuid primary key references public.contests(id),
  email text not null check (email = lower(email)),
  claimed_by uuid references auth.users(id) on delete set null
);

alter table concur_private.catalog_claims enable row level security;
revoke all on table concur_private.catalog_claims from public, anon, authenticated;

-- Only the auth server's completed email confirmation can claim a pending package.
create function concur_private.claim_confirmed_catalog()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.email_confirmed_at is null
    and new.email_confirmed_at is not null
    and old.email = new.email
    and old.confirmation_sent_at is not null
    and new.email_confirmed_at >= old.confirmation_sent_at
  then
    update concur_private.catalog_claims
    set claimed_by = new.id
    where email = lower(new.email) and claimed_by is null;
  end if;
  return new;
end;
$$;

revoke all on function concur_private.claim_confirmed_catalog() from public, anon, authenticated;

create trigger concur_claim_confirmed_catalog
after update of email_confirmed_at on auth.users
for each row execute function concur_private.claim_confirmed_catalog();

create function concur_private.can_read_claimed_catalog(target_contest uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from concur_private.catalog_claims c
    where c.contest_id = target_contest and c.claimed_by = (select auth.uid())
  );
$$;

revoke all on function concur_private.can_read_claimed_catalog(uuid) from public, anon, authenticated;
grant execute on function concur_private.can_read_claimed_catalog(uuid) to authenticated;

alter policy "cuiaba package requires ownership" on public.materials
using (
  case
    when contest_id is distinct from 'c0c0c0c0-2026-1220-0000-000000000001'::uuid then true
    when user_id is not null then user_id = (select auth.uid())
    when drive_file_id is not null and storage_path = '' then concur_private.can_read_claimed_catalog(contest_id)
    else false
  end
);
