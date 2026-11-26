import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileQuestion } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { AssessmentBuilder } from "./assessment-builder";

export const metadata: Metadata = { title: "Create assessment" };

export default async function NewAssessmentPage() {
  await requireRole(["admin", "educator"]);
  const supabase = await createClient();
  const { data: topicRows } = await supabase.from("topics").select("id, name, subjects(name)").order("name");
  const topics = (topicRows ?? []).map((topic) => ({ id: topic.id, name: topic.name, subjectName: (topic.subjects as unknown as { name: string } | null)?.name ?? "Subject" }));
  return (
    <div className="page-enter">
      <Link className="back-link" href="/admin/assessments"><ArrowLeft size={15} /> Back to assessment library</Link>
      <div className="page-heading"><p className="eyebrow">ASSESSMENT DESIGN</p><h1>Create an assessment.</h1><p className="muted">Build an assessment from structured questions, answer keys and explanations. Learner-facing content and marking keys are stored separately.</p></div>
      <div className="builder-intro"><span><FileQuestion size={20} /></span><p><strong>Designed for real academic work.</strong> Use objective questions for automatic marking and written-response or upload questions for educator review.</p></div>
      <AssessmentBuilder topics={topics} />
    </div>
  );
}
