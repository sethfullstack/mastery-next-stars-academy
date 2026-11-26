"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, FileImage } from "lucide-react";
import { attachAssessmentAsset, type AssetState } from "./actions";

type Question = { id: string; position: number; prompt: string; media_paths: string[] };
const initialState: AssetState = {};

export function AssetUploader({ assessmentId, questions }: { assessmentId: string; questions: Question[] }) {
  const [state, action, pending] = useActionState(attachAssessmentAsset, initialState);
  const [fileName, setFileName] = useState("");
  return <form action={action} className="surface-card form-card asset-upload-card">
    <input type="hidden" name="assessmentId" value={assessmentId} />
    <div className="form-section-heading"><span className="step-number">01</span><div><h2>Attach a prompt image or PDF</h2><p>Files are stored in private assessment storage and are visible only to assigned learners and academy staff.</p></div></div>
    <div className="form-grid">
      <div className="form-field form-field-full"><label htmlFor="questionId">Question</label><select className="text-input" name="questionId" id="questionId" required defaultValue=""><option value="" disabled>Select a question</option>{questions.map((question) => <option key={question.id} value={question.id}>Question {question.position + 1} · {question.prompt.slice(0, 90)}</option>)}</select></div>
      <div className="form-field form-field-full"><label htmlFor="assetFile">File</label><label className="resource-dropzone" htmlFor="assetFile"><FileImage size={22} /><strong>{fileName || "Choose an image or PDF"}</strong><span>PDF, JPEG, PNG or WebP · Maximum 20 MB</span><input id="assetFile" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required onChange={(event) => setFileName(event.target.files?.[0]?.name ?? "")} /></label></div>
    </div>
    {state.error ? <div className="notice notice-error" role="alert">{state.error}</div> : null}
    {state.success ? <div className="notice notice-success" role="status"><div className="notice-title"><CheckCircle2 size={17} /> Asset attached</div><p>{state.success}</p></div> : null}
    <div className="form-actions"><p>Multiple assets can be attached to the same question.</p><button type="submit" className="button button-primary" disabled={pending}>{pending ? "Uploading…" : "Attach asset"}</button></div>
  </form>;
}
