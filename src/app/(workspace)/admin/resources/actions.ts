"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export type ResourceState = { error?: string; success?: string };
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export async function uploadResource(_previous: ResourceState, formData: FormData): Promise<ResourceState> {
  const { user } = await requireRole(["admin", "educator"]);
  const supabase = await createClient();
  const title = String(formData.get("title") ?? "").trim().slice(0, 180);
  const description = String(formData.get("description") ?? "").trim().slice(0, 2000);
  const subject = String(formData.get("subject") ?? "").trim();
  const gradeValue = String(formData.get("grade") ?? "").trim();
  const grade = gradeValue ? Number(gradeValue) : null;
  const learnerIds = [...new Set(formData.getAll("learnerIds").map(String))];
  const file = formData.get("file");
  if (!title) return { error: "Give this resource a title." };
  if (!(file instanceof File) || !file.size) return { error: "Choose a PDF or image to upload." };
  if (!allowedTypes.has(file.type)) return { error: "Only PDF, JPEG, PNG and WebP files are supported." };
  if (file.size > 50 * 1024 * 1024) return { error: "The file must be 50 MB or smaller." };
  if (grade !== null && ![10, 11, 12].includes(grade)) return { error: "Choose Grade 10, 11 or 12." };
  if (learnerIds.length > 500 || learnerIds.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) return { error: "The learner selection is invalid." };

  const resourceId = randomUUID();
  const safeName = file.name.normalize("NFKC").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "resource";
  const objectPath = `${resourceId}/${randomUUID()}-${safeName}`;
  const { error: uploadError } = await supabase.storage.from("course-materials").upload(objectPath, file, { contentType: file.type, upsert: false });
  if (uploadError) return { error: uploadError.message };

  const { error: resourceError } = await supabase.from("learning_resources").insert({
    id: resourceId,
    created_by: user.id,
    title,
    description: description || null,
    subject: subject || null,
    grade,
    bucket_id: "course-materials",
    object_path: objectPath,
    mime_type: file.type,
  });
  if (resourceError) {
    await supabase.storage.from("course-materials").remove([objectPath]);
    return { error: resourceError.message };
  }

  if (learnerIds.length) {
    const rows = learnerIds.map((learnerId) => ({ resource_id: resourceId, learner_id: learnerId, assigned_by: user.id }));
    const { error: assignmentError } = await supabase.from("learner_resource_assignments").insert(rows);
    if (assignmentError) {
      await supabase.from("learning_resources").delete().eq("id", resourceId);
      await supabase.storage.from("course-materials").remove([objectPath]);
      return { error: `The resource and uploaded file were rolled back because learner assignment failed: ${assignmentError.message}` };
    }
  }
  revalidatePath("/admin/resources");
  revalidatePath("/learner");
  return { success: learnerIds.length ? `Resource uploaded and assigned to ${learnerIds.length} learner(s).` : "Resource uploaded to the academy library." };
}
