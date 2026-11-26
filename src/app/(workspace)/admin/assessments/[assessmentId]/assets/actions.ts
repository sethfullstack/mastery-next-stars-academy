"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export type AssetState = { error?: string; success?: string };
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export async function attachAssessmentAsset(_previous: AssetState, formData: FormData): Promise<AssetState> {
  await requireRole(["admin", "educator"]);
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const questionId = String(formData.get("questionId") ?? "");
  const file = formData.get("file");
  if (!/^[0-9a-f-]{36}$/i.test(assessmentId) || !/^[0-9a-f-]{36}$/i.test(questionId)) return { error: "Choose a valid assessment question." };
  if (!(file instanceof File) || !file.size) return { error: "Choose an image or PDF to attach." };
  if (!allowedTypes.has(file.type)) return { error: "Only PDF, JPEG, PNG and WebP files are supported." };
  if (file.size > 20 * 1024 * 1024) return { error: "The file must be 20 MB or smaller." };
  const supabase = await createClient();
  const { data: question } = await supabase.from("assessment_questions").select("id, assessment_id, media_paths").eq("id", questionId).eq("assessment_id", assessmentId).single();
  if (!question) return { error: "The selected question does not belong to this assessment." };
  const name = file.name.normalize("NFKC").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "asset";
  const objectPath = `${assessmentId}/${questionId}/${randomUUID()}-${name}`;
  const { error: uploadError } = await supabase.storage.from("assessment-assets").upload(objectPath, file, { contentType: file.type, upsert: false });
  if (uploadError) return { error: uploadError.message };
  const { error: updateError } = await supabase.from("assessment_questions").update({ media_paths: [...(question.media_paths ?? []), objectPath] }).eq("id", questionId);
  if (updateError) {
    await supabase.storage.from("assessment-assets").remove([objectPath]);
    return { error: updateError.message };
  }
  revalidatePath(`/admin/assessments/${assessmentId}/assets`);
  revalidatePath("/admin/assessments");
  return { success: `Attached ${file.name} to the selected question.` };
}
