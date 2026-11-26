import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/guards";
import { ArrowLeft, Users } from "lucide-react";
import Link from "next/link";
import { CreateLearnerForm } from "./create-learner-form";

export const metadata: Metadata = { title: "Create learner" };

export default async function NewLearnerPage() {
  await requireRole(["admin"]);
  return (
    <div className="page-enter">
      <Link className="back-link" href="/admin"><ArrowLeft size={15} /> Back to overview</Link>
      <div className="page-heading"><div><p className="eyebrow">LEARNER MANAGEMENT</p><h1>Create a learner account</h1><p className="muted">
  Create learner accounts, assign academic programmes and issue secure first-login credentials.
</p></div><div className="heading-icon"><Users size={23} /></div></div>
      <CreateLearnerForm />
    </div>
  );
}
