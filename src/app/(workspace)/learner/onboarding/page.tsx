import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Learning profile" };

export default async function OnboardingPage() {
  const { user } = await requireRole(["learner"]);
  const supabase = await createClient();
  const { data: learner } = await supabase.from("learners").select("id, learner_name, onboarding_completed_at").eq("auth_user_id", user.id).single();
  if (!learner) redirect("/login");
  if (learner.onboarding_completed_at) redirect("/learner/baseline");

  return (
    <div className="page-enter onboarding-page">
      <div className="onboarding-progress"><span className="progress-step progress-step-active">1</span><span className="progress-line" /><span className="progress-step">2</span><small>LEARNING PROFILE <b>→</b> BASELINE ASSESSMENT</small></div>
      <div className="page-heading"><p className="eyebrow">YOUR LEARNING JOURNEY · STEP 1 OF 2</p><h1>Let&apos;s get to know how you learn.</h1><p className="muted">Welcome, {learner.learner_name.split(" ")[0]}. A few questions will help us make your learning experience more useful and relevant.</p></div>
      <OnboardingForm />
    </div>
  );
}
