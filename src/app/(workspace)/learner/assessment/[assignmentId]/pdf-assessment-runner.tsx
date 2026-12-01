
"use client";

import {
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";

import { useRouter } from "next/navigation";
import { jsPDF } from "jspdf";

import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Download,
  FileText,
  FileUp,
  Images,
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

type ProcessedImage = {
  dataUrl: string;
  width: number;
  height: number;
};

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGES = 15;
const MAX_TOTAL_IMAGE_BYTES = 60 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 2200;

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

function formatTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;

  return [hours, minutes, remaining]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

/**
 * Converts one selected photograph into a compressed JPEG.
 * The image is kept proportional and placed on a white canvas.
 */
async function processImage(file: File): Promise<ProcessedImage> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error(
      `${file.name}: use JPEG, PNG or WEBP images.`
    );
  }

  const bitmap = await createImageBitmap(file);

  try {
    const scale = Math.min(
      1,
      MAX_IMAGE_DIMENSION /
        Math.max(bitmap.width, bitmap.height)
    );

    const width = Math.max(
      1,
      Math.round(bitmap.width * scale)
    );

    const height = Math.max(
      1,
      Math.round(bitmap.height * scale)
    );

    const canvas = document.createElement("canvas");

    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d", {
      alpha: false,
    });

    if (!context) {
      throw new Error("Your browser could not process this image.");
    }

    // White background prevents transparent PNG areas
    // appearing black in the PDF.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);

    context.drawImage(bitmap, 0, 0, width, height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);

    if (!dataUrl.startsWith("data:image/jpeg;base64,")) {
      throw new Error(
        `Could not process ${file.name}.`
      );
    }

    return {
      dataUrl,
      width,
      height,
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Generates an A4 PDF with one scanned image per page.
 * Each page automatically switches between portrait and landscape.
 */
async function imagesToPdf(
  imageFiles: File[],
  onProgress: (message: string) => void
): Promise<File> {

  if (imageFiles.length === 0) {
    throw new Error("Select at least one image.");
  }

  if (imageFiles.length > MAX_IMAGES) {
    throw new Error(
      `You can select a maximum of ${MAX_IMAGES} images per PDF.`
    );
  }

  const totalInputBytes = imageFiles.reduce(
    (sum, file) => sum + file.size,
    0
  );

  if (totalInputBytes > MAX_TOTAL_IMAGE_BYTES) {
    throw new Error(
      "Your selected images exceed the combined 60 MB limit. Select fewer or smaller images."
    );
  }

  let document: jsPDF | null = null;

  for (let index = 0; index < imageFiles.length; index++) {
    const file = imageFiles[index];

    onProgress(
      `Processing page ${index + 1} of ${imageFiles.length}...`
    );

    const image = await processImage(file);

    const orientation =
      image.width > image.height
        ? "landscape"
        : "portrait";

    if (!document) {
      document = new jsPDF({
        orientation,
        unit: "mm",
        format: "a4",
        compress: true,
        putOnlyUsedFonts: true,
      });
    } else {
      document.addPage("a4", orientation);
    }

    const pageWidth =
      document.internal.pageSize.getWidth();

    const pageHeight =
      document.internal.pageSize.getHeight();

    const margin = 8;
    const availableWidth = pageWidth - margin * 2;
    const availableHeight = pageHeight - margin * 2;

    // Preserve the original image aspect ratio.
    const scale = Math.min(
      availableWidth / image.width,
      availableHeight / image.height
    );

    const renderedWidth = image.width * scale;
    const renderedHeight = image.height * scale;

    const x = (pageWidth - renderedWidth) / 2;
    const y = (pageHeight - renderedHeight) / 2;

    document.addImage(
      image.dataUrl,
      "JPEG",
      x,
      y,
      renderedWidth,
      renderedHeight,
      `mastery-page-${index}`,
      "MEDIUM"
    );
  }

  if (!document) {
    throw new Error("The PDF could not be generated.");
  }

  onProgress("Finalising your PDF...");

  const blob = document.output("blob");

  if (blob.size <= 0) {
    throw new Error("The generated PDF is empty.");
  }

  if (blob.size > MAX_FILE_BYTES) {
    throw new Error(
      "Your generated PDF exceeds 20 MB. Select fewer or smaller images and try again."
    );
  }

  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, "-");

  return new File(
    [blob],
    `MASTERY-Answers-${timestamp}.pdf`,
    {
      type: "application/pdf",
      lastModified: Date.now(),
    }
  );
}

export function PdfAssessmentRunner(props: Props) {
  const router = useRouter();

  const [files, setFiles] = useState(
    props.existingFiles
  );

  const [busyUpload, setBusyUpload] = useState(false);
  const [converting, setConverting] = useState(false);

  const [conversionMessage, setConversionMessage] =
    useState("");

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() =>
    props.deadlineAt
      ? Math.max(0, Math.floor((new Date(props.deadlineAt).getTime() - Date.now()) / 1000))
      : null
  );

  const [busySubmit, startTransition] = useTransition();

  const locked = busyUpload || converting || busySubmit;

  useEffect(() => {
    if (!props.deadlineAt) return;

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

    const timer = window.setInterval(updateTimer, 1000);

    return () => window.clearInterval(timer);
  }, [props.deadlineAt]);

  const expired =
    remainingSeconds !== null && remainingSeconds <= 0;

  const uploadedTotal = useMemo(
    () =>
      files.reduce(
        (sum, file) =>
          sum + Number(file.size_bytes || 0),
        0
      ),
    [files]
  );

  /**
   * This endpoint accepts the final PDF only.
   * Both manually selected PDFs and generated PDFs
   * use exactly the same secure upload route.
   */
  async function uploadAnswerPdf(file: File) {
    if (
      file.type !== "application/pdf" ||
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      throw new Error("The answer document must be a PDF.");
    }

    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      throw new Error(
        "The final PDF must be smaller than 20 MB."
      );
    }

    const signature = new TextDecoder().decode(
      new Uint8Array(
        await file.slice(0, 5).arrayBuffer()
      )
    );

    if (signature !== "%PDF-") {
      throw new Error("The selected file is not a valid PDF.");
    }

    const body = new FormData();

    body.append("file", file);

    const response = await fetch(
      `/api/submissions/${props.submissionId}/files`,
      {
        method: "POST",
        body,
      }
    );

    const payload =
      (await response.json()) as UploadResponse;

    if (!response.ok || !payload.file) {
      throw new Error(
        payload.error ?? "The PDF could not be uploaded."
      );
    }

    setFiles((previous) => [
      ...previous,
      payload.file as LearnerSubmissionFile,
    ]);

    return payload.file;
  }

  /**
   * Option A: upload an existing PDF.
   */
  async function handlePdfUpload(file?: File) {
    if (!file) return;

    setError(null);
    setNotice(null);

    if (expired) {
      setError("The assessment deadline has passed.");
      return;
    }

    setBusyUpload(true);

    try {
      await uploadAnswerPdf(file);
      setNotice(`${file.name} uploaded successfully.`);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "The PDF could not be uploaded."
      );
    } finally {
      setBusyUpload(false);
    }
  }

  /**
   * Option B: convert multiple image scans into one PDF,
   * then upload the resulting document.
   */
  async function handleImageUpload(imageFiles: File[]) {
    if (!imageFiles.length) return;

    setError(null);
    setNotice(null);

    if (expired) {
      setError("The assessment deadline has passed.");
      return;
    }

    setConverting(true);

    try {
      const generatedPdf = await imagesToPdf(
        imageFiles,
        setConversionMessage
      );

      setConversionMessage("Uploading your generated PDF...");

      await uploadAnswerPdf(generatedPdf);

      setNotice(
        `${imageFiles.length} image(s) converted into one PDF and uploaded successfully.`
      );
    } catch (conversionError) {
      setError(
        conversionError instanceof Error
          ? conversionError.message
          : "Your images could not be converted into a PDF."
      );
    } finally {
      setConverting(false);
      setConversionMessage("");
    }
  }

  /**
   * Submit the complete assessment.
   * The server/database checks the actual deadline
   * and verifies that a PDF exists.
   */
  function handleSubmit() {
    setError(null);
    setNotice(null);

    if (files.length === 0) {
      setError(
        "Upload your completed answer PDF before submitting."
      );
      return;
    }

    startTransition(async () => {
      const result = await submitAssessment(
        props.submissionId
      );

      if (!result.ok) {
        setError(
          result.error ??
            "Your assessment could not be submitted."
        );
        return;
      }

      router.replace("/learner?submitted=1");
      router.refresh();
    });
  }

  return (
    <div className="page-enter pdf-assessment-page">

      {/* ASSESSMENT HEADING */}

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
              "Complete the paper and upload your written answers."}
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

      {/* INSTRUCTIONS */}

      {props.instructions ? (
        <section className="surface-card pdf-instructions-card">
          <p className="eyebrow">ASSESSMENT INSTRUCTIONS</p>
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
            You can open the paper in a new tab or download
            it to complete your written workings.
          </p>

        </section>

        {/* LEARNER SUBMISSION */}

        <aside className="pdf-answer-column">

          <section className="surface-card pdf-upload-panel">

            <div className="panel-heading">
              <div>
                <p className="eyebrow">YOUR ANSWER SCRIPT</p>
                <h2>Submit your workings</h2>
              </div>

              <span className="panel-icon">
                <FileUp size={18} />
              </span>
            </div>

            <p className="muted">
              Complete your assessment on paper. Upload an
              existing PDF or select photographs of your
              written work. MASTERY will combine the
              photographs into one PDF automatically.
            </p>

            {/* OPTION 1: EXISTING PDF */}

            <div className="answer-upload-option">
              <div className="answer-upload-option-heading">
                <FileText size={17} />
                <strong>Upload an existing PDF</strong>
              </div>

              <label
                className={`resource-dropzone pdf-answer-dropzone ${
                  locked || expired ? "is-disabled" : ""
                }`}
                htmlFor="answerPdf"
              >
                <FileUp size={23} />
                <strong>Choose your answer PDF</strong>
                <span>PDF only · Maximum 20 MB</span>

                <input
                  id="answerPdf"
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={locked || expired}
                  onChange={(event) => {
                    const file =
                      event.currentTarget.files?.[0];

                    void handlePdfUpload(file);

                    event.currentTarget.value = "";
                  }}
                />
              </label>
            </div>

            {/* OPTION 2: IMAGE TO PDF */}

            <div className="answer-upload-option image-to-pdf-option">

              <div className="answer-upload-option-heading">
                <Images size={17} />
                <strong>Convert photographs to PDF</strong>
              </div>

              <label
                className={`resource-dropzone pdf-answer-dropzone image-upload-zone ${
                  locked || expired ? "is-disabled" : ""
                }`}
                htmlFor="answerImages"
              >
                {converting ? (
                  <Clock3 size={25} />
                ) : (
                  <Images size={25} />
                )}

                <strong>
                  {converting
                    ? "Creating your PDF..."
                    : "Choose photographs of your workings"}
                </strong>

                <span>
                  Select up to 15 JPEG, PNG or WEBP images
                </span>

                <input
                  id="answerImages"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={locked || expired}
                  onChange={(event) => {
                    const selectedImages = Array.from(
                      event.currentTarget.files ?? []
                    );

                    void handleImageUpload(selectedImages);

                    event.currentTarget.value = "";
                  }}
                />
              </label>

              <p className="image-to-pdf-note">
                <ShieldCheck size={14} />
                Images are placed in your selected order,
                one per A4 page. The finished PDF is uploaded
                directly to your assessment.
              </p>

              {converting ? (
                <div
                  className="pdf-conversion-progress"
                  role="status"
                >
                  <span className="conversion-spinner" />
                  <span>{conversionMessage}</span>
                </div>
              ) : null}

            </div>

            {/* UPLOADED FILES */}

            {files.length ? (
              <div className="pdf-uploaded-files">

                <div className="pdf-uploaded-files-heading">
                  <strong>Uploaded answer PDFs</strong>

                  <small>
                    {files.length} file(s) ·{" "}
                    {(
                      uploadedTotal /
                      (1024 * 1024)
                    ).toFixed(2)} MB
                  </small>
                </div>

                {files.map((file) => (
                  <div
                    className="pdf-uploaded-file"
                    key={file.id}
                  >
                    <span className="pdf-uploaded-file-icon">
                      <FileText size={16} />
                    </span>

                    <span className="pdf-uploaded-file-name">
                      <strong>
                        {file.original_filename}
                      </strong>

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
                  No answer PDFs uploaded yet. At least one
                  PDF is required before submission.
                </span>
              </div>
            )}

            {/* ERRORS AND STATUS */}

            {error ? (
              <div
                className="notice notice-error"
                role="alert"
              >
                <AlertCircle size={16} />
                {error}
              </div>
            ) : null}

            {notice ? (
              <div
                className="notice notice-success"
                role="status"
              >
                <CheckCircle2 size={16} />
                {notice}
              </div>
            ) : null}

            {expired ? (
              <div className="notice notice-error">
                The assessment deadline has passed.
                Contact the academy if you need assistance.
              </div>
            ) : null}

            {/* FINAL SUBMISSION */}

            <div className="pdf-submit-footer">

              <p>
                <ShieldCheck size={15} />
                Your files are stored privately and linked
                to this assessment submission.
              </p>

              <button
                className="button button-primary button-full"
                type="button"
                onClick={handleSubmit}
                disabled={
                  locked ||
                  expired ||
                  files.length === 0
                }
              >
                <Send size={16} />

                {busySubmit
                  ? "Submitting..."
                  : "Submit assessment"}
              </button>

            </div>

          </section>

          <section className="pdf-submission-reminder">
            <Clock3 size={17} />

            <p>
              Make sure all pages are legible, correctly
              oriented and included. Your submission is
              final once submitted.
            </p>
          </section>

        </aside>
      </div>
    </div>
  );
}
