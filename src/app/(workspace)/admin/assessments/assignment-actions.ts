"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export type AssignState = { error?: string; success?: string };

export async function assignAssessment(_previous: AssignState, formData: FormData): Promise<AssignState> {
  const { user } = await requireRole(["admin", "educator"]);
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const learnerIds = formData.getAll("learnerIds").map(String).filter(Boolean);
  const dueAtText = String(formData.get("dueAt") ?? "");

  if (!/^[0-9a-f-]{36}$/i.test(assessmentId)) return { error: "Choose a valid assessment." };
  if (!learnerIds.length || learnerIds.length > 250 || learnerIds.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) return { error: "Select at least one valid learner." };

  let dueAt: string | null = null;
  if (dueAtText) {
    // The academy operates in South Africa (Africa/Johannesburg, UTC+02:00).
    // datetime-local values contain no offset, so make the intended local zone explicit.
    const date = new Date(`${dueAtText}:00+02:00`);
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) return { error: "The due date must be in the future." };
    dueAt = date.toISOString();
  }

  const supabase = await createClient();
  const { data: assessment, error: assessmentError } = await supabase.from("assessments").select("id, title, status, kind").eq("id", assessmentId).single();
  if (assessmentError || !assessment || assessment.status !== "published") return { error: "Only published assessments can be assigned." };
  const { data: learners, error: learnerError } = await supabase.from("learners").select("id").in("id", learnerIds).eq("account_status", "active");
  if (learnerError || !learners || learners.length !== learnerIds.length) return { error: "One or more selected learner accounts are unavailable." };

  const rows = learners.map((learner) => ({
    assessment_id: assessment.id,
    learner_id: learner.id,
    assigned_by: user.id,
    due_at: dueAt,
    required: true,
    status: "assigned" as const,
  }));
  const { error } = await supabase.from("learner_assignments").upsert(rows, { onConflict: "assessment_id,learner_id", ignoreDuplicates: true });
  if (error) return { error: "The assignment could not be saved. Please try again." };

  revalidatePath("/admin/assessments");
  revalidatePath("/learner");
  return { success: `“${assessment.title}” assigned to ${learners.length} learner${learners.length === 1 ? "" : "s"}.` };
}
