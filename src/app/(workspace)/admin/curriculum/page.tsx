import type { Metadata } from "next";
import { BookOpenCheck, ListTree } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { TopicForm } from "./topic-form";

export const metadata: Metadata = { title: "Curriculum" };

export default async function CurriculumPage() {
  await requireRole(["admin", "educator"]);
  const supabase = await createClient();
  const [{ data: subjects }, { data: topics }] = await Promise.all([
    supabase.from("subjects").select("id, name").order("name"),
    supabase.from("topics").select("id, name, curriculum_reference, subject_id").order("name"),
  ]);
  const grouped = (subjects ?? []).map((subject) => ({ ...subject, topics: (topics ?? []).filter((topic) => topic.subject_id === subject.id) }));
  return <div className="page-enter">
    <div className="page-heading"><p className="eyebrow">CAPS STRUCTURE · ACADEMIC ANALYSIS</p><h1>Curriculum map</h1><p className="muted">Create the topic structure used to tag assessment questions and identify learners&apos; specific knowledge gaps.</p></div>
    <TopicForm subjects={(subjects ?? []) as NonNullable<typeof subjects>} />
    <section className="surface-card panel-card curriculum-library"><div className="panel-heading"><div><p className="eyebrow">SUBJECT TAXONOMY</p><h2>Subjects and topics</h2></div><span className="panel-icon"><ListTree size={18} /></span></div>
      <div className="curriculum-subject-grid">{grouped.map((subject) => <article className="curriculum-subject" key={subject.id}><div><span className="curriculum-subject-icon"><BookOpenCheck size={16} /></span><h3>{subject.name}</h3><small>{subject.topics.length} topic(s)</small></div>{subject.topics.length ? <ul>{subject.topics.map((topic) => <li key={topic.id}><span>{topic.name}</span>{topic.curriculum_reference ? <small>{topic.curriculum_reference}</small> : null}</li>)}</ul> : <p className="muted">No topics have been added yet.</p>}</article>)}</div>
    </section>
  </div>;
}
