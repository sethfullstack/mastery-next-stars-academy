import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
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
  delivery_mode: "pdf" | "questions";
};

type AssignmentRecord = {
  id: string;
  due_at: string | null;
  status: string;
  assessments: AssessmentRecord | AssessmentRecord[] | null;
};

function displayDeadline(value: string | null) {
  if (!value) return "No deadline";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No deadline";
  return new Intl.DateTimeFormat("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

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

  // Load all baseline assignments so completed and outstanding papers are
  // visible together. Each card opens its own secure submission route.
  const { data: rows, error } = await supabase
    .from("learner_assignments")
    .select("id, due_at, status, assessments!inner(id, title, description, kind, duration_minutes, subject, status, delivery_mode)")
    .eq("learner_id", learner.id)
    .in("status", ["assigned", "in_progress", "overdue", "submitted", "graded", "returned"])
    .order("assigned_at", { ascending: true });

  const assignments = (rows ?? []) as unknown as AssignmentRecord[];
  const papers = assignments.flatMap((assignment) => {
    const relation = assignment.assessments;
    const assessment = Array.isArray(relation) ? relation[0] : relation;
    if (!assessment || assessment.status !== "published") return [];
    return [{ assignment, assessment }];
  });

  const baseline = papers.filter((paper) => paper.assessment.kind === "baseline");
  const otherPapers = papers.filter((paper) => paper.assessment.kind !== "baseline");
  const activeBaseline = baseline.filter(({ assignment }) =>
    ["assigned", "in_progress", "overdue"].includes(assignment.status)
  );

  return (
    <div className="page-enter learner-page">
      <div className="page-heading">
        <p className="eyebrow">YOUR LEARNING JOURNEY · STEP 2 OF 2</p>
        <h1>Your baseline assessment.</h1>
        <p className="muted">
          This diagnostic assessment helps us understand your starting point.
          Its purpose is to identify strengths and learning gaps, not to label you.
        </p>
      </div>

      <div className="baseline-banner">
        <span className="baseline-banner-icon"><Info size={18} /></span>
        <div>
          <strong>Open each assigned paper to complete and submit it.</strong>
          <p>
            PDF papers include an answer-upload area. Online assessments let you
            answer directly in MASTERY. Your work is attached to that specific
            baseline assignment.
          </p>
        </div>
      </div>

      {error ? (
        <section className="surface-card waiting-card">
          <span className="waiting-icon"><Clock3 size={26} /></span>
          <p className="eyebrow">ASSESSMENTS UNAVAILABLE</p>
          <h2>Your assigned assessments could not be loaded.</h2>
          <p>Please refresh the page or contact Next Stars Academy.</p>
        </section>
      ) : baseline.length ? (
        <section className="baseline-assignment-list">
          {baseline.map(({ assignment, assessment }) => {
            const completed = ["submitted", "graded", "returned"].includes(assignment.status);
            const inProgress = assignment.status === "in_progress";
            return (
              <article className="surface-card assignment-card baseline-static-card" key={assignment.id}>
                <div className="assignment-icon">
                  {completed ? <CheckCircle2 size={22} /> : <ClipboardCheck size={22} />}
                </div>
                <div className="assignment-main">
                  <span className="eyebrow">DIAGNOSTIC ASSESSMENT · {assessment.delivery_mode === "pdf" ? "PDF PAPER" : "ONLINE TEST"}</span>
                  <h2>{assessment.title}</h2>
                  <p>{assessment.description ?? "Your initial academic baseline."}</p>
                  <div className="assignment-meta">
                    {assessment.subject ? <span>{assessment.subject}</span> : null}
                    {assessment.duration_minutes ? <span><Clock3 size={13} /> {assessment.duration_minutes} minutes</span> : null}
                    <span><CalendarClock size={13} /> Due: {displayDeadline(assignment.due_at)}</span>
                    <span className={`status-chip status-${assignment.status}`}>{assignment.status.replaceAll("_", " ")}</span>
                  </div>
                </div>
                <Link className="button button-primary button-small" href={`/learner/assessments/${assignment.id}`}>
                  {completed ? "View submission" : inProgress ? "Continue assessment" : "Open and submit"}
                  {completed ? <ArrowUpRight size={14} /> : <ArrowRight size={14} />}
                </Link>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="surface-card waiting-card">
          <span className="waiting-icon"><Clock3 size={26} /></span>
          <p className="eyebrow">AWAITING BASELINE ASSESSMENT</p>
          <h2>Your learning profile is complete.</h2>
          <p>
            The academy has not assigned a published baseline assessment to your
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
              <h2>Other assigned assessments</h2>
              <p className="muted">These assignments are available in your learner workspace too.</p>
            </div>
            <span className="panel-icon"><BookOpen size={18} /></span>
          </div>
          <div className="assignment-list">
            {otherPapers.map(({ assignment, assessment }) => (
              <Link href={`/learner/assessments/${assignment.id}`} className="assignment-row" key={assignment.id}>
                <span className="assignment-list-icon"><FileText size={17} /></span>
                <span className="assignment-list-copy">
                  <strong>{assessment.title}</strong>
                  <small>{assessment.subject ?? assessment.kind.replaceAll("_", " ")}</small>
                </span>
                <span className={`status-chip status-${assignment.status}`}>{assignment.status.replaceAll("_", " ")}</span>
                <ArrowUpRight size={14} className="assignment-open-icon" />
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
