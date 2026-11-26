"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export type PasswordState = { error?: string };

export async function setInitialPassword(_previous: PasswordState, formData: FormData): Promise<PasswordState> {
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");
  if (password.length < 12 || password.length > 128) return { error: "Use at least 12 characters for your password." };
  if (password !== confirmation) return { error: "The passwords do not match." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Your invitation session has expired. Open the invitation email again." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "We could not update your password. Please try again." };
  redirect("/dashboard");
}
