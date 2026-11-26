"use client";

import { useActionState } from "react";
import { CheckCircle2, Plus } from "lucide-react";
import { createTopic, type CurriculumState } from "./actions";

const initialState: CurriculumState = {};
type Subject = { id: string; name: string };

export function TopicForm({ subjects }: { subjects: Subject[] }) {
  const [state, action, pending] = useActionState(createTopic, initialState);
  return <form action={action} className="surface-card form-card topic-form">
    <div className="form-section-heading"><span className="step-number">01</span><div><h2>Add a curriculum topic</h2><p>Build the subject and topic structure used for question tagging and weak-area analysis.</p></div></div>
    <div className="form-grid">
      <div className="form-field"><label htmlFor="topicSubject">Subject</label><select className="text-input" id="topicSubject" name="subjectId" required defaultValue=""><option value="" disabled>Select a subject</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></div>
      <div className="form-field"><label htmlFor="topicName">Topic name</label><input className="text-input" id="topicName" name="name" required maxLength={120} placeholder="e.g. Newton's Laws" /></div>
      <div className="form-field form-field-full"><label htmlFor="curriculumReference">Curriculum / guideline reference (optional)</label><input className="text-input" id="curriculumReference" name="curriculumReference" maxLength={180} placeholder="e.g. CAPS Grade 11 · Mechanics" /></div>
    </div>
    {state.error ? <div className="notice notice-error" role="alert">{state.error}</div> : null}
    {state.success ? <div className="notice notice-success" role="status">{state.success}</div> : null}
    <div className="form-actions"><p>Topics can be linked to every assessment question.</p><button className="button button-primary" type="submit" disabled={pending}><Plus size={15} />{pending ? "Adding…" : "Add topic"}</button></div>
  </form>;
}
