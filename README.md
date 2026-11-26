<<<<<<< HEAD
# MASTERY — Next Stars Academy

A production-minded starter for the MASTERY learner and academy platform. It uses Next.js App Router and TypeScript with Supabase Auth, PostgreSQL and private Storage. There is no local-file or in-memory database.

## Product foundation

- Admin-controlled learner invitations with generated academy IDs in the form `NSA-YY-000001`.
- Learner login using the academy ID and password; staff sign in using email and password.
- Admin, educator and learner roles with database-backed access control.
- Compulsory learner learning-profile questionnaire followed by assigned baseline assessment(s).
- Admin assessment builder for single-choice, multiple-choice, ordering, written-response and written-work upload questions.
- Assignment distribution to selected learners, timed online assessments, server-enforced deadlines, auto-saving and written-work uploads.
- Question-by-question marking, marker comments, moderation fields, explicit result release and a learner results view.
- Private question image/PDF attachments and a private course-material library assignable to individual learners.
- Learner progress graph (latest 12 released assessments), weighted raw-mark average, recommendations, feedback, memo video links and assigned resources.

## Stack

- Next.js 16 App Router / React 19 / TypeScript
- Supabase Auth + `@supabase/ssr`
- Supabase PostgreSQL with Row Level Security (RLS)
- Supabase private Storage buckets
- Zod validation, Recharts and Lucide icons

`proxy.ts` refreshes the Supabase cookie session for the Next.js 16 app router. The privileged Supabase client is confined to server-only modules and is used for invitation provisioning and academy-ID lookup. The browser only receives the Supabase URL and publishable key.

## 1. Requirements

- Node.js 22 LTS or a compatible current Node 22 release
- A Supabase project
- An email provider configured for Supabase Auth invitations and password recovery

## 2. Configure Supabase

1. Create a Supabase project.
2. In Supabase Authentication settings, disable public sign-ups. Learners should only enter through the academy's admin invitation flow.
3. Configure the Auth email templates and SMTP provider. Set the site URL and allowed redirect URL to your local or production site origin, including `/auth/callback`.
4. Run `supabase/migrations/0001_initial_schema.sql` in the Supabase SQL Editor (or apply it through your established Supabase CLI workflow).
5. Create the first administrator in Supabase Auth. Confirm the email as required by your Auth policy.
6. Edit `scripts/bootstrap-admin.sql`, replace `admin@example.com` with that administrator's actual email, and run it. Verify the final query returns a profile with role `admin`.
7. Use the private buckets created by the migration: `learner-submissions`, `assessment-assets`, and `course-materials`. Keep these buckets private.

The migration creates the initial `admin`, `educator` and `learner` role model. An Auth user's profile defaults to learner; promote the academy owner separately using the bootstrap SQL. Never accept a user-provided role in an invitation form.

## 3. Environment

Copy `.env.example` to `.env.local` and supply the values from Supabase project settings:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

`SUPABASE_SECRET_KEY` is server-only. Do not prefix it with `NEXT_PUBLIC_`, commit it, or expose it to client components. The legacy `SUPABASE_SERVICE_ROLE_KEY` name is accepted as a fallback for deployments that have not moved to the newer secret-key format.

For production set `NEXT_PUBLIC_SITE_URL` to the exact HTTPS origin, configure that origin in Supabase Auth redirect allow-lists, and configure an email sender with appropriate SPF/DKIM/DMARC records.

## 4. Install and run

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

Useful checks:

```bash
npm run typecheck
npm run lint
npm run build
```

## 5. Admin workflow

1. Sign in using the initial administrator's email and password.
2. Open **Create learner** and add guardian details, learner details, grade and package.
3. MASTERY creates the learner's Auth invitation, profile, learner row and sequential academy ID. The ID is shown to the admin to share with the learner; the learner sets their own password through the invitation link.
4. Build and publish an interests questionnaire and one or more baseline assessments in **Assessments**. Assign the interests/baseline assessment(s) as required work. The onboarding profile survey is currently built into the learner flow; the academic baseline is authored through the assessment builder.
5. Use **Add media** from an assessment row to attach images or PDF pages to a specific question.
6. Assign later tests, homework, problem sets and projects from the assignment section.
7. Upload additional learning resources under **Resources**, optionally assigning them to individual learners.
8. Review submitted work in **Marking**. Add marks and feedback for each question, record any moderated mark separately, and tick the release option only when ready.

## Assessment and result integrity

- Correct options, ordering keys, model answers, rubrics and explanations live in a staff-only table. They are not stored in learner-facing question options.
- The original raw score and moderated/curved score are separate fields. The curve does not overwrite the raw mark.
- Learner results and marker feedback are readable only after the explicit release action.
- Assessment deadlines are enforced in database RPCs; the browser timer is a presentation aid, not the security boundary.
- Baseline completion is held until every required baseline assessment assigned to that learner has been submitted.
- Grading is rejected unless every question is marked exactly once and the raw total matches the question-level marks and assessment maximum.
- Learner uploads are recorded against their submission and question, and stored in a private bucket. Admin upload paths are scoped to a particular assessment/question or resource record.

## Security and operational work before go-live

This is a structured starter, not a claim of completed security certification or a fully audited production deployment. Before onboarding real learners:

- Add rate limiting / abuse protection to login and learner-ID lookup. The current server-side ID lookup does not disclose learner emails to the browser, but it should be protected against automated guessing.
- Test every RLS policy in a staging project with separate admin, educator and learner accounts, including cross-learner URL and Storage access attempts.
- Add malware scanning and file-content inspection for uploaded PDFs/images, plus upload quotas and retention rules.
- Add monitoring, error reporting, audit views, database backups and a tested restore process.
- Complete POPIA review: guardian/learner notices, lawful basis, purpose limitation, retention/deletion, data-subject access and correction process, operator agreements and incident response.
- Confirm age-appropriate consent and guardian processes for your real operating model.
- Set production CSP/security headers, secure domain cookies, SMTP configuration and an uptime / backup plan.
- Add educator account provisioning and granular subject/grade permissions before increasing the number of staff accounts.

## Current scope notes

The application foundation covers the core learner lifecycle and assessment loop. A full academy operations product will still need production-specific policy decisions and additional features such as advanced question-bank search, richer item analysis and cohort reporting, bulk import/export, guardian accounts, staff management UI, richer accommodations, payment integration, and video hosting/provider integration. Package tier is stored on each learner record; the exact subject entitlement rules (especially the Extended package's optional subject) still need to be confirmed and enforced before commercial rollout. The memo-video field currently stores an HTTPS URL rather than accepting large video uploads directly.
=======
# mastery-next-stars-academy
>>>>>>> a7ea1fa79cc90ad802dbb1f2eeee0feb521249e9
