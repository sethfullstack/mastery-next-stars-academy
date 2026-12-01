import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileText,
  Clock3,
  ShieldCheck,
} from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Baseline assessment paper",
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
  status: string;
  due_at: string | null;
  assessments: AssessmentRecord | AssessmentRecord[] | null;
};

type BaselinePaper = {
  assignmentId: string;
  dueAt: string | null;
  assessment: AssessmentRecord;
  signedUrl: string;
};

function formatDate(value: string | null) {
  if (!value) return "No deadline";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "No deadline";
  }

  return new Intl.DateTimeFormat("en-ZA", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Fixed, learner-specific baseline paper page.
 *
 * The URL is always /learner/baseline/paper.
 * No assignment UUID is placed in the URL. The server finds all
 * published, incomplete baseline PDF assignments for the signed-in
 * learner and renders their uploaded papers on this static route.
 */
export default async function BaselinePaperPage() {
  const { user } = await requireRole(["learner"]);
  const supabase = await createClient();

  const { data: learner, error: learnerError } = await supabase
    .from("learners")
    .select("id, onboarding_completed_at, baseline_completed_at")
    .eq("auth_user_id", user.id)
    .single();

  if (learnerError || !learner) {
    redirect("/login");
  }

  if (!learner.onboarding_completed_at) {
    redirect("/learner/onboarding");
  }

  if (learner.baseline_completed_at) {
    redirect("/learner");
  }

  const { data: assignmentRows, error: assignmentsError } =
    await supabase
      .from("learner_assignments")
      .select(`
        id,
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
      .eq("learner_id", learner.id)
      .in("status", ["assigned", "in_progress", "overdue"])
      .order("assigned_at", { ascending: true });

  if (assignmentsError) {
    return (
      <div className="surface-card waiting-card page-enter">
        <p className="eyebrow">BASELINE UNAVAILABLE</p>
        <h2>Your baseline papers could not be loaded.</h2>
        <p>Please refresh the page or contact Next Stars Academy.</p>
      </div>
    );
  }

  const assignments = (assignmentRows ?? []) as unknown as AssignmentRecord[];

  const baselineAssignments = assignments
    .map((assignment) => {
      const relation = assignment.assessments;
      const assessment = Array.isArray(relation) ? relation[0] : relation;

      return assessment?.kind === "baseline" &&
        assessment.status === "published"
        ? { assignment, assessment }
        : null;
    })
    .filter(
      (
        item
      ): item is {
        assignment: AssignmentRecord;
        assessment: AssessmentRecord;
      } => item !== null
    );

  const pdfAssignments = baselineAssignments.filter(
    ({ assessment }) =>
      assessment.delivery_mode === "pdf" &&
      Boolean(assessment.paper_object_path)
  );

  const signedResults = await Promise.all(
    pdfAssignments.map(async ({ assignment, assessment }) => {
      const { data, error } = await supabase.storage
        .from("assessment-assets")
        .createSignedUrl(assessment.paper_object_path as string, 60 * 60);

      if (error || !data?.signedUrl) {
        return null;
      }

      return {
        assignmentId: assignment.id,
        dueAt: assignment.due_at,
        assessment,
        signedUrl: data.signedUrl,
      } satisfies BaselinePaper;
    })
  );

  const papers = signedResults.filter(
    (paper): paper is BaselinePaper => paper !== null
  );

  return (
    <div className="page-enter learner-page pdf-static-page">
      <Link className="back-link" href="/learner/baseline">
        <ArrowLeft size={15} />
        Back to baseline overview
      </Link>

      <div className="page-heading pdf-static-heading">
        <p className="eyebrow">YOUR LEARNING JOURNEY · BASELINE</p>
        <h1>Your baseline assessment.</h1>
        <p className="muted">
          Open each assessment paper below. Complete your work on paper
          and follow the academy's submission instructions.
        </p>
      </div>

      {!papers.length ? (
        <section className="surface-card waiting-card">
          <span className="waiting-icon">
            <Clock3 size={26} />
          </span>
          <p className="eyebrow">PAPER BEING PREPARED</p>
          <h2>Your baseline PDF is not available yet.</h2>
          <p>
            Your learner account does not currently have a published
            baseline PDF paper. Please return to this page later or
            contact Next Stars Academy.
          </p>
          <Link
            href="/learner/baseline"
            className="button button-secondary button-small"
          >
            Return to baseline overview
          </Link>
        </section>
      ) : (
        <>
          <div className="pdf-static-page-count">
            <span>
              <FileText size={16} />
              {papers.length} baseline paper{papers.length === 1 ? "" : "s"}
              {" "}available
            </span>
            <span>
              Your private learner workspace
            </span>
          </div>

          {papers.map((paper, index) => {
            const assessment = paper.assessment;
            const paperName =
              assessment.paper_original_filename ?? "Assessment paper.pdf";

            return (
              <section
                className="surface-card pdf-static-paper-card"
                key={paper.assignmentId}
              >
                <div className="pdf-static-assessment-heading">
                  <div>
                    <p className="eyebrow">
                      BASELINE PAPER {String(index + 1).padStart(2, "0")}
                      {assessment.subject
                        ? ` · ${assessment.subject.toUpperCase()}`
                        : ""}
                    </p>
                    <h2>{assessment.title}</h2>
                    {assessment.description ? (
                      <p className="muted">{assessment.description}</p>
                    ) : null}
                  </div>
                </div>

                <div className="pdf-static-details" aria-label="Assessment details">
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
                      <strong>{formatDate(paper.dueAt)}</strong>
                    </span>
                  </div>
                </div>

                {assessment.instructions ? (
                  <div className="pdf-static-instructions">
                    <p className="eyebrow">INSTRUCTIONS</p>
                    <p>{assessment.instructions}</p>
                  </div>
                ) : null}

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
                      href={paper.signedUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink size={15} />
                      Open in new tab
                    </a>
                    <a
                      className="button button-primary button-small"
                      href={paper.signedUrl}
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
                  src={`${paper.signedUrl}#toolbar=1&navpanes=0&view=FitH`}
                  title={`${assessment.title} PDF question paper`}
                />

                <div className="pdf-static-viewer-footer">
                  <ShieldCheck size={15} />
                  <span>
                    This paper is securely provided to your learner
                    account and displayed in read-only format.
                  </span>
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
