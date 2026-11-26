"use client";

import { useActionState, useMemo, useState } from "react";
import { CheckCircle2, FileUp, Search } from "lucide-react";
import { uploadResource, type ResourceState } from "./actions";

type Learner = { id: string; learner_name: string; learner_code: string; grade: number };
const initialState: ResourceState = {};

export function ResourceForm({ learners }: { learners: Learner[] }) {
  const [state, action, pending] = useActionState(uploadResource, initialState);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [fileName, setFileName] = useState("");
  const filtered = useMemo(() => learners.filter((learner) => `${learner.learner_name} ${learner.learner_code} ${learner.grade}`.toLowerCase().includes(search.toLowerCase())), [learners, search]);
  return <form action={action} className="surface-card form-card resource-form">
    <div className="form-section-heading"><span className="step-number">01</span><div><h2>Upload learning material</h2><p>Store a worksheet, PDF, image or supporting resource in the private academy library.</p></div></div>
    <div className="form-grid">
      <div className="form-field form-field-full"><label htmlFor="resourceTitle">Resource title</label><input className="text-input" id="resourceTitle" name="title" required maxLength={180} placeholder="e.g. Grade 11 — Newton's Laws practice set" /></div>
      <div className="form-field"><label htmlFor="resourceSubject">Subject</label><select className="text-input" id="resourceSubject" name="subject" defaultValue="Mathematics"><option>Mathematics</option><option>Physical Sciences</option><option>Life Sciences</option><option>Accounting</option><option>Cross-subject</option></select></div>
      <div className="form-field"><label htmlFor="resourceGrade">Grade</label><select className="text-input" id="resourceGrade" name="grade" defaultValue=""><option value="">All grades</option><option value="10">Grade 10</option><option value="11">Grade 11</option><option value="12">Grade 12</option></select></div>
      <div className="form-field form-field-full"><label htmlFor="resourceDescription">Description / instructions</label><textarea className="text-input text-area" id="resourceDescription" name="description" maxLength={2000} placeholder="Explain what learners should do with this resource." /></div>
      <div className="form-field form-field-full"><label htmlFor="resourceFile">File</label><label className="resource-dropzone" htmlFor="resourceFile"><FileUp size={22} /><strong>{fileName || "Choose a PDF or image"}</strong><span>PDF, JPEG, PNG or WebP · Maximum 50 MB</span><input id="resourceFile" type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" required onChange={(event) => setFileName(event.target.files?.[0]?.name ?? "")} /></label></div>
    </div>
    <div className="form-divider" />
    <div className="learner-picker-heading"><div><label>Assign to learners <span>({selected.length} selected)</span></label><p>Leave this empty to keep the file in the academy library without assigning it yet.</p></div><div className="learner-search"><Search size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or ID" aria-label="Search learners" /></div></div>
    {selected.map((id) => <input type="hidden" name="learnerIds" value={id} key={id} />)}
    <div className="learner-picker-list resource-picker-list">{filtered.map((learner) => <label className="learner-picker-row" key={learner.id}><input type="checkbox" checked={selected.includes(learner.id)} onChange={(event) => setSelected((previous) => event.target.checked ? [...previous, learner.id] : previous.filter((id) => id !== learner.id))} /><span className="learner-picker-avatar">{learner.learner_name.slice(0, 1).toUpperCase()}</span><span className="learner-picker-name"><strong>{learner.learner_name}</strong><small>{learner.learner_code} · Grade {learner.grade}</small></span><span className="learner-picker-check"><CheckCircle2 size={16} /></span></label>)}{!filtered.length ? <p className="picker-empty">No learners match that search.</p> : null}</div>
    {state.error ? <div className="notice notice-error" role="alert">{state.error}</div> : null}
    {state.success ? <div className="notice notice-success" role="status">{state.success}</div> : null}
    <div className="form-actions"><p>Uploaded files remain private until assigned.</p><button className="button button-primary" type="submit" disabled={pending}>{pending ? "Uploading…" : "Upload resource"}</button></div>
  </form>;
}
