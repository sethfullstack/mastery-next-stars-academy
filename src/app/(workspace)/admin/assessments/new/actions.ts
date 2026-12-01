
"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

const MAX_PDF_BYTES = 20 * 1024 * 1024;

const schema = z.object({
  title: z.string().trim().min(3).max(180),
  description: z.string().max(2000).default(""),
  instructions: z.string().max(5000).default(""),
  kind: z.enum([
    "interests", "baseline", "quiz", "test",
    "homework", "problem_set", "project",
  ]),
  subject: z.string().trim().min(1).max(100),
  grade: z.coerce.number().int().min(10).max(12),
  totalMarks: z.coerce.number().positive().max(100000),
  durationMinutes: z.coerce.number().int().min(0).max(600),
  memoVideoUrl: z.string().trim().max(2048).default(""),
  publishNow: z.boolean().default(false),
});

export type PdfAssessmentState = {
  error?: string;
  success?: string;
  assessmentId?: string;
};

export async function createPdfAssessment(
  _previous: PdfAssessmentState,
  formData: FormData
): Promise<PdfAssessmentState> {
  const { user } = await requireRole(["admin", "educator"]);

  const parsed = schema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    instructions: formData.get("instructions") ?? "",
    kind: formData.get("kind"),
    subject: formData.get("subject"),
    grade: formData.get("grade"),
    totalMarks: formData.get("totalMarks"),
    durationMinutes: formData.get("durationMinutes") || 0,
    memoVideoUrl: formData.get("memoVideoUrl") ?? "",
    publishNow: formData.get("publishNow") === "on",
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Check the assessment details.",
    };
  }

  const file = formData.get("paperFile");

  if (!(file instanceof File) || file.size <= 0) {
    return { error: "Upload the assessment paper as a PDF." };
  }

  if (file.size > MAX_PDF_BYTES) {
    return { error: "The assessment PDF must be 20 MB or smaller." };
  }

  if (
    file.type !== "application/pdf" ||
    !file.name.toLowerCase().endsWith(".pdf")
  ) {
    return { error: "Only PDF assessment papers are accepted." };
  }

  const header = new Uint8Array(
    await file.slice(0, 5).arrayBuffer()
  );

  if (new TextDecoder().decode(header) !== "%PDF-") {
    return { error: "The selected file does not appear to be a valid PDF." };
  }

  let memoVideoUrl: string | null = null;

  if (parsed.data.memoVideoUrl) {
    try {
      const url = new URL(parsed.data.memoVideoUrl);
      if (url.protocol !== "https:") throw new Error();
      memoVideoUrl = url.toString();
    } catch {
      return { error: "The memo video must be a valid HTTPS URL." };
    }
  }

  const supabase = await createClient();

  // Create the assessment initially as a draft.
  const { data: assessment, error: insertError } = await supabase
    .from("assessments")
    .insert({
      created_by: user.id,
      title: parsed.data.title,
      description: parsed.data.description,
      instructions: parsed.data.instructions,
      kind: parsed.data.kind,
      subject: parsed.data.subject,
      grade: parsed.data.grade,
      status: "draft",
      delivery_mode: "pdf",
      duration_minutes: parsed.data.durationMinutes || null,
      total_marks: parsed.data.totalMarks,
      memo_video_url: memoVideoUrl,
    })
    .select("id")
    .single();

  if (insertError || !assessment) {
    console.error("Assessment creation failed:", insertError);
    return { error: "The assessment record could not be created." };
  }

  const safeName = file.name
    .normalize("NFKC")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(-120) || "assessment.pdf";

  const objectPath =
    `${assessment.id}/paper/${randomUUID()}-${safeName}`;

  // Upload the original question paper to private storage.
  const { error: uploadError } = await supabase.storage
    .from("assessment-assets")
    .upload(objectPath, file, {
      contentType: "application/pdf",
      upsert: false,
      cacheControl: "60",
    });

  if (uploadError) {
    await supabase
      .from("assessments")
      .delete()
      .eq("id", assessment.id);

    console.error("Assessment PDF upload failed:", uploadError);

    return {
      error: "The PDF could not be uploaded. Check the assessment-assets bucket.",
    };
  }

  const finalStatus = parsed.data.publishNow
    ? "published"
    : "draft";

  const { error: updateError } = await supabase
    .from("assessments")
    .update({
      paper_object_path: objectPath,
      paper_original_filename: safeName,
      paper_mime_type: "application/pdf",
      paper_size_bytes: file.size,
      status: finalStatus,
    })
    .eq("id", assessment.id);

  if (updateError) {
    await supabase.storage
      .from("assessment-assets")
      .remove([objectPath]);

    await supabase
      .from("assessments")
      .delete()
      .eq("id", assessment.id);

    console.error("PDF metadata update failed:", updateError);

    return {
      error: "The paper could not be linked to the assessment. Upload rolled back.",
    };
  }

  revalidatePath("/admin/assessments");

  return {
    success: parsed.data.publishNow
      ? "PDF assessment created and published."
      : "PDF assessment saved as a draft.",
    assessmentId: assessment.id,
  };
}

export type QuestionAssessmentState = {
  error?: string;
  success?: string;
  assessmentId?: string;
};

const questionSchema = z.object({
  topicId: z.string().max(36).default(""),
  kind: z.enum(["single_choice", "multiple_choice", "ordering", "short_answer", "long_answer", "file_upload"]),
  prompt: z.string().trim().min(1).max(5000),
  marks: z.number().positive().max(1000),
  options: z.array(z.string().trim().min(1).max(500)).max(12).default([]),
  correctIndexes: z.array(z.number().int().min(0).max(11)).max(12).default([]),
  expectedAnswer: z.string().max(5000).default(""),
  explanation: z.string().max(5000).default(""),
  rubric: z.string().max(5000).default(""),
}).superRefine((question, context) => {
  if (question.topicId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(question.topicId)) {
    context.addIssue({ code: "custom", message: "One of the topic references is invalid.", path: ["topicId"] });
  }

  if (["single_choice", "multiple_choice", "ordering"].includes(question.kind) && question.options.length < 2) {
    context.addIssue({ code: "custom", message: "Choice and ordering questions need at least two options.", path: ["options"] });
  }

  if (question.kind === "single_choice" && question.correctIndexes.length !== 1) {
    context.addIssue({ code: "custom", message: "Select exactly one correct answer.", path: ["correctIndexes"] });
  }
  if (question.kind === "multiple_choice" && question.correctIndexes.length < 1) {
    context.addIssue({ code: "custom", message: "Select at least one correct answer.", path: ["correctIndexes"] });
  }
  if (question.kind === "ordering" && question.correctIndexes.length > 0) {
    context.addIssue({ code: "custom", message: "Ordering questions use the order of the options as the answer key.", path: ["correctIndexes"] });
  }
  if (!["single_choice", "multiple_choice", "ordering"].includes(question.kind) && question.options.length > 0) {
    context.addIssue({ code: "custom", message: "Written questions cannot contain answer options.", path: ["options"] });
  }

  if (question.correctIndexes.some((index) => index >= question.options.length)) {
    context.addIssue({ code: "custom", message: "A correct-answer selection is outside the option list.", path: ["correctIndexes"] });
  }
  if (new Set(question.correctIndexes).size !== question.correctIndexes.length) {
    context.addIssue({ code: "custom", message: "A correct-answer option cannot be selected more than once.", path: ["correctIndexes"] });
  }
});

const questionAssessmentSchema = z.object({
  title: z.string().trim().min(3).max(180),
  description: z.string().max(2000).default(""),
  instructions: z.string().max(5000).default(""),
  kind: z.enum(["interests", "baseline", "quiz", "test", "homework", "problem_set", "project"]),
  subject: z.string().trim().min(1).max(100),
  grade: z.coerce.number().int().min(10).max(12),
  durationMinutes: z.coerce.number().int().min(0).max(600),
  memoVideoUrl: z.string().trim().max(2048).default(""),
  publishNow: z.boolean().default(false),
  questions: z.array(questionSchema).min(1).max(100),
});

export async function createQuestionAssessment(
  _previous: QuestionAssessmentState,
  formData: FormData
): Promise<QuestionAssessmentState> {
  await requireRole(["admin", "educator"]);

  let questionsPayload: unknown;
  try {
    questionsPayload = JSON.parse(String(formData.get("questionsJson") ?? "[]")) as unknown;
  } catch {
    return { error: "The question data could not be read. Refresh the page and try again." };
  }

  const parsed = questionAssessmentSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    instructions: formData.get("instructions") ?? "",
    kind: formData.get("kind"),
    subject: formData.get("subject"),
    grade: formData.get("grade"),
    durationMinutes: formData.get("durationMinutes") || 0,
    memoVideoUrl: formData.get("memoVideoUrl") ?? "",
    publishNow: formData.get("publishNow") === "on",
    questions: questionsPayload,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the assessment details and questions." };
  }

  let memoVideoUrl: string | null = null;
  if (parsed.data.memoVideoUrl) {
    try {
      const url = new URL(parsed.data.memoVideoUrl);
      if (url.protocol !== "https:") throw new Error();
      memoVideoUrl = url.toString();
    } catch {
      return { error: "The memo video must be a valid HTTPS URL." };
    }
  }

  const totalMarks = parsed.data.questions.reduce((sum, question) => sum + question.marks, 0);
  if (!Number.isFinite(totalMarks) || totalMarks <= 0 || totalMarks > 100000) {
    return { error: "The assessment total marks are outside the permitted range." };
  }

  const supabase = await createClient();
  const { data: assessmentId, error } = await supabase.rpc("create_question_assessment", {
    p_title: parsed.data.title,
    p_description: parsed.data.description,
    p_instructions: parsed.data.instructions,
    p_kind: parsed.data.kind,
    p_subject: parsed.data.subject,
    p_grade: parsed.data.grade,
    p_duration_minutes: parsed.data.durationMinutes,
    p_memo_video_url: memoVideoUrl,
    p_publish_now: parsed.data.publishNow,
    p_questions: parsed.data.questions,
  });

  if (error || typeof assessmentId !== "string") {
    console.error("Question assessment creation failed:", error);
    return { error: error?.message ?? "The question assessment could not be created." };
  }

  revalidatePath("/admin/assessments");
  revalidatePath("/admin/marking");
  return {
    success: parsed.data.publishNow
      ? "Online assessment created and published."
      : "Online assessment saved as a draft.",
    assessmentId,
  };
}

// Backwards-compatible export for the original builder component.
export type BuilderState = QuestionAssessmentState;
export const createAssessment = createQuestionAssessment;
