BEGIN;

-- Start or resume an assessment and return the attempt details in the same
-- SECURITY DEFINER transaction. This avoids a second SELECT that may be
-- hidden by stale or inconsistent learner RLS policies in a live project.
CREATE OR REPLACE FUNCTION public.start_assessment_with_details(
  p_learner_assignment_id uuid
)
RETURNS TABLE (
  submission_id uuid,
  submission_status public.submission_status,
  deadline_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_learner_id uuid;
  v_available_at timestamptz;
  v_due_at timestamptz;
  v_opens_at timestamptz;
  v_closes_at timestamptz;
  v_duration integer;
  v_assessment_status public.assessment_status;
  v_allow_late boolean;
  v_attempt_limit smallint;
  v_attempt_count integer;
  v_deadline timestamptz;
  v_existing_id uuid;
  v_existing_status public.submission_status;
  v_existing_deadline timestamptz;
  v_created_id uuid;
  v_created_status public.submission_status;
  v_created_deadline timestamptz;
BEGIN
  v_learner_id := public.current_learner_id();

  IF v_learner_id IS NULL THEN
    RAISE EXCEPTION 'Learner account not found';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.learners l
    WHERE l.id = v_learner_id
      AND l.onboarding_completed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Complete the learning profile before starting assessments';
  END IF;

  -- Lock this learner's assignment so two simultaneous requests cannot
  -- create two attempts for the same assignment.
  SELECT
    la.available_at,
    la.due_at,
    la.attempt_limit,
    a.opens_at,
    a.closes_at,
    a.duration_minutes,
    a.status,
    a.allow_late_submission
  INTO
    v_available_at,
    v_due_at,
    v_attempt_limit,
    v_opens_at,
    v_closes_at,
    v_duration,
    v_assessment_status,
    v_allow_late
  FROM public.learner_assignments la
  JOIN public.assessments a ON a.id = la.assessment_id
  WHERE la.id = p_learner_assignment_id
    AND la.learner_id = v_learner_id
    AND la.status IN ('assigned', 'in_progress', 'submitted', 'overdue')
  FOR UPDATE OF la;

  IF NOT FOUND OR v_assessment_status <> 'published' THEN
    RAISE EXCEPTION 'This assessment is not available';
  END IF;

  IF v_available_at IS NOT NULL AND now() < v_available_at THEN
    RAISE EXCEPTION 'This assessment is not open yet';
  END IF;

  IF v_opens_at IS NOT NULL AND now() < v_opens_at THEN
    RAISE EXCEPTION 'This assessment is not open yet';
  END IF;

  IF v_due_at IS NOT NULL AND now() > v_due_at AND NOT v_allow_late THEN
    RAISE EXCEPTION 'The due date has passed';
  END IF;

  IF v_closes_at IS NOT NULL AND now() > v_closes_at THEN
    RAISE EXCEPTION 'This assessment is closed';
  END IF;

  SELECT s.id, s.status, s.deadline_at
  INTO v_existing_id, v_existing_status, v_existing_deadline
  FROM public.assessment_submissions s
  WHERE s.learner_assignment_id = p_learner_assignment_id
    AND s.learner_id = v_learner_id
    AND s.status = 'in_progress'
  ORDER BY s.started_at DESC
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RETURN QUERY
      SELECT v_existing_id, v_existing_status, v_existing_deadline;
    RETURN;
  END IF;

  SELECT count(*)
  INTO v_attempt_count
  FROM public.assessment_submissions s
  WHERE s.learner_assignment_id = p_learner_assignment_id
    AND s.learner_id = v_learner_id;

  IF v_attempt_count >= v_attempt_limit THEN
    RAISE EXCEPTION 'You have used all attempts for this assessment';
  END IF;

  v_deadline := NULL;

  IF v_duration IS NOT NULL THEN
    v_deadline := now() + make_interval(mins => v_duration);
  END IF;

  IF v_due_at IS NOT NULL
     AND v_due_at > now()
     AND (v_deadline IS NULL OR v_due_at < v_deadline) THEN
    v_deadline := v_due_at;
  END IF;

  IF v_closes_at IS NOT NULL
     AND (v_deadline IS NULL OR v_closes_at < v_deadline) THEN
    v_deadline := v_closes_at;
  END IF;

  INSERT INTO public.assessment_submissions (
    learner_assignment_id,
    learner_id,
    attempt_number,
    deadline_at
  )
  VALUES (
    p_learner_assignment_id,
    v_learner_id,
    v_attempt_count + 1,
    v_deadline
  )
  RETURNING id, status, assessment_submissions.deadline_at
  INTO v_created_id, v_created_status, v_created_deadline;

  UPDATE public.learner_assignments
  SET status = 'in_progress'
  WHERE id = p_learner_assignment_id
    AND learner_id = v_learner_id;

  -- Return the row directly from the same database transaction.
  RETURN QUERY
    SELECT v_created_id, v_created_status, v_created_deadline;
END;
$$;

REVOKE ALL ON FUNCTION public.start_assessment_with_details(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_assessment_with_details(uuid) TO authenticated;


-- Return the upload context only to the learner who owns the submission.
-- The API uses this RPC instead of relying on a separate RLS-protected
-- assessment_submissions SELECT in the production project.
CREATE OR REPLACE FUNCTION public.get_learner_submission_upload_context(
  p_submission_id uuid
)
RETURNS TABLE (
  submission_id uuid,
  learner_id uuid,
  learner_assignment_id uuid,
  submission_status public.submission_status,
  deadline_at timestamptz,
  assessment_id uuid,
  delivery_mode text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $upload_context$
DECLARE
  v_learner_id uuid;
BEGIN
  v_learner_id := public.current_learner_id();

  IF v_learner_id IS NULL THEN
    RAISE EXCEPTION 'Learner account not found';
  END IF;

  RETURN QUERY
    SELECT
      s.id,
      s.learner_id,
      s.learner_assignment_id,
      s.status,
      s.deadline_at,
      la.assessment_id,
      a.delivery_mode
    FROM public.assessment_submissions s
    JOIN public.learner_assignments la
      ON la.id = s.learner_assignment_id
    JOIN public.assessments a
      ON a.id = la.assessment_id
    WHERE s.id = p_submission_id
      AND s.learner_id = v_learner_id;
END;
$upload_context$;

REVOKE ALL ON FUNCTION public.get_learner_submission_upload_context(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_learner_submission_upload_context(uuid) TO authenticated;

COMMIT;
