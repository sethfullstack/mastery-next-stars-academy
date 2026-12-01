import Link from "next/link";
import { BookOpenCheck, ClipboardCheck, ClipboardList, FileText, GraduationCap, LayoutDashboard, ListTree, LogOut, Shield, Users } from "lucide-react";
import type { AppRole } from "@/lib/auth/guards";
import { signOut } from "@/components/shell/workspace-actions";

const navigation = {
  admin: [
    { href: "/admin", label: "Overview", icon: LayoutDashboard },
    { href: "/admin/learners", label: "Learners", icon: Users },
    { href: "/admin/learners/new", label: "Create learner", icon: GraduationCap },
    { href: "/admin/assessments", label: "Assessments", icon: ClipboardList },
    { href: "/admin/marking", label: "Marking", icon: ClipboardCheck },
    { href: "/admin/resources", label: "Resources", icon: FileText },
    { href: "/admin/curriculum", label: "Curriculum", icon: ListTree },
  ],
  educator: [
    { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/admin/assessments", label: "Assessments", icon: ClipboardList },
    { href: "/admin/marking", label: "Marking", icon: ClipboardCheck },
    { href: "/admin/resources", label: "Resources", icon: FileText },
    { href: "/admin/curriculum", label: "Curriculum", icon: ListTree },
  ],
  learner: [
    { href: "/learner", label: "My learning", icon: LayoutDashboard },
    { href: "/learner/baseline", label: "Baseline assessment", icon: ClipboardList },
  ],
} satisfies Record<AppRole, { href: string; label: string; icon: typeof LayoutDashboard }[]>;

export function WorkspaceShell({
  children,
  role,
  fullName,
}: {
  children: React.ReactNode;
  role: AppRole;
  fullName: string;
}) {
  const items = navigation[role];
  const badge = role === "admin" ? "ACADEMY ADMIN" : role === "educator" ? "EDUCATOR" : "LEARNER PORTAL";

  return (
    <div className="workspace">
      <aside className="sidebar">
        <Link href="/dashboard" className="brand-lockup sidebar-brand">
          <span className="brand-mark"><GraduationCap size={23} /></span>
          <span><strong>MASTERY</strong><small>NEXT STARS ACADEMY</small></span>
        </Link>
        <div className="sidebar-divider" />
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {items.map(({ href, label, icon: Icon }) => (
            <Link href={href} className="side-nav-link" key={href}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-account">
          <div className="avatar">{fullName.slice(0, 1).toUpperCase()}</div>
          <div className="account-copy"><strong>{fullName}</strong><small>{badge}</small></div>
          <form action={signOut}><button className="icon-button" type="submit" aria-label="Sign out" title="Sign out"><LogOut size={17} /></button></form>
        </div>
        <div className="sidebar-foot"><Shield size={14} /> ACADEMIC RECORDS PROTECTED</div>
      </aside>
      <main className="workspace-main">
        <header className="topbar">
          <div className="topbar-context"><span className="topbar-dot" /> NEXT STARS ACADEMY <span className="topbar-slash">/</span> MASTERY</div>
          <div className="topbar-right"><BookOpenCheck size={16} /><span>LEARN. APPLY. MASTER.</span></div>
        </header>
        <div className="workspace-content">{children}</div>
      </main>
    </div>
  );
}
