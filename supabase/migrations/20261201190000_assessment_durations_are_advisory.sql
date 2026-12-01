BEGIN;

-- An assessment's duration is guidance for the learner, not a submission
-- deadline. Only the assignment due date (when late work is disabled) and
-- an explicit assessment closing date may restrict an active attempt.
COMMENT ON COLUMN public.assessments.duration_minutes IS
  'Suggested duration in minutes. Informational only; never used to expire or auto-submit an attempt.';

COMMENT ON COLUMN public.assessment_submissions.deadline_at IS
  'Enforced absolute deadline derived from assignment due_at and/or assessment closes_at. Excludes suggested duration_minutes.';

CREATE OR REPLACE FUNCTION public.ma_sync_submission_deadline()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_due_at timestamptz;
  v_closes_at timestamptz;
  v_allow_late boolean;
BEGIN
  SELECT
    la.due_at,
    a.closes_at,
    coalesce(a.allow_late_submission, false)
  INTO
    v_due_at,
    v_closes_at,
    v_allow_late
  FROM public.learner_assignments la
  JOIN public.assessments a
    ON a.id = la.assessment_id
  WHERE la.id = NEW.learner_assignment_id
    AND la.learner_id = NEW.learner_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The learner assignment for this submission could not be verified';
  END IF;

  -- Assessment duration_minutes is deliberately not considered here.
  NEW.deadline_at := NULL;

  -- A due date is binding only when the educator has not enabled late work.
  IF NOT v_allow_late AND v_due_at IS NOT NULL THEN
    NEW.deadline_at := v_due_at;
  END IF;

  -- An explicitly configured assessment closing date remains binding.
  IF v_closes_at IS NOT NULL THEN
    NEW.deadline_at := CASE
      WHEN NEW.deadline_at IS NULL THEN v_closes_at
      ELSE least(NEW.deadline_at, v_closes_at)
    END;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ma_sync_submission_deadline() FROM PUBLIC;

DROP TRIGGER IF EXISTS ma_sync_submission_deadline
  ON public.assessment_submissions;

CREATE TRIGGER ma_sync_submission_deadline
BEFORE INSERT OR UPDATE OF deadline_at
ON public.assessment_submissions
FOR EACH ROW
EXECUTE FUNCTION public.ma_sync_submission_deadline();

-- Remove duration-based expiries from attempts already in progress. The
-- trigger recalculates each row using only its actual assignment/closing dates.
UPDATE public.assessment_submissions
SET deadline_at = NULL
WHERE status = 'in_progress'
  AND deadline_at IS NOT NULL;

COMMIT;
