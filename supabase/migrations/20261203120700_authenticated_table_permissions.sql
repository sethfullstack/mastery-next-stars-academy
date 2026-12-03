BEGIN;

-- Supabase REST requests made with the publishable key run as authenticated.
-- Row-level security decides WHICH rows each role can access; SQL grants decide
-- whether PostgREST can access the table at all. Both layers are required.
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- Keep the application tables private from anonymous requests, and grant the
-- authenticated application role the table operations used by the admin and
-- learner portals. Every table in this list must have RLS enabled before it is
-- granted; a missing RLS configuration aborts this migration rather than
-- accidentally exposing a table.
DO $$
DECLARE
  v_table_name text;
  v_table_oid oid;
  v_rls_enabled boolean;
  v_application_tables text[] := ARRAY[
    'profiles',
    'learners',
    'learner_learning_profiles',
    'subjects',
    'topics',
    'assessments',
    'assessment_questions',
    'assessment_question_options',
    'assessment_question_answer_keys',
    'learner_assignments',
    'assessment_submissions',
    'assessment_responses',
    'assessment_results',
    'submission_files',
    'learning_resources',
    'learner_resource_assignments',
    'learning_recommendations',
    'grade_events',
    'audit_logs',
    'learner_staff_notes',
    'learner_baseline_marks'
  ];
BEGIN
  FOREACH v_table_name IN ARRAY v_application_tables
  LOOP
    v_table_oid := to_regclass(format('%I.%I', 'public', v_table_name));

    -- Later feature tables may not exist in an older database yet. The
    -- corresponding feature migration creates them and this permissions
    -- migration grants them when present.
    IF v_table_oid IS NULL THEN
      CONTINUE;
    END IF;

    SELECT c.relrowsecurity
      INTO v_rls_enabled
    FROM pg_catalog.pg_class c
    WHERE c.oid = v_table_oid;

    IF NOT coalesce(v_rls_enabled, false) THEN
      RAISE EXCEPTION
        'MASTERY permissions migration stopped: public.% must have row-level security enabled first',
        v_table_name;
    END IF;

    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON TABLE %I.%I FROM anon, PUBLIC',
      'public',
      v_table_name
    );

    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I.%I TO authenticated, service_role',
      'public',
      v_table_name
    );
  END LOOP;
END;
$$;

-- Learner attempts, saved answers, released marks and administrator-entered
-- baseline marks must be changed through their validated SECURITY DEFINER RPCs.
-- Do not turn the table grants above into direct client-side write access.
REVOKE INSERT, UPDATE, DELETE
  ON TABLE public.assessment_submissions
  FROM authenticated;

REVOKE INSERT, UPDATE, DELETE
  ON TABLE public.assessment_responses
  FROM authenticated;

REVOKE INSERT, UPDATE, DELETE
  ON TABLE public.assessment_results
  FROM authenticated;

DO $$
BEGIN
  IF to_regclass('public.learner_baseline_marks') IS NOT NULL THEN
    REVOKE INSERT, UPDATE, DELETE
      ON TABLE public.learner_baseline_marks
      FROM authenticated;
  END IF;
END;
$$;

-- Resource permissions: staff can manage the resource library and assignments;
-- a learner can only read a resource after it has been assigned to that learner.
ALTER TABLE public.learning_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learner_resource_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage learning resources"
  ON public.learning_resources;
CREATE POLICY "Staff manage learning resources"
  ON public.learning_resources
  FOR ALL
  TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Learners read assigned resources"
  ON public.learning_resources;
CREATE POLICY "Learners read assigned resources"
  ON public.learning_resources
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.learner_resource_assignments ra
      WHERE ra.resource_id = learning_resources.id
        AND ra.learner_id = public.current_learner_id()
    )
  );

DROP POLICY IF EXISTS "Staff manage resource assignments"
  ON public.learner_resource_assignments;
CREATE POLICY "Staff manage resource assignments"
  ON public.learner_resource_assignments
  FOR ALL
  TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Learners read their resource assignments"
  ON public.learner_resource_assignments;
CREATE POLICY "Learners read their resource assignments"
  ON public.learner_resource_assignments
  FOR SELECT
  TO authenticated
  USING (learner_id = public.current_learner_id());

-- Fail early if the reported resource-table permissions are still absent.
DO $$
BEGIN
  IF NOT has_table_privilege(
    'authenticated',
    'public.learning_resources',
    'SELECT'
  ) OR NOT has_table_privilege(
    'authenticated',
    'public.learning_resources',
    'INSERT'
  ) OR NOT has_table_privilege(
    'authenticated',
    'public.learner_resource_assignments',
    'SELECT'
  ) OR NOT has_table_privilege(
    'authenticated',
    'public.learner_resource_assignments',
    'INSERT'
  ) THEN
    RAISE EXCEPTION
      'MASTERY resource table grants were not applied successfully';
  END IF;
END;
$$;

COMMENT ON TABLE public.learning_resources IS
  'Private academy resources. Staff access is controlled by RLS; learners can read only resources assigned to their learner record.';

COMMENT ON TABLE public.learner_resource_assignments IS
  'Resource-to-learner assignments. Staff manage assignments; learners can read only their own assignments.';

COMMIT;
