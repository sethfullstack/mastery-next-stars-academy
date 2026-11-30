
"use client";

import {
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";

import { useRouter } from "next/navigation";

import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Download,
  FileText,
  FileUp,
  Send,
  ShieldCheck,
} from "lucide-react";

import { submitAssessment } from "./actions";

export type LearnerSubmissionFile = {
  id: string;
  original_filename: string;
  size_bytes: number;
  uploaded_at: string;
};

type Props = {
  title: string;
  description: string | null;
  instructions: string | null;
  subject: string | null;
  kind: string;
  totalMarks: number;
  paperName: string;
  paperUrl: string;
  submissionId: string;
  deadlineAt: string | null;
  existingFiles: LearnerSubmissionFile[];
};

type UploadResponse = {
  file?: LearnerSubmissionFile;
  error?: string;
};

const MAX_FILE_BYTES = 20 * 1024 * 1024;

function formatTime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;

  return [hours, minutes, remaining]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

export function PdfAssessmentRunner(props: Props) {
  const router = useRouter();

  const [files, setFiles] = useState(props.existingFiles);
  const [uploading, setUploading] = useState(false);
  const [busy, startTransition] = useTransition();

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [remainingSeconds, setRemainingSeconds] =
    useState<number | null>(null);

  // Timed assessment countdown.
  useEffect(() => {
    if (!props.deadlineAt) {
      setRemainingSeconds(null);
      return;
    }

    const updateTimer = () => {
      const seconds = Math.max(
        0,
        Math.floor(
          (
            new Date(props.deadlineAt as string).getTime() -
            Date.now()
          ) / 1000
        )
      );

      setRemainingSeconds(seconds);
    };

    updateTimer();

    const timer = window.setInterval(updateTimer, 1000);

    return () => window.clearInterval(timer);
  }, [props.deadlineAt]);

  const expired =
    remainingSeconds !== null && remainingSeconds <= 0;

  const uploadedTotal = useMemo(
    () =>
      files.reduce(
        (sum, file) => sum + Number(file.size_bytes || 0),
        0
      ),
    [files]
  );

  // Upload the learner's completed answer PDF.
  async function uploadAnswer(file: File) {
    setError(null);
    setNotice(null);

    if (
      file.type !== "application/pdf" ||
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Upload your completed work as a PDF.");
      return;
    }

    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      setError("Each answer PDF must be smaller than 20 MB.");
      return;
    }

    if (expired) {
      setError("The assessment time has expired.");
      return;
    }

    setUploading(true);

    try {
      const body = new FormData();
      body.append("file", file);

      const response = await fetch(
        `/api/submissions/${props.submissionId}/files`,
        {
          method: "POST",
          body,
        }
      );

      const payload = (await response.json()) as UploadResponse;

      if (!response.ok || !payload.file) {
        throw new Error(
          payload.error ?? "The PDF could not be uploaded."
        );
      }

      setFiles((previous) => [
        ...previous,
        payload.file as LearnerSubmissionFile,
      ]);

      setNotice(`${file.name} uploaded successfully.`);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Upload failed. Please try again."
      );
    } finally {
      setUploading(false);
    }
  }

  // Final submission.
  function handleSubmit() {
    setError(null);
    setNotice(null);

    startTransition(async () => {
      const result = await submitAssessment(props.submissionId);

      if (!result.ok) {
        setError(
          result.error ?? "Your assessment could not be submitted."
        );
        return;
      }

      router.replace("/learner?submitted=1");
      router.refresh();
    });
  }

  return (
    <div className="page-enter pdf-assessment-page">

      <div className="page-heading page-heading-between pdf-assessment-heading">
        <div>
          <p className="eyebrow">
            {props.kind.replaceAll("_", " ").toUpperCase()}
            {" · "}
            {props.subject ?? "ACADEMIC ASSESSMENT"}
          </p>

          <h1>{props.title}</h1>

          <p className="muted">
            {props.description ??
              "Complete the question paper and upload your answers."}
          </p>
        </div>

        <div className="pdf-assessment-meta">
          <span>
            <strong>{props.totalMarks}</strong>
            <small>TOTAL MARKS</small>
          </span>

          <span>
            <strong>
              {remainingSeconds === null
                ? "—"
                : formatTime(remainingSeconds)}
            </strong>
            <small>
              {remainingSeconds === null
                ? "UNTIMED"
                : "TIME REMAINING"}
            </small>
          </span>
        </div>
      </div>

      {props.instructions ? (
        <section className="surface-card pdf-instructions-card">
          <p className="eyebrow">INSTRUCTIONS</p>
          <p>{props.instructions}</p>
        </section>
      ) : null}

      <div className="pdf-assessment-grid">

        {/* QUESTION PAPER */}

        <section className="surface-card pdf-paper-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">QUESTION PAPER</p>
              <h2>{props.paperName}</h2>
            </div>

            <a
              className="button button-secondary button-small"
              href={props.paperUrl}
              target="_blank"
              rel="noreferrer"
            >
              <Download size={15} />
              Open / download
            </a>
          </div>

          <iframe
            className="assessment-paper-viewer"
            src={`${props.paperUrl}#toolbar=1&navpanes=0`}
            title={`${props.title} question paper`}
          />

          <p className="pdf-viewer-caption">
            You can open the paper in a new tab or download it
            to complete your workings.
          </p>
        </section>

        {/* ANSWER UPLOAD */}

        <aside className="pdf-answer-column">
          <section className="surface-card pdf-upload-panel">

            <div className="panel-heading">
              <div>
                <p className="eyebrow">YOUR ANSWERS</p>
                <h2>Upload completed work</h2>
              </div>

              <span className="panel-icon">
                <FileUp size={18} />
              </span>
            </div>

            <p className="muted">
              Complete your assessment on paper, scan your
              written answers into a PDF and upload the file.
              Ensure that every page is readable.
            </p>

            <label
              className={`resource-dropzone pdf-answer-dropzone ${
                uploading || expired ? "is-disabled" : ""
              }`}
              htmlFor="answerPdf"
            >
              <FileUp size={25} />

              <strong>
                {uploading
                  ? "Uploading your PDF..."
                  : "Choose your answer PDF"}
              </strong>

              <span>PDF only · Maximum 20 MB per file</span>

              <input
                id="answerPdf"
                type="file"
                accept="application/pdf,.pdf"
                disabled={uploading || expired || busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];

                  if (file) void uploadAnswer(file);

                  event.currentTarget.value = "";
                }}
              />
            </label>

            {files.length ? (
              <div className="pdf-uploaded-files">

                <div className="pdf-uploaded-files-heading">
                  <strong>Uploaded files</strong>
                  <small>
                    {files.length} file(s) ·
                    {" "}
                    {(uploadedTotal / (1024 * 1024)).toFixed(2)} MB
                  </small>
                </div>

                {files.map((file) => (
                  <div className="pdf-uploaded-file" key={file.id}>
                    <span className="pdf-uploaded-file-icon">
                      <FileText size={16} />
                    </span>

                    <span className="pdf-uploaded-file-name">
                      <strong>{file.original_filename}</strong>
                      <small>
                        {(
                          Number(file.size_bytes) /
                          (1024 * 1024)
                        ).toFixed(2)} MB
                      </small>
                    </span>

                    <CheckCircle2
                      size={16}
                      className="pdf-upload-success-icon"
                    />
                  </div>
                ))}

              </div>
            ) : (
              <div className="pdf-no-files">
                <AlertCircle size={17} />
                <span>
                  Upload at least one answer PDF before submitting.
                </span>
              </div>
            )}

            {error ? (
              <div className="notice notice-error" role="alert">
                {error}
              </div>
            ) : null}

            {notice ? (
              <div className="notice notice-success" role="status">
                {notice}
              </div>
            ) : null}

            {expired ? (
              <div className="notice notice-error">
                <AlertCircle size={16} />
                Time has expired. Contact the academy if you
                require assistance.
              </div>
            ) : null}

            <div className="pdf-submit-footer">
              <p>
                <ShieldCheck size={15} />
                Your uploads are attached to this specific
                assessment submission.
              </p>

              <button
                className="button button-primary button-full"
                type="button"
                onClick={handleSubmit}
                disabled={
                  busy ||
                  uploading ||
                  expired ||
                  files.length === 0
                }
              >
                <Send size={16} />
                {busy ? "Submitting..." : "Submit assessment"}
              </button>
            </div>

          </section>

          <section className="pdf-submission-reminder">
            <Clock3 size={17} />
            <p>
              Check that every page is legible, correctly oriented
              and included. You cannot change your files after
              final submission.
            </p>
          </section>

        </aside>
      </div>
    </div>
  );
}
