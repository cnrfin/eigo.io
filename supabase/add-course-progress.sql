-- Progress through the self-study courses (src/lib/self-study), shared by eigo.io
-- and the teacher's private lesson page. One row per student, course and lesson.
-- Only the server reads it: RLS is on with no policies.
create table if not exists public.course_progress (
  user_id        uuid        not null references public.profiles(id) on delete cascade,
  course_id      text        not null check (length(course_id) between 1 and 40),  -- e.g. 'sg-contract'
  lesson         smallint    not null check (lesson between 1 and 200),
  slide          smallint    check (slide between 0 and 200),   -- where they stopped; null when finished
  score          smallint    check (score >= 0),                -- latest quiz result, done alone
  total          smallint    check (total > 0 and score <= total),
  self_done_at   timestamptz,                                   -- finished alone on eigo.io
  lesson_done_at timestamptz,                                   -- marked as done in a live lesson
  updated_at     timestamptz not null default now(),
  primary key (user_id, course_id, lesson)
);
alter table public.course_progress enable row level security;

-- For the lesson page, next to teacher.save_note and teacher.save_phrase (postgres only).
create or replace function teacher.get_progress(p_user uuid, p_course text)
returns table(lesson smallint, slide smallint, score smallint, total smallint, self_done boolean, lesson_done boolean)
language sql stable security definer set search_path to 'public' as $$
  select c.lesson, c.slide, c.score, c.total, c.self_done_at is not null, c.lesson_done_at is not null
  from course_progress c where c.user_id = p_user and c.course_id = p_course order by c.lesson;
$$;

create or replace function teacher.set_lesson_done(p_user uuid, p_course text, p_lesson int, p_done boolean)
returns void language sql security definer set search_path to 'public' as $$
  insert into course_progress (user_id, course_id, lesson, lesson_done_at)
  values (p_user, p_course, p_lesson, case when p_done then now() end)
  on conflict (user_id, course_id, lesson)
  do update set lesson_done_at = excluded.lesson_done_at, updated_at = now();
$$;

revoke all on function teacher.get_progress(uuid, text) from public;
revoke all on function teacher.set_lesson_done(uuid, text, int, boolean) from public;
