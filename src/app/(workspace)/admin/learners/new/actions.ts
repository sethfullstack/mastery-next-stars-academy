
"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { createLearnerSchema } from "@/lib/validations/learner";

export type CreateLearnerState = {
  error?: string;
  success?: string;
  learnerCode?: string;
  learnerEmail?: string;
  temporaryPassword?: string;
};

export async function createLearner(
  _previous: CreateLearnerState,
  formData: FormData
): Promise<CreateLearnerState> {

  // Only administrators may provision learner accounts.
  const current = await requireRole(["admin"]);

  const parsed = createLearnerSchema.safeParse({
    guardianName: formData.get("guardianName"),
    guardianEmail: formData.get("guardianEmail"),
    guardianPhone: formData.get("guardianPhone"),
    learnerName: formData.get("learnerName"),
    learnerEmail: formData.get("learnerEmail"),
    grade: formData.get("grade"),
    packageTier: formData.get("packageTier"),
  });

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        "Please check the information entered.",
    };
  }

  const input = parsed.data;
  const admin = createAdminClient();

  // Generate a cryptographically random temporary password.
  // This password is never stored in plaintext in the database.
  const temporaryPassword = randomBytes(24).toString("base64url");

  // Create the Auth account without sending an email.
  const { data, error } = await admin.auth.admin.createUser({
    email: input.learnerEmail.toLowerCase(),
    password: temporaryPassword,

    // The academy manages the initial account handover.
    email_confirm: true,

    user_metadata: {
      account_role: "learner",
      learner_name: input.learnerName,
      full_name: input.learnerName,
      parent_guardian_name: input.guardianName,
      parent_email: input.guardianEmail,
      parent_phone: input.guardianPhone,
      grade: input.grade,
      package_tier: input.packageTier,
    },

    // This flag is server-controlled, not user-editable.
    app_metadata: {
      must_change_password: true,
    },
  });

  if (error || !data.user) {
    const message = error?.message.toLowerCase() ?? "";

    if (
      message.includes("already") ||
      message.includes("registered") ||
      message.includes("duplicate")
    ) {
      return {
        error:
          "An account already exists for this learner email. Check your existing learner records.",
      };
    }

    return {
      error:
        "The learner account could not be created. Please check the information and Supabase configuration.",
    };
  }

  // The database trigger creates:
  // 1. The MASTERY profile.
  // 2. The learner record.
  // 3. The sequential academy ID.
  // 4. The initial learning profile.

  const { data: learner, error: learnerError } = await admin
    .from("learners")
    .select("learner_code")
    .eq("auth_user_id", data.user.id)
    .single();

  if (learnerError || !learner) {
    console.error("MASTERY LEARNER INITIALIZATION ERROR", {
    userId: data.user.id,
    code: learnerError?.code,
    message: learnerError?.message,
    details: learnerError?.details,
    hint: learnerError?.hint,
    });
    // Roll back the Auth account if the database trigger failed.
    await admin.auth.admin.deleteUser(data.user.id);

    return {
      error:
        "The learner record could not be initialized. The account creation was rolled back.",
    };
  }

  // Associate the record with the administrator who created it.
  const { error: updateError } = await admin
    .from("learners")
    .update({
      created_by: current.user.id,
    })
    .eq("auth_user_id", data.user.id);

  if (updateError) {
    await admin.auth.admin.deleteUser(data.user.id);

    return {
      error:
        "The learner record could not be completed. The account creation was rolled back.",
    };
  }

  revalidatePath("/admin");

  return {
    success:
      "Learner account successfully created. No email was sent.",
    learnerCode: learner.learner_code,
    learnerEmail: input.learnerEmail,
    temporaryPassword,
  };
}
