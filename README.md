# MASTERY — Next Stars Academy

MASTERY is the learner and academy workspace for Next Stars Academy. It combines learner onboarding, assigned assessments, written submissions, educator marking, individual learner records and progress reporting.

## Product capabilities

### Learner workspace
- Secure learner accounts with an academy ID, learner profile questionnaire and baseline-assessment flow.
- An assessment centre for both uploaded PDF papers and question-based assessments.
- Saved responses, written-work attachments and final submission, with suggested assessment durations that never auto-submit or lock a learner out.
- Upload an existing answer PDF or convert ordered photographs of written work into a PDF for a PDF paper.
- Results, moderated marks, released feedback, solution access and assigned learning resources.
- Progress graph, weighted raw-mark average, assignments and recommended focus areas.

### Academy workspace
- Admin-controlled learner account creation and learner directory.
- Individual learner records with guardian details, interests, learning preferences, confidence, study habits and goals.
- Learner assessment history, raw and moderated marks, feedback and progress graph.
- Private administrator notes attached to learner records.
- PDF assessment upload, publishing and assignment distribution.
- Learner submission review, marking, moderation notes and explicit result release.
- Curriculum topics, learning resources and recommendations.

### Roles
- **Admin:** manages learner records, private learner notes, assessments, resources, curriculum and marking.
- **Educator:** manages assessments, resources and marking.
- **Learner:** completes assigned work and sees their own released results and resources.

## Technology

- Next.js App Router / React / TypeScript
- Supabase Auth and `@supabase/ssr`
- Supabase PostgreSQL with Row Level Security (RLS)
- Supabase private Storage buckets
- Zod validation, Recharts and Lucide icons

The privileged Supabase client is server-only. The browser must never receive the Supabase secret key or unrestricted service-role credentials.

## Requirements

- Node.js 22 LTS (or a compatible current Node 22 release)
- A Supabase project
- SMTP/email delivery configured in Supabase Auth for invitation and password recovery workflows

## Supabase setup

1. Create a Supabase project.
2. Disable public sign-ups in Supabase Auth. Learners should enter through the academy-controlled account creation process.
3. Configure the Auth site URL, redirect URLs and email sender.
4. Apply every SQL migration in `supabase/migrations` in filename order. With the Supabase CLI, link the project and run `supabase db push`. When using the SQL Editor, run the migration files in ascending filename order, including the learner-profile-and-notes migration.
5. Create the first administrator in Supabase Auth, then configure and run `scripts/bootstrap-admin.sql` with that administrator's email.
6. Keep the `learner-submissions`, `assessment-assets` and `course-materials` Storage buckets private.
7. Confirm that the configured storage policies and database migrations have all been applied before testing uploads.

The database trigger creates the application profile and learner record for newly provisioned learner accounts. Role promotion is an administrator operation; never accept a role supplied by a public form.

## Environment variables

Copy `.env.example` to `.env.local` and set the values for the Supabase project:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

`SUPABASE_SECRET_KEY` is server-only. Do not prefix it with `NEXT_PUBLIC_`, commit it, or import the admin client into a client component. The older `SUPABASE_SERVICE_ROLE_KEY` environment variable is accepted as a fallback for existing deployments.

For production, set `NEXT_PUBLIC_SITE_URL` to the exact HTTPS origin and add that origin to Supabase Auth redirect allow-lists.

## Local development

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Run these checks before pushing changes:

```bash
npm run typecheck
npm run lint
npm run build
```

## Learner and assessment workflows

1. An administrator creates a learner account and privately hands over the temporary credentials.
2. The learner signs in, sets a permanent password and completes the learning-profile questionnaire.
3. The academy assigns the required baseline assessment(s).
4. From the learner dashboard or baseline area, the learner opens an assignment. MASTERY verifies ownership and starts or resumes the assessment attempt on the server.
5. For a PDF assessment, the learner opens or downloads the paper, uploads an answer PDF or photographs converted into a PDF, then submits. Files upload directly to private Supabase Storage through a signed upload token and are verified by the server before being registered.
6. For a question-based assessment, the learner answers each question. Responses are saved through a server-side database function; written work can be attached to its question and is uploaded directly to private Storage.
7. Suggested assessment durations are displayed for planning only. They do not auto-submit work or lock learners out. Actual assignment due dates and explicit assessment closing dates are checked by the database.
8. Staff review submissions in the marking area, record marks and feedback, and explicitly release the result.
9. Learners see released results and recommendations in their dashboard. Admins can open each learner record to review profile information, marks, progress and private notes.

## Assessment integrity and access controls

- Assignment access is scoped to the authenticated learner; an assignment UUID in a URL is not sufficient to read another learner's paper.
- Assessment attempts, answer saving and final submission use database functions that verify ownership, attempt state and any actual assignment/closing deadlines. Suggested duration is not an enforced deadline.
- Learner files are uploaded directly from the browser to a private Storage bucket using server-issued signed upload tokens; file bytes do not pass through the application function.
- The server verifies upload ownership, assignment state, file size and file signature before recording a file against the learner's submission. Question-based uploads retain their question association.
- Assessment duration is guidance only. Assignment due dates (unless late submissions are allowed) and explicit assessment closing dates remain enforceable.
- PDF papers are signed only after the learner's assignment ownership has been verified.
- Correct options, ordering keys, model answers, rubrics and explanations are stored separately from learner-readable question content.
- Raw and moderated marks are stored separately. The raw mark is not overwritten by moderation.
- Learner results and feedback remain hidden until staff explicitly release them.
- Private administrator notes are protected by RLS and are not readable by learners or educators.
- Baseline completion is tracked after all required baseline assessments have been submitted.

## Before production use

This repository is an application foundation, not a claim of completed security certification or a fully audited deployment. Before inviting real learners:

- Test every RLS and Storage policy in a staging project using separate admin, educator and learner accounts, including cross-learner access attempts.
- Add rate limiting and abuse protection to authentication and learner-account lookup.
- Add malware scanning, retention rules and upload quotas for learner files.
- Configure monitoring, error reporting, database backups and a tested restore procedure.
- Complete the applicable POPIA review: notices, lawful basis, retention/deletion, data-subject access and correction, operator agreements and incident response.
- Confirm age-appropriate consent and guardian processes for the academy's operating model.
- Configure production security headers, CSP, SMTP, secure cookies and an uptime plan.
- Add staff provisioning and more granular subject/grade permissions before expanding educator access.

## Product roadmap

Further product capabilities may include advanced item-level and topic-level analytics, cohort reporting, guardian accounts, staff management, accommodations, bulk imports/exports, payment integration and a hosted video library. Exact package entitlements should be decided and enforced before commercial rollout.
