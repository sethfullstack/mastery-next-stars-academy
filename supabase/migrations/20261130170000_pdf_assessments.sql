
-- =============================================
-- MASTERY: PDF-FIRST ASSESSMENT SYSTEM
-- Next Stars Academy
-- Migration: 0003
-- =============================================

BEGIN;

-- Add PDF assessment metadata.
ALTER TABLE public.assessments
ADD COLUMN IF NOT EXISTS delivery_mode TEXT NOT NULL DEFAULT 'questions'
CHECK (delivery_mode IN ('questions', 'pdf')),
ADD COLUMN IF NOT EXISTS paper_object_path TEXT,
ADD COLUMN IF NOT EXISTS paper_original_filename TEXT,
ADD COLUMN IF NOT EXISTS paper_mime_type TEXT,
ADD COLUMN IF NOT EXISTS paper_size_bytes BIGINT;

-- A PDF assessment cannot be published until its paper
-- has been uploaded and its metadata has been saved.
ALTER TABLE public.assessments
DROP CONSTRAINT IF EXISTS assessments_pdf_paper_metadata_check;

ALTER TABLE public.assessments
ADD CONSTRAINT assessments_pdf_paper_metadata_check
CHECK (
    delivery_mode <> 'pdf'
    OR status <> 'published'
    OR (
        paper_object_path IS NOT NULL
        AND paper_original_filename IS NOT NULL
        AND paper_mime_type = 'application/pdf'
        AND paper_size_bytes BETWEEN 1 AND 20971520
    )
);

CREATE INDEX IF NOT EXISTS assessments_delivery_mode_status_idx
ON public.assessments(delivery_mode, status);

-- =============================================
-- REQUIRE A PDF BEFORE FINAL SUBMISSION
-- =============================================

CREATE OR REPLACE FUNCTION public.submit_assessment(
    p_submission_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_learner_assignment_id UUID;
    v_status public.submission_status;
    v_deadline TIMESTAMPTZ;
    v_delivery_mode TEXT;
BEGIN
    SELECT
        s.learner_assignment_id,
        s.status,
        s.deadline_at,
        a.delivery_mode
    INTO
        v_learner_assignment_id,
        v_status,
        v_deadline,
        v_delivery_mode
    FROM public.assessment_submissions s
    JOIN public.learner_assignments la
        ON la.id = s.learner_assignment_id
    JOIN public.assessments a
        ON a.id = la.assessment_id
    WHERE s.id = p_submission_id
      AND s.learner_id = public.current_learner_id();

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Submission not found';
    END IF;

    IF v_status <> 'in_progress' THEN
        RAISE EXCEPTION 'This submission has already been submitted';
    END IF;

    IF v_deadline IS NOT NULL AND now() > v_deadline THEN
        RAISE EXCEPTION 'The assessment deadline has passed';
    END IF;

    IF v_delivery_mode = 'pdf' THEN

        IF NOT EXISTS (
            SELECT 1
            FROM public.submission_files f
            WHERE f.submission_id = p_submission_id
              AND f.learner_id = public.current_learner_id()
              AND f.bucket_id = 'learner-submissions'
              AND f.mime_type = 'application/pdf'
        ) THEN
            RAISE EXCEPTION
                'Upload your completed answer PDF before submitting';
        END IF;

    ELSE

        IF EXISTS (
            SELECT 1
            FROM public.assessment_questions q
            JOIN public.learner_assignments la
                ON la.assessment_id = q.assessment_id
            JOIN public.assessment_submissions s
                ON s.learner_assignment_id = la.id
            WHERE s.id = p_submission_id
              AND q.kind = 'file_upload'
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.submission_files f
                  WHERE f.submission_id = s.id
                    AND f.question_id = q.id
              )
        ) THEN
            RAISE EXCEPTION
                'Upload the required written working before submitting';
        END IF;

    END IF;

    -- Preserve automatic marking for any older
    -- question-based assessments.
    UPDATE public.assessment_responses r
    SET awarded_marks = q.marks,
        marked_at = now()
    FROM public.assessment_questions q
    JOIN public.assessment_question_answer_keys k
        ON k.question_id = q.id
    WHERE r.submission_id = p_submission_id
      AND r.question_id = q.id
      AND (
          (q.kind = 'single_choice'
           AND r.answer ->> 'optionId' = ANY (
               SELECT correct_option.option_id::text
               FROM unnest(k.correct_option_ids)
               AS correct_option(option_id)
           ))
          OR
          (q.kind = 'multiple_choice'
           AND (
               SELECT coalesce(
                   array_agg(a.value ORDER BY a.value), '{}'
               )
               FROM jsonb_array_elements_text(r.answer) AS a(value)
           ) = (
               SELECT coalesce(
                   array_agg(correct_option.option_id::text
                   ORDER BY correct_option.option_id::text), '{}'
               )
               FROM unnest(k.correct_option_ids)
               AS correct_option(option_id)
           ))
          OR
          (q.kind = 'ordering'
           AND (
               SELECT coalesce(
                   array_agg(a.value ORDER BY a.n), '{}'
               )
               FROM jsonb_array_elements_text(r.answer)
               WITH ORDINALITY AS a(value,n)
           ) = (
               SELECT coalesce(
                   array_agg(x::text ORDER BY n), '{}'
               )
               FROM unnest(k.correct_order)
               WITH ORDINALITY AS a(x,n)
           ))
      );

    UPDATE public.assessment_submissions
    SET status = 'submitted',
        submitted_at = now()
    WHERE id = p_submission_id;

    UPDATE public.learner_assignments
    SET status = 'submitted'
    WHERE id = v_learner_assignment_id;

END;
$$;

REVOKE ALL ON FUNCTION public.submit_assessment(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_assessment(UUID) TO authenticated;

-- =============================================
-- PDF ASSESSMENT GRADING
-- =============================================

CREATE OR REPLACE FUNCTION public.grade_pdf_submission(
    p_submission_id UUID,
    p_raw_score NUMERIC,
    p_max_score NUMERIC,
    p_curved_score NUMERIC DEFAULT NULL,
    p_curve_notes TEXT DEFAULT NULL,
    p_feedback TEXT DEFAULT NULL,
    p_release BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_learner_id UUID;
    v_assignment_id UUID;
    v_status public.submission_status;
    v_expected_max NUMERIC;
    v_delivery_mode TEXT;
BEGIN

    IF NOT public.is_staff() THEN
        RAISE EXCEPTION 'Staff access required';
    END IF;

    SELECT
        s.learner_id,
        s.learner_assignment_id,
        s.status,
        a.total_marks,
        a.delivery_mode
    INTO
        v_learner_id,
        v_assignment_id,
        v_status,
        v_expected_max,
        v_delivery_mode
    FROM public.assessment_submissions s
    JOIN public.learner_assignments la
        ON la.id = s.learner_assignment_id
    JOIN public.assessments a
        ON a.id = la.assessment_id
    WHERE s.id = p_submission_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Submission not found';
    END IF;

    IF v_delivery_mode <> 'pdf' THEN
        RAISE EXCEPTION 'This is not a PDF assessment';
    END IF;

    IF v_status NOT IN ('submitted', 'graded', 'returned') THEN
        RAISE EXCEPTION 'Submission is not ready for marking';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.submission_files f
        WHERE f.submission_id = p_submission_id
          AND f.learner_id = v_learner_id
          AND f.bucket_id = 'learner-submissions'
          AND f.mime_type = 'application/pdf'
    ) THEN
        RAISE EXCEPTION 'Learner answer PDF is missing';
    END IF;

    IF p_max_score IS NULL
       OR p_max_score <= 0
       OR abs(p_max_score - v_expected_max) > 0.01 THEN
        RAISE EXCEPTION 'Maximum mark does not match the assessment';
    END IF;

    IF p_raw_score IS NULL
       OR p_raw_score < 0
       OR p_raw_score > p_max_score THEN
        RAISE EXCEPTION 'Invalid raw mark';
    END IF;

    IF p_curved_score IS NOT NULL
       AND (
           p_curved_score < 0
           OR p_curved_score > p_max_score
       ) THEN
        RAISE EXCEPTION 'Invalid moderated mark';
    END IF;

    INSERT INTO public.assessment_results (
        submission_id,
        learner_id,
        raw_score,
        max_score,
        curved_score,
        curve_notes,
        feedback,
        graded_by,
        graded_at,
        released_at
    )
    VALUES (
        p_submission_id,
        v_learner_id,
        p_raw_score,
        p_max_score,
        p_curved_score,
        nullif(p_curve_notes, ''),
        nullif(p_feedback, ''),
        auth.uid(),
        now(),
        CASE WHEN p_release THEN now() ELSE NULL END
    )
    ON CONFLICT (submission_id)
    DO UPDATE SET
        raw_score = EXCLUDED.raw_score,
        max_score = EXCLUDED.max_score,
        curved_score = EXCLUDED.curved_score,
        curve_notes = EXCLUDED.curve_notes,
        feedback = EXCLUDED.feedback,
        graded_by = EXCLUDED.graded_by,
        graded_at = now(),
        released_at = CASE
            WHEN p_release
                THEN coalesce(assessment_results.released_at, now())
            ELSE NULL
        END;

    UPDATE public.assessment_submissions
    SET status = 'graded'
    WHERE id = p_submission_id;

    UPDATE public.learner_assignments
    SET status = 'graded'
    WHERE id = v_assignment_id;

    -- Create a broad subject recommendation when a released
    -- PDF assessment result is below 70%.
    IF p_release AND (p_raw_score / p_max_score) < 0.70 THEN
        INSERT INTO public.learning_recommendations (
            learner_id, created_by, subject, title,
            rationale, suggested_action, priority
        )
        SELECT
            v_learner_id,
            auth.uid(),
            a.subject,
            'Strengthen ' || a.subject || ' foundations',
            'This assessment indicates that some concepts in ' ||
                a.subject || ' may need more practice.',
            'Review the returned paper, correct the questions you found difficult, and complete targeted practice with your educator.',
            CASE
                WHEN (p_raw_score / p_max_score) < 0.40 THEN 1
                WHEN (p_raw_score / p_max_score) < 0.55 THEN 2
                ELSE 3
            END
        FROM public.learner_assignments la
        JOIN public.assessments a ON a.id = la.assessment_id
        WHERE la.id = v_assignment_id
          AND a.subject IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM public.learning_recommendations lr
              WHERE lr.learner_id = v_learner_id
                AND lr.subject = a.subject
                AND lr.status = 'open'
                AND lr.topic_id IS NULL
                AND lr.title = 'Strengthen ' || a.subject || ' foundations'
          );
    END IF;

    INSERT INTO public.grade_events (
        submission_id, actor_id, event_type,
        new_raw_score, new_curved_score, notes
    )
    VALUES (
        p_submission_id, auth.uid(), 'marked',
        p_raw_score, p_curved_score, p_curve_notes
    );

END;
$$;

REVOKE ALL ON FUNCTION public.grade_pdf_submission(
    UUID, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, BOOLEAN
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.grade_pdf_submission(
    UUID, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, BOOLEAN
) TO authenticated;

COMMIT;
