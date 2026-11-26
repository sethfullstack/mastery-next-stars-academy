"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export type CurriculumState = { error?: string; success?: string };

export async function createTopic(_previous: CurriculumState, formData: FormData): Promise<CurriculumState> {
  await requireRole(["admin", "educator"]);
  const subjectId = String(formData.get("subjectId") ?? "");
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  const reference = String(formData.get("curriculumReference") ?? "").trim().slice(0, 180);
  if (!/^[0-9a-f-]{36}$/i.test(subjectId) || name.length < 2) return { error: "Choose a subject and enter a topic name." };
  const supabase = await createClient();
  const { error } = await supabase.from("topics").insert({ subject_id: subjectId, name, curriculum_reference: reference || null });
  if (error) return { error: error.code === "23505" ? "That topic already exists for this subject." : error.message };
  revalidatePath("/admin/curriculum");
  revalidatePath("/admin/assessments/new");
  return { success: `Added ${name} to the curriculum.` };
}
