"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export type LearnerNoteState = { error?: string; success?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function createLearnerStaffNote(
  _previous: LearnerNoteState,
  formData: FormData,
): Promise<LearnerNoteState> {
  const { user } = await requireRole(["admin"]);
  const learnerId = String(formData.get("learnerId") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const pinned = formData.get("pinned") === "on";

  if (!UUID.test(learnerId)) return { error: "The learner reference is invalid." };
  if (!title || title.length > 160) return { error: "Enter a note title of up to 160 characters." };
  if (!body || body.length > 6000) return { error: "Enter a note of up to 6,000 characters." };

  const supabase = await createClient();
  const { data: learner } = await supabase.from("learners").select("id").eq("id", learnerId).maybeSingle();
  if (!learner) return { error: "Learner record not found." };

  const { error } = await supabase.from("learner_staff_notes").insert({
    learner_id: learnerId,
    created_by: user.id,
    title,
    body,
    pinned,
  });

  if (error) {
    console.error("Learner note insert failed:", error);
    return { error: "The note could not be saved. Please try again." };
  }

  revalidatePath("/admin/learners");
  revalidatePath(`/admin/learners/${learnerId}`);
  return { success: "Private admin note saved." };
}

export async function deleteLearnerStaffNote(formData: FormData): Promise<void> {
  await requireRole(["admin"]);
  const learnerId = String(formData.get("learnerId") ?? "").trim();
  const noteId = String(formData.get("noteId") ?? "").trim();

  if (!UUID.test(learnerId) || !UUID.test(noteId)) {
    throw new Error("Invalid learner note reference.");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("learner_staff_notes")
    .delete()
    .eq("id", noteId)
    .eq("learner_id", learnerId);

  if (error) throw new Error("The learner note could not be deleted.");
  revalidatePath("/admin/learners");
  revalidatePath(`/admin/learners/${learnerId}`);
}


export type BaselineMarkState = { error?: string; success?: string };

export async function recordManualBaselineMark(
  _previous: BaselineMarkState,
  formData: FormData,
): Promise<BaselineMarkState> {
  await requireRole(["admin"]);

  const learnerId = String(formData.get("learnerId") ?? "").trim();
  const rawScoreText = String(formData.get("rawScore") ?? "").trim();
  const maxScoreText = String(formData.get("maxScore") ?? "").trim();
  const feedback = String(formData.get("feedback") ?? "").trim().slice(0, 5000);

  if (!UUID.test(learnerId)) return { error: "The learner reference is invalid." };
  if (!rawScoreText || !maxScoreText) return { error: "Enter both the learner's mark and the maximum mark." };

  const rawScore = Number(rawScoreText);
  const maxScore = Number(maxScoreText);
  if (!Number.isFinite(rawScore) || !Number.isFinite(maxScore) || maxScore <= 0 || rawScore < 0 || rawScore > maxScore) {
    return { error: "The mark must be between zero and the maximum mark." };
  }

  const supabase = await createClient();
  const { data: learner, error: learnerError } = await supabase
    .from("learners")
    .select("id")
    .eq("id", learnerId)
    .maybeSingle();

  if (learnerError || !learner) return { error: "The learner record could not be found." };

  const { error } = await supabase.rpc("record_manual_baseline_mark", {
    p_learner_id: learnerId,
    p_raw_score: rawScore,
    p_max_score: maxScore,
    p_feedback: feedback || null,
  });

  if (error) {
    console.error("Manual baseline mark failed:", error);
    return { error: error.message || "The baseline mark could not be saved." };
  }

  revalidatePath("/admin/learners");
  revalidatePath(`/admin/learners/${learnerId}`);
  revalidatePath("/learner");
  revalidatePath("/learner/onboarding");
  revalidatePath("/learner/baseline");

  return { success: "Baseline mark saved. The learner can now enter the MASTERY portal." };
}
