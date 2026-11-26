
"use server";

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export type FirstPasswordState = {
  error?: string;
};

export async function setFirstPassword(
  _previous: FirstPasswordState,
  formData: FormData
): Promise<FirstPasswordState> {

  const password = String(
    formData.get("password") ?? ""
  );

  const confirmation = String(
    formData.get("confirmation") ?? ""
  );

  if (password.length < 12 || password.length > 128) {
    return {
      error: "Your password must contain between 12 and 128 characters.",
    };
  }

  if (password !== confirmation) {
    return {
      error: "Your passwords do not match.",
    };
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/login");
  }

  if (user.app_metadata?.must_change_password !== true) {
    redirect("/dashboard");
  }

  // First, update the learner's actual password.
  const { error: passwordError } =
    await supabase.auth.updateUser({
      password,
    });

  if (passwordError) {
    return {
      error: "We could not save your password. Please try again.",
    };
  }

  // Next, clear the server-controlled first-login flag.
  const admin = createAdminClient();

  const { error: metadataError } =
    await admin.auth.admin.updateUserById(user.id, {
      app_metadata: {
        ...user.app_metadata,
        must_change_password: false,
      },
    });

  if (metadataError) {
    return {
      error:
        "Your password was saved, but account activation could not be completed. Please submit again.",
    };
  }

  // Refresh the session so the updated application metadata
  // is reflected in the learner's authenticated session.
  const { error: refreshError } =
    await supabase.auth.refreshSession();

  if (refreshError) {
    await supabase.auth.signOut();

    redirect("/login?message=password-updated-sign-in-again");
  }

  redirect("/dashboard");
}
