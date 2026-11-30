
-- =============================================
-- MASTERY
-- STORAGE POLICY PERMISSION FIX
-- NEXT STARS ACADEMY
-- =============================================

BEGIN;

-- ---------------------------------------------
-- 1. STAFF PERMISSION CHECK
-- ---------------------------------------------

CREATE OR REPLACE FUNCTION public.ma_storage_is_staff()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role::text IN ('admin', 'educator')
    );
$$;


-- ---------------------------------------------
-- 2. ASSESSMENT PAPER ACCESS
-- ---------------------------------------------

CREATE OR REPLACE FUNCTION public.ma_can_manage_assessment_asset(
    p_object_name TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT
        public.ma_storage_is_staff()
        AND EXISTS (
            SELECT 1
            FROM public.assessments a
            WHERE a.id::text = split_part(p_object_name, '/', 1)
        );
$$;


CREATE OR REPLACE FUNCTION public.ma_can_read_assessment_asset(
    p_object_name TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT
        public.ma_storage_is_staff()
        OR EXISTS (
            SELECT 1
            FROM public.learners l
            JOIN public.learner_assignments la
                ON la.learner_id = l.id
            JOIN public.assessments a
                ON a.id = la.assessment_id
            WHERE l.auth_user_id = auth.uid()
              AND a.id::text = split_part(p_object_name, '/', 1)
              AND a.status::text = 'published'
        );
$$;


-- ---------------------------------------------
-- 3. LEARNER SUBMISSION ACCESS
-- ---------------------------------------------

CREATE OR REPLACE FUNCTION public.ma_can_read_submission_file(
    p_object_name TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT
        public.ma_storage_is_staff()
        OR EXISTS (
            SELECT 1
            FROM public.learners l
            JOIN public.assessment_submissions s
                ON s.learner_id = l.id
            WHERE l.auth_user_id = auth.uid()
              AND l.id::text = split_part(p_object_name, '/', 1)
              AND s.id::text = split_part(p_object_name, '/', 2)
        );
$$;


CREATE OR REPLACE FUNCTION public.ma_can_upload_submission_file(
    p_object_name TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.learners l
        JOIN public.assessment_submissions s
            ON s.learner_id = l.id
        WHERE l.auth_user_id = auth.uid()
          AND l.id::text = split_part(p_object_name, '/', 1)
          AND s.id::text = split_part(p_object_name, '/', 2)
          AND s.status::text = 'in_progress'
          AND (
              s.deadline_at IS NULL
              OR now() <= s.deadline_at
          )
    );
$$;


CREATE OR REPLACE FUNCTION public.ma_can_delete_submission_file(
    p_object_name TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT
        public.ma_storage_is_staff()
        OR public.ma_can_upload_submission_file(p_object_name);
$$;


-- ---------------------------------------------
-- 4. FUNCTION PERMISSIONS
-- ---------------------------------------------

REVOKE ALL ON FUNCTION public.ma_storage_is_staff()
FROM PUBLIC;

REVOKE ALL ON FUNCTION public.ma_can_manage_assessment_asset(TEXT)
FROM PUBLIC;

REVOKE ALL ON FUNCTION public.ma_can_read_assessment_asset(TEXT)
FROM PUBLIC;

REVOKE ALL ON FUNCTION public.ma_can_read_submission_file(TEXT)
FROM PUBLIC;

REVOKE ALL ON FUNCTION public.ma_can_upload_submission_file(TEXT)
FROM PUBLIC;

REVOKE ALL ON FUNCTION public.ma_can_delete_submission_file(TEXT)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.ma_storage_is_staff()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.ma_can_manage_assessment_asset(TEXT)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.ma_can_read_assessment_asset(TEXT)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.ma_can_read_submission_file(TEXT)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.ma_can_upload_submission_file(TEXT)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.ma_can_delete_submission_file(TEXT)
TO authenticated;


-- ---------------------------------------------
-- 5. REMOVE CONFLICTING OLD POLICIES
-- ---------------------------------------------

DROP POLICY IF EXISTS
    "Assigned learners read assessment assets"
ON storage.objects;

DROP POLICY IF EXISTS
    "Staff upload assessment assets"
ON storage.objects;

DROP POLICY IF EXISTS
    "Learners and staff read permitted submission files"
ON storage.objects;

DROP POLICY IF EXISTS
    "Learners upload files only to their own submission folder"
ON storage.objects;

DROP POLICY IF EXISTS
    "MASTERY assessment PDF staff upload"
ON storage.objects;

DROP POLICY IF EXISTS
    "MASTERY assessment PDF authorized read"
ON storage.objects;

DROP POLICY IF EXISTS
    "MASTERY assessment PDF staff delete"
ON storage.objects;


-- ---------------------------------------------
-- 6. ASSESSMENT ASSET POLICIES
-- ---------------------------------------------

CREATE POLICY "MASTERY secure assessment asset read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'assessment-assets'
    AND public.ma_can_read_assessment_asset(name)
);


CREATE POLICY "MASTERY secure assessment asset upload"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'assessment-assets'
    AND public.ma_can_manage_assessment_asset(name)
);


CREATE POLICY "MASTERY secure assessment asset delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
    bucket_id = 'assessment-assets'
    AND public.ma_can_manage_assessment_asset(name)
);


-- ---------------------------------------------
-- 7. LEARNER SUBMISSION POLICIES
-- ---------------------------------------------

CREATE POLICY "MASTERY secure submission file read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'learner-submissions'
    AND public.ma_can_read_submission_file(name)
);


CREATE POLICY "MASTERY secure submission file upload"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'learner-submissions'
    AND public.ma_can_upload_submission_file(name)
);


CREATE POLICY "MASTERY secure submission file delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
    bucket_id = 'learner-submissions'
    AND public.ma_can_delete_submission_file(name)
);


COMMIT;
