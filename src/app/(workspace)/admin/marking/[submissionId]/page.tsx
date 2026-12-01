import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, FileText, ShieldCheck } from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { PdfMarkingForm } from "./pdf-marking-form";
import { MarkingForm } from "./marking-form";
import { MemoVideo } from "@/components/media/memo-video";

export const metadata: Metadata = { title: "Review assessment submission" };

type StoredFile = {
  id: string;
  bucket_id: string;
  object_path: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_at: string;
  question_id: string | null;
};

type QuestionRow = {
  id: string;
  position: number;
  prompt: string;
  kind: string;
  marks: number;
};

type OptionRow = {
  id: string;
  question_id: string;
  option_text: string;
  position: number;
};

type ResponseRow = {
  question_id: string;
  answer: unknown;
  awarded_marks: number | null;
  marker_feedback: string | null;
};

function formatAnswer(answer: unknown, optionMap: Map<string, string>) {
  if (answer === null || answer === undefined) return "No response recorded.";
  if (typeof answer === "string") return answer.trim() || "Blank response.";
  if (Array.isArray(answer)) {
    return answer.map((item) => {
      const value = String(item);
      return optionMap.get(value) ?? value;
    }).join("\n");
  }
  if (typeof answer === "object" && "optionId" in answer) {
    const optionId = String((answer as { optionId: unknown }).optionId);
    return optionMap.get(optionId) ?? optionId;
  }
  return JSON.stringify(answer, null, 2) ?? String(answer);
}

export default async function MarkingDetailPage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}) {
  await requireRole(["admin", "educator"]);
  const { submissionId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionId)) notFound();

  const supabase = await createClient();
  const { data: submission } = await supabase
    .from("assessment_submissions")
    .select("id, learner_id, learner_assignment_id, submitted_at, status")
    .eq("id", submissionId)
    .maybeSingle();

  if (!submission || !["submitted", "graded", "returned"].includes(submission.status)) notFound();

  const [learnerResult, assignmentResult, filesResult, resultResult] = await Promise.all([
    supabase.from("learners").select("id, learner_name, learner_code, grade").eq("id", submission.learner_id).single(),
    supabase.from("learner_assignments").select("id, assessment_id").eq("id", submission.learner_assignment_id).single(),
    supabase.from("submission_files").select("id, bucket_id, object_path, original_filename, mime_type, size_bytes, uploaded_at, question_id").eq("submission_id", submission.id).order("uploaded_at", { ascending: true }),
    supabase.from("assessment_results").select("raw_score, max_score, curved_score, curve_notes, feedback, released_at").eq("submission_id", submission.id).maybeSingle(),
  ]);

  const learner = learnerResult.data;
  const assignment = assignmentResult.data;
  if (!learner || !assignment) notFound();

  const { data: assessment } = await supabase
    .from("assessments")
    .select("id, title, subject, kind, instructions, total_marks, memo_video_url, delivery_mode, paper_object_path, paper_original_filename")
    .eq("id", assignment.assessment_id)
    .single();

  if (!assessment) notFound();

  const files = (filesResult.data ?? []) as StoredFile[];
  const existingResult = resultResult.data ? {
    ...resultResult.data,
    raw_score: Number(resultResult.data.raw_score),
    max_score: Number(resultResult.data.max_score),
    curved_score: resultResult.data.curved_score === null ? null : Number(resultResult.data.curved_score),
  } : null;

  const header = (
    <>
      <Link className="back-link" href="/admin/marking"><ArrowLeft size={15} /> Back to marking queue</Link>
      <div className="page-heading">
        <p className="eyebrow">STAFF REVIEW · {learner.learner_code}</p>
        <h1>{learner.learner_name}</h1>
        <p className="muted">{assessment.title} · Grade {learner.grade} · {assessment.subject ?? assessment.kind}</p>
      </div>
    </>
  );

  const signedFiles = await Promise.all(files.map(async (file) => {
    const { data } = await supabase.storage.from(file.bucket_id).createSignedUrl(file.object_path, 600);
    return { ...file, url: data?.signedUrl ?? null };
  }));

  if (assessment.delivery_mode === "pdf") {
    if (!assessment.paper_object_path) notFound();
    const { data: paperFile } = await supabase.storage
      .from("assessment-assets")
      .createSignedUrl(assessment.paper_object_path, 600);

    const answerFiles = signedFiles.filter((file) => file.mime_type === "application/pdf");

    return (
      <div className="page-enter pdf-marking-page">
        {header}
        <div className="pdf-marking-grid">
          <section className="pdf-marking-documents">
            <article className="surface-card pdf-review-card">
              <div className="panel-heading">
                <div><p className="eyebrow">ORIGINAL QUESTION PAPER</p><h2>{assessment.paper_original_filename ?? assessment.title}</h2></div>
                {paperFile?.signedUrl ? <a className="button button-secondary button-small" href={paperFile.signedUrl} target="_blank" rel="noreferrer"><Download size={14} /> Open PDF</a> : null}
              </div>
              {paperFile?.signedUrl ? <iframe className="assessment-paper-viewer marking-paper-viewer" src={paperFile.signedUrl + "#toolbar=1&navpanes=0"} title="Original assessment paper" /> : <p className="muted">The original assessment PDF is unavailable.</p>}
              {assessment.instructions ? <p className="pdf-review-instructions">{assessment.instructions}</p> : null}
            </article>

            <article className="surface-card pdf-review-card">
              <div className="panel-heading"><div><p className="eyebrow">LEARNER ANSWER SCRIPT</p><h2>Uploaded written work</h2></div><span className="panel-icon"><FileText size={18} /></span></div>
              {answerFiles.length ? (
                <div className="pdf-answer-file-list">
                  {answerFiles.map((file) => (
                    <div className="pdf-answer-file" key={file.id}>
                      <span className="pdf-uploaded-file-icon"><FileText size={17} /></span>
                      <span className="pdf-uploaded-file-name"><strong>{file.original_filename}</strong><small>{(Number(file.size_bytes) / (1024 * 1024)).toFixed(2)} MB · {new Date(file.uploaded_at).toLocaleString("en-ZA")}</small></span>
                      {file.url ? <a className="button button-secondary button-small" href={file.url} target="_blank" rel="noreferrer"><Download size={14} /> Open answers</a> : <span className="muted">Unavailable</span>}
                    </div>
                  ))}
                </div>
              ) : <div className="compact-empty"><strong>No answer PDF was found.</strong><span>Check the learner submission and storage permissions.</span></div>}
              <div className="pdf-review-submitted"><ShieldCheck size={15} /> Submitted {submission.submitted_at ? new Date(submission.submitted_at).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—"}</div>
            </article>

            {assessment.memo_video_url ? <article className="surface-card marking-video-card"><p className="eyebrow">VIDEO EXPLANATION</p><h3>Assessment walkthrough</h3><MemoVideo url={assessment.memo_video_url} title={assessment.title + " memo"} /></article> : null}
          </section>
          <aside className="pdf-marking-form-column"><div className="marking-sticky"><PdfMarkingForm submissionId={submission.id} maxScore={Number(assessment.total_marks)} existingResult={existingResult} /></div></aside>
        </div>
      </div>
    );
  }

  const { data: questionRows, error: questionsError } = await supabase
    .from("assessment_questions")
    .select("id, position, prompt, kind, marks")
    .eq("assessment_id", assessment.id)
    .order("position", { ascending: true });

  if (questionsError || !questionRows?.length) notFound();

  const questions = questionRows as QuestionRow[];
  const questionIds = questions.map((question) => question.id);
  const [{ data: optionRows }, { data: responseRows }] = await Promise.all([
    supabase.from("assessment_question_options").select("id, question_id, option_text, position").in("question_id", questionIds).order("position", { ascending: true }),
    supabase.from("assessment_responses").select("question_id, answer, awarded_marks, marker_feedback").eq("submission_id", submission.id).in("question_id", questionIds),
  ]);

  const options = (optionRows ?? []) as OptionRow[];
  const responses = (responseRows ?? []) as ResponseRow[];
  const optionMap = new Map(options.map((option) => [option.id, option.option_text]));
  const responseMap = new Map(responses.map((response) => [response.question_id, response]));
  const questionsForMarking = questions.map((question) => {
    const response = responseMap.get(question.id);
    const questionFiles = signedFiles
      .filter((file) => file.question_id === question.id)
      .map((file) => ({ id: file.id, original_filename: file.original_filename, url: file.url, mime_type: file.mime_type }));
    return {
      id: question.id,
      position: question.position,
      prompt: question.prompt,
      marks: Number(question.marks),
      awardedMarks: response?.awarded_marks === null || response?.awarded_marks === undefined ? null : Number(response.awarded_marks),
      feedback: response?.marker_feedback ?? null,
      answerText: formatAnswer(response?.answer, optionMap),
      files: questionFiles,
    };
  });

  const otherFiles = signedFiles.filter((file) => !file.question_id);

  return (
    <div className="page-enter pdf-marking-page">
      {header}
      {assessment.instructions ? <section className="surface-card pdf-static-instructions"><p className="eyebrow">ASSESSMENT INSTRUCTIONS</p><p>{assessment.instructions}</p></section> : null}
      <div className="pdf-marking-grid">
        <section className="pdf-marking-documents">
          <article className="surface-card pdf-review-card">
            <div className="panel-heading"><div><p className="eyebrow">LEARNER SUBMISSION</p><h2>Responses and uploaded working</h2></div><span className="panel-icon"><FileText size={18} /></span></div>
            <div className="pdf-review-submitted"><ShieldCheck size={15} /> Submitted {submission.submitted_at ? new Date(submission.submitted_at).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—"}</div>
            {otherFiles.length ? <div className="pdf-answer-file-list">{otherFiles.map((file) => <div className="pdf-answer-file" key={file.id}><span className="pdf-uploaded-file-icon"><FileText size={17} /></span><span className="pdf-uploaded-file-name"><strong>{file.original_filename}</strong><small>{file.mime_type} · {(Number(file.size_bytes) / (1024 * 1024)).toFixed(2)} MB</small></span>{file.url ? <a className="button button-secondary button-small" href={file.url} target="_blank" rel="noreferrer"><Download size={14} /> Open file</a> : <span className="muted">Unavailable</span>}</div>)}</div> : null}
          </article>
          {assessment.memo_video_url ? <article className="surface-card marking-video-card"><p className="eyebrow">VIDEO EXPLANATION</p><h3>Assessment walkthrough</h3><MemoVideo url={assessment.memo_video_url} title={assessment.title + " memo"} /></article> : null}
        </section>
        <aside className="pdf-marking-form-column"><div className="marking-sticky"><MarkingForm submissionId={submission.id} questions={questionsForMarking} existingResult={existingResult} /></div></aside>
      </div>
    </div>
  );
}
