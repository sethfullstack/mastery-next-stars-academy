import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ClipboardCheck,
  Clock3,
  FileText,
  Info,
} from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Baseline assessment" };

type AssessmentRecord = {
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

type AssignmentRecord = {
  id: string;
  due_at: string | null;
  status: string;
  assessments: AssessmentRecord | AssessmentRecord[] | null;
};

export default async function BaselinePage() {
  const { user } = await requireRole(["learner"]);
  const supabase = await createClient();

  const { data: learner, error: learnerError } = await supabase
    .from("learners")
    .select("id, learner_name, onboarding_completed_at, baseline_completed_at")
    .eq("auth_user_id", user.id)
    .single();

  if (learnerError || !learner) redirect("/login");
  if (!learner.onboarding_completed_at) redirect("/learner/onboarding");
  if (learner.baseline_completed_at) redirect("/learner");

  // Learners remain on this page until their baseline is complete.
  // Show every assigned PDF here, not only assessments of kind "baseline".
  const { data: rows, error } = await supabase
    .from("learner_assignments")
    .select("id, due_at, status, assessments!inner(id, title, description, kind, duration_minutes, subject, status, delivery_mode, paper_object_path)")
    .eq("learner_id", learner.id)
    .in("status", ["assigned", "in_progress", "overdue"])
    .order("assigned_at", { ascending: false });

  const assignments = (rows ?? []) as unknown as AssignmentRecord[];
  const papers = assignments.flatMap((assignment) => {
    const relation = assignment.assessments;
    const assessment = Array.isArray(relation) ? relation[0] : relation;
    if (
      !assessment ||
      assessment.status !== "published" ||
      assessment.delivery_mode !== "pdf" ||
      !assessment.paper_object_path
    ) return [];
    return [{ assignment, assessment }];
  });

  const baseline = papers.filter((paper) => paper.assessment.kind === "baseline");
  const otherPapers = papers.filter((paper) => paper.assessment.kind !== "baseline");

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
        <span className="baseline-banner-icon"><Info size={18} /></span>
        <div>
          <strong>Take your time and show your thinking.</strong>
          <p>
            Open the assessment paper, complete your answers on paper,
            and follow the academy&apos;s instructions for submitting your work.
          </p>
        </div>
      </div>

      {error ? (
        <section className="surface-card waiting-card">
          <span className="waiting-icon"><Clock3 size={26} /></span>
          <p className="eyebrow">ASSESSMENTS UNAVAILABLE</p>
          <h2>Your assigned papers could not be loaded.</h2>
          <p>Please refresh the page or contact Next Stars Academy.</p>
        </section>
      ) : baseline.length ? (
        <article className="surface-card assignment-card baseline-static-card">
          <div className="assignment-icon"><ClipboardCheck size={22} /></div>
          <div className="assignment-main">
            <span className="eyebrow">DIAGNOSTIC ASSESSMENT</span>
            <h2>
              {baseline.length === 1
                ? baseline[0].assessment.title
                : baseline.length + " baseline papers ready"}
            </h2>
            <p>
              {baseline.length === 1
                ? baseline[0].assessment.description ?? "Your initial academic baseline."
                : "Your assigned baseline papers are ready. Open the paper centre to view each PDF."}
            </p>
            <div className="assignment-meta">
              <span><FileText size={13} /> {baseline.length} PDF paper{baseline.length === 1 ? "" : "s"}</span>
              {baseline.length === 1 && baseline[0].assessment.subject ? (
                <span>{baseline[0].assessment.subject}</span>
              ) : null}
              {baseline.length === 1 && baseline[0].assessment.duration_minutes ? (
                <span><Clock3 size={13} /> {baseline[0].assessment.duration_minutes} minutes</span>
              ) : null}
            </div>
          </div>
          <Link className="button button-primary button-small" href="/learner/baseline/paper">
            Continue to baseline <ArrowRight size={14} />
          </Link>
        </article>
      ) : (
        <section className="surface-card waiting-card">
          <span className="waiting-icon"><Clock3 size={26} /></span>
          <p className="eyebrow">AWAITING BASELINE PAPER</p>
          <h2>Your learning profile is complete.</h2>
          <p>
            The academy has not assigned a published baseline PDF to your
            account yet. It will appear here as soon as it is assigned.
          </p>
          <div className="waiting-progress"><span /><span /><span /></div>
          <small>Next: diagnostic assessment · Then: your personalised learning dashboard</small>
        </section>
      )}

      {otherPapers.length ? (
        <section className="surface-card panel-card">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">ASSIGNED BY THE ACADEMY</p>
              <h2>Other assigned papers</h2>
              <p className="muted">These papers are available in your learner workspace too.</p>
            </div>
            <span className="panel-icon"><BookOpen size={18} /></span>
          </div>
          <div className="assignment-list">
            {otherPapers.map(({ assignment, assessment }) => (
              <Link
                href={"/learner/assessments/" + assignment.id}
                className="assignment-row"
                key={assignment.id}
              >
                <span className="assignment-list-icon"><FileText size={17} /></span>
                <span className="assignment-list-copy">
                  <strong>{assessment.title}</strong>
                  <small>{assessment.subject ?? assessment.kind.replaceAll("_", " ")}</small>
                </span>
                <span className={"status-chip status-" + assignment.status}>
                  {assignment.status.replaceAll("_", " ")}
                </span>
                <ArrowUpRight size={14} className="assignment-open-icon" />
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
