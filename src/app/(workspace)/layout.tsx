import { requireUser } from "@/lib/auth/guards";
import { WorkspaceShell } from "@/components/shell/workspace-shell";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireUser();
  return <WorkspaceShell role={profile.role} fullName={profile.full_name || "MASTERY User"}>{children}</WorkspaceShell>;
}
