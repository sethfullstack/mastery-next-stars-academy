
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

// Keep old module imports compiling.
// The old question builder is no longer used by the creation page.
export type BuilderState = PdfAssessmentState;
export const createAssessment = createPdfAssessment;
