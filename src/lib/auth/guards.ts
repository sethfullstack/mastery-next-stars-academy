import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AppRole = "admin" | "educator" | "learner";

export async function getCurrentProfile() {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return null;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, avatar_path")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !profile) return null;
  return { user, profile: profile as { id: string; full_name: string; role: AppRole; avatar_path: string | null } };
}

export async function requireUser() {
  const current = await getCurrentProfile();

  if (!current) {
    redirect("/login");
  }

  if (current.user.app_metadata?.must_change_password === true) {
    redirect("/auth/setup-password");
  }

  return current;
}
export async function requireRole(allowedRoles: AppRole[]) {
  const current = await requireUser();
  if (!allowedRoles.includes(current.profile.role)) redirect("/dashboard");
  return current;
}
