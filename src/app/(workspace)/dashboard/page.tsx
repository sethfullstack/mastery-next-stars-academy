import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/guards";

export default async function DashboardRouter() {
  const { profile } = await requireUser();
  redirect(profile.role === "learner" ? "/learner" : "/admin");
}
