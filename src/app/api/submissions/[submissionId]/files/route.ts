import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ submissionId: string }> };

type SubmissionUploadContext = {
  submission_id: string;
  learner_id: string;
  learner_assignment_id: string;
  submission_status: string;
  deadline_at: string | null;
  assessment_id: string;
  delivery_mode: string;
};

type UploadMetadata = {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  questionId: string | null;
};

type UploadBody = UploadMetadata & {
  path?: string;
};

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function parseUploadMetadata(value: unknown): UploadMetadata | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const body = value as Partial<UploadBody>;
  const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
  const mimeType = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
  const sizeBytes = body.sizeBytes;
  const questionId = body.questionId === undefined || body.questionId === null || body.questionId === ""
    ? null
    : body.questionId;

  if (!fileName || fileName.length > 255) return null;
  if (!ALLOWED_TYPES.has(mimeType)) return null;
  if (typeof sizeBytes !== "number" || !Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_FILE_SIZE) return null;
  if (questionId !== null && (typeof questionId !== "string" || !UUID.test(questionId))) return null;

  return { fileName, mimeType, sizeBytes, questionId: questionId as string | null };
}

function safeFilename(fileName: string) {
  return fileName
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(-100) || "answers-file";
}

function detectFileMimeType(bytes: Uint8Array): string | null {
  if (new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-") {
    return "application/pdf";
  }
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e
    && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a
    && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF"
    && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

async function resolveSubmission(
  supabase: Awaited<ReturnType<typeof createClient>>,
  submissionId: string
): Promise<{ submission?: SubmissionUploadContext; response?: NextResponse }> {
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { response: jsonError("Sign in to upload your answers.", 401) };
  }

  const { data: contextRows, error: contextError } = await supabase.rpc(
    "get_learner_submission_upload_context",
    { p_submission_id: submissionId }
  );

  const submission = Array.isArray(contextRows)
    ? contextRows[0] as SubmissionUploadContext | undefined
    : undefined;

  if (contextError) {
    console.error("Could not resolve learner submission upload context:", {
      submissionId,
      message: contextError.message,
      code: contextError.code,
    });
    return { response: jsonError("Your assessment could not be verified for upload.", 500) };
  }

  if (!submission || submission.submission_status !== "in_progress") {
    return { response: jsonError("This submission is not open for uploads.", 403) };
  }

  if (submission.deadline_at) {
    const deadline = new Date(submission.deadline_at).getTime();
    if (!Number.isFinite(deadline) || deadline < Date.now()) {
      return { response: jsonError("The assignment deadline has passed.", 403) };
    }
  }

  return { submission };
}

async function validateUploadContext(
  supabase: Awaited<ReturnType<typeof createClient>>,
  submission: SubmissionUploadContext,
  metadata: UploadMetadata
): Promise<NextResponse | null> {
  if (submission.delivery_mode === "pdf") {
    if (metadata.questionId || metadata.mimeType !== "application/pdf" || !metadata.fileName.toLowerCase().endsWith(".pdf")) {
      return jsonError("Upload one PDF answer script for this paper.", 415);
    }

    const { count, error } = await supabase
      .from("submission_files")
      .select("id", { count: "exact", head: true })
      .eq("submission_id", submission.submission_id)
      .eq("mime_type", "application/pdf");

    if (error) {
      console.error("Could not count existing PDF answer files:", error);
      return jsonError("Could not verify your existing uploads.", 500);
    }
    if ((count ?? 0) >= 5) {
      return jsonError("A maximum of five answer PDFs can be uploaded.", 400);
    }
    return null;
  }

  if (submission.delivery_mode !== "questions") {
    return jsonError("This assessment uses an unsupported delivery format.", 400);
  }

  if (!metadata.questionId) {
    return jsonError("Choose the question that this working belongs to.", 400);
  }

  const { data: question, error: questionError } = await supabase
    .from("assessment_questions")
    .select("id")
    .eq("id", metadata.questionId)
    .eq("assessment_id", submission.assessment_id)
    .maybeSingle();

  if (questionError) {
    console.error("Could not verify uploaded question association:", questionError);
    return jsonError("The question could not be verified.", 500);
  }
  if (!question) {
    return jsonError("This question does not belong to the assessment.", 400);
  }

  const { count, error } = await supabase
    .from("submission_files")
    .select("id", { count: "exact", head: true })
    .eq("submission_id", submission.submission_id);

  if (error) {
    console.error("Could not count existing learner files:", error);
    return jsonError("Could not verify your existing uploads.", 500);
  }
  if ((count ?? 0) >= 25) {
    return jsonError("A maximum of 25 files can be attached to one assessment.", 400);
  }

  return null;
}

function isExpectedObjectPath(
  objectPath: string,
  submission: SubmissionUploadContext,
  metadata: UploadMetadata
): boolean {
  const folder = metadata.questionId ?? "answer";
  const prefix = `${submission.learner_id}/${submission.submission_id}/${folder}/`;
  if (!objectPath.startsWith(prefix)) return false;

  const storedName = objectPath.slice(prefix.length);
  const match = storedName.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})-(.+)$/i);

  return Boolean(match && match[2] === safeFilename(metadata.fileName));
}

/**
 * POST reserves a private object path and returns a time-limited signed upload
 * token. The file bytes go directly from the browser to Supabase Storage, not
 * through a serverless function request body.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  const { submissionId } = await context.params;
  if (!UUID.test(submissionId)) return jsonError("Invalid submission.", 400);

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 16_384) {
    return jsonError("The upload request metadata is too large.", 413);
  }

  const body = await request.json().catch(() => null);
  const metadata = parseUploadMetadata(body);
  if (!metadata) {
    return jsonError("Choose a valid PDF or image file no larger than 20 MB.", 400);
  }

  const supabase = await createClient();
  const resolved = await resolveSubmission(supabase, submissionId);
  if (resolved.response) return resolved.response;

  const submission = resolved.submission!;
  const validationError = await validateUploadContext(supabase, submission, metadata);
  if (validationError) return validationError;

  const safeName = safeFilename(metadata.fileName);
  const folder = metadata.questionId ?? "answer";
  const objectPath = `${submission.learner_id}/${submission.submission_id}/${folder}/${randomUUID()}-${safeName}`;

  const { data, error } = await supabase.storage
    .from("learner-submissions")
    .createSignedUploadUrl(objectPath);

  if (error || !data?.token) {
    console.error("Could not create learner upload token:", error);
    return jsonError("A secure upload link could not be created. Please try again.", 500);
  }

  return NextResponse.json({
    upload: { path: objectPath, token: data.token },
  });
}

/**
 * PUT confirms a direct-to-storage upload. It re-checks ownership and limits,
 * downloads the stored object server-side to verify its real signature and
 * size, and only then creates the learner-visible file record.
 */
export async function PUT(request: NextRequest, context: RouteContext) {
  const { submissionId } = await context.params;
  if (!UUID.test(submissionId)) return jsonError("Invalid submission.", 400);

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 16_384) {
    return jsonError("The upload confirmation metadata is too large.", 413);
  }

  const body = await request.json().catch(() => null);
  const metadata = parseUploadMetadata(body);
  const objectPath = body && typeof body === "object" && !Array.isArray(body)
    ? (body as Partial<UploadBody>).path
    : undefined;

  if (!metadata || typeof objectPath !== "string" || objectPath.length > 1024) {
    return jsonError("The uploaded file could not be verified.", 400);
  }

  const supabase = await createClient();
  const resolved = await resolveSubmission(supabase, submissionId);
  if (resolved.response) return resolved.response;

  const submission = resolved.submission!;
  if (!isExpectedObjectPath(objectPath, submission, metadata)) {
    return jsonError("The uploaded file does not belong to this submission.", 403);
  }

  const { data: existing, error: existingError } = await supabase
    .from("submission_files")
    .select("id, original_filename, size_bytes, uploaded_at, question_id")
    .eq("submission_id", submission.submission_id)
    .eq("object_path", objectPath)
    .maybeSingle();

  if (existingError) {
    console.error("Could not check for an existing uploaded file record:", existingError);
    return jsonError("The uploaded file could not be confirmed.", 500);
  }
  if (existing) return NextResponse.json({ file: existing });

  const validationError = await validateUploadContext(supabase, submission, metadata);
  if (validationError) return validationError;

  let admin;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("Secure upload verification is not configured:", error);
    return jsonError("Secure file verification is unavailable. Please contact the academy.", 500);
  }

  const storage = admin.storage.from("learner-submissions");
  const { data: storedFile, error: downloadError } = await storage.download(objectPath);

  if (downloadError || !storedFile) {
    console.error("Uploaded learner file could not be read back:", downloadError);
    return jsonError("The uploaded file could not be found. Please upload it again.", 400);
  }

  const removeUnverifiedObject = async () => {
    const { error } = await storage.remove([objectPath]);
    if (error) console.error("Could not remove an unverified learner upload:", error);
  };

  if (storedFile.size !== metadata.sizeBytes || storedFile.size <= 0 || storedFile.size > MAX_FILE_SIZE) {
    await removeUnverifiedObject();
    return jsonError("The uploaded file size did not match the selected file.", 400);
  }

  const header = new Uint8Array(await storedFile.slice(0, 12).arrayBuffer());
  const detectedMimeType = detectFileMimeType(header);

  if (!detectedMimeType || detectedMimeType !== metadata.mimeType) {
    await removeUnverifiedObject();
    return jsonError("The uploaded file content does not match its file type.", 415);
  }

  const { data: record, error: recordError } = await supabase
    .from("submission_files")
    .insert({
      submission_id: submission.submission_id,
      learner_id: submission.learner_id,
      question_id: metadata.questionId,
      bucket_id: "learner-submissions",
      object_path: objectPath,
      original_filename: safeFilename(metadata.fileName),
      mime_type: detectedMimeType,
      size_bytes: storedFile.size,
    })
    .select("id, original_filename, size_bytes, uploaded_at, question_id")
    .single();

  if (recordError || !record) {
    await removeUnverifiedObject();
    console.error("Submission file metadata insert failed:", recordError);
    return jsonError("The file could not be linked to your submission.", 500);
  }

  return NextResponse.json({ file: record }, { status: 201 });
}
