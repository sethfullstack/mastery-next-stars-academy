
"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export type AssignState = {
  error?: string;
  success?: string;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function assignAssessment(
  _previous: AssignState,
  formData: FormData
): Promise<AssignState> {

  const { user } = await requireRole(["admin", "educator"]);

  const assessmentId = String(
    formData.get("assessmentId") ?? ""
  ).trim();

  const learnerIds = [
    ...new Set(
      formData.getAll("learnerIds")
        .map(String)
        .filter(Boolean)
    ),
  ];

  const dueAtText = String(
    formData.get("dueAt") ?? ""
  ).trim();

  if (!UUID_PATTERN.test(assessmentId)) {
    return { error: "Please select a valid assessment." };
  }

  if (
    !learnerIds.length ||
    learnerIds.length > 250 ||
    learnerIds.some((id) => !UUID_PATTERN.test(id))
  ) {
    return { error: "Select at least one valid learner." };
  }

  let dueAt: string | null = null;

  if (dueAtText) {
    const date = new Date(`${dueAtText}:00+02:00`);

    if (
      !Number.isFinite(date.getTime()) ||
      date.getTime() <= Date.now()
    ) {
      return {
        error: "The assignment deadline must be in the future.",
      };
    }

    dueAt = date.toISOString();
  }

  const supabase = await createClient();

  // Verify that the assessment exists and is publishable.
  const { data: assessment, error: assessmentError } =
    await supabase
      .from("assessments")
      .select(`
        id,
        title,
        status,
        kind,
        subject,
        grade,
        delivery_mode,
        paper_object_path
      `)
      .eq("id", assessmentId)
      .single();

  if (
    assessmentError ||
    !assessment ||
    assessment.status !== "published" ||
    assessment.delivery_mode !== "pdf" ||
    !assessment.paper_object_path
  ) {
    return {
      error:
        "Only published assessments with an uploaded PDF paper can be assigned.",
    };
  }

  // Retrieve active learner accounts.
  const { data: learners, error: learnerError } =
    await supabase
      .from("learners")
      .select(`
        id,
        learner_name,
        learner_code,
        grade
      `)
      .in("id", learnerIds)
      .eq("account_status", "active");

  if (
    learnerError ||
    !learners ||
    learners.length !== learnerIds.length
  ) {
    return {
      error:
        "One or more selected learner accounts are unavailable.",
    };
  }

  // Prevent assigning a grade-specific paper to the wrong grade.
  if (
    assessment.grade !== null &&
    learners.some(
      (learner) => learner.grade !== assessment.grade
    )
  ) {
    return {
      error:
        `This assessment is for Grade ${assessment.grade}. Select learners in that grade.`,
    };
  }

  const assignments = learners.map((learner) => ({
    assessment_id: assessment.id,
    learner_id: learner.id,
    assigned_by: user.id,
    assigned_at: new Date().toISOString(),
    due_at: dueAt,
    required: true,
    status: "assigned" as const,
  }));

  const { error: insertError } = await supabase
    .from("learner_assignments")
    .upsert(assignments, {
      onConflict: "assessment_id,learner_id",
      ignoreDuplicates: true,
    });

  if (insertError) {
    console.error(
      "MASTERY assignment creation failed:",
      insertError
    );

    return {
      error: "The learner assignments could not be saved.",
    };
  }

  revalidatePath("/admin/assessments");
  revalidatePath("/admin/marking");
  revalidatePath("/learner");

  return {
    success:
      `"${assessment.title}" assigned to ${learners.length} learner${learners.length === 1 ? "" : "s"}.`,
  };
}
