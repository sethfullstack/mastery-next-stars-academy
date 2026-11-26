import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText, Image as ImageIcon } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { MarkingForm } from "./marking-form";
import { MemoVideo } from "@/components/media/memo-video";

export const metadata: Metadata = { title: "Review submission" };

function answerText(answer: unknown, options: { id: string; option_text: string }[] = []): string {
  if (answer === null || answer === undefined || answer === "") return "No written response";
  const optionName = (id: string) => options.find((option) => option.id === id)?.option_text ?? id;
  if (typeof answer === "string") return answer;
  if (Array.isArray(answer)) return answer.map((value) => optionName(String(value))).join(" → ");
  if (typeof answer === "object") {
    const value = answer as Record<string, unknown>;
    if (typeof value.text === "string") return value.text;
    if (typeof value.optionId === "string") return optionName(value.optionId);
    if (Array.isArray(value.order)) return value.order.map((id) => optionName(String(id))).join(" → ");
    if (Array.isArray(value.selected)) return value.selected.map((id) => optionName(String(id))).join(", ");
    return JSON.stringify(value, null, 2);
  }
  return String(answer);
}

export default async function MarkingDetailPage({ params }: { params: Promise<{ submissionId: string }> }) {
  await requireRole(["admin", "educator"]);
  const { submissionId } = await params;
  const supabase = await createClient();
  const { data: submission } = await supabase.from("assessment_submissions").select("id, learner_id, learner_assignment_id, submitted_at, status").eq("id", submissionId).maybeSingle();
  if (!submission || !["submitted", "graded", "returned"].includes(submission.status)) notFound();

  const [{ data: learner }, { data: assignment }, { data: responses }, { data: files }, { data: existingResult }] = await Promise.all([
    supabase.from("learners").select("id, learner_name, learner_code, grade").eq("id", submission.learner_id).single(),
    supabase.from("learner_assignments").select("id, assessment_id").eq("id", submission.learner_assignment_id).single(),
    supabase.from("assessment_responses").select("question_id, answer, awarded_marks, marker_feedback").eq("submission_id", submission.id),
    supabase.from("submission_files").select("id, question_id, bucket_id, object_path, original_filename, mime_type, size_bytes").eq("submission_id", submission.id).order("uploaded_at", { ascending: true }),
    supabase.from("assessment_results").select("raw_score, max_score, curved_score, curve_notes, feedback, released_at").eq("submission_id", submission.id).maybeSingle(),
  ]);
  if (!learner || !assignment) notFound();
  const [{ data: assessment }, { data: questions }] = await Promise.all([
    supabase.from("assessments").select("id, title, subject, kind, instructions, total_marks, memo_video_url").eq("id", assignment.assessment_id).single(),
    supabase.from("assessment_questions").select("id, position, kind, prompt, marks, config, media_paths").eq("assessment_id", assignment.assessment_id).order("position", { ascending: true }),
  ]);
  if (!assessment || !questions?.length) notFound();
  const questionIds = questions.map((question) => question.id);
  const [{ data: options }, { data: answerKeys }] = await Promise.all([
    supabase.from("assessment_question_options").select("id, question_id, option_text, position").in("question_id", questionIds).order("position", { ascending: true }),
    supabase.from("assessment_question_answer_keys").select("question_id, correct_option_ids, correct_order, expected_answer, rubric, explanation").in("question_id", questionIds),
  ]);
  const responseByQuestion = new Map((responses ?? []).map((response) => [response.question_id, response]));
  const filesWithLinks = await Promise.all((files ?? []).map(async (file) => {
    const { data } = await supabase.storage.from(file.bucket_id).createSignedUrl(file.object_path, 600);
    return { ...file, url: data?.signedUrl ?? null };
  }));
  const questionsWithMedia = await Promise.all(questions.map(async (question) => {
    const media = await Promise.all((question.media_paths ?? []).map(async (path: string) => {
      const { data } = await supabase.storage.from("assessment-assets").createSignedUrl(path, 600);
      return data?.signedUrl ?? null;
    }));
    return { ...question, signedMedia: media.filter((url): url is string => Boolean(url)) };
  }));
  const answerKeysByQuestion = new Map((answerKeys ?? []).map((key) => [key.question_id, key]));
  const optionsByQuestion = new Map<string, typeof options>();
  for (const option of options ?? []) optionsByQuestion.set(option.question_id, [...(optionsByQuestion.get(option.question_id) ?? []), option]);
  const markingQuestions = questions.map((question) => ({
    id: question.id,
    position: question.position,
    prompt: question.prompt,
    marks: Number(question.marks),
    awardedMarks: responseByQuestion.get(question.id)?.awarded_marks === null || responseByQuestion.get(question.id)?.awarded_marks === undefined ? null : Number(responseByQuestion.get(question.id)?.awarded_marks),
    feedback: responseByQuestion.get(question.id)?.marker_feedback ?? null,
  }));

  return (
    <div className="page-enter">
      <Link className="back-link" href="/admin/marking"><ArrowLeft size={15} /> Back to marking queue</Link>
      <div className="page-heading"><p className="eyebrow">STAFF REVIEW · {learner.learner_code}</p><h1>{learner.learner_name}</h1><p className="muted">{assessment.title} · Grade {learner.grade} · {assessment.subject ?? assessment.kind}</p></div>
      <div className="marking-review-layout">
        <section className="marking-question-stack">
          <div className="surface-card marking-assessment-info"><div><p className="eyebrow">SUBMITTED WORK</p><h2>{assessment.title}</h2><p>{assessment.instructions || "Review the learner's responses and any uploaded workings."}</p></div><div className="marking-submitted-at">Submitted<br /><strong>{submission.submitted_at ? new Date(submission.submitted_at).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—"}</strong></div></div>
          {filesWithLinks.filter((file) => file.question_id === null).length ? <div className="surface-card marking-question-card marking-general-files"><div className="learner-answer-block"><small>GENERAL UPLOADED WORKING</small>{filesWithLinks.filter((file) => file.question_id === null).map((file) => <div className="marking-file-row" key={file.id}><FileText size={15} /><span>{file.original_filename}</span>{file.url ? <a href={file.url} target="_blank" rel="noreferrer">Open file</a> : null}</div>)}</div></div> : null}
          {questionsWithMedia.map((question, index) => {
            const response = responseByQuestion.get(question.id);
            const key = answerKeysByQuestion.get(question.id);
            const questionFiles = filesWithLinks.filter((file) => file.question_id === question.id);
            const questionOptions = optionsByQuestion.get(question.id) ?? [];
            return <article className="surface-card marking-question-card" key={question.id}>
              <header><span className="question-editor-number">{String(index + 1).padStart(2, "0")}</span><div><strong>Question {index + 1}</strong><small>{question.kind.replaceAll("_", " ")} · {question.marks} marks</small></div></header>
              <div className="marking-prompt">{question.prompt}</div>
              {question.signedMedia.length ? <div className="marking-prompt-media">{question.signedMedia.map((url) => <a href={url} target="_blank" rel="noreferrer" key={url}><ImageIcon size={14} /> Open prompt attachment</a>)}</div> : null}
              <div className="learner-answer-block"><small>LEARNER RESPONSE</small><pre>{answerText(response?.answer, questionOptions)}</pre></div>
              {question.kind === "single_choice" || question.kind === "multiple_choice" || question.kind === "ordering" ? <div className="marking-option-list"><small>OPTIONS</small>{questionOptions.map((option) => <div key={option.id}>{option.option_text}{key?.correct_option_ids?.includes(option.id) ? <b>Correct answer</b> : null}</div>)}{question.kind === "ordering" && key?.correct_order?.length ? <p className="muted">Correct order: {key.correct_order.map((id: string) => questionOptions.find((option) => option.id === id)?.option_text ?? id).join(" → ")}</p> : null}</div> : null}
              {questionFiles.length ? <div className="marking-files"><small>UPLOADED WORKING</small>{questionFiles.map((file) => <div key={file.id}><FileText size={15} /><span>{file.original_filename}<small>{Math.round(file.size_bytes / 1024)} KB</small></span>{file.url ? <a href={file.url} target="_blank" rel="noreferrer">Open file</a> : <span>Link unavailable</span>}</div>)}</div> : null}
              <details className="marking-memo"><summary>View memo and marking guidance</summary><div><small>EXPECTED ANSWER</small><p>{key?.expected_answer || "No model answer supplied."}</p><small>RUBRIC</small><p>{key?.rubric ? JSON.stringify(key.rubric, null, 2) : "No rubric supplied."}</p><small>EXPLANATION</small><p>{key?.explanation || "No explanation supplied."}</p></div></details>
            </article>;
          })}
        </section>
        <aside className="marking-form-column"><div className="marking-sticky"><MarkingForm submissionId={submission.id} questions={markingQuestions} existingResult={existingResult ? { ...existingResult, raw_score: Number(existingResult.raw_score), max_score: Number(existingResult.max_score), curved_score: existingResult.curved_score === null ? null : Number(existingResult.curved_score) } : null} />{assessment.memo_video_url ? <div className="surface-card marking-video-card"><p className="eyebrow">VIDEO EXPLANATION</p><h3>Assessment walkthrough</h3><MemoVideo url={assessment.memo_video_url} title={`${assessment.title} memo`} /></div> : null}</div></aside>
      </div>
    </div>
  );
}
