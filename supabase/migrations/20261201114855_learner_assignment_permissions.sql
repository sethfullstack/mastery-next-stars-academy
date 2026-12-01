
-- MASTERY: Learner assignment permissions
-- Preserve existing Row Level Security policies.

BEGIN;

GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE
ON TABLE public.learner_assignments
TO authenticated;

COMMIT;
