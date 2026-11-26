"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { onboardingSchema } from "@/lib/validations/learner";

export type OnboardingState = { error?: string };

export async function saveOnboarding(_previous: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const parsed = onboardingSchema.safeParse({
    learningPreferences: formData.get("learningPreferences"),
    confidence: formData.get("confidence"),
    interests: formData.getAll("interests"),
    goals: formData.get("goals"),
    studyHabits: formData.get("studyHabits"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Complete each required section." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Your session has expired. Please sign in again." };

  const { error } = await supabase.rpc("complete_learning_profile", { p_answers: parsed.data });
  if (error) return { error: "We could not save your learning profile. Please try again." };
  redirect("/learner/baseline");
}
