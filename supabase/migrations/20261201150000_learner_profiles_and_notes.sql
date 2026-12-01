BEGIN;

-- Private internal notes belong to an individual learner record.
-- Learners never receive SELECT access to this table.
CREATE TABLE IF NOT EXISTS public.learner_staff_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id uuid NOT NULL REFERENCES public.learners(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 6000),
  pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS learner_staff_notes_learner_created_idx
  ON public.learner_staff_notes(learner_id, pinned DESC, created_at DESC);

ALTER TABLE public.learner_staff_notes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learner_staff_notes TO authenticated;

CREATE POLICY "Admins manage private learner notes"
  ON public.learner_staff_notes
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Preserve the secure start-assessment lifecycle while allowing an assignment
-- whose status has been marked overdue to start when late work is permitted.
CREATE OR REPLACE FUNCTION public.start_assessment(p_learner_assignment_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_learner_id uuid;
  v_assessment_id uuid;
  v_available_at timestamptz;
  v_due_at timestamptz;
  v_opens_at timestamptz;
  v_closes_at timestamptz;
  v_duration integer;
  v_status public.assessment_status;
  v_allow_late boolean;
  v_attempt_limit smallint;
  v_attempt_count integer;
  v_deadline timestamptz;
  v_existing uuid;
  v_submission uuid;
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

  SELECT
    la.assessment_id,
    la.available_at,
    la.due_at,
    la.attempt_limit,
    a.opens_at,
    a.closes_at,
    a.duration_minutes,
    a.status,
    a.allow_late_submission
  INTO
    v_assessment_id,
    v_available_at,
    v_due_at,
    v_attempt_limit,
    v_opens_at,
    v_closes_at,
    v_duration,
    v_status,
    v_allow_late
  FROM public.learner_assignments la
  JOIN public.assessments a ON a.id = la.assessment_id
  WHERE la.id = p_learner_assignment_id
    AND la.learner_id = v_learner_id
    AND la.status IN ('assigned', 'in_progress', 'submitted', 'overdue');

  IF NOT FOUND OR v_status <> 'published' THEN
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

  SELECT s.id
  INTO v_existing
  FROM public.assessment_submissions s
  WHERE s.learner_assignment_id = p_learner_assignment_id
    AND s.learner_id = v_learner_id
    AND s.status = 'in_progress'
  ORDER BY s.started_at DESC
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  SELECT count(*)
  INTO v_attempt_count
  FROM public.assessment_submissions
  WHERE learner_assignment_id = p_learner_assignment_id
    AND learner_id = v_learner_id;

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

  INSERT INTO public.assessment_submissions(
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
  RETURNING id INTO v_submission;

  UPDATE public.learner_assignments
  SET status = 'in_progress'
  WHERE id = p_learner_assignment_id;

  RETURN v_submission;
END;
$$;

REVOKE ALL ON FUNCTION public.start_assessment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_assessment(uuid) TO authenticated;

COMMIT;
