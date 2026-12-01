import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock3, ShieldCheck } from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { AssessmentRunner } from "../../assessment/[assignmentId]/assessment-runner";
import { PdfAssessmentRunner } from "../../assessment/[assignmentId]/pdf-assessment-runner";

export const metadata: Metadata = { title: "Assessment" };

type AssessmentRecord = {
  id: string;
  title: string;
  description: string | null;
  instructions: string | null;
  subject: string | null;
  kind: string;
  status: string;
  delivery_mode: "pdf" | "questions";
  paper_object_path: string | null;
  paper_original_filename: string | null;
  duration_minutes: number | null;
  total_marks: number;
};

type AssignmentRecord = {
  id: string;
  assessment_id: string;
  learner_id: string;
  status: string;
  due_at: string | null;
  assessments: AssessmentRecord | AssessmentRecord[] | null;
};

type QuestionOption = { id: string; option_text: string; position: number };
type QuestionRecord = {
  id: string;
  position: number;
  kind: "single_choice" | "multiple_choice" | "ordering" | "short_answer" | "long_answer" | "file_upload";
  prompt: string;
  marks: number;
  config: Record<string, unknown> | null;
  media_paths: string[] | null;
  assessment_question_options: QuestionOption[] | null;
};


function seededShuffle<T>(items: T[], seedText: string): T[] {
  const shuffled = [...items];
  let seed = 2166136261;
  for (let index = 0; index < seedText.length; index += 1) {
    seed ^= seedText.charCodeAt(index);
    seed = Math.imul(seed, 16777619);
  }
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const target = seed % (index + 1);
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled;
}

function formatDate(value: string | null) {
  if (!value) return "No deadline";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No deadline";
  return new Intl.DateTimeFormat("en-ZA", {
    day: "numeric", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  }).format(date);
}

function CompletionPanel({
  title, kind, status, result,
}: {
  title: string;
  kind: string;
  status: string;
  result: { raw_score: number; max_score: number; curved_score: number | null; feedback: string | null; released_at: string | null } | null;
}) {
  return (
    <section className="surface-card waiting-card page-enter">
      <span className="waiting-icon"><CheckCircle2 size={25} /></span>
      <p className="eyebrow">{kind.replaceAll("_", " ").toUpperCase()} · SUBMISSION STATUS</p>
      <h1>{title}</h1>
      <h2>{status === "graded" ? "Your assessment has been marked." : "Your assessment has been submitted."}</h2>
      <p>{result?.released_at
        ? "Your result and feedback have been released by the academy."
        : "Your work is safely recorded. Your result will appear here once the academy has marked and released it."}</p>
      {result?.released_at ? (
        <div className="learner-metric-grid">
          <article className="learner-metric"><small>RAW MARK</small><strong>{result.raw_score}/{result.max_score}</strong><span>{Math.round((Number(result.raw_score) / Math.max(1, Number(result.max_score))) * 100)}%</span></article>
          <article className="learner-metric"><small>MODERATED MARK</small><strong>{result.curved_score === null ? "—" : `${result.curved_score}/${result.max_score}`}</strong><span>Original raw mark remains unchanged</span></article>
        </div>
      ) : null}
      {result?.released_at && result.feedback ? (
        <div className="pdf-static-instructions"><p className="eyebrow">ACADEMY FEEDBACK</p><p>{result.feedback}</p></div>
      ) : null}
      <Link className="button button-primary button-small" href="/learner">Return to my learning</Link>
    </section>
  );
}

function AssessmentUnavailable({
  eyebrow = "ASSESSMENT UNAVAILABLE",
  title,
  message,
  backHref = "/learner/baseline",
}: {
  eyebrow?: string;
  title: string;
  message: string;
  backHref?: string;
}) {
  return (
    <div className="page-enter learner-page">
      <Link className="back-link" href={backHref}>
        <ArrowLeft size={15} /> Back to my learning
      </Link>
      <section className="surface-card waiting-card">
        <span className="waiting-icon"><Clock3 size={25} /></span>
        <p className="eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <p>{message}</p>
        <Link className="button button-secondary button-small" href="/learner">
          Return to my learning
        </Link>
      </section>
    </div>
  );
}

export default async function LearnerAssessmentPage({
  params,
}: {
  params: Promise<{ assignmentId: string }>;
}) {
  const { assignmentId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assignmentId)) notFound();

  const { user } = await requireRole(["learner"]);
  const supabase = await createClient();

  const { data: learner, error: learnerError } = await supabase
    .from("learners")
    .select("id, onboarding_completed_at")
    .eq("auth_user_id", user.id)
    .single();

  if (learnerError || !learner) redirect("/login");
  if (!learner.onboarding_completed_at) redirect("/learner/onboarding");

  // Links historically used both learner-assignment IDs and assessment IDs.
  // Resolve either form, but always scope the lookup to the authenticated learner.
  const assignmentSelection = `
    id, assessment_id, learner_id, status, due_at,
    assessments!inner(
      id, title, description, instructions, subject, kind, status,
      delivery_mode, paper_object_path, paper_original_filename,
      duration_minutes, total_marks
    )
  `;

  const byAssignmentId = await supabase
    .from("learner_assignments")
    .select(assignmentSelection)
    .eq("id", assignmentId)
    .eq("learner_id", learner.id)
    .maybeSingle();

  let assignmentData = byAssignmentId.data;
  let resolvedFromAssessmentId = false;
  let assessmentIdLookupError: { message: string; code?: string } | null = null;

  if (!assignmentData) {
    const byAssessmentId = await supabase
      .from("learner_assignments")
      .select(assignmentSelection)
      .eq("assessment_id", assignmentId)
      .eq("learner_id", learner.id)
      .maybeSingle();

    assignmentData = byAssessmentId.data;
    resolvedFromAssessmentId = Boolean(assignmentData);
    assessmentIdLookupError = byAssessmentId.error
      ? { message: byAssessmentId.error.message, code: byAssessmentId.error.code }
      : null;
  }

  if (!assignmentData) {
    console.error("Learner assessment link could not be resolved", {
      urlId: assignmentId,
      learnerId: learner.id,
      assignmentLookupError: byAssignmentId.error
        ? { message: byAssignmentId.error.message, code: byAssignmentId.error.code }
        : null,
      assessmentIdLookupError,
    });

    return (
      <AssessmentUnavailable
        title="We could not match this link to your assigned assessment."
        message="The link may refer to an assessment rather than its learner assignment, or the assignment may no longer be available. Return to Baseline or My learning and open the assessment from your assignment list."
      />
    );
  }

  if (assignmentData.status === "cancelled") {
    return (
      <AssessmentUnavailable
        title="This assessment is no longer assigned to you."
        message="The academy has cancelled this assignment. Return to My learning to see your current work."
      />
    );
  }

  if (resolvedFromAssessmentId) {
    console.info("Resolved learner assessment link using its assigned assessment ID", {
      urlId: assignmentId,
      learnerId: learner.id,
      assignmentId: assignmentData.id,
    });
  }

  const assignment = assignmentData as unknown as AssignmentRecord;
  const relation = assignment.assessments;
  const assessment = Array.isArray(relation) ? relation[0] : relation;

  if (!assessment) {
    console.error("Learner assignment has no visible assessment relation", {
      assignmentId: assignment.id,
      assessmentId: assignment.assessment_id,
      learnerId: learner.id,
    });
    return (
      <AssessmentUnavailable
        title="The assigned paper could not be loaded."
        message="The assignment exists, but its assessment record is unavailable. Please ask the academy to check that the paper is still published."
      />
    );
  }

  if (assessment.status !== "published") {
    return (
      <AssessmentUnavailable
        title="This assessment is not published."
        message="The academy must publish the assessment before it can be opened. Your assignment has not been deleted."
      />
    );
  }

  // A completed assignment is read-only. Opening it must not create another attempt.
  let submission: { id: string; status: string; deadline_at: string | null } | null = null;

  if (["submitted", "graded"].includes(assignment.status)) {
    const { data: previous, error: previousError } = await supabase
      .from("assessment_submissions")
      .select("id, status, deadline_at")
      .eq("learner_assignment_id", assignment.id)
      .eq("learner_id", learner.id)
      .order("attempt_number", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (previousError) {
      console.error("Could not load the learner's existing assessment submission", {
        assignmentId: assignment.id,
        learnerId: learner.id,
        message: previousError.message,
        code: previousError.code,
      });
      return (
        <AssessmentUnavailable
          title="Your previous submission could not be loaded."
          message="Your assignment is already marked as submitted. No new attempt has been created. Please return to My learning or contact the academy."
        />
      );
    }

    submission = previous;

    if (!submission) {
      return (
        <AssessmentUnavailable
          title="Your assignment is marked as submitted, but its submission record is missing."
          message="MASTERY has not started another attempt. Please contact the academy so the existing submission can be checked."
        />
      );
    }
  }

  if (!submission) {
    const { data: startedId, error: startError } = await supabase.rpc("start_assessment", {
      p_learner_assignment_id: assignment.id,
    });

    if (startError || typeof startedId !== "string") {
      return (
        <div className="page-enter learner-page">
          <Link className="back-link" href={assessment.kind === "baseline" ? "/learner/baseline" : "/learner"}>
            <ArrowLeft size={15} /> Back to my learning
          </Link>
          <section className="surface-card waiting-card">
            <span className="waiting-icon"><Clock3 size={25} /></span>
            <p className="eyebrow">ASSESSMENT NOT AVAILABLE</p>
            <h2>We could not open this assessment attempt.</h2>
            <p>{startError?.message ?? "The assessment may not be open yet, or the allowed attempts may have been used."}</p>
          </section>
        </div>
      );
    }

    // First read the row with the learner's session and normal RLS policies.
    const learnerRead = await supabase
      .from("assessment_submissions")
      .select("id, status, deadline_at")
      .eq("id", startedId)
      .eq("learner_id", learner.id)
      .eq("learner_assignment_id", assignment.id)
      .maybeSingle();

    let activeSubmission = learnerRead.data;

    // The start RPC is SECURITY DEFINER and can create/resume the attempt even
    // when a production project's RLS policy cache/configuration prevents the
    // follow-up learner SELECT. Fall back to a server-only read constrained by
    // the exact RPC-returned ID, learner ID and assignment ID. No other
    // submission can be returned by this query.
    if (!activeSubmission) {
      console.error("Learner session could not read the started submission; trying exact-owner server fallback", {
        assignmentId: assignment.id,
        learnerId: learner.id,
        submissionId: startedId,
        message: learnerRead.error?.message ?? "No row visible under learner RLS",
        code: learnerRead.error?.code ?? null,
      });

      try {
        const admin = createAdminClient();
        const { data: privilegedSubmission, error: privilegedReadError } = await admin
          .from("assessment_submissions")
          .select("id, status, deadline_at")
          .eq("id", startedId)
          .eq("learner_id", learner.id)
          .eq("learner_assignment_id", assignment.id)
          .maybeSingle();

        if (privilegedReadError) {
          console.error("Exact-owner server fallback could not read the assessment attempt", {
            assignmentId: assignment.id,
            learnerId: learner.id,
            submissionId: startedId,
            message: privilegedReadError.message,
            code: privilegedReadError.code,
          });
        } else {
          activeSubmission = privilegedSubmission;
        }
      } catch (fallbackError) {
        console.error("Exact-owner server fallback is not configured", fallbackError);
      }
    }

    if (!activeSubmission) {
      return (
        <AssessmentUnavailable
          title="Your assessment attempt was created but could not be opened."
          message="MASTERY has recorded the start request, but its server could not read the matching attempt. No second attempt has been created. Please contact the academy and quote the assessment link so the stored attempt can be recovered."
        />
      );
    }

    submission = activeSubmission;
  }

  if (submission.status !== "in_progress") {
    const { data: resultData } = await supabase
      .from("assessment_results")
      .select("raw_score, max_score, curved_score, feedback, released_at")
      .eq("submission_id", submission.id)
      .maybeSingle();

    const result = resultData && resultData.released_at ? {
      raw_score: Number(resultData.raw_score),
      max_score: Number(resultData.max_score),
      curved_score: resultData.curved_score === null ? null : Number(resultData.curved_score),
      feedback: resultData.feedback,
      released_at: resultData.released_at,
    } : null;

    return (
      <div className="page-enter learner-page">
        <Link className="back-link" href="/learner"><ArrowLeft size={15} /> Back to my learning</Link>
        <CompletionPanel title={assessment.title} kind={assessment.kind} status={submission.status} result={result} />
      </div>
    );
  }

  const { data: existingFileRows } = await supabase
    .from("submission_files")
    .select("id, original_filename, size_bytes, uploaded_at, question_id")
    .eq("submission_id", submission.id)
    .order("uploaded_at", { ascending: true });

  const existingFiles = existingFileRows ?? [];

  if (assessment.delivery_mode === "pdf") {
    if (!assessment.paper_object_path) {
      console.error("Published PDF assessment is missing its paper object path", {
        assessmentId: assessment.id,
        assignmentId: assignment.id,
      });
      return (
        <AssessmentUnavailable
          eyebrow="QUESTION PAPER MISSING"
          title="The original PDF paper is not attached to this assessment."
          message="Your assignment is still recorded. The academy needs to reattach the original PDF before you can open and submit this paper."
        />
      );
    }

    let paperUrl: string | null = null;
    try {
      const storageAdmin = createAdminClient();
      const { data, error } = await storageAdmin.storage
        .from("assessment-assets")
        .createSignedUrl(assessment.paper_object_path, 60 * 60);
      if (!error) paperUrl = data?.signedUrl ?? null;
    } catch (error) {
      console.error("Assessment PDF signing client is not configured:", error);
    }

    if (!paperUrl) {
      return (
        <div className="page-enter learner-page">
          <Link className="back-link" href={assessment.kind === "baseline" ? "/learner/baseline" : "/learner"}>
            <ArrowLeft size={15} /> Back to my learning
          </Link>
          <section className="surface-card waiting-card">
            <p className="eyebrow">PAPER UNAVAILABLE</p>
            <h2>Your assignment was found, but its PDF could not be opened.</h2>
            <p>The academy should check the uploaded PDF and private assessment-assets storage permissions.</p>
          </section>
        </div>
      );
    }

    return (
      <div className="page-enter learner-page">
        <Link className="back-link" href={assessment.kind === "baseline" ? "/learner/baseline" : "/learner"}>
          <ArrowLeft size={15} /> Back to my learning
        </Link>
        <PdfAssessmentRunner
          title={assessment.title}
          description={assessment.description}
          instructions={assessment.instructions}
          subject={assessment.subject}
          kind={assessment.kind}
          totalMarks={Number(assessment.total_marks)}
          paperName={assessment.paper_original_filename ?? "Assessment paper.pdf"}
          paperUrl={paperUrl}
          submissionId={submission.id}
          deadlineAt={submission.deadline_at}
          existingFiles={existingFiles.map((file) => ({
            id: file.id,
            original_filename: file.original_filename,
            size_bytes: Number(file.size_bytes),
            uploaded_at: file.uploaded_at,
          }))}
        />
        <div className="pdf-static-viewer-footer"><ShieldCheck size={15} /><span>Assignment deadline: {formatDate(assignment.due_at)}</span></div>
      </div>
    );
  }

  const { data: questionRows, error: questionsError } = await supabase
    .from("assessment_questions")
    .select(`
      id, position, kind, prompt, marks, config, media_paths,
      assessment_question_options(id, option_text, position)
    `)
    .eq("assessment_id", assessment.id)
    .order("position", { ascending: true });

  if (questionsError) {
    return <div className="surface-card waiting-card"><h2>Questions could not be loaded.</h2><p>Refresh the page or contact the academy.</p></div>;
  }

  const questionRecords = (questionRows ?? []) as unknown as QuestionRecord[];
  const mediaPathsExist = questionRecords.some((question) => (question.media_paths ?? []).length > 0);
  let mediaClient: ReturnType<typeof createAdminClient> | null = null;
  if (mediaPathsExist) {
    try { mediaClient = createAdminClient(); }
    catch (error) { console.error("Question media signing is not configured:", error); }
  }

  const questions = await Promise.all(questionRecords.map(async (question) => {
    const media = mediaClient ? await Promise.all((question.media_paths ?? []).map(async (path) => {
      const { data } = await mediaClient!.storage.from("assessment-assets").createSignedUrl(path, 60 * 10);
      if (!data?.signedUrl) return null;
      return { url: data.signedUrl, type: path.toLowerCase().endsWith(".pdf") ? "pdf" as const : "image" as const };
    })) : [];

    return {
      id: question.id,
      position: question.position,
      kind: question.kind,
      prompt: question.prompt,
      marks: Number(question.marks),
      config: question.config ?? {},
      media: media.filter((item): item is { url: string; type: "pdf" | "image" } => item !== null),
      options: (() => {
        const orderedOptions = (question.assessment_question_options ?? [])
          .slice()
          .sort((a, b) => a.position - b.position);
        // Keep the ordering exercise stable while hiding its correct sequence.
        const visibleOptions = question.kind === "ordering"
          ? seededShuffle(orderedOptions, `${submission!.id}:${question.id}`)
          : orderedOptions;
        return visibleOptions.map((option, index) => ({ ...option, position: index }));
      })(),
    };
  }));

  const [{ data: responseRows }, { data: fileRows }] = await Promise.all([
    supabase.from("assessment_responses").select("question_id, answer").eq("submission_id", submission.id),
    supabase.from("submission_files").select("id, original_filename, question_id").eq("submission_id", submission.id),
  ]);

  const savedAnswers = Object.fromEntries((responseRows ?? []).map((item) => [item.question_id, item.answer]));

  return (
    <div className="page-enter learner-page">
      <Link className="back-link" href={assessment.kind === "baseline" ? "/learner/baseline" : "/learner"}>
        <ArrowLeft size={15} /> Back to my learning
      </Link>
      {assessment.instructions ? (
        <section className="surface-card pdf-static-instructions"><p className="eyebrow">INSTRUCTIONS</p><p>{assessment.instructions}</p></section>
      ) : null}
      <AssessmentRunner
        title={assessment.title}
        subject={assessment.subject}
        kind={assessment.kind}
        submissionId={submission.id}
        deadlineAt={submission.deadline_at}
        questions={questions}
        savedAnswers={savedAnswers}
        existingFiles={(fileRows ?? []).map((file) => ({
          id: file.id,
          original_filename: file.original_filename,
          question_id: file.question_id,
        }))}
      />
      <div className="pdf-static-viewer-footer"><ShieldCheck size={15} /><span>Assignment deadline: {formatDate(assignment.due_at)}</span></div>
    </div>
  );
}
