
-- =============================================
-- MASTERY
-- Migration 0003
-- Authentication and profile read permissions
-- Next Stars Academy
-- =============================================

BEGIN;

-- Ensure the application roles can access public.
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- Authenticated users need profile access.
-- Existing RLS policies restrict them to permitted rows.
GRANT SELECT
ON TABLE public.profiles
TO authenticated, service_role;

-- Learners must be able to retrieve their own learner records.
GRANT SELECT
ON TABLE public.learners
TO authenticated;

-- Server-side account provisioning and role lookup.
GRANT SELECT
ON TABLE public.learners
TO service_role;

GRANT UPDATE
ON TABLE public.learners
TO service_role;

COMMIT;
