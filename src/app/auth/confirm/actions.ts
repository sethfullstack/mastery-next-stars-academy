
"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export async function acceptInvite(
  formData: FormData
): Promise<void> {
  const tokenHash = String(
    formData.get("token_hash") ?? ""
  ).trim();

  if (!tokenHash || tokenHash.length > 2048) {
    redirect("/login?message=invite-link-invalid");
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: "invite",
  });

  if (error) {
    console.error("Invitation verification failed:", error.message);

    redirect("/login?message=invite-link-invalid");
  }

  redirect("/auth/accept-invite");
}
