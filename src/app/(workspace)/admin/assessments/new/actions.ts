"use server";

import { randomInt, randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

const questionSchema = z.object({
  kind: z.enum(["single_choice", "multiple_choice", "ordering", "short_answer", "long_answer", "file_upload"]),
  prompt: z.string().trim().min(5).max(5000),
  topicId: z.union([z.literal(""), z.uuid()]).default(""),
  marks: z.coerce.number().positive().max(1000),
  options: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
  correctIndexes: z.array(z.number().int().nonnegative()).default([]),
  expectedAnswer: z.string().max(5000).default(""),
  explanation: z.string().max(5000).default(""),
  rubric: z.string().max(5000).default(""),
});

const assessmentSchema = z.object({
  title: z.string().trim().min(3).max(180),
  description: z.string().max(2000).default(""),
  instructions: z.string().max(5000).default(""),
  kind: z.enum(["interests", "baseline", "quiz", "test", "homework", "problem_set", "project"]),
  subject: z.string().max(100).default(""),
  grade: z.coerce.number().int().min(10).max(12),
  durationMinutes: z.coerce.number().int().min(0).max(600).default(0),
  memoVideoUrl: z.union([z.literal(""), z.url().max(2048).refine((value) => new URL(value).protocol === "https:", "Use a secure HTTPS video URL.")]).default(""),
  publishNow: z.boolean().default(false),
  questions: z.array(questionSchema).min(1).max(100),
});

export type BuilderState = { error?: string; success?: string; assessmentId?: string };

export async function createAssessment(_previous: BuilderState, formData: FormData): Promise<BuilderState> {
  const { user } = await requireRole(["admin", "educator"]);
  let questions: unknown;
  try {
    questions = JSON.parse(String(formData.get("questionsJson") ?? "[]"));
  } catch {
    return { error: "The question data could not be read. Refresh the page and try again." };
  }

  const parsed = assessmentSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    instructions: formData.get("instructions") ?? "",
    kind: formData.get("kind"),
    subject: formData.get("subject") ?? "",
    grade: formData.get("grade"),
    durationMinutes: formData.get("durationMinutes") || 0,
    memoVideoUrl: formData.get("memoVideoUrl") ?? "",
    publishNow: formData.get("publishNow") === "on",
    questions,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the assessment details and questions." };

  for (const [index, question] of parsed.data.questions.entries()) {
    const isChoice = ["single_choice", "multiple_choice", "ordering"].includes(question.kind);
    if (isChoice && question.options.length < 2) return { error: `Question ${index + 1} needs at least two options.` };
    if (question.kind === "single_choice" && question.correctIndexes.length !== 1) return { error: `Question ${index + 1} needs exactly one correct option.` };
    if (question.kind === "multiple_choice" && question.correctIndexes.length < 1) return { error: `Question ${index + 1} needs at least one correct option.` };
    if (new Set(question.correctIndexes).size !== question.correctIndexes.length || question.correctIndexes.some((value) => value >= question.options.length)) return { error: `Question ${index + 1} has an invalid answer key.` };
  }

  const supabase = await createClient();
  const topicIds = [...new Set(parsed.data.questions.map((question) => question.topicId).filter(Boolean))];
  if (topicIds.length) {
    const { data: topicRows } = await supabase.from("topics").select("id, subjects(name)").in("id", topicIds);
    const subjectByTopic = new Map((topicRows ?? []).map((topic) => [topic.id, (topic.subjects as unknown as { name: string } | null)?.name ?? null]));
    const hasWrongSubject = parsed.data.questions.some((question) => question.topicId && parsed.data.subject !== "Cross-subject" && subjectByTopic.get(question.topicId) !== parsed.data.subject);
    if (hasWrongSubject || subjectByTopic.size !== topicIds.length) return { error: "Each question topic must belong to the assessment subject. Check the topic tags." };
  }

  const totalMarks = parsed.data.questions.reduce((sum, question) => sum + question.marks, 0);
  const { data: assessment, error: assessmentError } = await supabase.from("assessments").insert({
    created_by: user.id,
    title: parsed.data.title,
    description: parsed.data.description,
    instructions: parsed.data.instructions,
    kind: parsed.data.kind,
    subject: parsed.data.subject || null,
    grade: parsed.data.grade,
    status: "draft",
    duration_minutes: parsed.data.durationMinutes || null,
    total_marks: totalMarks,
    memo_video_url: parsed.data.memoVideoUrl || null,
  }).select("id").single();

  if (assessmentError || !assessment) return { error: "The assessment could not be created. Check the required fields and try again." };

  try {
    for (const [position, question] of parsed.data.questions.entries()) {
      const { data: insertedQuestion, error: questionError } = await supabase.from("assessment_questions").insert({
        assessment_id: assessment.id,
        position,
        kind: question.kind,
        prompt: question.prompt,
        topic_id: question.topicId || null,
        marks: question.marks,
        config: {},
      }).select("id").single();
      if (questionError || !insertedQuestion) throw new Error("A question could not be saved.");

      if (question.options.length) {
        const indexedOptions = question.options.map((option_text, originalIndex) => ({ option_text, originalIndex }));
        // Ordering questions are stored in a shuffled display order; their intended order stays in the private answer key.
        const displayOptions = [...indexedOptions];
        if (question.kind === "ordering") {
          for (let i = displayOptions.length - 1; i > 0; i -= 1) {
            const j = randomInt(i + 1);
            [displayOptions[i], displayOptions[j]] = [displayOptions[j], displayOptions[i]];
          }
        }
        // Generate option IDs before inserting so answer-key mapping never depends on
        // the database's RETURNING row order.
        const preparedOptions = displayOptions.map((option, optionPosition) => ({
          id: randomUUID(),
          question_id: insertedQuestion.id,
          position: optionPosition,
          option_text: option.option_text,
          originalIndex: option.originalIndex,
        }));
        const { error: optionsError } = await supabase.from("assessment_question_options").insert(
          preparedOptions.map(({ id, question_id, position, option_text }) => ({ id, question_id, position, option_text })),
        );
        if (optionsError) throw new Error("Question options could not be saved.");
        const idsByOriginalIndex = new Map<number, string>(preparedOptions.map((option) => [option.originalIndex, option.id]));

        const correctOptionIds = question.correctIndexes.map((index) => idsByOriginalIndex.get(index)).filter((id): id is string => Boolean(id));
        const correctOrder = question.kind === "ordering" ? question.options.map((_, index) => idsByOriginalIndex.get(index)).filter((id): id is string => Boolean(id)) : [];
        const { error: answerKeyError } = await supabase.from("assessment_question_answer_keys").insert({
          question_id: insertedQuestion.id,
          correct_option_ids: correctOptionIds,
          correct_order: correctOrder,
          expected_answer: question.expectedAnswer || null,
          explanation: question.explanation || null,
          rubric: question.rubric ? { notes: question.rubric } : {},
        });
        if (answerKeyError) throw new Error("The private marking guide could not be saved.");
      } else {
        const { error: answerKeyError } = await supabase.from("assessment_question_answer_keys").insert({
          question_id: insertedQuestion.id,
          expected_answer: question.expectedAnswer || null,
          explanation: question.explanation || null,
          rubric: question.rubric ? { notes: question.rubric } : {},
        });
        if (answerKeyError) throw new Error("The private marking guide could not be saved.");
      }
    }
  } catch (error) {
    await supabase.from("assessments").delete().eq("id", assessment.id);
    return { error: error instanceof Error ? error.message : "The questions could not be saved. The incomplete assessment was removed." };
  }

  if (parsed.data.publishNow) {
    const { error: publishError } = await supabase.from("assessments").update({ status: "published" }).eq("id", assessment.id);
    if (publishError) return { error: "The assessment was saved as a draft, but publishing failed. You can publish it from the assessment editor." , assessmentId: assessment.id };
  }
  revalidatePath("/admin/assessments");
  return { success: parsed.data.publishNow ? "Assessment created and published. You can now assign it to learners." : "Assessment saved as a draft. Publish it when it is ready to assign.", assessmentId: assessment.id };
}
