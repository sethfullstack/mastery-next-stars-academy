import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Clock3, FileText } from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Assigned baseline assessment" };

type AssessmentRelation = { id: string; title: string; kind: string; status: string; delivery_mode: string };
type AssignmentRelation = {
  id: string;
  status: string;
  assigned_at: string;
  assessments: AssessmentRelation | AssessmentRelation[] | null;
};

/**
 * Backwards-compatible baseline paper centre.
 * Instead of displaying a read-only PDF, send the learner into the
 * authenticated assignment route which starts/resumes and records a submission.
 */
export default async function BaselinePaperPage() {
  const { user } = await requireRole(["learner"]);
  const supabase = await createClient();

  const { data: learner, error: learnerError } = await supabase
    .from("learners")
    .select("id, onboarding_completed_at, baseline_completed_at")
    .eq("auth_user_id", user.id)
    .single();

  if (learnerError || !learner) redirect("/login");
  if (!learner.onboarding_completed_at) redirect("/learner/onboarding");
  if (learner.baseline_completed_at) redirect("/learner");

  const { data: rows, error } = await supabase
    .from("learner_assignments")
    .select("id, status, assigned_at, assessments!inner(id, title, kind, status, delivery_mode)")
    .eq("learner_id", learner.id)
    .in("status", ["assigned", "in_progress", "overdue"])
    .order("assigned_at", { ascending: true });

  if (error) {
    return (
      <div className="page-enter learner-page">
        <Link className="back-link" href="/learner/baseline"><ArrowLeft size={15} /> Back to baseline</Link>
        <section className="surface-card waiting-card">
          <p className="eyebrow">BASELINE UNAVAILABLE</p>
          <h2>Your baseline assessment could not be loaded.</h2>
          <p>Please refresh the page or contact Next Stars Academy.</p>
        </section>
      </div>
    );
  }

  const assignments = (rows ?? []) as unknown as AssignmentRelation[];
  const nextBaseline = assignments.find((assignment) => {
    const relation = assignment.assessments;
    const assessment = Array.isArray(relation) ? relation[0] : relation;
    return assessment?.kind === "baseline" && assessment.status === "published";
  });

  if (nextBaseline) {
    redirect(`/learner/assessments/${encodeURIComponent(nextBaseline.id)}`);
  }

  return (
    <div className="page-enter learner-page">
      <Link className="back-link" href="/learner/baseline"><ArrowLeft size={15} /> Back to baseline</Link>
      <section className="surface-card waiting-card">
        <span className="waiting-icon"><Clock3 size={26} /></span>
        <p className="eyebrow">AWAITING BASELINE PAPER</p>
        <h1>Your learning profile is complete.</h1>
        <p>The academy has not assigned another published baseline assessment yet. Once it is assigned, it will appear here and open with its own submission controls.</p>
        <Link href="/learner/baseline" className="button button-secondary button-small"><FileText size={15} /> View baseline status</Link>
      </section>
    </div>
  );
}
