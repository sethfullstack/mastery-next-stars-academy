
"use server";

import { createClient } from "@/lib/supabase/server";

export type ActionResult = {
  ok: boolean;
  error?: string;
};

const UUID_PATTERN =
  /^[0-9a-f-]{36}$/i;

export async function saveAssessmentAnswer(
  submissionId: string,
  questionId: string,
  answer: unknown
): Promise<ActionResult> {

  if (
    !UUID_PATTERN.test(submissionId) ||
    !UUID_PATTERN.test(questionId)
  ) {
    return {
      ok: false,
      error: "Invalid assessment reference.",
    };
  }

  let serialized: string;

  try {
    serialized = JSON.stringify(answer);
  } catch {
    return {
      ok: false,
      error: "The answer could not be processed.",
    };
  }

  if (!serialized || serialized.length > 100000) {
    return {
      ok: false,
      error: "The answer is too large.",
    };
  }

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      error: "Your session has expired.",
    };
  }

  const { error } = await supabase.rpc(
    "save_assessment_response",
    {
      p_submission_id: submissionId,
      p_question_id: questionId,
      p_answer: answer,
    }
  );

  if (error) {
    return {
      ok: false,
      error: error.message,
    };
  }

  return { ok: true };
}

export async function submitAssessment(
  submissionId: string
): Promise<ActionResult> {

  if (!UUID_PATTERN.test(submissionId)) {
    return {
      ok: false,
      error: "Invalid submission reference.",
    };
  }

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      error: "Your session has expired. Please log in again.",
    };
  }

  const { error } = await supabase.rpc(
    "submit_assessment",
    {
      p_submission_id: submissionId,
    }
  );

  if (error) {
    console.error(
      "MASTERY assessment submission failed:",
      error
    );

    return {
      ok: false,
      error: error.message,
    };
  }

  return { ok: true };
}
