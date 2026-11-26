"use server";

import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok: boolean; error?: string };

export async function saveAssessmentAnswer(
  submissionId: string,
  questionId: string,
  answer: unknown,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session has expired." };

  const { error } = await supabase.rpc("save_assessment_response", {
    p_submission_id: submissionId,
    p_question_id: questionId,
    p_answer: answer,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function submitAssessment(submissionId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session has expired." };

  const { error } = await supabase.rpc("submit_assessment", { p_submission_id: submissionId });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
