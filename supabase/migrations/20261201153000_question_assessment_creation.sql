BEGIN;

-- Atomic creation for interactive assessments. Question content is learner
-- readable; answer keys are inserted into the separate staff-only table.
CREATE OR REPLACE FUNCTION public.create_question_assessment(
  p_title text,
  p_description text,
  p_instructions text,
  p_kind text,
  p_subject text,
  p_grade smallint,
  p_duration_minutes integer,
  p_memo_video_url text,
  p_publish_now boolean,
  p_questions jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_assessment_id uuid;
  v_question jsonb;
  v_option_value jsonb;
  v_correct_value jsonb;
  v_kind public.question_kind;
  v_question_id uuid;
  v_topic_id uuid;
  v_subject_id uuid;
  v_position integer := 0;
  v_marks numeric;
  v_total_marks numeric := 0;
  v_option_count integer;
  v_correct_count integer;
  v_option_index integer;
  v_option_ids uuid[];
  v_correct_option_ids uuid[];
  v_correct_order uuid[];
  v_option_id uuid;
  v_options jsonb;
  v_correct_indexes jsonb;
  v_prompt text;
  v_expected_answer text;
  v_explanation text;
  v_rubric text;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Staff access required';
  END IF;

  IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 3 AND 180 THEN
    RAISE EXCEPTION 'Assessment title must contain between 3 and 180 characters';
  END IF;

  IF p_kind NOT IN ('interests', 'baseline', 'quiz', 'test', 'homework', 'problem_set', 'project') THEN
    RAISE EXCEPTION 'Invalid assessment type';
  END IF;

  IF p_grade IS NULL OR p_grade NOT BETWEEN 10 AND 12 THEN
    RAISE EXCEPTION 'Select a valid grade';
  END IF;

  IF p_duration_minutes IS NOT NULL AND p_duration_minutes NOT BETWEEN 0 AND 600 THEN
    RAISE EXCEPTION 'Time limit must be between 0 and 600 minutes';
  END IF;

  IF p_memo_video_url IS NOT NULL AND p_memo_video_url <> ''
     AND p_memo_video_url !~ '^https://' THEN
    RAISE EXCEPTION 'Memo video must use HTTPS';
  END IF;

  IF p_questions IS NULL OR coalesce(jsonb_typeof(p_questions), '') <> 'array' THEN
    RAISE EXCEPTION 'Question data must be a JSON array';
  END IF;

  IF jsonb_array_length(p_questions) < 1
     OR jsonb_array_length(p_questions) > 100 THEN
    RAISE EXCEPTION 'Add between 1 and 100 questions';
  END IF;

  -- Validate the question set and calculate the assessment total before
  -- inserting anything. A failure rolls back the entire RPC transaction.
  FOR v_question IN SELECT value FROM jsonb_array_elements(p_questions)
  LOOP
    IF jsonb_typeof(v_question) <> 'object' THEN
      RAISE EXCEPTION 'Invalid question data';
    END IF;

    IF coalesce(v_question ->> 'kind', '') NOT IN (
      'single_choice', 'multiple_choice', 'ordering',
      'short_answer', 'long_answer', 'file_upload'
    ) THEN
      RAISE EXCEPTION 'A question has an unsupported question type';
    END IF;

    v_kind := (v_question ->> 'kind')::public.question_kind;
    v_prompt := btrim(coalesce(v_question ->> 'prompt', ''));
    IF char_length(v_prompt) NOT BETWEEN 1 AND 5000 THEN
      RAISE EXCEPTION 'Every question needs a prompt of up to 5000 characters';
    END IF;

    BEGIN
      v_marks := (v_question ->> 'marks')::numeric;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Every question needs a valid mark value';
    END;

    IF v_marks IS NULL OR v_marks <= 0 OR v_marks > 1000 THEN
      RAISE EXCEPTION 'Question marks must be greater than zero and no more than 1000';
    END IF;

    v_options := coalesce(v_question -> 'options', '[]'::jsonb);
    v_correct_indexes := coalesce(v_question -> 'correctIndexes', '[]'::jsonb);
    v_correct_count := CASE
      WHEN jsonb_typeof(v_correct_indexes) = 'array'
      THEN jsonb_array_length(v_correct_indexes)
      ELSE 0
    END;

    IF jsonb_typeof(v_options) <> 'array'
       OR jsonb_typeof(v_correct_indexes) <> 'array' THEN
      RAISE EXCEPTION 'Question options or correct-answer data are invalid';
    END IF;

    SELECT count(*)::integer
    INTO v_option_count
    FROM jsonb_array_elements(v_options) AS item(value)
    WHERE jsonb_typeof(item.value) = 'string'
      AND char_length(btrim(item.value #>> '{}')) BETWEEN 1 AND 500;

    IF v_kind IN ('single_choice', 'multiple_choice', 'ordering') THEN
      IF v_option_count < 2 OR v_option_count <> jsonb_array_length(v_options) THEN
        RAISE EXCEPTION 'Choice and ordering questions need at least two non-empty options';
      END IF;
      IF v_option_count > 12 THEN
        RAISE EXCEPTION 'A question can have no more than 12 options';
      END IF;

      IF v_kind = 'single_choice' AND v_correct_count <> 1 THEN
        RAISE EXCEPTION 'Select exactly one correct answer for each single-choice question';
      ELSIF v_kind = 'multiple_choice' AND v_correct_count < 1 THEN
        RAISE EXCEPTION 'Select at least one correct answer for each multiple-choice question';
      END IF;

      IF v_kind = 'ordering' AND v_correct_count <> 0 THEN
        RAISE EXCEPTION 'Ordering questions use the option order as their answer key';
      END IF;
    ELSIF jsonb_array_length(v_options) <> 0 OR v_correct_count <> 0 THEN
      RAISE EXCEPTION 'Written and file-upload questions cannot include answer options';
    END IF;

    v_topic_id := null;
    IF nullif(v_question ->> 'topicId', '') IS NOT NULL THEN
      BEGIN
        v_topic_id := (v_question ->> 'topicId')::uuid;
      EXCEPTION WHEN others THEN
        RAISE EXCEPTION 'A question contains an invalid topic';
      END;

      SELECT t.subject_id INTO v_subject_id
      FROM public.topics t
      WHERE t.id = v_topic_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'A selected topic no longer exists';
      END IF;
    END IF;

    v_total_marks := v_total_marks + v_marks;
    v_position := v_position + 1;
  END LOOP;

  IF v_total_marks <= 0 OR v_total_marks > 100000 THEN
    RAISE EXCEPTION 'Assessment total marks are outside the permitted range';
  END IF;

  INSERT INTO public.assessments (
    created_by, title, description, instructions, kind, subject, grade,
    status, delivery_mode, duration_minutes, total_marks, memo_video_url
  )
  VALUES (
    auth.uid(),
    btrim(p_title),
    nullif(btrim(coalesce(p_description, '')), ''),
    nullif(btrim(coalesce(p_instructions, '')), ''),
    p_kind::public.assessment_kind,
    nullif(btrim(coalesce(p_subject, '')), ''),
    p_grade,
    CASE WHEN coalesce(p_publish_now, false) THEN 'published'::public.assessment_status
         ELSE 'draft'::public.assessment_status END,
    'questions',
    nullif(p_duration_minutes, 0),
    v_total_marks,
    nullif(p_memo_video_url, '')
  )
  RETURNING id INTO v_assessment_id;

  v_position := 0;

  FOR v_question IN SELECT value FROM jsonb_array_elements(p_questions)
  LOOP
    v_kind := (v_question ->> 'kind')::public.question_kind;
    v_marks := (v_question ->> 'marks')::numeric;
    v_topic_id := nullif(v_question ->> 'topicId', '')::uuid;
    v_subject_id := null;

    IF v_topic_id IS NOT NULL THEN
      SELECT t.subject_id INTO v_subject_id
      FROM public.topics t
      WHERE t.id = v_topic_id;
    END IF;

    INSERT INTO public.assessment_questions (
      assessment_id, subject_id, topic_id, position, kind, prompt, marks, config
    )
    VALUES (
      v_assessment_id,
      v_subject_id,
      v_topic_id,
      v_position,
      v_kind,
      btrim(v_question ->> 'prompt'),
      v_marks,
      '{}'::jsonb
    )
    RETURNING id INTO v_question_id;

    v_option_ids := ARRAY[]::uuid[];
    v_correct_option_ids := ARRAY[]::uuid[];
    v_correct_order := ARRAY[]::uuid[];
    v_options := coalesce(v_question -> 'options', '[]'::jsonb);

    FOR v_option_value IN
      SELECT value FROM jsonb_array_elements(v_options) WITH ORDINALITY AS option_row(value, position)
      ORDER BY position
    LOOP
      INSERT INTO public.assessment_question_options (question_id, position, option_text)
      VALUES (
        v_question_id,
        cardinality(v_option_ids),
        btrim(v_option_value #>> '{}')
      )
      RETURNING id INTO v_option_id;

      v_option_ids := array_append(v_option_ids, v_option_id);
    END LOOP;

    IF v_kind IN ('single_choice', 'multiple_choice') THEN
      v_correct_indexes := coalesce(v_question -> 'correctIndexes', '[]'::jsonb);
      FOR v_correct_value IN SELECT value FROM jsonb_array_elements(v_correct_indexes)
      LOOP
        BEGIN
          v_option_index := (v_correct_value #>> '{}')::integer;
        EXCEPTION WHEN others THEN
          RAISE EXCEPTION 'Correct-answer option index is invalid';
        END;

        IF v_option_index < 0 OR v_option_index >= cardinality(v_option_ids) THEN
          RAISE EXCEPTION 'Correct-answer option index is outside the option list';
        END IF;

        v_correct_option_ids := array_append(v_correct_option_ids, v_option_ids[v_option_index + 1]);
      END LOOP;

      IF cardinality(v_correct_option_ids) <> (
        SELECT count(DISTINCT item)
        FROM unnest(v_correct_option_ids) AS selected(item)
      ) THEN
        RAISE EXCEPTION 'A correct answer option cannot be selected more than once';
      END IF;
    ELSIF v_kind = 'ordering' THEN
      v_correct_order := v_option_ids;
    END IF;

    v_expected_answer := nullif(btrim(coalesce(v_question ->> 'expectedAnswer', '')), '');
    v_explanation := nullif(btrim(coalesce(v_question ->> 'explanation', '')), '');
    v_rubric := nullif(btrim(coalesce(v_question ->> 'rubric', '')), '');

    INSERT INTO public.assessment_question_answer_keys (
      question_id, correct_option_ids, correct_order,
      expected_answer, rubric, explanation
    )
    VALUES (
      v_question_id,
      v_correct_option_ids,
      v_correct_order,
      v_expected_answer,
      CASE WHEN v_rubric IS NULL THEN '{}'::jsonb
           ELSE jsonb_build_object('criteria', v_rubric) END,
      v_explanation
    );

    v_position := v_position + 1;
  END LOOP;

  RETURN v_assessment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_question_assessment(
  text, text, text, text, text, smallint, integer, text, boolean, jsonb
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_question_assessment(
  text, text, text, text, text, smallint, integer, text, boolean, jsonb
) TO authenticated;

COMMIT;
