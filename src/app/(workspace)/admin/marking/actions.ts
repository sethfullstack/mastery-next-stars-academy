"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export type MarkingState = { error?: string; success?: string };

type QuestionMark = { questionId: string; awardedMarks: number; feedback: string };

export async function gradeSubmission(_previous: MarkingState, formData: FormData): Promise<MarkingState> {
  await requireRole(["admin", "educator"]);
  const submissionId = String(formData.get("submissionId") ?? "");
  let parsedQuestionMarks: unknown;
  try {
    parsedQuestionMarks = JSON.parse(String(formData.get("questionMarksJson") ?? "[]")) as unknown;
  } catch {
    return { error: "The question marks could not be read. Refresh the page and try again." };
  }
  if (!/^[0-9a-f-]{36}$/i.test(submissionId) || !Array.isArray(parsedQuestionMarks) || !parsedQuestionMarks.length) {
    return { error: "The submission details are incomplete." };
  }
  const isQuestionMark = (item: unknown): item is QuestionMark => {
    if (!item || typeof item !== "object") return false;
    const value = item as Record<string, unknown>;
    return typeof value.questionId === "string"
      && /^[0-9a-f-]{36}$/i.test(value.questionId)
      && typeof value.awardedMarks === "number"
      && Number.isFinite(value.awardedMarks)
      && value.awardedMarks >= 0
      && typeof value.feedback === "string"
      && value.feedback.length <= 1000;
  };
  if (!parsedQuestionMarks.every(isQuestionMark)) return { error: "One or more question marks are invalid." };
  const questionMarks = parsedQuestionMarks;

  const supabase = await createClient();
  const { data: submission } = await supabase.from("assessment_submissions").select("id, status, learner_assignment_id").eq("id", submissionId).single();
  if (!submission || !["submitted", "graded", "returned"].includes(submission.status)) return { error: "This submission is not ready for marking." };
  const { data: assignment } = await supabase.from("learner_assignments").select("assessment_id").eq("id", submission.learner_assignment_id).single();
  if (!assignment) return { error: "The assessment could not be found." };
  const { data: assessment } = await supabase.from("assessments").select("total_marks").eq("id", assignment.assessment_id).single();
  const { data: questions } = await supabase.from("assessment_questions").select("id, marks").eq("assessment_id", assignment.assessment_id);
  const markedQuestionIds = new Set(questionMarks.map((item) => item.questionId));
  if (!assessment || !questions?.length || questions.length !== questionMarks.length || markedQuestionIds.size !== questionMarks.length) return { error: "Mark every question exactly once before saving the overall result." };

  const questionMap = new Map(questions.map((question) => [question.id, Number(question.marks)]));
  if (questionMarks.some((item) => !questionMap.has(item.questionId) || item.awardedMarks > (questionMap.get(item.questionId) ?? -1))) {
    return { error: "A question mark exceeds the permitted mark or belongs to another assessment." };
  }
  const rawScore = questionMarks.reduce((sum, item) => sum + item.awardedMarks, 0);
  const maxScore = Number(assessment.total_marks);
  if (rawScore > maxScore) return { error: "The total mark exceeds the assessment maximum." };

  const curvedText = String(formData.get("curvedScore") ?? "").trim();
  const curvedScore = curvedText ? Number(curvedText) : null;
  if (curvedScore !== null && (!Number.isFinite(curvedScore) || curvedScore < 0 || curvedScore > maxScore)) return { error: `The adjusted mark must be between zero and ${maxScore}.` };
  const curveNotes = String(formData.get("curveNotes") ?? "").trim().slice(0, 2000);
  const feedback = String(formData.get("feedback") ?? "").trim().slice(0, 5000);
  const release = formData.get("release") === "on";

  const { error } = await supabase.rpc("grade_submission", {
    p_submission_id: submissionId,
    p_raw_score: rawScore,
    p_max_score: maxScore,
    p_curved_score: curvedScore,
    p_curve_notes: curveNotes || null,
    p_feedback: feedback || null,
    p_release: release,
    p_question_marks: questionMarks.map((item) => ({ question_id: item.questionId, awarded_marks: item.awardedMarks, feedback: item.feedback || null })),
  });
  if (error) return { error: error.message || "The marking changes could not be saved." };

  revalidatePath("/admin/marking");
  revalidatePath(`/admin/marking/${submissionId}`);
  revalidatePath("/learner");
  return { success: release ? "Marks and feedback released to the learner." : "Marking saved as a draft. The learner cannot see it until it is released." };
}
