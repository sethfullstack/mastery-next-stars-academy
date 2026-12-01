BEGIN;

-- Keep administrator-entered baseline results separate from learner attempts.
-- This allows staff to admit a learner without fabricating a submission.
CREATE TABLE IF NOT EXISTS public.learner_baseline_marks (
  learner_id uuid PRIMARY KEY REFERENCES public.learners(id) ON DELETE CASCADE,
  raw_score numeric(9,2) NOT NULL CHECK (raw_score >= 0),
  max_score numeric(9,2) NOT NULL CHECK (max_score > 0),
  feedback text,
  recorded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT learner_baseline_marks_score_range CHECK (raw_score <= max_score),
  CONSTRAINT learner_baseline_marks_feedback_length CHECK (feedback IS NULL OR char_length(feedback) <= 5000)
);

ALTER TABLE public.learner_baseline_marks ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.learner_baseline_marks TO authenticated;

CREATE POLICY "Staff read manual baseline marks; learners read their own"
  ON public.learner_baseline_marks
  FOR SELECT
  TO authenticated
  USING (public.is_staff() OR learner_id = public.current_learner_id());

REVOKE INSERT, UPDATE, DELETE ON public.learner_baseline_marks FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_manual_baseline_mark(
  p_learner_id uuid,
  p_raw_score numeric,
  p_max_score numeric,
  p_feedback text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Administrator access required';
  END IF;

  IF p_learner_id IS NULL
    OR p_raw_score IS NULL
    OR p_max_score IS NULL
    OR p_max_score <= 0
    OR p_raw_score < 0
    OR p_raw_score > p_max_score
    OR (p_feedback IS NOT NULL AND char_length(p_feedback) > 5000) THEN
    RAISE EXCEPTION 'Enter a valid baseline mark and maximum mark';
  END IF;

  PERFORM 1 FROM public.learners WHERE id = p_learner_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Learner record not found';
  END IF;

  INSERT INTO public.learner_baseline_marks (
    learner_id, raw_score, max_score, feedback, recorded_by, recorded_at, updated_at
  ) VALUES (
    p_learner_id, p_raw_score, p_max_score, nullif(trim(p_feedback), ''), auth.uid(), now(), now()
  )
  ON CONFLICT (learner_id) DO UPDATE SET
    raw_score = EXCLUDED.raw_score,
    max_score = EXCLUDED.max_score,
    feedback = EXCLUDED.feedback,
    recorded_by = EXCLUDED.recorded_by,
    recorded_at = now(),
    updated_at = now();

  -- Satisfy the portal access gates without pretending the learner completed
  -- their questionnaire or submitted an assessment.
  UPDATE public.learners
  SET onboarding_completed_at = coalesce(onboarding_completed_at, now()),
      baseline_completed_at = coalesce(baseline_completed_at, now()),
      updated_at = now()
  WHERE id = p_learner_id;

  -- Void only unfinished baseline attempts. Completed attempts remain intact.
  UPDATE public.assessment_submissions s
  SET status = 'void'
  FROM public.learner_assignments la
  JOIN public.assessments a ON a.id = la.assessment_id
  WHERE s.learner_assignment_id = la.id
    AND la.learner_id = p_learner_id
    AND a.kind = 'baseline'
    AND s.status = 'in_progress';

  UPDATE public.learner_assignments la
  SET status = 'cancelled'
  FROM public.assessments a
  WHERE a.id = la.assessment_id
    AND la.learner_id = p_learner_id
    AND a.kind = 'baseline'
    AND la.status IN ('assigned', 'in_progress', 'overdue');

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    auth.uid(),
    'baseline.manual_mark_recorded',
    'learner',
    p_learner_id,
    jsonb_build_object(
      'raw_score', p_raw_score,
      'max_score', p_max_score,
      'portal_onboarding_override', true,
      'learner_submission_created', false
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_manual_baseline_mark(uuid, numeric, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_manual_baseline_mark(uuid, numeric, numeric, text) TO authenticated;

COMMENT ON TABLE public.learner_baseline_marks IS
  'Administrator-entered baseline marks, separate from learner-submitted assessment attempts.';

COMMIT;
