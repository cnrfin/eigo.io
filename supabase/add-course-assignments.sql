-- Which students can see each self-study course (src/lib/self-study). A course
-- appears in a student's Courses tab, and opens, only when it's assigned here.
-- Admins can open every course. Only the server reads it: RLS is on with no policies.
create table if not exists public.course_assignments (
  user_id     uuid        not null references public.profiles(id) on delete cascade,
  course_slug text        not null check (length(course_slug) between 1 and 80),  -- e.g. 'singapore-contract-law'
  assigned_at timestamptz not null default now(),
  assigned_by text,
  primary key (user_id, course_slug)
);
alter table public.course_assignments enable row level security;
