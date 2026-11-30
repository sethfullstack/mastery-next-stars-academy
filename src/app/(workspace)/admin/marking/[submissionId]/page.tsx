
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  ArrowLeft,
  Download,
  FileText,
  ShieldCheck,
} from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

import { PdfMarkingForm } from "./pdf-marking-form";
import { MemoVideo } from "@/components/media/memo-video";

export const metadata: Metadata = {
  title: "Review PDF submission",
};

type StoredFile = {
  id: string;
  bucket_id: string;
  object_path: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_at: string;
};

export default async function MarkingDetailPage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}) {
  await requireRole(["admin", "educator"]);

  const { submissionId } = await params;
  const supabase = await createClient();

  const { data: submission } = await supabase
    .from("assessment_submissions")
    .select(`
      id,
      learner_id,
      learner_assignment_id,
      submitted_at,
      status
    `)
    .eq("id", submissionId)
    .maybeSingle();

  if (
    !submission ||
    !["submitted", "graded", "returned"].includes(submission.status)
  ) {
    notFound();
  }

  const [
    learnerResult,
    assignmentResult,
    filesResult,
    resultResult,
  ] = await Promise.all([
    supabase
      .from("learners")
      .select("id, learner_name, learner_code, grade")
      .eq("id", submission.learner_id)
      .single(),

    supabase
      .from("learner_assignments")
      .select("id, assessment_id")
      .eq("id", submission.learner_assignment_id)
      .single(),

    supabase
      .from("submission_files")
      .select(`
        id,
        bucket_id,
        object_path,
        original_filename,
        mime_type,
        size_bytes,
        uploaded_at
      `)
      .eq("submission_id", submission.id)
      .order("uploaded_at", { ascending: true }),

    supabase
      .from("assessment_results")
      .select(`
        raw_score,
        max_score,
        curved_score,
        curve_notes,
        feedback,
        released_at
      `)
      .eq("submission_id", submission.id)
      .maybeSingle(),
  ]);

  const learner = learnerResult.data;
  const assignment = assignmentResult.data;

  if (!learner || !assignment) notFound();

  const { data: assessment } = await supabase
    .from("assessments")
    .select(`
      id,
      title,
      subject,
      kind,
      instructions,
      total_marks,
      memo_video_url,
      delivery_mode,
      paper_object_path,
      paper_original_filename
    `)
    .eq("id", assignment.assessment_id)
    .single();

  if (
    !assessment ||
    assessment.delivery_mode !== "pdf" ||
    !assessment.paper_object_path
  ) {
    notFound();
  }

  const [
    paperResult,
    signedFiles,
  ] = await Promise.all([
    supabase.storage
      .from("assessment-assets")
      .createSignedUrl(assessment.paper_object_path, 600),

    Promise.all(
      ((filesResult.data ?? []) as StoredFile[]).map(
        async (file) => {
          const { data } = await supabase.storage
            .from(file.bucket_id)
            .createSignedUrl(file.object_path, 600);

          return {
            ...file,
            url: data?.signedUrl ?? null,
          };
        }
      )
    ),
  ]);

  const answerFiles = signedFiles.filter(
    (file) => file.mime_type === "application/pdf"
  );

  const existingResult = resultResult.data
    ? {
        ...resultResult.data,
        raw_score: Number(resultResult.data.raw_score),
        max_score: Number(resultResult.data.max_score),
        curved_score:
          resultResult.data.curved_score === null
            ? null
            : Number(resultResult.data.curved_score),
      }
    : null;

  return (
    <div className="page-enter pdf-marking-page">

      <Link className="back-link" href="/admin/marking">
        <ArrowLeft size={15} />
        Back to marking queue
      </Link>

      <div className="page-heading">
        <p className="eyebrow">
          STAFF REVIEW · {learner.learner_code}
        </p>
        <h1>{learner.learner_name}</h1>
        <p className="muted">
          {assessment.title} · Grade {learner.grade} ·
          {" "}{assessment.subject ?? assessment.kind}
        </p>
      </div>

      <div className="pdf-marking-grid">

        <section className="pdf-marking-documents">

          {/* ORIGINAL QUESTION PAPER */}

          <article className="surface-card pdf-review-card">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">ORIGINAL QUESTION PAPER</p>
                <h2>
                  {assessment.paper_original_filename ??
                    assessment.title}
                </h2>
              </div>

              {paperResult.data?.signedUrl ? (
                <a
                  className="button button-secondary button-small"
                  href={paperResult.data.signedUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Download size={14} />
                  Open PDF
                </a>
              ) : null}
            </div>

            {paperResult.data?.signedUrl ? (
              <iframe
                className="assessment-paper-viewer marking-paper-viewer"
                src={`${paperResult.data.signedUrl}#toolbar=1&navpanes=0`}
                title="Original assessment paper"
              />
            ) : (
              <p className="muted">
                The original assessment PDF is unavailable.
              </p>
            )}

            {assessment.instructions ? (
              <p className="pdf-review-instructions">
                {assessment.instructions}
              </p>
            ) : null}
          </article>

          {/* LEARNER ANSWERS */}

          <article className="surface-card pdf-review-card">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">LEARNER ANSWER SCRIPT</p>
                <h2>Uploaded written work</h2>
              </div>

              <span className="panel-icon">
                <FileText size={18} />
              </span>
            </div>

            {answerFiles.length ? (
              <div className="pdf-answer-file-list">
                {answerFiles.map((file) => (
                  <div className="pdf-answer-file" key={file.id}>
                    <span className="pdf-uploaded-file-icon">
                      <FileText size={17} />
                    </span>

                    <span className="pdf-uploaded-file-name">
                      <strong>{file.original_filename}</strong>
                      <small>
                        {(
                          Number(file.size_bytes) /
                          (1024 * 1024)
                        ).toFixed(2)} MB ·
                        {" "}
                        {new Date(file.uploaded_at).toLocaleString("en-ZA")}
                      </small>
                    </span>

                    {file.url ? (
                      <a
                        className="button button-secondary button-small"
                        href={file.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Download size={14} />
                        Open answers
                      </a>
                    ) : (
                      <span className="muted">Unavailable</span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="compact-empty">
                <strong>No answer PDF was found.</strong>
                <span>
                  Check the learner submission and storage permissions.
                </span>
              </div>
            )}

            <div className="pdf-review-submitted">
              <ShieldCheck size={15} />
              Submitted{" "}
              {submission.submitted_at
                ? new Date(submission.submitted_at).toLocaleString(
                    "en-ZA",
                    { dateStyle: "medium", timeStyle: "short" }
                  )
                : "—"}
            </div>
          </article>

          {/* MEMO VIDEO */}

          {assessment.memo_video_url ? (
            <article className="surface-card marking-video-card">
              <p className="eyebrow">VIDEO EXPLANATION</p>
              <h3>Assessment walkthrough</h3>

              <MemoVideo
                url={assessment.memo_video_url}
                title={`${assessment.title} memo`}
              />
            </article>
          ) : null}

        </section>

        {/* MARKING FORM */}

        <aside className="pdf-marking-form-column">
          <div className="marking-sticky">
            <PdfMarkingForm
              submissionId={submission.id}
              maxScore={Number(assessment.total_marks)}
              existingResult={existingResult}
            />
          </div>
        </aside>

      </div>
    </div>
  );
}
