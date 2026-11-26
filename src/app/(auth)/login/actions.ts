
"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";

export type LoginState = {
  error?: string;
};

export async function signIn(
  _previous: LoginState,
  formData: FormData
): Promise<LoginState> {

  const identifier = String(
    formData.get("identifier") ?? ""
  ).trim();

  const password = String(
    formData.get("password") ?? ""
  );

  if (!identifier || !password) {
    return {
      error: "Enter your MASTERY ID or email and password.",
    };
  }

  if (identifier.length > 254 || password.length > 128) {
    return {
      error: "The details entered are not valid.",
    };
  }

  let email = identifier.toLowerCase();

  // Resolve learner ID to authentication email.
  if (!identifier.includes("@")) {
    try {
      const admin = createAdminClient();

      const { data, error } = await admin
        .from("learners")
        .select("learner_email")
        .eq("learner_code", identifier.toUpperCase())
        .eq("account_status", "active")
        .maybeSingle();

      if (error || !data?.learner_email) {
        return {
          error: "The ID or password is incorrect.",
        };
      }

      email = data.learner_email;

    } catch {
      return {
        error: "Sign-in is temporarily unavailable.",
      };
    }
  }

  const supabase = await createClient();

  const { data, error } =
    await supabase.auth.signInWithPassword({
      email,
      password,
    });

  if (error || !data.user) {
    return {
      error: "The ID or password is incorrect.",
    };
  }

  // Temporary credentials can only be used to reach
  // the forced password-change screen.
  if (data.user.app_metadata?.must_change_password === true) {
    redirect("/auth/setup-password");
  }

  redirect("/dashboard");
}
