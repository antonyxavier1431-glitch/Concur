-- Preserve existing rows, but close the former community policies.
alter policy "materials catalog or owner read" on public.materials using (
  public.concur_can_read_owner(user_id)
  and (contest_id is null or exists (select 1 from public.contests c where c.id = contest_id))
);
alter policy "contests read" on public.contests using (
  (owner_id is not null and public.concur_can_read_owner(owner_id))
  or (shared_catalog and (select public.concur_has_access()))
);
alter policy "shared agenda entries" on public.agenda_items using (
  public.concur_can_read_owner(user_id)
  and (contest_id is null or exists (select 1 from public.contests c where c.id = contest_id))
);
-- The former visibility column is retained as data. It does not grant access.
-- Remove tier-based limits without dropping existing schema objects.
create or replace function public.enforce_plan_limits()
returns trigger language plpgsql security definer set search_path = ''
as $$ begin return new; end $$;

alter table public.notes add column topic_id uuid references public.topics(id) on delete set null;
alter table public.flashcards add column topic_id uuid references public.topics(id) on delete set null;
alter table public.error_notebook add column question_id uuid references public.ai_questions(id) on delete set null;
create unique index concur_one_error_per_question on public.error_notebook(user_id,question_id);
create unique index concur_one_review_per_error on public.review_queue(user_id,error_id);

create table public.study_bookmarks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  position integer check (position between 0 and 100000),
  updated_at timestamptz not null default now(),
  primary key (user_id, material_id)
);
alter table public.study_bookmarks enable row level security;
grant select, insert, update, delete on public.study_bookmarks to authenticated;
create policy "own material progress" on public.study_bookmarks for all to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.materials m where m.id = material_id))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.materials m where m.id = material_id));

create table public.question_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  question_id uuid not null references public.ai_questions(id) on delete cascade,
  answer text not null,
  correct boolean not null,
  elapsed_seconds integer not null check (elapsed_seconds between 0 and 86400),
  created_at timestamptz not null default now()
);
alter table public.question_attempts enable row level security;
grant select, insert on public.question_attempts to authenticated;
create policy "own question attempts" on public.question_attempts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.ai_questions q where q.id = question_id));

create function public.concur_answer_question(question_id_input uuid, chosen text, seconds_spent integer)
returns table(correct boolean, answer text, explanation text)
language plpgsql set search_path = ''
as $$
declare item public.ai_questions%rowtype;
declare mistake uuid;
declare score boolean;
begin
  select * into item from public.ai_questions where id = question_id_input and user_id = (select auth.uid());
  if not found or jsonb_typeof(item.options) <> 'array' or not (item.options ? chosen) then
    raise exception 'Questão ou resposta indisponível.';
  end if;
  score := chosen = item.correct_answer;
  insert into public.question_attempts(question_id, answer, correct, elapsed_seconds)
  values (question_id_input, chosen, score, seconds_spent);
  if not score then
    insert into public.error_notebook(user_id, contest_id, subject_id, question, wrong_answer, correct_rule, question_id)
    values (auth.uid(), (select s.contest_id from public.contest_subjects s where s.id = item.subject_id),
      item.subject_id, item.question, chosen, item.explanation, question_id_input)
    on conflict (user_id,question_id) do update set wrong_answer = excluded.wrong_answer, correct_rule = excluded.correct_rule
    returning id into mistake;
    insert into public.review_queue(user_id, subject_id, error_id, due_at)
    values (auth.uid(), item.subject_id, mistake, now() + interval '1 day')
    on conflict (user_id,error_id) do update set due_at = excluded.due_at, success_count = 0;
  end if;
  return query select score, item.correct_answer, item.explanation;
end;
$$;
revoke all on function public.concur_answer_question(uuid,text,integer) from public, anon;
grant execute on function public.concur_answer_question(uuid,text,integer) to authenticated;

create table public.topic_progress (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  done boolean not null default false,
  primary key (user_id, topic_id)
);
alter table public.topic_progress enable row level security;
grant select, insert, update, delete on public.topic_progress to authenticated;
create policy "own topic progress" on public.topic_progress for all to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.topics t where t.id = topic_id))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.topics t where t.id = topic_id));

create policy "add contest subjects" on public.contest_subjects for insert to authenticated with check (
  exists (select 1 from public.contests c where c.id = contest_id
    and (c.owner_id = (select auth.uid()) or (c.shared_catalog and public.concur_has_access())))
);
create policy "add contest topics" on public.topics for insert to authenticated with check (
  exists (select 1 from public.contest_subjects s join public.contests c on c.id = s.contest_id
    where s.id = subject_id and (c.owner_id = (select auth.uid()) or (c.shared_catalog and public.concur_has_access())))
);

create policy "read text of accessible materials" on public.material_chunks for select to authenticated
  using (
    public.concur_can_read_owner(user_id)
    and exists (select 1 from public.materials m where m.id = material_id)
  );
