create table public.agenda_templates (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests(id) on delete cascade,
  day date not null,
  title text not null,
  details text,
  unique(contest_id,day,title)
);
alter table public.agenda_templates enable row level security;
create policy "agenda templates read" on public.agenda_templates for select to authenticated using (true);
grant select on public.agenda_templates to authenticated;
create or replace function public.copy_contest_agenda() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.agenda_items(user_id,contest_id,day,title,details,template_key)
  select new.user_id,t.contest_id,t.day,t.title,t.details,t.id::text from public.agenda_templates t where t.contest_id=new.contest_id;
  return new;
end $$;
create trigger after_user_contest_insert after insert on public.user_contests for each row execute function public.copy_contest_agenda();
revoke all on function public.copy_contest_agenda() from public,anon,authenticated;
create or replace function public.enforce_plan_limits() returns trigger language plpgsql security definer set search_path=public as $$
declare current_limit integer; current_count integer;
begin
  if tg_table_name='user_contests' then
    select p.contest_limit into current_limit from public.profiles u join public.plans p on p.id=u.plan_id where u.id=new.user_id;
    select count(*) into current_count from public.user_contests where user_id=new.user_id and (tg_op='INSERT' or id<>new.id);
  elsif tg_table_name='cycles' then
    select p.cycle_limit into current_limit from public.profiles u join public.plans p on p.id=u.plan_id where u.id=new.user_id;
    select count(*) into current_count from public.cycles where user_id=new.user_id and (tg_op='INSERT' or id<>new.id);
  end if;
  if current_limit is not null and current_count>=current_limit then raise exception 'Limite do plano atingido'; end if;
  return new;
end $$;
create trigger user_contest_plan_limit before insert on public.user_contests for each row execute function public.enforce_plan_limits();
create trigger cycles_plan_limit before insert on public.cycles for each row execute function public.enforce_plan_limits();
revoke all on function public.enforce_plan_limits() from public,anon,authenticated;
