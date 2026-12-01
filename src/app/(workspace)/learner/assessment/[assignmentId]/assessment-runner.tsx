"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { AlertCircle, ArrowLeft, ArrowRight, Check, ChevronDown, ChevronUp, Clock3, FileUp, Save, Send } from "lucide-react";
import { saveAssessmentAnswer, submitAssessment } from "./actions";

type Option = { id: string; option_text: string; position: number };
type Question = {
  id: string;
  position: number;
  kind: "single_choice" | "multiple_choice" | "ordering" | "short_answer" | "long_answer" | "file_upload";
  prompt: string;
  marks: number;
  config: Record<string, unknown>;
  media: { url: string; type: "pdf" | "image" }[];
  options: Option[];
};
type SavedFile = { id: string; original_filename: string; question_id: string | null };
type AnswerValue = string | string[] | { optionId: string };

function formatTime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h > 0 ? String(h).padStart(2, "0") : null, String(m).padStart(2, "0"), String(s).padStart(2, "0")].filter(Boolean).join(":");
}

export function AssessmentRunner({
  title,
  subject,
  kind,
  submissionId,
  deadlineAt,
  questions,
  savedAnswers,
  existingFiles,
}: {
  title: string;
  subject: string | null;
  kind: string;
  submissionId: string;
  deadlineAt: string | null;
  questions: Question[];
  savedAnswers: Record<string, AnswerValue>;
  existingFiles: SavedFile[];
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(savedAnswers);
  const [activeIndex, setActiveIndex] = useState(0);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [uploadingQuestion, setUploadingQuestion] = useState<string | null>(null);
  const [files, setFiles] = useState<SavedFile[]>(existingFiles);
  const [remaining, setRemaining] = useState<number | null>(() => deadlineAt ? Math.max(0, Math.floor((new Date(deadlineAt).getTime() - Date.now()) / 1000)) : null);
  const [isSaving, startSave] = useTransition();
  const [isSubmitting, startSubmit] = useTransition();
  const submittedRef = useRef(false);
  const dirtyAnswersRef = useRef<Record<string, AnswerValue>>({});
  const currentQuestion = questions[activeIndex];
  const answeredCount = useMemo(() => {
    const answered = new Set(Object.entries(answers).filter(([, value]) => Array.isArray(value) ? value.length > 0 : typeof value === "string" ? value.trim().length > 0 : Boolean(value.optionId)).map(([questionId]) => questionId));
    files.forEach((file) => { if (file.question_id) answered.add(file.question_id); });
    return answered.size;
  }, [answers, files]);
  const progress = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;

  const submitNow = useCallback((automatic = false) => {
    if (submittedRef.current || isSubmitting) return;
    submittedRef.current = true;
    dirtyAnswersRef.current = {};
    startSubmit(async () => {
      // Flush the latest local state before the final submit request.
      const saveOutcomes = await Promise.all(Object.entries(answers).map(([questionId, answer]) => saveAssessmentAnswer(submissionId, questionId, answer)));
      const unexpectedSaveFailure = saveOutcomes.find((outcome) => !outcome.ok && !outcome.error?.toLowerCase().includes("time has expired"));
      if (unexpectedSaveFailure) {
        submittedRef.current = false;
        setSaveError(unexpectedSaveFailure.error ?? "Your latest answers could not be saved. Check your connection and try again.");
        return;
      }
      const result = await submitAssessment(submissionId);
      if (result.ok) {
        router.push(kind === "baseline" ? "/learner" : "/learner?submitted=1");
        router.refresh();
      } else {
        submittedRef.current = false;
        setSaveError(result.error ?? (automatic ? "Time is up, but the submission could not be sent. Please try again." : "The submission could not be sent."));
      }
    });
  }, [answers, isSubmitting, kind, router, submissionId]);

  useEffect(() => {
    if (!deadlineAt) return;
    const timer = window.setInterval(() => {
      setRemaining((current) => {
        if (current === null) {
          return Math.max(0, Math.floor((new Date(deadlineAt).getTime() - Date.now()) / 1000));
        }
        if (current <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadlineAt]);

  useEffect(() => {
    if (remaining === 0) submitNow(true);
  }, [remaining, submitNow]);

  const updateAnswer = (questionId: string, value: AnswerValue) => {
    dirtyAnswersRef.current[questionId] = value;
    setAnswers((previous) => ({ ...previous, [questionId]: value }));
    setSaveError(null);
  };

  useEffect(() => {
    if (submittedRef.current || Object.keys(dirtyAnswersRef.current).length === 0) return;
    const timer = window.setTimeout(() => {
      if (submittedRef.current) return;
      const pendingAnswers = { ...dirtyAnswersRef.current };
      dirtyAnswersRef.current = {};
      startSave(async () => {
        const outcomes = await Promise.all(Object.entries(pendingAnswers).map(([questionId, answer]) => saveAssessmentAnswer(submissionId, questionId, answer)));
        const failed = outcomes.find((outcome) => !outcome.ok);
        if (failed) {
          dirtyAnswersRef.current = { ...pendingAnswers, ...dirtyAnswersRef.current };
          setSaveError(failed.error ?? "One or more answers could not be saved. Check your connection.");
        } else setSavedAt(new Date());
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [answers, submissionId]);

  const uploadFile = async (questionId: string, file: File) => {
    setUploadingQuestion(questionId);
    setSaveError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("questionId", questionId);
      const response = await fetch(`/api/submissions/${submissionId}/files`, { method: "POST", body: formData });
      const payload = await response.json() as { file?: SavedFile; error?: string };
      if (!response.ok || !payload.file) throw new Error(payload.error || "Upload failed.");
      setFiles((previous) => [...previous, payload.file!]);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "The file could not be uploaded.");
    } finally {
      setUploadingQuestion(null);
    }
  };

  if (!questions.length) {
    return <div className="surface-card waiting-card"><span className="waiting-icon"><AlertCircle size={25} /></span><h2>This assessment has no questions yet.</h2><p>Please contact the academy so the assessment can be corrected.</p></div>;
  }

  return (
    <div className="assessment-runner page-enter">
      <header className="assessment-topline"><div><p className="eyebrow">{subject || kind.replaceAll("_", " ").toUpperCase()}</p><h1>{title}</h1><p>Show your reasoning. Your written workings can be attached to the relevant question.</p></div><div className={`timer-card ${remaining !== null && remaining < 300 ? "timer-warning" : ""}`}><Clock3 size={18} /><span><small>TIME REMAINING</small><strong>{remaining === null ? "UNTIMED" : formatTime(remaining)}</strong></span></div></header>
      <div className="assessment-progress-row"><div className="assessment-progress-track"><span style={{ width: `${progress}%` }} /></div><small>{answeredCount} / {questions.length} answered or files attached</small></div>
      <div className="assessment-layout">
        <aside className="question-index surface-card"><p className="eyebrow">QUESTIONS</p><div className="question-index-grid">{questions.map((question, index) => <button type="button" key={question.id} className={`question-index-button ${activeIndex === index ? "active" : ""} ${answers[question.id] !== undefined || files.some((f) => f.question_id === question.id) ? "answered" : ""}`} onClick={() => setActiveIndex(index)}>{index + 1}</button>)}</div><div className="save-state">{isSaving ? <><span className="saving-dot" /> Saving your work…</> : savedAt ? <><Check size={13} /> Saved {savedAt.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" })}</> : "Answers save automatically"}</div></aside>
        <section className="surface-card question-card">
          <div className="question-card-head"><span>QUESTION {activeIndex + 1} OF {questions.length}</span><span>{currentQuestion.marks} {currentQuestion.marks === 1 ? "MARK" : "MARKS"}</span></div>
          <h2>{currentQuestion.prompt}</h2>
          {currentQuestion.media.map((asset) => asset.type === "pdf" ? (
            <div className="question-pdf-frame" key={asset.url}>
              <iframe src={asset.url} title="Assessment reference PDF" loading="lazy" />
              <a className="text-link" href={asset.url} target="_blank" rel="noreferrer">Open PDF in a new tab</a>
            </div>
          ) : <Image className="question-media" src={asset.url} alt="Assessment reference material" key={asset.url} width={1200} height={800} unoptimized />)}
          {currentQuestion.kind === "single_choice" ? (
            <div className="answer-options">{currentQuestion.options.map((option, index) => <label className="answer-option" key={option.id}><input type="radio" name={currentQuestion.id} checked={(answers[currentQuestion.id] as { optionId?: string } | undefined)?.optionId === option.id} onChange={() => updateAnswer(currentQuestion.id, { optionId: option.id })} /><span className="option-letter">{String.fromCharCode(65 + index)}</span><span>{option.option_text}</span></label>)}</div>
          ) : null}
          {currentQuestion.kind === "multiple_choice" ? (
            <div className="answer-options">{currentQuestion.options.map((option, index) => { const selected = (answers[currentQuestion.id] as string[] | undefined) ?? []; return <label className="answer-option" key={option.id}><input type="checkbox" checked={selected.includes(option.id)} onChange={(event) => updateAnswer(currentQuestion.id, event.target.checked ? [...selected, option.id] : selected.filter((id) => id !== option.id))} /><span className="option-letter">{String.fromCharCode(65 + index)}</span><span>{option.option_text}</span></label>; })}</div>
          ) : null}
          {currentQuestion.kind === "ordering" ? (
            <OrderingAnswer options={currentQuestion.options} value={(answers[currentQuestion.id] as string[] | undefined) ?? []} onChange={(value) => updateAnswer(currentQuestion.id, value)} />
          ) : null}
          {currentQuestion.kind === "short_answer" ? <input className="text-input assessment-short-answer" value={(answers[currentQuestion.id] as string | undefined) ?? ""} onChange={(event) => updateAnswer(currentQuestion.id, event.target.value)} placeholder="Enter your answer" /> : null}
          {currentQuestion.kind === "long_answer" ? <textarea className="text-input assessment-long-answer" value={(answers[currentQuestion.id] as string | undefined) ?? ""} onChange={(event) => updateAnswer(currentQuestion.id, event.target.value)} placeholder="Write your answer clearly. Include reasoning where required." /> : null}
          {currentQuestion.kind === "file_upload" ? <div className="file-upload-zone"><FileUp size={22} /><strong>Upload your written workings</strong><p>PDF, JPG or PNG · Maximum 20 MB per file</p><label className="button button-secondary button-small">{uploadingQuestion === currentQuestion.id ? "Uploading…" : "Choose file"}<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden disabled={uploadingQuestion === currentQuestion.id} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadFile(currentQuestion.id, file); event.currentTarget.value = ""; }} /></label>{files.filter((file) => file.question_id === currentQuestion.id).map((file) => <div className="uploaded-file" key={file.id}><Check size={14} />{file.original_filename}</div>)}</div> : null}
          {currentQuestion.kind !== "file_upload" ? (
            <div className="optional-working"><span><FileUp size={15} /> Need to show handwritten working?</span><label className="text-link file-link">Attach working<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadFile(currentQuestion.id, file); event.currentTarget.value = ""; }} /></label>{files.filter((file) => file.question_id === currentQuestion.id).map((file) => <small key={file.id}>{file.original_filename}</small>)}</div>
          ) : null}
          {saveError ? <div className="notice notice-error assessment-error" role="alert">{saveError}</div> : null}
          <div className="question-navigation"><button className="button button-secondary" type="button" disabled={activeIndex === 0} onClick={() => setActiveIndex((value) => value - 1)}><ArrowLeft size={15} /> Previous</button><div>{activeIndex < questions.length - 1 ? <button className="button button-primary" type="button" onClick={() => setActiveIndex((value) => value + 1)}>Next question <ArrowRight size={15} /></button> : <button className="button button-primary" type="button" disabled={isSubmitting || isSaving || uploadingQuestion !== null} onClick={() => { if (window.confirm("Submit this assessment? You will not be able to change your answers afterwards.")) submitNow(false); }}><Send size={15} /> {isSubmitting ? "Submitting…" : "Submit assessment"}</button>}</div></div>
        </section>
      </div>
      <div className="assessment-footer-note"><Save size={14} /> Keep this page open until your submission is confirmed. Your written uploads are attached to this assessment attempt.</div>
    </div>
  );
}

function OrderingAnswer({ options, value, onChange }: { options: Option[]; value: string[]; onChange: (value: string[]) => void }) {
  const ordered = [...value.filter((id) => options.some((option) => option.id === id)), ...options.map((option) => option.id).filter((id) => !value.includes(id))];
  const move = (index: number, direction: -1 | 1) => {
    const next = [...ordered];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };
  return <div className="ordering-list"><p className="muted">Arrange the options in the correct order using the arrows.</p>{ordered.map((id, index) => { const option = options.find((item) => item.id === id); if (!option) return null; return <div className="ordering-item" key={id}><span className="ordering-number">{index + 1}</span><span>{option.option_text}</span><div><button type="button" className="icon-button order-button" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Move up"><ChevronUp size={16} /></button><button type="button" className="icon-button order-button" disabled={index === ordered.length - 1} onClick={() => move(index, 1)} aria-label="Move down"><ChevronDown size={16} /></button></div></div>; })}</div>;
}
