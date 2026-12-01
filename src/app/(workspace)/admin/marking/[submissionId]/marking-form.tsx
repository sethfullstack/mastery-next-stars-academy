"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, FileText, Save } from "lucide-react";
import { gradeSubmission, type MarkingState } from "../actions";

type MarkingQuestion = { id: string; position: number; prompt: string; marks: number; awardedMarks: number | null; feedback: string | null; answerText: string; files: { id: string; original_filename: string; url: string | null; mime_type: string }[] };
const initialState: MarkingState = {};

export function MarkingForm({ submissionId, questions, existingResult }: {
  submissionId: string;
  questions: MarkingQuestion[];
  existingResult: { raw_score: number; max_score: number; curved_score: number | null; curve_notes: string | null; feedback: string | null; released_at: string | null } | null;
}) {
  const [marks, setMarks] = useState<Record<string, string>>(() => Object.fromEntries(questions.map((question) => [question.id, question.awardedMarks === null ? "" : String(question.awardedMarks)])));
  const [questionFeedback, setQuestionFeedback] = useState<Record<string, string>>(() => Object.fromEntries(questions.map((question) => [question.id, question.feedback ?? ""])));
  const [state, action, pending] = useActionState(gradeSubmission, initialState);
  const rawScore = questions.reduce((sum, question) => sum + (Number(marks[question.id]) || 0), 0);
  const maxScore = questions.reduce((sum, question) => sum + question.marks, 0);

  return <form action={action} className="surface-card marking-form" onSubmit={(event) => {
    const invalid = questions.some((question) => marks[question.id] === "" || !Number.isFinite(Number(marks[question.id])) || Number(marks[question.id]) < 0 || Number(marks[question.id]) > question.marks);
    if (invalid) { event.preventDefault(); window.alert("Check that each question mark is between zero and the maximum mark for that question."); return; }
    const input = document.getElementById("questionMarksJson") as HTMLInputElement | null;
    if (input) input.value = JSON.stringify(questions.map((question) => ({ questionId: question.id, awardedMarks: Number(marks[question.id]), feedback: questionFeedback[question.id] ?? "" })));
  }}>
    <input type="hidden" name="submissionId" value={submissionId} />
    <input type="hidden" name="questionMarksJson" id="questionMarksJson" value="[]" />
    <div className="marking-total"><div><small>RAW SCORE</small><strong>{rawScore.toFixed(1)} <span>/ {maxScore.toFixed(1)}</span></strong></div><p>The raw mark is preserved. Any moderation is recorded separately.</p></div>
    <div className="question-marking-list"><div className="marking-section-title"><strong>Question marks</strong><small>Enter a score and optional comment for every question.</small></div>{questions.map((question, index) => <article className="question-mark-entry" key={question.id}><div className="question-mark-entry-heading"><span>Q{index + 1}</span><strong>{question.marks} max</strong></div><p>{question.prompt}</p><div className="question-learner-response"><small>LEARNER RESPONSE</small><pre>{question.answerText || "No response recorded."}</pre>{question.files.length ? <div className="question-response-files">{question.files.map((file) => <div className="pdf-answer-file" key={file.id}><span className="pdf-uploaded-file-icon"><FileText size={15} /></span><span className="pdf-uploaded-file-name"><strong>{file.original_filename}</strong><small>{file.mime_type}</small></span>{file.url ? <a className="text-link" href={file.url} target="_blank" rel="noreferrer">Open file</a> : <span className="muted">Unavailable</span>}</div>)}</div> : null}</div><div className="form-grid"><div className="form-field"><label htmlFor={`mark-${question.id}`}>Awarded marks</label><input className="text-input" id={`mark-${question.id}`} type="number" min="0" max={question.marks} step="0.5" value={marks[question.id]} onChange={(event) => setMarks((previous) => ({ ...previous, [question.id]: event.target.value }))} /></div><div className="form-field"><label htmlFor={`question-feedback-${question.id}`}>Question feedback</label><textarea className="text-input text-area question-feedback-input" id={`question-feedback-${question.id}`} value={questionFeedback[question.id]} onChange={(event) => setQuestionFeedback((previous) => ({ ...previous, [question.id]: event.target.value }))} maxLength={1000} placeholder="Optional feedback on this response" /></div></div></article>)}</div>
    <div className="form-grid marking-summary-fields">
      <div className="form-field"><label htmlFor="curvedScore">Adjusted / moderated mark (optional)</label><input className="text-input" id="curvedScore" name="curvedScore" type="number" min="0" max={maxScore} step="0.5" defaultValue={existingResult?.curved_score ?? ""} placeholder="Leave blank to use raw mark" /></div>
      <div className="form-field"><label htmlFor="curveNotes">Moderation notes</label><input className="text-input" id="curveNotes" name="curveNotes" maxLength={2000} defaultValue={existingResult?.curve_notes ?? ""} placeholder="Reason for adjustment, if applicable" /></div>
      <div className="form-field form-field-full"><label htmlFor="feedback">Overall learner feedback</label><textarea className="text-input text-area" id="feedback" name="feedback" maxLength={5000} defaultValue={existingResult?.feedback ?? ""} placeholder="Explain strengths, next steps and the main areas to improve." /></div>
    </div>
    <label className="publish-toggle marking-release-toggle"><input type="checkbox" name="release" defaultChecked={Boolean(existingResult?.released_at)} /><span><strong>Release result and feedback to learner</strong><small>Until released, marks and marker comments remain staff-only.</small></span></label>
    <div className="form-actions"><p><CheckCircle2 size={15} /> {questions.length} question marks will be saved together.</p><button className="button button-primary" type="submit" disabled={pending}><Save size={16} />{pending ? "Saving marks…" : "Save marking"}</button></div>
    {state.error ? <div className="notice notice-error" role="alert">{state.error}</div> : null}
    {state.success ? <div className="notice notice-success" role="status"><div className="notice-title"><CheckCircle2 size={17} /> Marking saved</div><p>{state.success}</p></div> : null}
  </form>;
}
