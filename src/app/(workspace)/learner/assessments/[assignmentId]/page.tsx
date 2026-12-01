import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import {
  PdfAssessmentRunner,
  type LearnerSubmissionFile,
} from "../../assessment/[assignmentId]/pdf-assessment-runner";

export const metadata: Metadata = {
  title: "Assessment paper",
};

type AssessmentRecord = {
  id: string;
  title: string;
  description: string | null;
  instructions: string | null;
  subject: string | null;
  kind: string;
  status: string;
  delivery_mode: string;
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
  assessments: AssessmentRecord | AssessmentRecord[] | null;
};

/**
 * Learner-facing PDF assessment page.
 *
 * The learner opens an assignment from Baseline or My Learning.
 * MASTERY checks ownership, signs the private assessment PDF,
 * starts/resumes the attempt, then displays the uploaded paper
 * in the PDF viewer with the existing written-work submission flow.
 */
export default async function LearnerAssessmentPage({
  params,
}: {
  params: Promise<{ assignmentId: string }>;
}) {
  const { assignmentId } = await params;

  const { user } = await requireRole(["learner"]);
  const supabase = await createClient();

  const { data: learner, error: learnerError } = await supabase
    .from("learners")
    .select("id, onboarding_completed_at")
    .eq("auth_user_id", user.id)
    .single();

  if (learnerError || !learner) {
    redirect("/login");
  }

  if (!learner.onboarding_completed_at) {
    redirect("/learner/onboarding");
  }

  // The assignment ID is an opaque route key. Ownership is
  // enforced server-side; a learner cannot open another learner's paper.
  const { data: assignmentData, error: assignmentError } =
    await supabase
      .from("learner_assignments")
      .select(`
        id,
        assessment_id,
        learner_id,
        status,
        assessments!inner(
          id,
          title,
          description,
          instructions,
          subject,
          kind,
          status,
          delivery_mode,
          paper_object_path,
          paper_original_filename,
          duration_minutes,
          total_marks
        )
      `)
      .eq("id", assignmentId)
      .eq("learner_id", learner.id)
      .single();

  if (
    assignmentError ||
    !assignmentData ||
    assignmentData.status === "cancelled"
  ) {
    notFound();
  }

  const assignment = assignmentData as unknown as AssignmentRecord;
  const relation = assignment.assessments;
  const assessment = Array.isArray(relation) ? relation[0] : relation;

  if (!assessment || assessment.status !== "published") {
    notFound();
  }

  if (
    assessment.delivery_mode !== "pdf" ||
    !assessment.paper_object_path
  ) {
    return (
      <div className="surface-card waiting-card page-enter">
        <p className="eyebrow">ASSESSMENT NOT READY</p>
        <h2>This assessment does not have a PDF paper yet.</h2>
        <p>Please contact Next Stars Academy.</p>
      </div>
    );
  }

  // The database RPC creates or resumes one attempt for this learner
  // and assignment. The UUID is never displayed to the learner.
  const { data: submissionId, error: startError } =
    await supabase.rpc("start_assessment", {
      p_learner_assignment_id: assignment.id,
    });

  if (startError || !submissionId) {
    return (
      <div className="surface-card waiting-card page-enter">
        <p className="eyebrow">ASSESSMENT NOT AVAILABLE</p>
        <h2>We couldn't open this assessment.</h2>
        <p>
          {startError?.message ?? "Please contact the academy."}
        </p>
      </div>
    );
  }

  const [
    submissionResult,
    filesResult,
    paperResult,
  ] = await Promise.all([
    supabase
      .from("assessment_submissions")
      .select("id, deadline_at, status")
      .eq("id", submissionId as string)
      .single(),

    supabase
      .from("submission_files")
      .select("id, original_filename, size_bytes, uploaded_at")
      .eq("submission_id", submissionId as string)
      .order("uploaded_at", { ascending: true }),

    // Assessment papers live in a private bucket. Never expose
    // a permanent public storage URL to the learner.
    supabase.storage
      .from("assessment-assets")
      .createSignedUrl(assessment.paper_object_path, 3600),
  ]);

  const submission = submissionResult.data;

  if (!submission) {
    notFound();
  }

  if (submission.status !== "in_progress") {
    redirect("/learner");
  }

  if (paperResult.error || !paperResult.data?.signedUrl) {
    return (
      <div className="surface-card waiting-card page-enter">
        <p className="eyebrow">PAPER UNAVAILABLE</p>
        <h2>The assessment PDF could not be opened.</h2>
        <p>Please refresh the page or contact the academy.</p>
      </div>
    );
  }

  return (
    <PdfAssessmentRunner
      title={assessment.title}
      description={assessment.description}
      instructions={assessment.instructions}
      subject={assessment.subject}
      kind={assessment.kind}
      totalMarks={Number(assessment.total_marks)}
      paperName={
        assessment.paper_original_filename ?? "Assessment paper.pdf"
      }
      paperUrl={paperResult.data.signedUrl}
      submissionId={submission.id}
      deadlineAt={submission.deadline_at}
      existingFiles={
        (filesResult.data ?? []) as LearnerSubmissionFile[]
      }
    />
  );
}
