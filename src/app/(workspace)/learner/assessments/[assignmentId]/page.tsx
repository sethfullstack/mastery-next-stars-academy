import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileText,
  Clock3,
  ShieldCheck,
} from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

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
  due_at: string | null;
  assessments: AssessmentRecord | AssessmentRecord[] | null;
};

function formatDate(value: string | null) {
  if (!value) return "No deadline";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No deadline";

  return new Intl.DateTimeFormat("en-ZA", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Static PDF assessment page.
 *
 * An assessment paper is an uploaded document, not an interactive
 * question engine. This page securely resolves the assignment for
 * the signed-in learner and embeds the original PDF in the browser.
 */
export default async function LearnerAssessmentPaperPage({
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

  // Always scope the assignment to the authenticated learner.
  // The UUID in the URL alone never grants access to a paper.
  const { data: assignmentData, error: assignmentError } =
    await supabase
      .from("learner_assignments")
      .select(`
        id,
        assessment_id,
        learner_id,
        status,
        due_at,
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
  const assessmentRelation = assignment.assessments;
  const assessment = Array.isArray(assessmentRelation)
    ? assessmentRelation[0]
    : assessmentRelation;

  if (
    !assessment ||
    assessment.status !== "published" ||
    assessment.delivery_mode !== "pdf" ||
    !assessment.paper_object_path
  ) {
    notFound();
  }

  // The assignment ownership check above uses the learner's authenticated
  // session. Use the server-only client only to sign this verified object path,
  // avoiding a dependency on learner-facing Storage SELECT policies.
  let storageAdmin: ReturnType<typeof createAdminClient>;

  try {
    storageAdmin = createAdminClient();
  } catch (error) {
    console.error("Assessment PDF signing client is not configured:", error);

    return (
      <div className="surface-card waiting-card page-enter">
        <p className="eyebrow">PDF ACCESS NOT CONFIGURED</p>
        <h2>The secure paper service is not configured.</h2>
        <p>
          The academy needs to add the Supabase server secret to the
          deployment environment before private assessment PDFs can be opened.
        </p>
      </div>
    );
  }

  const { data: signedPaper, error: signedPaperError } =
    await storageAdmin.storage
      .from("assessment-assets")
      .createSignedUrl(assessment.paper_object_path, 60 * 60);

  if (signedPaperError || !signedPaper?.signedUrl) {
    return (
      <div className="surface-card waiting-card page-enter">
        <p className="eyebrow">PAPER UNAVAILABLE</p>
        <h2>The assessment PDF could not be opened.</h2>
        <p>
          Please refresh the page. Contact Next Stars Academy if
          the problem continues.
        </p>
      </div>
    );
  }

  const isBaseline = assessment.kind === "baseline";
  const backHref = isBaseline ? "/learner/baseline" : "/learner";
  const paperName =
    assessment.paper_original_filename ?? "Assessment paper.pdf";

  return (
    <div className="page-enter learner-page pdf-static-page">
      <Link className="back-link" href={backHref}>
        <ArrowLeft size={15} />
        {isBaseline ? "Back to baseline assessment" : "Back to my learning"}
      </Link>

      <div className="page-heading pdf-static-heading">
        <p className="eyebrow">
          {assessment.subject ?? "ACADEMIC ASSESSMENT"} ·{" "}
          {assessment.kind.replaceAll("_", " ").toUpperCase()}
        </p>
        <h1>{assessment.title}</h1>
        <p className="muted">
          {assessment.description ??
            "Read the uploaded assessment paper below."}
        </p>
      </div>

      <section className="surface-card pdf-static-details" aria-label="Assessment details">
        <div className="pdf-static-detail">
          <span className="pdf-static-detail-icon">
            <FileText size={17} />
          </span>
          <span>
            <small>TOTAL MARKS</small>
            <strong>{Number(assessment.total_marks)}</strong>
          </span>
        </div>

        <div className="pdf-static-detail">
          <span className="pdf-static-detail-icon">
            <Clock3 size={17} />
          </span>
          <span>
            <small>TIME ALLOWED</small>
            <strong>
              {assessment.duration_minutes
                ? `${assessment.duration_minutes} minutes`
                : "Not specified"}
            </strong>
          </span>
        </div>

        <div className="pdf-static-detail">
          <span className="pdf-static-detail-icon">
            <ShieldCheck size={17} />
          </span>
          <span>
            <small>SUBMISSION DEADLINE</small>
            <strong>{formatDate(assignment.due_at)}</strong>
          </span>
        </div>
      </section>

      {assessment.instructions ? (
        <section className="surface-card pdf-static-instructions">
          <p className="eyebrow">INSTRUCTIONS</p>
          <p>{assessment.instructions}</p>
        </section>
      ) : null}

      <section className="surface-card pdf-static-paper-card">
        <div className="pdf-static-paper-toolbar">
          <div className="pdf-static-file">
            <span className="pdf-static-file-icon">
              <FileText size={19} />
            </span>
            <span>
              <strong>{paperName}</strong>
              <small>PDF assessment paper</small>
            </span>
          </div>

          <div className="pdf-static-paper-actions">
            <a
              className="button button-secondary button-small"
              href={signedPaper.signedUrl}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={15} />
              Open in new tab
            </a>
            <a
              className="button button-primary button-small"
              href={signedPaper.signedUrl}
              target="_blank"
              rel="noreferrer"
              download={paperName}
            >
              <Download size={15} />
              Download PDF
            </a>
          </div>
        </div>

        <iframe
          className="assessment-paper-viewer pdf-static-viewer"
          src={`${signedPaper.signedUrl}#toolbar=1&navpanes=0&view=FitH`}
          title={`${assessment.title} PDF question paper`}
        />

        <div className="pdf-static-viewer-footer">
          <ShieldCheck size={15} />
          <span>
            This document is securely provided to your learner account.
            Your assessment paper is displayed here in read-only format.
          </span>
        </div>
      </section>
    </div>
  );
}
