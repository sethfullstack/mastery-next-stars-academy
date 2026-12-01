
"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export type AssignState = {
  error?: string;
  success?: string;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseDueDate(value: string): Date | null {
  if (!value) return null;

  // datetime-local has no timezone. Academy time is Johannesburg.
  const normalized = value.length === 16
    ? `${value}:00`
    : value;

  const date = new Date(`${normalized}+02:00`);

  return Number.isFinite(date.getTime()) ? date : null;
}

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

  if (!UUID_REGEX.test(assessmentId)) {
    return { error: "Select a valid assessment." };
  }

  if (
    learnerIds.length === 0 ||
    learnerIds.length > 250 ||
    learnerIds.some((id) => !UUID_REGEX.test(id))
  ) {
    return { error: "Select at least one valid learner." };
  }

  let dueAt: string | null = null;

  if (dueAtText) {
    const parsedDate = parseDueDate(dueAtText);

    if (!parsedDate || parsedDate.getTime() <= Date.now()) {
      return {
        error: "The assignment deadline must be in the future.",
      };
    }

    dueAt = parsedDate.toISOString();
  }

  const supabase = await createClient();

  // 1. Verify the assessment.
  const { data: assessment, error: assessmentError } =
    await supabase
      .from("assessments")
      .select(`
        id,
        title,
        status,
        grade,
        kind,
        delivery_mode,
        paper_object_path
      `)
      .eq("id", assessmentId)
      .single();

  if (assessmentError || !assessment) {
    console.error("Assignment assessment lookup:", assessmentError);
    return { error: "Assessment not found or inaccessible." };
  }

  if (assessment.status !== "published") {
    return { error: "Only published assessments can be assigned." };
  }

  if (assessment.delivery_mode === "pdf" && !assessment.paper_object_path) {
    return { error: "This PDF assessment is missing its uploaded question paper." };
  }

  if (assessment.delivery_mode === "questions") {
    const { count, error: questionCountError } = await supabase
      .from("assessment_questions")
      .select("id", { count: "exact", head: true })
      .eq("assessment_id", assessment.id);

    if (questionCountError || !count) {
      return { error: "This online assessment needs at least one question before it can be assigned." };
    }
  } else if (assessment.delivery_mode !== "pdf") {
    return { error: "This assessment uses an unsupported delivery format." };
  }

  // 2. Retrieve active learner accounts.
  const { data: learners, error: learnerError } =
    await supabase
      .from("learners")
      .select("id, learner_name, learner_code, grade")
      .in("id", learnerIds)
      .eq("account_status", "active");

  if (learnerError || !learners) {
    console.error("Assignment learner lookup:", learnerError);
    return { error: "Could not retrieve the selected learners." };
  }

  if (learners.length !== learnerIds.length) {
    return {
      error: "Some selected learners are inactive or unavailable.",
    };
  }

  // 3. Validate assessment grade.
  if (
    assessment.grade !== null &&
    learners.some(
      (learner) => learner.grade !== assessment.grade
    )
  ) {
    return {
      error: `This assessment is intended for Grade ${assessment.grade}.`,
    };
  }

  // 4. Identify existing assignments.
  const { data: existing, error: existingError } =
    await supabase
      .from("learner_assignments")
      .select("learner_id")
      .eq("assessment_id", assessment.id)
      .in("learner_id", learnerIds);

  if (existingError) {
    console.error("Existing assignment lookup:", existingError);
    return {
      error: "Could not check existing learner assignments.",
    };
  }

  const existingIds = new Set(
    (existing ?? []).map((item) => item.learner_id)
  );

  const newLearners = learners.filter(
    (learner) => !existingIds.has(learner.id)
  );

  if (newLearners.length === 0) {
    return {
      error: "All selected learners already have this assessment.",
    };
  }

  // 5. Insert only new learner assignments.
  const rows = newLearners.map((learner) => ({
    assessment_id: assessment.id,
    learner_id: learner.id,
    assigned_by: user.id,
    due_at: dueAt,
    required: true,
    status: "assigned",
  }));

  const { error: insertError } = await supabase
    .from("learner_assignments")
    .upsert(rows, {
      onConflict: "assessment_id,learner_id",
      ignoreDuplicates: true,
    });

  if (insertError) {
    console.error("MASTERY assignment insertion failed:", {
      code: insertError.code,
      message: insertError.message,
      details: insertError.details,
      hint: insertError.hint,
    });

    return {
      error: `Assignment failed: ${insertError.message}`,
    };
  }

  revalidatePath("/admin/assessments");
  revalidatePath("/admin/marking");
  revalidatePath("/learner");
  revalidatePath("/learner/baseline");
  revalidatePath("/learner/baseline/paper");
  revalidatePath("/learner/assessments");

  const alreadyAssigned = learners.length - newLearners.length;

  return {
    success:
      `${assessment.title} assigned to ${newLearners.length} learner(s). ` +
      (alreadyAssigned
        ? `${alreadyAssigned} learner(s) already had the assignment.`
        : ""),
  };
}
