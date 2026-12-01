import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ClipboardCheck,
  Clock3,
  FileText,
  Info,
} from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Baseline assessment",
};

type BaselineAssessment = {
  id: string;
  title: string;
  description: string | null;
  kind: string;
  duration_minutes: number | null;
  subject: string | null;
  status: string;
  delivery_mode: string;
  paper_object_path: string | null;
};

type BaselineAssignment = {
  id: string;
  due_at: string | null;
  status: string;
  assessments: BaselineAssessment | BaselineAssessment[] | null;
};

export default async function BaselinePage() {
  const { user } = await requireRole(["learner"]);
  const supabase = await createClient();

  const { data: learner } = await supabase
    .from("learners")
    .select(
      "id, learner_name, onboarding_completed_at, baseline_completed_at"
    )
    .eq("auth_user_id", user.id)
    .single();

  if (!learner) {
    redirect("/login");
  }

  if (!learner.onboarding_completed_at) {
    redirect("/learner/onboarding");
  }

  if (learner.baseline_completed_at) {
    redirect("/learner");
  }

  const { data: assignmentRows, error } = await supabase
    .from("learner_assignments")
    .select(`
      id,
      due_at,
      status,
      assessments!inner(
        id,
        title,
        description,
        kind,
        duration_minutes,
        subject,
        status,
        delivery_mode,
        paper_object_path
      )
    `)
    .eq("learner_id", learner.id)
    .in("status", ["assigned", "in_progress"])
    .order("assigned_at", { ascending: true });

  const assignments = (assignmentRows ?? []) as unknown as BaselineAssignment[];

  const baselinePapers = assignments
    .map((assignment) => {
      const relation = assignment.assessments;
      const assessment = Array.isArray(relation) ? relation[0] : relation;

      if (
        !assessment ||
        assessment.kind !== "baseline" ||
        assessment.status !== "published"
      ) {
        return null;
      }

      return { assignment, assessment };
    })
    .filter(
      (
        item
      ): item is {
        assignment: BaselineAssignment;
        assessment: BaselineAssessment;
      } => item !== null
    );

  const availablePapers = baselinePapers.filter(
    ({ assessment }) =>
      assessment.delivery_mode === "pdf" &&
      Boolean(assessment.paper_object_path)
  );

  return (
    <div className="page-enter learner-page">
      <div className="page-heading">
        <p className="eyebrow">YOUR LEARNING JOURNEY · STEP 2 OF 2</p>
        <h1>Your baseline assessment.</h1>
        <p className="muted">
          This assessment helps us understand your starting point.
          It is diagnostic: the purpose is to identify strengths and
          learning gaps, not to label you.
        </p>
      </div>

      <div className="baseline-banner">
        <span className="baseline-banner-icon">
          <Info size={18} />
        </span>
        <div>
          <strong>Take your time and show your thinking.</strong>
          <p>
            Open the assessment paper, complete your answers on paper,
            and follow the academy's instructions for submitting your work.
          </p>
        </div>
      </div>

      {error ? (
        <section className="surface-card waiting-card">
          <span className="waiting-icon">
            <Clock3 size={26} />
          </span>
          <p className="eyebrow">BASELINE UNAVAILABLE</p>
          <h2>Your assessment papers could not be loaded.</h2>
          <p>Please refresh the page or contact Next Stars Academy.</p>
        </section>
      ) : availablePapers.length ? (
        <article className="surface-card assignment-card baseline-static-card">
          <div className="assignment-icon">
            <ClipboardCheck size={22} />
          </div>

          <div className="assignment-main">
            <span className="eyebrow">DIAGNOSTIC ASSESSMENT</span>
            <h2>
              {availablePapers.length === 1
                ? availablePapers[0].assessment.title
                : `${availablePapers.length} baseline papers ready`}
            </h2>

            <p>
              {availablePapers.length === 1
                ? availablePapers[0].assessment.description ??
                  "Your initial academic baseline."
                : "Your assigned baseline papers are ready. Open the paper centre to view each PDF."}
            </p>

            <div className="assignment-meta">
              <span>
                <FileText size={13} />
                {availablePapers.length} PDF paper
                {availablePapers.length === 1 ? "" : "s"}
              </span>
              {availablePapers.length === 1 &&
              availablePapers[0].assessment.subject ? (
                <span>{availablePapers[0].assessment.subject}</span>
              ) : null}
              {availablePapers.length === 1 &&
              availablePapers[0].assessment.duration_minutes ? (
                <span>
                  <Clock3 size={13} />
                  {availablePapers[0].assessment.duration_minutes} minutes
                </span>
              ) : null}
            </div>
          </div>

          <Link
            className="button button-primary button-small"
            href="/learner/baseline/paper"
          >
            Continue to baseline
            <ArrowRight size={14} />
          </Link>
        </article>
      ) : (
        <section className="surface-card waiting-card">
          <span className="waiting-icon">
            <Clock3 size={26} />
          </span>
          <p className="eyebrow">
            {error ? "BASELINE UNAVAILABLE" : "AWAITING ACADEMY PAPER"}
          </p>
          <h2>Your learning profile is complete.</h2>
          <p>
            {baselinePapers.length
              ? "Your baseline assessment has been assigned, but its PDF paper has not been uploaded or published yet. It will appear here when the academy makes it available."
              : "The academy will attach your baseline assessment to your account. It will appear here when it has been published and assigned to you."}
          </p>
          <div className="waiting-progress">
            <span />
            <span />
            <span />
          </div>
          <small>
            Next: diagnostic assessment · Then: your personalised learning dashboard
          </small>
        </section>
      )}
    </div>
  );
}
