
"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export type PdfMarkingState = {
  error?: string;
  success?: string;
};

export async function gradePdfSubmission(
  _previous: PdfMarkingState,
  formData: FormData
): Promise<PdfMarkingState> {
  await requireRole(["admin", "educator"]);

  const submissionId = String(
    formData.get("submissionId") ?? ""
  ).trim();

  if (!/^[0-9a-f-]{36}$/i.test(submissionId)) {
    return { error: "Invalid submission reference." };
  }

  const rawScore = Number(formData.get("rawScore"));

  const curvedText = String(
    formData.get("curvedScore") ?? ""
  ).trim();

  const curvedScore = curvedText
    ? Number(curvedText)
    : null;

  const curveNotes = String(
    formData.get("curveNotes") ?? ""
  ).trim().slice(0, 2000);

  const feedback = String(
    formData.get("feedback") ?? ""
  ).trim().slice(0, 5000);

  const release = formData.get("release") === "on";

  if (!Number.isFinite(rawScore) || rawScore < 0) {
    return { error: "Enter a valid raw mark." };
  }

  if (
    curvedScore !== null &&
    (!Number.isFinite(curvedScore) || curvedScore < 0)
  ) {
    return { error: "Enter a valid moderated mark." };
  }

  const supabase = await createClient();

  const { data: submission } = await supabase
    .from("assessment_submissions")
    .select("id, status, learner_assignment_id")
    .eq("id", submissionId)
    .single();

  if (
    !submission ||
    !["submitted", "graded", "returned"].includes(submission.status)
  ) {
    return { error: "This submission is not ready for marking." };
  }

  const { data: assignment } = await supabase
    .from("learner_assignments")
    .select("assessment_id")
    .eq("id", submission.learner_assignment_id)
    .single();

  if (!assignment) {
    return { error: "The assignment could not be found." };
  }

  const { data: assessment } = await supabase
    .from("assessments")
    .select("delivery_mode, total_marks")
    .eq("id", assignment.assessment_id)
    .single();

  if (!assessment || assessment.delivery_mode !== "pdf") {
    return { error: "This is not a PDF assessment." };
  }

  const maxScore = Number(assessment.total_marks);

  if (
    !Number.isFinite(maxScore) ||
    maxScore <= 0 ||
    rawScore > maxScore
  ) {
    return {
      error: `The raw mark must be between 0 and ${maxScore}.`,
    };
  }

  if (curvedScore !== null && curvedScore > maxScore) {
    return {
      error: `The moderated mark must be between 0 and ${maxScore}.`,
    };
  }

  const { error } = await supabase.rpc("grade_pdf_submission", {
    p_submission_id: submissionId,
    p_raw_score: rawScore,
    p_max_score: maxScore,
    p_curved_score: curvedScore,
    p_curve_notes: curveNotes || null,
    p_feedback: feedback || null,
    p_release: release,
  });

  if (error) {
    return {
      error: error.message || "Marking could not be saved.",
    };
  }

  revalidatePath("/admin/marking");
  revalidatePath(`/admin/marking/${submissionId}`);
  revalidatePath("/learner");

  return {
    success: release
      ? "Marks and feedback released to the learner."
      : "Marking saved as a draft. The learner cannot see it yet.",
  };
}
