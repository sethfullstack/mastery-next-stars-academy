import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { ClipboardCheck, Clock3, Info, ArrowRight } from "lucide-react";

export const metadata: Metadata = { title: "Baseline assessment" };

export default async function BaselinePage() {
  const { user } = await requireRole(["learner"]);
  const supabase = await createClient();
  const { data: learner } = await supabase.from("learners").select("id, learner_name, onboarding_completed_at, baseline_completed_at").eq("auth_user_id", user.id).single();
  if (!learner) redirect("/login");
  if (!learner.onboarding_completed_at) redirect("/learner/onboarding");
  if (learner.baseline_completed_at) redirect("/learner");

  const { data: assignments } = await supabase
    .from("learner_assignments")
    .select("id, due_at, status, assessments!inner(id, title, description, kind, duration_minutes, subject, status)")
    .eq("learner_id", learner.id)
    .in("status", ["assigned", "in_progress"]);
  const baselineAssignments = (assignments ?? []).filter((item: any) => item.assessments?.kind === "baseline" && item.assessments?.status === "published");

  return (
    <div className="page-enter learner-page">
      <div className="page-heading"><p className="eyebrow">YOUR LEARNING JOURNEY · STEP 2 OF 2</p><h1>Your baseline assessment.</h1><p className="muted">This assessment helps us understand your starting point. It is diagnostic: the purpose is to identify strengths and learning gaps, not to label you.</p></div>
      <div className="baseline-banner"><span className="baseline-banner-icon"><Info size={18} /></span><div><strong>Take your time and show your thinking.</strong><p>Some questions may require written working. Follow the instructions for each question and submit your workings where requested.</p></div></div>
      {baselineAssignments.length ? baselineAssignments.map((item: any) => (
        <article className="surface-card assignment-card" key={item.id}>
          <div className="assignment-icon"><ClipboardCheck size={22} /></div>
          <div className="assignment-main"><span className="eyebrow">DIAGNOSTIC ASSESSMENT</span><h2>{item.assessments.title}</h2><p>{item.assessments.description || "Your initial academic baseline."}</p><div className="assignment-meta"><span>{item.assessments.subject || "Multiple subjects"}</span>{item.assessments.duration_minutes ? <span><Clock3 size={13} /> {item.assessments.duration_minutes} minutes</span> : null}</div></div>
          <Link className="button button-primary button-small" href={`/learner/assessments/${item.id}`}>{item.status === "in_progress" ? "Continue assessment" : "Start assessment"}<ArrowRight size={14} /></Link>
        </article>
      )) : (
        <section className="surface-card waiting-card"><span className="waiting-icon"><Clock3 size={26} /></span><p className="eyebrow">AWAITING ACADEMY ASSIGNMENT</p><h2>Your learning profile is complete.</h2><p>The academy will attach your baseline assessment to your account. It will appear here when it has been published and assigned to you.</p><div className="waiting-progress"><span /><span /><span /></div><small>Next: diagnostic assessment · Then: your personalised learning dashboard</small></section>
      )}
    </div>
  );
}
