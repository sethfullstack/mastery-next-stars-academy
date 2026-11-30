
-- =============================================
-- MASTERY
-- ASSESSMENT PDF STORAGE
-- Next Stars Academy
-- =============================================

BEGIN;

-- 1. Create or configure the private bucket.

INSERT INTO storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
VALUES (
    'assessment-assets',
    'assessment-assets',
    false,
    20971520,
    ARRAY['application/pdf']
)
ON CONFLICT (id)
DO UPDATE SET
    public = false,
    file_size_limit = 20971520,
    allowed_mime_types = ARRAY['application/pdf'];

-- 2. Secure helper: staff may manage assessment PDFs.

CREATE OR REPLACE FUNCTION public.can_manage_assessment_asset(
    p_object_name TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
    SELECT
        EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.role::text IN ('admin', 'educator')
        )
        AND EXISTS (
            SELECT 1
            FROM public.assessments a
            WHERE a.id::text = split_part(p_object_name, '/', 1)
              AND a.delivery_mode = 'pdf'
        );
$function$;

-- 3. Secure helper: only assigned learners and staff
-- may read assessment papers.

CREATE OR REPLACE FUNCTION public.can_access_assessment_asset(
    p_object_name TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
    SELECT
        EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.role::text IN ('admin', 'educator')
        )
        OR EXISTS (
            SELECT 1
            FROM public.learners l
            JOIN public.learner_assignments la
                ON la.learner_id = l.id
            JOIN public.assessments a
                ON a.id = la.assessment_id
            WHERE l.auth_user_id = auth.uid()
              AND a.id::text = split_part(p_object_name, '/', 1)
              AND a.paper_object_path = p_object_name
              AND a.delivery_mode = 'pdf'
              AND a.status = 'published'
        );
$function$;

REVOKE ALL ON FUNCTION
    public.can_manage_assessment_asset(TEXT)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
    public.can_access_assessment_asset(TEXT)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
    public.can_manage_assessment_asset(TEXT)
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.can_access_assessment_asset(TEXT)
TO authenticated;

-- 4. Remove previous versions of our policies.

DROP POLICY IF EXISTS
    "MASTERY assessment PDF staff upload"
ON storage.objects;

DROP POLICY IF EXISTS
    "MASTERY assessment PDF authorized read"
ON storage.objects;

DROP POLICY IF EXISTS
    "MASTERY assessment PDF staff delete"
ON storage.objects;

-- 5. Staff can upload assessment PDFs.

CREATE POLICY "MASTERY assessment PDF staff upload"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'assessment-assets'
    AND public.can_manage_assessment_asset(name)
);

-- 6. Staff and assigned learners can read the paper.

CREATE POLICY "MASTERY assessment PDF authorized read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'assessment-assets'
    AND public.can_access_assessment_asset(name)
);

-- 7. Staff can remove papers when correcting failed uploads.

CREATE POLICY "MASTERY assessment PDF staff delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
    bucket_id = 'assessment-assets'
    AND public.can_manage_assessment_asset(name)
);

COMMIT;
