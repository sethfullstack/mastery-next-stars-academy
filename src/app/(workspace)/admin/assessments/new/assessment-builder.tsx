"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, CirclePlus, Minus, Plus, Save, Trash2 } from "lucide-react";
import { createQuestionAssessment, type QuestionAssessmentState } from "./actions";

type QuestionKind = "single_choice" | "multiple_choice" | "ordering" | "short_answer" | "long_answer" | "file_upload";
type AssessmentTopic = { id: string; name: string; subjectName: string };
type QuestionDraft = {
  id: string;
  topicId: string;
  kind: QuestionKind;
  prompt: string;
  marks: number;
  options: string[];
  correctIndexes: number[];
  expectedAnswer: string;
  explanation: string;
  rubric: string;
};

const initialQuestion = (): QuestionDraft => ({ id: crypto.randomUUID(), topicId: "", kind: "single_choice", prompt: "", marks: 1, options: ["", "", "", ""], correctIndexes: [0], expectedAnswer: "", explanation: "", rubric: "" });
const initialState: QuestionAssessmentState = {};

export function AssessmentBuilder({ topics }: { topics: AssessmentTopic[] }) {
  const [questions, setQuestions] = useState<QuestionDraft[]>([initialQuestion()]);
  const [state, action, pending] = useActionState(createQuestionAssessment, initialState);

  const updateQuestion = (id: string, patch: Partial<QuestionDraft>) => setQuestions((previous) => previous.map((item) => item.id === id ? { ...item, ...patch } : item));
  const addQuestion = () => setQuestions((previous) => previous.length < 100 ? [...previous, initialQuestion()] : previous);
  const removeQuestion = (id: string) => setQuestions((previous) => previous.length > 1 ? previous.filter((item) => item.id !== id) : previous);
  const totalMarks = questions.reduce((sum, item) => sum + (Number(item.marks) || 0), 0);

  return (
    <form action={action} className="builder-layout" onSubmit={(event) => {
      const invalid = questions.some((question) => {
        if (!question.prompt.trim()) return true;
        if (["single_choice", "multiple_choice", "ordering"].includes(question.kind)) {
          const validOptions = question.options.filter((option) => option.trim()).length;
          if (validOptions < 2) return true;
        }
        if (question.kind === "single_choice" && question.correctIndexes.length !== 1) return true;
        if (question.kind === "multiple_choice" && question.correctIndexes.length < 1) return true;
        return false;
      });
      if (invalid) { event.preventDefault(); window.alert("Every question needs a prompt. Add at least two options to choice questions and select the correct answer(s)."); return; }
      const payload = questions.map((item) => {
        const optionPairs = item.options
          .map((option, originalIndex) => ({ option: option.trim(), originalIndex }))
          .filter((pair) => pair.option.length > 0);
        const newIndexByOriginal = new Map(optionPairs.map((pair, index) => [pair.originalIndex, index]));
        return {
          topicId: item.topicId,
          kind: item.kind,
          prompt: item.prompt,
          marks: Number(item.marks),
          options: optionPairs.map((pair) => pair.option),
          correctIndexes: item.correctIndexes
            .filter((originalIndex) => newIndexByOriginal.has(originalIndex))
            .map((originalIndex) => newIndexByOriginal.get(originalIndex)!),
          expectedAnswer: item.expectedAnswer,
          explanation: item.explanation,
          rubric: item.rubric,
        };
      });
      const hidden = document.getElementById("questionsJson") as HTMLInputElement | null;
      if (hidden) hidden.value = JSON.stringify(payload);
    }}>
      <input type="hidden" name="questionsJson" id="questionsJson" value="[]" />
      <section className="surface-card builder-metadata">
        <div className="form-section-heading"><span className="step-number">01</span><div><h2>Assessment details</h2><p>Start with the assessment structure and how learners will experience it.</p></div></div>
        <div className="form-grid">
          <div className="form-field form-field-full"><label htmlFor="title">Assessment title</label><input className="text-input" id="title" name="title" placeholder="e.g. Grade 11 Mechanics Diagnostic" maxLength={180} required /></div>
          <div className="form-field"><label htmlFor="kind">Assessment type</label><select className="text-input" id="kind" name="kind" defaultValue="baseline"><option value="interests">Academic interests</option><option value="baseline">Baseline assessment</option><option value="quiz">Quiz</option><option value="test">Test / examination</option><option value="homework">Homework</option><option value="problem_set">Problem set</option><option value="project">Project</option></select></div>
          <div className="form-field"><label htmlFor="subject">Subject</label><select className="text-input" id="subject" name="subject" defaultValue="Mathematics"><option>Mathematics</option><option>Physical Sciences</option><option>Life Sciences</option><option>Accounting</option><option>Cross-subject</option></select></div>
          <div className="form-field"><label htmlFor="grade">Grade</label><select className="text-input" id="grade" name="grade" defaultValue="10"><option value="10">Grade 10</option><option value="11">Grade 11</option><option value="12">Grade 12</option></select></div>
          <div className="form-field"><label htmlFor="durationMinutes">Suggested time (minutes)</label><input className="text-input" id="durationMinutes" name="durationMinutes" type="number" min="0" max="600" defaultValue="0" /><small>Guidance only. Learners can take longer; this will not auto-submit or lock the assessment.</small></div>
          <div className="form-field form-field-full"><label htmlFor="description">Learner-facing description</label><textarea className="text-input text-area" id="description" name="description" maxLength={2000} placeholder="A brief explanation of what this assessment covers." /></div>
          <div className="form-field form-field-full"><label htmlFor="instructions">Instructions</label><textarea className="text-input text-area" id="instructions" name="instructions" maxLength={5000} placeholder="Include rules for calculators, written workings, uploads and submission." /></div>
          <div className="form-field form-field-full"><label htmlFor="memoVideoUrl">Memo / explanation video URL (optional)</label><input className="text-input" id="memoVideoUrl" name="memoVideoUrl" type="url" placeholder="https://…" maxLength={2048} /></div>
        </div>
      </section>

      <div className="builder-questions-heading"><div><p className="eyebrow">QUESTION EDITOR · 02</p><h2>Build the questions</h2><p className="muted">Correct answers and explanations are saved separately from the learner-facing question data.</p></div><div className="total-marks"><small>TOTAL MARKS</small><strong>{totalMarks}</strong></div></div>
      <div className="builder-question-list">
        {questions.map((question, index) => <QuestionEditor key={question.id} question={question} topics={topics} index={index} onChange={(patch) => updateQuestion(question.id, patch)} onRemove={() => removeQuestion(question.id)} canRemove={questions.length > 1} />)}
      </div>
      <button className="button button-secondary add-question-button" type="button" onClick={addQuestion} disabled={questions.length >= 100}><CirclePlus size={17} /> {questions.length >= 100 ? "Question limit reached" : "Add another question"}</button>

      <section className="builder-publish-row"><label className="publish-toggle"><input type="checkbox" name="publishNow" defaultChecked /><span><strong>Publish after creation</strong><small>Leave unchecked to save this assessment as a draft.</small></span></label><button className="button button-primary" type="submit" disabled={pending}><Save size={16} />{pending ? "Saving assessment…" : "Create assessment"}</button></section>
      {state.error ? <div className="notice notice-error" role="alert">{state.error}</div> : null}
      {state.success && state.assessmentId ? <div className="notice notice-success builder-success" role="status"><div className="notice-title"><CheckCircle2 size={18} /> Assessment created</div><p>{state.success}</p><Link className="button button-secondary button-small" href={`/admin/assessments?created=${state.assessmentId}`}>View assessment library <ArrowRight size={14} /></Link></div> : null}
    </form>
  );
}

function QuestionEditor({ question, topics, index, onChange, onRemove, canRemove }: {
  question: QuestionDraft;
  topics: AssessmentTopic[];
  index: number;
  onChange: (patch: Partial<QuestionDraft>) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const hasOptions = ["single_choice", "multiple_choice", "ordering"].includes(question.kind);
  const setOption = (optionIndex: number, value: string) => onChange({ options: question.options.map((option, current) => current === optionIndex ? value : option) });
  const addOption = () => { if (question.options.length < 12) onChange({ options: [...question.options, ""] }); };
  const removeOption = (optionIndex: number) => onChange({ options: question.options.filter((_, current) => current !== optionIndex), correctIndexes: question.correctIndexes.filter((value) => value !== optionIndex).map((value) => value > optionIndex ? value - 1 : value) });
  const toggleCorrect = (optionIndex: number, checked: boolean) => {
    if (question.kind === "single_choice") onChange({ correctIndexes: [optionIndex] });
    else onChange({ correctIndexes: checked ? [...question.correctIndexes, optionIndex] : question.correctIndexes.filter((value) => value !== optionIndex) });
  };

  return (
    <section className="surface-card question-editor">
      <header className="question-editor-header"><div className="question-editor-title"><span className="question-editor-number">{String(index + 1).padStart(2, "0")}</span><div><strong>Question {index + 1}</strong><small>{question.marks} {question.marks === 1 ? "mark" : "marks"}</small></div></div><div className="question-editor-controls"><select className="text-input question-kind-select" value={question.kind} onChange={(event) => { const nextKind = event.target.value as QuestionKind; const nextHasOptions = ["single_choice", "multiple_choice", "ordering"].includes(nextKind); onChange({ kind: nextKind, correctIndexes: nextKind === "single_choice" ? [0] : [], options: nextHasOptions ? (question.options.length >= 2 ? question.options : ["", "", "", ""]) : [] }); }}><option value="single_choice">Multiple choice · one answer</option><option value="multiple_choice">Multiple select · several answers</option><option value="ordering">Place in correct order</option><option value="short_answer">Short written answer</option><option value="long_answer">Extended written answer</option><option value="file_upload">Written working upload</option></select><button className="icon-button remove-question" type="button" onClick={onRemove} disabled={!canRemove} aria-label="Remove question"><Trash2 size={16} /></button></div></header>
      <div className="question-editor-body">
        <div className="form-grid question-form-grid"><div className="form-field form-field-full"><label htmlFor={`prompt-${question.id}`}>Question prompt</label><textarea id={`prompt-${question.id}`} className="text-input text-area prompt-area" value={question.prompt} onChange={(event) => onChange({ prompt: event.target.value })} placeholder="Write the question exactly as learners should see it." maxLength={5000} required /></div><div className="form-field"><label htmlFor={`topic-${question.id}`}>Topic / skill assessed</label><select id={`topic-${question.id}`} className="text-input" value={question.topicId} onChange={(event) => onChange({ topicId: event.target.value })}><option value="">No topic tag</option>{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.subjectName} · {topic.name}</option>)}</select><small>Tagging topics powers learner weak-area analysis.</small></div><div className="form-field marks-field"><label htmlFor={`marks-${question.id}`}>Marks</label><input id={`marks-${question.id}`} className="text-input" type="number" min="0.5" max="1000" step="0.5" value={question.marks} onChange={(event) => onChange({ marks: Number(event.target.value) })} /></div></div>
        {hasOptions ? <div className="option-builder"><div className="option-builder-heading"><strong>{question.kind === "ordering" ? "Options · enter the correct order" : "Answer options"}</strong><small>{question.kind === "multiple_choice" ? "Tick every correct answer." : question.kind === "ordering" ? "The learner view will shuffle these options." : "Select the one correct answer."}</small></div>{question.options.map((option, optionIndex) => <div className="option-builder-row" key={`${question.id}-${optionIndex}`}><span className="option-builder-letter">{String.fromCharCode(65 + optionIndex)}</span><input className="text-input" value={option} onChange={(event) => setOption(optionIndex, event.target.value)} placeholder={`Option ${optionIndex + 1}`} maxLength={500} /><label className="correct-option" title="Mark as correct"><input type={question.kind === "single_choice" ? "radio" : "checkbox"} name={`correct-${question.id}`} checked={question.kind === "ordering" ? false : question.correctIndexes.includes(optionIndex)} disabled={question.kind === "ordering"} onChange={(event) => toggleCorrect(optionIndex, event.target.checked)} /><span>{question.kind === "ordering" ? "Order" : "Correct"}</span></label><button type="button" className="icon-button" aria-label="Remove option" onClick={() => removeOption(optionIndex)} disabled={question.options.length <= 2}><Minus size={15} /></button></div>)}<button type="button" className="text-link option-add" onClick={addOption} disabled={question.options.length >= 12}><Plus size={14} /> {question.options.length >= 12 ? "Option limit reached" : "Add option"}</button></div> : <div className="form-grid"><div className="form-field form-field-full"><label htmlFor={`expected-${question.id}`}>Expected answer / marking guidance</label><textarea id={`expected-${question.id}`} className="text-input text-area" value={question.expectedAnswer} onChange={(event) => onChange({ expectedAnswer: event.target.value })} placeholder="Optional reference answer. Long answers should be graded by an educator." maxLength={5000} /></div><div className="form-field form-field-full"><label htmlFor={`rubric-${question.id}`}>Rubric / marking criteria</label><textarea id={`rubric-${question.id}`} className="text-input text-area rubric-area" value={question.rubric} onChange={(event) => onChange({ rubric: event.target.value })} placeholder="What earns each mark? Include acceptable methods and common errors." maxLength={5000} /></div></div>}
        <div className="form-field form-field-full explanation-field"><label htmlFor={`explanation-${question.id}`}>Explanation / memo notes</label><textarea id={`explanation-${question.id}`} className="text-input text-area rubric-area" value={question.explanation} onChange={(event) => onChange({ explanation: event.target.value })} placeholder="The explanation shown to learners when memo access is released." maxLength={5000} /></div>
      </div>
    </section>
  );
}
