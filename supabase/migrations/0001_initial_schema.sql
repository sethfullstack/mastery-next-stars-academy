-- MASTERY v0.1 — core schema for Next Stars Academy.
-- Run this migration in the Supabase SQL editor or through the Supabase CLI.

create extension if not exists pgcrypto;

create type public.app_role as enum ('admin', 'educator', 'learner');
create type public.package_tier as enum ('core', 'extended', 'complete');
create type public.learner_status as enum ('active', 'paused', 'completed', 'archived');
create type public.assessment_kind as enum ('interests', 'baseline', 'quiz', 'test', 'homework', 'problem_set', 'project');
create type public.assessment_status as enum ('draft', 'published', 'archived');
create type public.question_kind as enum ('single_choice', 'multiple_choice', 'ordering', 'short_answer', 'long_answer', 'file_upload');
create type public.assignment_status as enum ('assigned', 'in_progress', 'submitted', 'graded', 'overdue', 'cancelled');
create type public.submission_status as enum ('in_progress', 'submitted', 'graded', 'returned', 'void');

create sequence public.learner_code_seq start 1 increment 1;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role public.app_role not null default 'learner',
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.learners (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  learner_code text not null unique,
  learner_name text not null,
  learner_email text not null,
  parent_guardian_name text not null,
  parent_email text not null,
  parent_phone text not null,
  grade smallint not null check (grade between 10 and 12),
  package_tier public.package_tier not null,
  account_status public.learner_status not null default 'active',
  onboarding_completed_at timestamptz,
  baseline_completed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index learners_learner_name_idx on public.learners using gin (to_tsvector('simple', learner_name));
create index learners_status_idx on public.learners(account_status);

create table public.learner_learning_profiles (
  learner_id uuid primary key references public.learners(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  interests text[] not null default '{}',
  learning_preferences text,
  confidence_level text,
  study_habits text,
  goals text,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text unique,
  created_at timestamptz not null default now()
);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  name text not null,
  parent_topic_id uuid references public.topics(id) on delete set null,
  curriculum_reference text,
  created_at timestamptz not null default now(),
  unique(subject_id, name)
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete restrict,
  title text not null,
  description text,
  instructions text,
  kind public.assessment_kind not null,
  subject text,
  grade smallint check (grade between 10 and 12),
  status public.assessment_status not null default 'draft',
  duration_minutes integer check (duration_minutes is null or duration_minutes between 1 and 600),
  total_marks numeric(9,2) not null default 0 check (total_marks >= 0),
  opens_at timestamptz,
  closes_at timestamptz,
  allow_late_submission boolean not null default false,
  solution_release_rule text not null default 'after_marking' check (solution_release_rule in ('after_submit', 'after_marking', 'scheduled', 'manual')),
  solution_release_at timestamptz,
  memo_video_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assessments_status_kind_idx on public.assessments(status, kind);

create table public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  position integer not null check (position >= 0),
  kind public.question_kind not null,
  prompt text not null,
  marks numeric(8,2) not null default 1 check (marks >= 0),
  config jsonb not null default '{}'::jsonb, -- Presentation settings only; never store correct answers here.
  media_paths text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique(assessment_id, position)
);
create index assessment_questions_assessment_idx on public.assessment_questions(assessment_id, position);
create index assessment_questions_topic_idx on public.assessment_questions(topic_id);

create table public.assessment_question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.assessment_questions(id) on delete cascade,
  position integer not null check (position >= 0),
  option_text text not null,
  unique(question_id, position)
);

-- Answer keys and explanations are intentionally separate from learner-readable question content.
create table public.assessment_question_answer_keys (
  question_id uuid primary key references public.assessment_questions(id) on delete cascade,
  correct_option_ids uuid[] not null default '{}',
  correct_order uuid[] not null default '{}',
  expected_answer text,
  rubric jsonb not null default '{}'::jsonb,
  explanation text,
  updated_at timestamptz not null default now()
);

create table public.learner_assignments (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  learner_id uuid not null references public.learners(id) on delete cascade,
  assigned_by uuid not null references public.profiles(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  available_at timestamptz,
  due_at timestamptz,
  status public.assignment_status not null default 'assigned',
  required boolean not null default true,
  attempt_limit smallint not null default 1 check (attempt_limit between 1 and 20),
  unique(assessment_id, learner_id)
);
create index learner_assignments_learner_status_idx on public.learner_assignments(learner_id, status);

create table public.assessment_submissions (
  id uuid primary key default gen_random_uuid(),
  learner_assignment_id uuid not null references public.learner_assignments(id) on delete cascade,
  learner_id uuid not null references public.learners(id) on delete cascade,
  attempt_number smallint not null default 1 check (attempt_number > 0),
  status public.submission_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  unique(learner_assignment_id, attempt_number)
);
create index submissions_learner_created_idx on public.assessment_submissions(learner_id, created_at desc);
create index submissions_status_idx on public.assessment_submissions(status);

create table public.assessment_responses (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.assessment_submissions(id) on delete cascade,
  question_id uuid not null references public.assessment_questions(id) on delete cascade,
  answer jsonb not null default 'null'::jsonb,
  awarded_marks numeric(8,2),
  marker_feedback text,
  marked_by uuid references public.profiles(id) on delete set null,
  marked_at timestamptz,
  saved_at timestamptz not null default now(),
  unique(submission_id, question_id)
);

create table public.submission_files (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.assessment_submissions(id) on delete cascade,
  learner_id uuid not null references public.learners(id) on delete cascade,
  question_id uuid references public.assessment_questions(id) on delete set null,
  bucket_id text not null default 'learner-submissions',
  object_path text not null,
  original_filename text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  uploaded_at timestamptz not null default now(),
  unique(bucket_id, object_path)
);

-- Results are held separately so learners only see marks and feedback after release.
create table public.assessment_results (
  submission_id uuid primary key references public.assessment_submissions(id) on delete cascade,
  learner_id uuid not null references public.learners(id) on delete cascade,
  raw_score numeric(9,2) not null check (raw_score >= 0),
  max_score numeric(9,2) not null check (max_score >= 0),
  curved_score numeric(9,2),
  curve_notes text,
  feedback text,
  graded_by uuid references public.profiles(id) on delete set null,
  graded_at timestamptz not null default now(),
  released_at timestamptz,
  check (curved_score is null or (curved_score >= 0 and curved_score <= max_score))
);
create index assessment_results_learner_released_idx on public.assessment_results(learner_id, released_at);

create table public.learning_resources (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete restrict,
  title text not null,
  description text,
  subject text,
  grade smallint check (grade between 10 and 12),
  bucket_id text not null default 'course-materials',
  object_path text not null,
  mime_type text not null,
  created_at timestamptz not null default now()
);

create table public.learner_resource_assignments (
  resource_id uuid not null references public.learning_resources(id) on delete cascade,
  learner_id uuid not null references public.learners(id) on delete cascade,
  assigned_by uuid not null references public.profiles(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  primary key(resource_id, learner_id)
);

create table public.learning_recommendations (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  subject text,
  topic_id uuid references public.topics(id) on delete set null,
  title text not null,
  rationale text not null,
  suggested_action text not null,
  priority smallint not null default 2 check (priority between 1 and 3),
  status text not null default 'open' check (status in ('open', 'in_progress', 'completed', 'dismissed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index recommendations_learner_status_idx on public.learning_recommendations(learner_id, status);

create table public.grade_events (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.assessment_submissions(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  event_type text not null check (event_type in ('marked', 'remarked', 'curve_applied', 'feedback_updated', 'released')),
  previous_raw_score numeric(9,2),
  new_raw_score numeric(9,2),
  previous_curved_score numeric(9,2),
  new_curved_score numeric(9,2),
  notes text,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Small helper functions use SECURITY DEFINER to avoid RLS recursion in policy checks.
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'educator')); $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'); $$;

create or replace function public.current_learner_id()
returns uuid language sql stable security definer set search_path = public
as $$ select l.id from public.learners l join public.profiles p on p.id = l.auth_user_id where l.auth_user_id = auth.uid() and l.account_status = 'active' and p.role = 'learner' limit 1; $$;

create or replace function public.owns_submission(p_submission_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.assessment_submissions s where s.id = p_submission_id and s.learner_id = public.current_learner_id()); $$;

create or replace function public.is_assigned_to_assessment(p_assessment_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.learner_assignments a where a.assessment_id = p_assessment_id and a.learner_id = public.current_learner_id()); $$;

-- Auth users get a profile. Only academy-invited accounts carrying the server-set
-- account_role=learner metadata get a learner record and a MASTERY ID. This prevents
-- an owner-created admin/educator account from becoming a phantom learner.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_name text;
  v_grade smallint;
  v_package public.package_tier;
  v_code text;
  v_learner_id uuid;
  v_requested_role text;
begin
  v_requested_role := coalesce(new.raw_user_meta_data ->> 'account_role', '');
  v_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'learner_name', ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    split_part(coalesce(new.email, 'Learner'), '@', 1)
  );

  insert into public.profiles(id, full_name, role)
  values (new.id, v_name, 'learner')
  on conflict (id) do nothing;

  if v_requested_role = 'learner' then
    v_grade := coalesce(nullif(new.raw_user_meta_data ->> 'grade', '')::smallint, 10);
    if v_grade not between 10 and 12 then raise exception 'Learner grade must be 10, 11 or 12'; end if;
    v_package := coalesce(nullif(new.raw_user_meta_data ->> 'package_tier', '')::public.package_tier, 'core'::public.package_tier);
    v_code := 'NSA-' || to_char(now(), 'YY') || '-' || lpad(nextval('public.learner_code_seq')::text, 6, '0');

    insert into public.learners(
      auth_user_id, learner_code, learner_name, learner_email,
      parent_guardian_name, parent_email, parent_phone, grade, package_tier
    ) values (
      new.id, v_code, v_name, lower(coalesce(new.email, '')),
      coalesce(nullif(new.raw_user_meta_data ->> 'parent_guardian_name', ''), 'Not supplied'),
      lower(coalesce(nullif(new.raw_user_meta_data ->> 'parent_email', ''), new.email, '')),
      coalesce(nullif(new.raw_user_meta_data ->> 'parent_phone', ''), 'Not supplied'),
      v_grade, v_package
    ) returning id into v_learner_id;

    insert into public.learner_learning_profiles(learner_id) values (v_learner_id);
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_auth_user();

create or replace function public.complete_learning_profile(p_answers jsonb)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_learner_id uuid;
begin
  v_learner_id := public.current_learner_id();
  if v_learner_id is null then raise exception 'Learner account not found'; end if;
  if jsonb_typeof(p_answers) <> 'object' then raise exception 'Invalid learning profile'; end if;

  update public.learner_learning_profiles
  set answers = p_answers,
      interests = coalesce(array(select jsonb_array_elements_text(p_answers -> 'interests')), '{}'),
      learning_preferences = p_answers ->> 'learningPreferences',
      confidence_level = p_answers ->> 'confidence',
      study_habits = p_answers ->> 'studyHabits',
      goals = p_answers ->> 'goals',
      completed_at = now(),
      updated_at = now()
  where learner_id = v_learner_id;

  update public.learners set onboarding_completed_at = now(), updated_at = now() where id = v_learner_id;
end;
$$;
grant execute on function public.complete_learning_profile(jsonb) to authenticated;

create or replace function public.update_baseline_completion()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.status in ('submitted', 'graded', 'returned') and old.status = 'in_progress' then
    update public.learners l
      set baseline_completed_at = coalesce(l.baseline_completed_at, now()), updated_at = now()
    where l.id = new.learner_id
      and exists (
        select 1 from public.learner_assignments current_assignment
        join public.assessments current_assessment on current_assessment.id = current_assignment.assessment_id
        where current_assignment.id = new.learner_assignment_id and current_assessment.kind = 'baseline'
      )
      and not exists (
        select 1
        from public.learner_assignments required_assignment
        join public.assessments required_assessment on required_assessment.id = required_assignment.assessment_id
        where required_assignment.learner_id = new.learner_id
          and required_assignment.required = true
          and required_assessment.kind = 'baseline'
          and not exists (
            select 1 from public.assessment_submissions completed_attempt
            where completed_attempt.learner_assignment_id = required_assignment.id
              and completed_attempt.learner_id = required_assignment.learner_id
              and completed_attempt.status in ('submitted', 'graded', 'returned')
          )
      );
  end if;
  return new;
end;
$$;
create trigger on_baseline_submission
  after update of status on public.assessment_submissions
  for each row execute procedure public.update_baseline_completion();

-- Enable Row Level Security on all application tables.
alter table public.profiles enable row level security;
alter table public.learners enable row level security;
alter table public.learner_learning_profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.topics enable row level security;
alter table public.assessments enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_question_options enable row level security;
alter table public.assessment_question_answer_keys enable row level security;
alter table public.learner_assignments enable row level security;
alter table public.assessment_submissions enable row level security;
alter table public.assessment_results enable row level security;
alter table public.assessment_responses enable row level security;
alter table public.submission_files enable row level security;
alter table public.learning_resources enable row level security;
alter table public.learner_resource_assignments enable row level security;
alter table public.learning_recommendations enable row level security;
alter table public.grade_events enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles and learner records.
create policy "Profile owner or staff can read profiles" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
create policy "Admins can manage profiles" on public.profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Learners can read their own learner record" on public.learners for select to authenticated
  using (auth_user_id = auth.uid() or public.is_staff());
create policy "Staff can manage learner records" on public.learners for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy "Learners and staff can read learning profiles" on public.learner_learning_profiles for select to authenticated
  using (learner_id = public.current_learner_id() or public.is_staff());
create policy "Staff can manage learning profiles" on public.learner_learning_profiles for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Curriculum taxonomy is visible to signed-in users; modifications are staff-only.
create policy "Authenticated users can read subjects" on public.subjects for select to authenticated using (true);
create policy "Staff manage subjects" on public.subjects for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "Authenticated users can read topics" on public.topics for select to authenticated using (true);
create policy "Staff manage topics" on public.topics for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Assessment content is visible to staff and learners assigned to the assessment.
create policy "Staff manage assessments" on public.assessments for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "Assigned learners can read published assessments" on public.assessments for select to authenticated
  using (status = 'published' and public.is_assigned_to_assessment(id));

create policy "Staff manage questions" on public.assessment_questions for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "Assigned learners can read questions" on public.assessment_questions for select to authenticated
  using (public.is_assigned_to_assessment(assessment_id));

create policy "Staff manage question options" on public.assessment_question_options for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "Assigned learners can read options" on public.assessment_question_options for select to authenticated
  using (exists (select 1 from public.assessment_questions q where q.id = question_id and public.is_assigned_to_assessment(q.assessment_id)));
create policy "Staff only manage answer keys" on public.assessment_question_answer_keys for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Assignments, attempts and learner responses.
create policy "Learners read their assignments; staff read all" on public.learner_assignments for select to authenticated
  using (learner_id = public.current_learner_id() or public.is_staff());
create policy "Staff manage assignments" on public.learner_assignments for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy "Learners read own submissions; staff read all" on public.assessment_submissions for select to authenticated
  using (learner_id = public.current_learner_id() or public.is_staff());
create policy "Staff manage assessment results" on public.assessment_results for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "Learners read released assessment results" on public.assessment_results for select to authenticated
  using (learner_id = public.current_learner_id() and released_at is not null);
revoke insert, update, delete on public.assessment_results from authenticated;
create policy "Staff manage submissions" on public.assessment_submissions for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
-- Learner writes go through the SECURITY DEFINER assessment RPCs below, not unrestricted table updates.
revoke insert, update, delete on public.assessment_submissions from authenticated;

create policy "Staff read and manage all responses" on public.assessment_responses for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "Learners read their active responses or released responses" on public.assessment_responses for select to authenticated
  using (public.owns_submission(submission_id) and (
    exists (select 1 from public.assessment_submissions s where s.id = assessment_responses.submission_id and s.status = 'in_progress')
    or exists (select 1 from public.assessment_results ar where ar.submission_id = assessment_responses.submission_id and ar.released_at is not null)
  ));
revoke insert, update, delete on public.assessment_responses from authenticated;

create policy "Learners read own uploaded files; staff read all" on public.submission_files for select to authenticated
  using (learner_id = public.current_learner_id() or public.is_staff());
create policy "Learners register own uploaded files" on public.submission_files for insert to authenticated
  with check (
    learner_id = public.current_learner_id()
    and public.owns_submission(submission_id)
    and bucket_id = 'learner-submissions'
    and object_path like learner_id::text || '/' || submission_id::text || '/%'
    and exists (
      select 1 from public.assessment_submissions s
      where s.id = submission_files.submission_id
        and s.learner_id = submission_files.learner_id and s.status = 'in_progress'
        and (s.deadline_at is null or now() <= s.deadline_at)
    )
  );
create policy "Staff manage submission files" on public.submission_files for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Resources and recommendations.
create policy "Staff manage learning resources" on public.learning_resources for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "Learners read assigned resources" on public.learning_resources for select to authenticated
  using (exists (select 1 from public.learner_resource_assignments ra where ra.resource_id = id and ra.learner_id = public.current_learner_id()));
create policy "Staff manage resource assignments" on public.learner_resource_assignments for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "Learners read their resource assignments" on public.learner_resource_assignments for select to authenticated
  using (learner_id = public.current_learner_id());

create policy "Learners read own recommendations; staff read all" on public.learning_recommendations for select to authenticated
  using (learner_id = public.current_learner_id() or public.is_staff());
create policy "Staff manage recommendations" on public.learning_recommendations for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy "Staff read grade history" on public.grade_events for select to authenticated using (public.is_staff());
create policy "Staff write grade history" on public.grade_events for insert to authenticated with check (public.is_staff());
create policy "Admins read audit logs" on public.audit_logs for select to authenticated using (public.is_admin());
create policy "Admins write audit logs" on public.audit_logs for insert to authenticated with check (public.is_admin());

-- Secure attempt lifecycle. All deadlines and ownership are checked by Postgres, not the browser clock.
create or replace function public.start_assessment(p_learner_assignment_id uuid)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  v_learner_id uuid;
  v_assessment_id uuid;
  v_available_at timestamptz;
  v_due_at timestamptz;
  v_opens_at timestamptz;
  v_closes_at timestamptz;
  v_duration integer;
  v_kind public.assessment_kind;
  v_status public.assessment_status;
  v_allow_late boolean;
  v_attempt_limit smallint;
  v_attempt_count integer;
  v_deadline timestamptz;
  v_existing uuid;
  v_submission uuid;
begin
  v_learner_id := public.current_learner_id();
  if v_learner_id is null then raise exception 'Learner account not found'; end if;
  if not exists (select 1 from public.learners l where l.id = v_learner_id and l.onboarding_completed_at is not null) then
    raise exception 'Complete the learning profile before starting assessments';
  end if;

  select la.assessment_id, la.available_at, la.due_at, la.attempt_limit,
         a.opens_at, a.closes_at, a.duration_minutes, a.kind, a.status, a.allow_late_submission
    into v_assessment_id, v_available_at, v_due_at, v_attempt_limit,
         v_opens_at, v_closes_at, v_duration, v_kind, v_status, v_allow_late
  from public.learner_assignments la
  join public.assessments a on a.id = la.assessment_id
  where la.id = p_learner_assignment_id and la.learner_id = v_learner_id
    and la.status in ('assigned', 'in_progress', 'submitted');

  if not found or v_status <> 'published' then raise exception 'This assessment is not available'; end if;
  if v_available_at is not null and now() < v_available_at then raise exception 'This assessment is not open yet'; end if;
  if v_opens_at is not null and now() < v_opens_at then raise exception 'This assessment is not open yet'; end if;
  if v_due_at is not null and now() > v_due_at and not v_allow_late then raise exception 'The due date has passed'; end if;
  if v_closes_at is not null and now() > v_closes_at then raise exception 'This assessment is closed'; end if;

  select s.id into v_existing from public.assessment_submissions s
    where s.learner_assignment_id = p_learner_assignment_id and s.learner_id = v_learner_id
      and s.status = 'in_progress' order by s.started_at desc limit 1;
  if v_existing is not null then return v_existing; end if;

  select count(*) into v_attempt_count from public.assessment_submissions
    where learner_assignment_id = p_learner_assignment_id and learner_id = v_learner_id;
  if v_attempt_count >= v_attempt_limit then raise exception 'You have used all attempts for this assessment'; end if;

  v_deadline := null;
  if v_duration is not null then v_deadline := now() + make_interval(mins => v_duration); end if;
  if v_due_at is not null and v_due_at > now() and (v_deadline is null or v_due_at < v_deadline) then v_deadline := v_due_at; end if;
  if v_closes_at is not null and (v_deadline is null or v_closes_at < v_deadline) then v_deadline := v_closes_at; end if;

  insert into public.assessment_submissions(learner_assignment_id, learner_id, attempt_number, deadline_at)
  values (p_learner_assignment_id, v_learner_id, v_attempt_count + 1, v_deadline)
  returning id into v_submission;
  update public.learner_assignments set status = 'in_progress' where id = p_learner_assignment_id;
  return v_submission;
end;
$$;

create or replace function public.save_assessment_response(p_submission_id uuid, p_question_id uuid, p_answer jsonb)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_assessment_id uuid;
  v_status public.submission_status;
  v_deadline timestamptz;
begin
  select s.status, s.deadline_at, la.assessment_id
    into v_status, v_deadline, v_assessment_id
  from public.assessment_submissions s
  join public.learner_assignments la on la.id = s.learner_assignment_id
  where s.id = p_submission_id and s.learner_id = public.current_learner_id();
  if not found then raise exception 'Submission not found'; end if;
  if v_status <> 'in_progress' then raise exception 'This submission is no longer editable'; end if;
  if v_deadline is not null and now() > v_deadline then raise exception 'The assessment time has expired'; end if;
  if octet_length(p_answer::text) > 100000 then raise exception 'Answer is too large'; end if;
  if not exists (select 1 from public.assessment_questions q where q.id = p_question_id and q.assessment_id = v_assessment_id) then
    raise exception 'Question does not belong to this assessment';
  end if;

  insert into public.assessment_responses(submission_id, question_id, answer, saved_at)
  values (p_submission_id, p_question_id, p_answer, now())
  on conflict (submission_id, question_id) do update
    set answer = excluded.answer, saved_at = now();
end;
$$;

create or replace function public.submit_assessment(p_submission_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_learner_assignment_id uuid;
  v_status public.submission_status;
begin
  select s.learner_assignment_id, s.status into v_learner_assignment_id, v_status
  from public.assessment_submissions s
  where s.id = p_submission_id and s.learner_id = public.current_learner_id();
  if not found then raise exception 'Submission not found'; end if;
  if v_status <> 'in_progress' then raise exception 'This submission has already been submitted'; end if;
  if exists (
    select 1 from public.assessment_questions q
    join public.learner_assignments la on la.assessment_id = q.assessment_id
    join public.assessment_submissions s on s.learner_assignment_id = la.id
    where s.id = p_submission_id and q.kind = 'file_upload'
      and not exists (select 1 from public.submission_files f where f.submission_id = s.id and f.question_id = q.id)
      and (s.deadline_at is null or now() <= s.deadline_at)
  ) then raise exception 'Upload the required written working before submitting'; end if;

  -- Automatically award marks for exact-match objective questions. Written work remains for staff marking.
  update public.assessment_responses r
  set awarded_marks = q.marks, marked_at = now()
  from public.assessment_questions q
  join public.assessment_question_answer_keys k on k.question_id = q.id
  where r.submission_id = p_submission_id and r.question_id = q.id
    and (
      (q.kind = 'single_choice' and r.answer ->> 'optionId' = any(select correct_option.option_id::text from unnest(k.correct_option_ids) as correct_option(option_id)))
      or
      (q.kind = 'multiple_choice' and
        (select coalesce(array_agg(a.value order by a.value), '{}') from jsonb_array_elements_text(r.answer) as a(value))
        = (select coalesce(array_agg(correct_option.option_id::text order by correct_option.option_id::text), '{}') from unnest(k.correct_option_ids) as correct_option(option_id)))
      or
      (q.kind = 'ordering' and
        (select coalesce(array_agg(a.value order by a.n), '{}') from jsonb_array_elements_text(r.answer) with ordinality as a(value,n))
        = (select coalesce(array_agg(x::text order by n), '{}') from unnest(k.correct_order) with ordinality as a(x,n)))
    );

  update public.assessment_submissions
    set status = 'submitted', submitted_at = now()
    where id = p_submission_id;
  update public.learner_assignments
    set status = 'submitted'
    where id = v_learner_assignment_id;
end;
$$;

create or replace function public.grade_submission(
  p_submission_id uuid,
  p_raw_score numeric,
  p_max_score numeric,
  p_curved_score numeric default null,
  p_curve_notes text default null,
  p_feedback text default null,
  p_release boolean default false,
  p_question_marks jsonb default '[]'::jsonb
)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_learner_id uuid;
  v_previous_raw numeric;
  v_previous_curve numeric;
  v_mark record;
  v_question_max numeric;
  v_marked_total numeric := 0;
  v_question_count integer := 0;
  v_total_question_marks numeric := 0;
  v_seen_question_ids uuid[] := '{}'::uuid[];
  v_subject text;
  v_topic record;
  v_topic_percentage numeric;
begin
  if not public.is_staff() then raise exception 'Staff access required'; end if;
  if p_raw_score is null or p_max_score is null or p_raw_score < 0 or p_max_score <= 0 or p_raw_score > p_max_score then
    raise exception 'Invalid raw mark';
  end if;
  if p_curved_score is not null and (p_curved_score < 0 or p_curved_score > p_max_score) then
    raise exception 'Adjusted mark must be within the assessment maximum';
  end if;

  select learner_id into v_learner_id from public.assessment_submissions
    where id = p_submission_id and status in ('submitted', 'graded', 'returned');
  if not found then raise exception 'Submitted work not found'; end if;
  select raw_score, curved_score into v_previous_raw, v_previous_curve
    from public.assessment_results where submission_id = p_submission_id;

  if coalesce(jsonb_typeof(p_question_marks), '') <> 'array' then raise exception 'Invalid question marks'; end if;
  select count(*)::integer, coalesce(sum(q.marks), 0)
    into v_question_count, v_total_question_marks
  from public.assessment_questions q
  join public.learner_assignments la on la.assessment_id = q.assessment_id
  join public.assessment_submissions s on s.learner_assignment_id = la.id
  where s.id = p_submission_id;
  if v_question_count = 0 or jsonb_array_length(p_question_marks) <> v_question_count then
    raise exception 'Mark every question exactly once before saving the result';
  end if;
  if abs(p_max_score - v_total_question_marks) > 0.01 then
    raise exception 'The assessment maximum does not match its question marks';
  end if;

  for v_mark in select * from jsonb_to_recordset(p_question_marks)
    as x(question_id uuid, awarded_marks numeric, feedback text)
  loop
    if v_mark.question_id = any(v_seen_question_ids) then
      raise exception 'A question can only be marked once';
    end if;
    v_seen_question_ids := array_append(v_seen_question_ids, v_mark.question_id);

    select q.marks into v_question_max
    from public.assessment_questions q
    join public.learner_assignments la on la.assessment_id = q.assessment_id
    join public.assessment_submissions s on s.learner_assignment_id = la.id
    where s.id = p_submission_id and q.id = v_mark.question_id;
    if not found then raise exception 'A marked question is not part of this assessment'; end if;
    if v_mark.awarded_marks is null or v_mark.awarded_marks < 0 or v_mark.awarded_marks > v_question_max then
      raise exception 'A question mark is outside the permitted range';
    end if;
    v_marked_total := v_marked_total + v_mark.awarded_marks;
    update public.assessment_responses
      set awarded_marks = v_mark.awarded_marks,
          marker_feedback = v_mark.feedback,
          marked_by = auth.uid(),
          marked_at = now()
      where submission_id = p_submission_id and question_id = v_mark.question_id;
    if not found then
      insert into public.assessment_responses(submission_id, question_id, answer, awarded_marks, marker_feedback, marked_by, marked_at)
      values (p_submission_id, v_mark.question_id, 'null'::jsonb, v_mark.awarded_marks, v_mark.feedback, auth.uid(), now());
    end if;
  end loop;
  if cardinality(v_seen_question_ids) <> v_question_count or abs(v_marked_total - p_raw_score) > 0.01 then
    raise exception 'The overall raw mark must equal the sum of all question marks';
  end if;

  insert into public.assessment_results(
    submission_id, learner_id, raw_score, max_score, curved_score,
    curve_notes, feedback, graded_by, graded_at, released_at
  ) values (
    p_submission_id, v_learner_id, p_raw_score, p_max_score, p_curved_score,
    p_curve_notes, p_feedback, auth.uid(), now(), case when p_release then now() else null end
  ) on conflict (submission_id) do update set
    raw_score = excluded.raw_score,
    max_score = excluded.max_score,
    curved_score = excluded.curved_score,
    curve_notes = excluded.curve_notes,
    feedback = excluded.feedback,
    graded_by = excluded.graded_by,
    graded_at = now(),
    released_at = case when p_release then coalesce(assessment_results.released_at, now()) else null end;

  update public.assessment_submissions set status = 'graded' where id = p_submission_id;

  -- Publish evidence-based focus suggestions only when staff release the result.
  -- The default formative threshold is 70%; keep raw marks available for later analysis.
  if p_release and p_max_score > 0 then
    select a.subject into v_subject
      from public.learner_assignments la
      join public.assessments a on a.id = la.assessment_id
      join public.assessment_submissions s on s.learner_assignment_id = la.id
      where s.id = p_submission_id;

    if v_subject is not null and (p_raw_score / p_max_score) < 0.70
      and not exists (
        select 1 from public.learning_recommendations lr
        where lr.learner_id = v_learner_id and lr.subject = v_subject
          and lr.status = 'open' and lr.topic_id is null
          and lr.title = 'Strengthen ' || v_subject || ' foundations'
      ) then
      insert into public.learning_recommendations(learner_id, created_by, subject, title, rationale, suggested_action, priority)
      values (
        v_learner_id, auth.uid(), v_subject,
        'Strengthen ' || v_subject || ' foundations',
        'Your result on this assessment indicates that some concepts in ' || v_subject || ' may need more practice. The academy will use question-level evidence and educator feedback to refine this focus.',
        'Review the returned feedback, redo the questions you found difficult, and complete a targeted practice set with your educator.',
        case when (p_raw_score / p_max_score) < 0.40 then 1 when (p_raw_score / p_max_score) < 0.55 then 2 else 3 end
      );
    end if;

    for v_topic in
      select t.id as topic_id, t.name as topic_name, sb.name as subject_name,
             sum(coalesce(r.awarded_marks, 0)) / nullif(sum(q.marks), 0) as score_ratio
      from public.assessment_submissions s
      join public.learner_assignments la on la.id = s.learner_assignment_id
      join public.assessment_questions q on q.assessment_id = la.assessment_id
      join public.topics t on t.id = q.topic_id
      join public.subjects sb on sb.id = t.subject_id
      left join public.assessment_responses r on r.submission_id = s.id and r.question_id = q.id
      where s.id = p_submission_id
      group by t.id, t.name, sb.name
      having sum(q.marks) > 0 and sum(coalesce(r.awarded_marks, 0)) / sum(q.marks) < 0.70
    loop
      v_topic_percentage := round(v_topic.score_ratio * 100, 1);
      if not exists (
        select 1 from public.learning_recommendations lr
        where lr.learner_id = v_learner_id and lr.topic_id = v_topic.topic_id and lr.status = 'open'
      ) then
        insert into public.learning_recommendations(learner_id, created_by, subject, topic_id, title, rationale, suggested_action, priority)
        values (
          v_learner_id, auth.uid(), v_topic.subject_name, v_topic.topic_id,
          'Revisit ' || v_topic.topic_name,
          'Your question-level mark for ' || v_topic.topic_name || ' was ' || v_topic_percentage || '%. This topic may need more deliberate practice.',
          'Revisit the worked examples, complete a short retrieval quiz, then attempt a mixed problem set on ' || v_topic.topic_name || '.',
          case when v_topic.score_ratio < 0.40 then 1 when v_topic.score_ratio < 0.55 then 2 else 3 end
        );
      end if;
    end loop;
  end if;

  insert into public.grade_events(submission_id, actor_id, event_type, previous_raw_score, new_raw_score, previous_curved_score, new_curved_score, notes)
  values (p_submission_id, auth.uid(), case when v_previous_raw is null then 'marked' else 'remarked' end,
          v_previous_raw, p_raw_score, v_previous_curve, p_curved_score, p_curve_notes);
end;
$$;

revoke all on function public.start_assessment(uuid) from public;
revoke all on function public.save_assessment_response(uuid, uuid, jsonb) from public;
revoke all on function public.submit_assessment(uuid) from public;
revoke all on function public.grade_submission(uuid, numeric, numeric, numeric, text, text, boolean, jsonb) from public;
grant execute on function public.start_assessment(uuid) to authenticated;
grant execute on function public.save_assessment_response(uuid, uuid, jsonb) to authenticated;
grant execute on function public.submit_assessment(uuid) to authenticated;
grant execute on function public.grade_submission(uuid, numeric, numeric, numeric, text, text, boolean, jsonb) to authenticated;

-- Learners may retrieve model answers only when the assessment's release rule permits it.
create or replace function public.get_released_assessment_solutions(p_submission_id uuid)
returns table(
  question_id uuid,
  question_position integer,
  expected_answer text,
  explanation text,
  rubric jsonb,
  correct_option_ids uuid[],
  correct_order uuid[]
)
language plpgsql security definer set search_path = public
as $$
declare
  v_learner_id uuid;
  v_status public.submission_status;
  v_release_rule text;
  v_release_at timestamptz;
  v_result_released_at timestamptz;
  v_can_view boolean := false;
begin
  v_learner_id := public.current_learner_id();
  if v_learner_id is null then raise exception 'Learner access required'; end if;

  select s.status, a.solution_release_rule, a.solution_release_at, ar.released_at
    into v_status, v_release_rule, v_release_at, v_result_released_at
  from public.assessment_submissions s
  join public.learner_assignments la on la.id = s.learner_assignment_id
  join public.assessments a on a.id = la.assessment_id
  left join public.assessment_results ar on ar.submission_id = s.id
  where s.id = p_submission_id and s.learner_id = v_learner_id;
  if not found then raise exception 'Submission not found'; end if;

  if v_release_rule = 'after_submit' then
    v_can_view := v_status in ('submitted', 'graded', 'returned');
  elsif v_release_rule = 'after_marking' then
    v_can_view := v_result_released_at is not null;
  elsif v_release_rule in ('scheduled', 'manual') then
    v_can_view := v_release_at is not null and now() >= v_release_at;
  end if;
  if not v_can_view then raise exception 'Solutions have not been released for this assessment'; end if;

  return query
    select q.id, q.position, k.expected_answer, k.explanation, k.rubric, k.correct_option_ids, k.correct_order
    from public.assessment_submissions s
    join public.learner_assignments la on la.id = s.learner_assignment_id
    join public.assessment_questions q on q.assessment_id = la.assessment_id
    left join public.assessment_question_answer_keys k on k.question_id = q.id
    where s.id = p_submission_id and s.learner_id = v_learner_id
    order by q.position;
end;
$$;
revoke all on function public.get_released_assessment_solutions(uuid) from public;
grant execute on function public.get_released_assessment_solutions(uuid) to authenticated;

-- Private storage buckets for written workings, prompt media and course materials.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('learner-submissions', 'learner-submissions', false, 20971520, array['application/pdf','image/jpeg','image/png','image/webp']),
  ('assessment-assets', 'assessment-assets', false, 20971520, array['application/pdf','image/jpeg','image/png','image/webp']),
  ('course-materials', 'course-materials', false, 52428800, array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "Learners upload files only to their own submission folder" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'learner-submissions'
    and exists (
      select 1 from public.learners l
      join public.assessment_submissions s on s.learner_id = l.id
      where l.auth_user_id = auth.uid()
        and l.id::text = (storage.foldername(name))[1]
        and s.id::text = (storage.foldername(name))[2]
        and s.status = 'in_progress'
        and (s.deadline_at is null or now() <= s.deadline_at)
    )
  );
create policy "Learners and staff read permitted submission files" on storage.objects for select to authenticated
  using (
    bucket_id = 'learner-submissions'
    and (public.is_staff() or exists (
      select 1 from public.learners l
      join public.assessment_submissions s on s.learner_id = l.id
      where l.auth_user_id = auth.uid()
        and l.id::text = (storage.foldername(name))[1]
        and s.id::text = (storage.foldername(name))[2]
    ))
  );
create policy "Staff upload assessment assets" on storage.objects for insert to authenticated
  with check (bucket_id = 'assessment-assets' and public.is_staff());
create policy "Assigned learners read assessment assets" on storage.objects for select to authenticated
  using (
    bucket_id = 'assessment-assets'
    and (public.is_staff() or exists (
      select 1 from public.learner_assignments la
      where la.assessment_id::text = (storage.foldername(name))[1]
        and la.learner_id = public.current_learner_id()
    ))
  );
create policy "Staff upload course materials" on storage.objects for insert to authenticated
  with check (bucket_id = 'course-materials' and public.is_staff());
create policy "Assigned learners read course materials" on storage.objects for select to authenticated
  using (
    bucket_id = 'course-materials'
    and (public.is_staff() or exists (
      select 1 from public.learning_resources r
      join public.learner_resource_assignments ra on ra.resource_id = r.id
      where r.object_path = name and r.bucket_id = storage.objects.bucket_id
        and ra.learner_id = public.current_learner_id()
    ))
  );

-- Seed the subject taxonomy used by the Academy's current programme.
insert into public.subjects(name, code) values
  ('Mathematics', 'MATH'), ('Physical Sciences', 'PHYS'), ('Life Sciences', 'LIFE'), ('Accounting', 'ACCT')
on conflict (name) do nothing;
