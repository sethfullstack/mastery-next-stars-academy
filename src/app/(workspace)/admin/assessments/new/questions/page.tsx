import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ListChecks } from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { AssessmentBuilder } from "../assessment-builder";

export const metadata: Metadata = { title: "Build online assessment" };

type TopicRow = { id: string; name: string; subject_id: string };
type SubjectRow = { id: string; name: string };

export default async function NewQuestionAssessmentPage() {
  await requireRole(["admin", "educator"]);
  const supabase = await createClient();

  const [{ data: topicRows }, { data: subjectRows }] = await Promise.all([
    supabase.from("topics").select("id, name, subject_id").order("name", { ascending: true }).limit(1000),
    supabase.from("subjects").select("id, name").order("name", { ascending: true }),
  ]);

  const subjects = new Map(((subjectRows ?? []) as SubjectRow[]).map((subject) => [subject.id, subject.name]));
  const topics = ((topicRows ?? []) as TopicRow[]).map((topic) => ({
    id: topic.id,
    name: topic.name,
    subjectName: subjects.get(topic.subject_id) ?? "Other",
  }));

  return (
    <div className="page-enter">
      <Link className="back-link" href="/admin/assessments"><ArrowLeft size={15} /> Back to assessment library</Link>
      <div className="page-heading">
        <p className="eyebrow">ASSESSMENT DESIGN · ONLINE</p>
        <h1>Build an online assessment.</h1>
        <p className="muted">Create interactive questions with automatic marking for objective items, topic tagging and educator marking for written responses.</p>
      </div>
      <div className="builder-intro">
        <span><ListChecks size={20} /></span>
        <p><strong>Question-based assessment workflow.</strong> Learners answer directly in MASTERY. Responses save as they work, written working can be attached to individual questions, and staff can mark each response before releasing the result.</p>
      </div>
      <AssessmentBuilder topics={topics} />
    </div>
  );
}
