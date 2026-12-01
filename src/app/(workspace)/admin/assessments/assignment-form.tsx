"use client";

import { useActionState, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { CheckCircle2, ClipboardPlus, Search } from "lucide-react";
import { assignAssessment, type AssignState } from "./assignment-actions";

export type AssessmentOption = { id: string; title: string; kind: string; subject: string | null; grade: number | null };
export type LearnerOption = { id: string; learner_name: string; learner_code: string; grade: number };
const initialState: AssignState = {};

export function AssignmentForm({ assessments, learners, initialAssessmentId }: { assessments: AssessmentOption[]; learners: LearnerOption[]; initialAssessmentId?: string }) {
  const [state, action] = useActionState(assignAssessment, initialState);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const filtered = useMemo(() => learners.filter((learner) => `${learner.learner_name} ${learner.learner_code} ${learner.grade}`.toLowerCase().includes(search.toLowerCase())), [learners, search]);
  const toggle = (id: string, checked: boolean) => setSelected((previous) => checked ? [...previous, id] : previous.filter((value) => value !== id));
  const [minimumDueAt] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16));

  return (
    <form action={action} id="assignment-form" className="surface-card assignment-form">
      <div className="form-section-heading"><span className="step-number">02</span><div><h2>Assign to learners</h2><p>Choose a published assessment and the learner accounts that should receive it.</p></div></div>
      <div className="form-grid">
        <div className="form-field form-field-full"><label htmlFor="assessmentId">Published assessment</label><select className="text-input" name="assessmentId" id="assessmentId" defaultValue={initialAssessmentId ?? ""} required><option value="" disabled>Select an assessment</option>{assessments.map((assessment) => <option value={assessment.id} key={assessment.id}>{assessment.title} · {assessment.kind.replaceAll("_", " ")}{assessment.subject ? ` · ${assessment.subject}` : ""}</option>)}</select></div>
        <div className="form-field"><label htmlFor="dueAt">Due date (optional)</label><input className="text-input" id="dueAt" name="dueAt" type="datetime-local" min={minimumDueAt} /></div>
      </div>
      <div className="learner-picker-heading"><div><label>Learners <span>({selected.length} selected)</span></label><p>Select the learners who should receive this assessment.</p></div><div className="learner-search"><Search size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or ID" aria-label="Search learners" /></div></div>
      {selected.map((id) => <input type="hidden" name="learnerIds" value={id} key={id} />)}
      {learners.length ? <div className="learner-picker-list">{filtered.map((learner) => <label className="learner-picker-row" key={learner.id}><input type="checkbox" value={learner.id} checked={selected.includes(learner.id)} onChange={(event) => toggle(learner.id, event.target.checked)} /><span className="learner-picker-avatar">{learner.learner_name.slice(0, 1).toUpperCase()}</span><span className="learner-picker-name"><strong>{learner.learner_name}</strong><small>{learner.learner_code} · Grade {learner.grade}</small></span><span className="learner-picker-check"><CheckCircle2 size={16} /></span></label>)}{!filtered.length ? <p className="picker-empty">No learners match that search.</p> : null}</div> : <p className="picker-empty">Create learner accounts before assigning assessments.</p>}
      {state.error ? <div className="notice notice-error" role="alert">{state.error}</div> : null}
      {state.success ? <div className="notice notice-success" role="status"><div className="notice-title"><CheckCircle2 size={17} /> Assignment saved</div><p>{state.success}</p></div> : null}
      <div className="form-actions"><p>Required by default · Learners see the assignment in their portal.</p><AssignButton /></div>
    </form>
  );
}

function AssignButton() {
  const { pending } = useFormStatus();
  return <button className="button button-primary" type="submit" disabled={pending}><ClipboardPlus size={16} />{pending ? "Assigning…" : "Assign assessment"}</button>;
}
