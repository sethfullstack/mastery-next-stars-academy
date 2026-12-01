import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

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

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

async function detectFileMimeType(file: File): Promise<string | null> {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());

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

export async function POST(request: NextRequest, context: RouteContext) {
  const { submissionId } = await context.params;
  if (!UUID.test(submissionId)) {
    return NextResponse.json({ error: "Invalid submission." }, { status: 400 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_FILE_SIZE + 1_048_576) {
    return NextResponse.json({ error: "Files must be 20 MB or smaller." }, { status: 413 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to upload your answers." }, { status: 401 });
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const rawQuestionId = String(formData.get("questionId") ?? "").trim();
  const questionId = rawQuestionId || null;

  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  }
  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json({ error: "Files must be 20 MB or smaller." }, { status: 413 });
  }
  // Browsers do not always report PDF/image MIME types consistently.
  // Trust the file signature and persist the detected type, not file.type.
  const detectedMimeType = await detectFileMimeType(file);
  if (!detectedMimeType || !ALLOWED_TYPES.has(detectedMimeType)) {
    return NextResponse.json({ error: "Use a valid PDF, JPEG, PNG or WEBP file." }, { status: 415 });
  }
  if (questionId && !UUID.test(questionId)) {
    return NextResponse.json({ error: "Invalid question reference." }, { status: 400 });
  }

  // Resolve ownership and the linked assessment in one learner-verified
  // SECURITY DEFINER RPC. This avoids a follow-up submission SELECT being
  // blocked by inconsistent RLS policies in the deployed database.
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
    return NextResponse.json({ error: "Your assessment could not be verified for upload." }, { status: 500 });
  }

  if (!submission || submission.submission_status !== "in_progress") {
    return NextResponse.json({ error: "This submission is not open for uploads." }, { status: 403 });
  }

  if (submission.deadline_at && new Date(submission.deadline_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "The assessment deadline has passed." }, { status: 403 });
  }

  if (submission.delivery_mode === "pdf") {
    if (questionId || detectedMimeType !== "application/pdf") {
      return NextResponse.json({ error: "Upload one PDF answer script for this paper." }, { status: 415 });
    }
    const { count, error } = await supabase
      .from("submission_files")
      .select("id", { count: "exact", head: true })
      .eq("submission_id", submission.submission_id)
      .eq("mime_type", "application/pdf");

    if (error) {
      return NextResponse.json({ error: "Could not verify your existing uploads." }, { status: 500 });
    }
    if ((count ?? 0) >= 5) {
      return NextResponse.json({ error: "A maximum of five answer PDFs can be uploaded." }, { status: 400 });
    }
  } else {
    if (!questionId) {
      return NextResponse.json({ error: "Choose the question that this working belongs to." }, { status: 400 });
    }
    const { data: question } = await supabase
      .from("assessment_questions")
      .select("id, kind")
      .eq("id", questionId)
      .eq("assessment_id", submission.assessment_id)
      .single();

    if (!question) {
      return NextResponse.json({ error: "This question does not belong to the assessment." }, { status: 400 });
    }

    const { count, error } = await supabase
      .from("submission_files")
      .select("id", { count: "exact", head: true })
      .eq("submission_id", submission.submission_id);

    if (error) {
      return NextResponse.json({ error: "Could not verify your existing uploads." }, { status: 500 });
    }
    if ((count ?? 0) >= 25) {
      return NextResponse.json({ error: "A maximum of 25 files can be attached to one assessment." }, { status: 400 });
    }
  }

  const safeName = file.name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(-100) || "answers-file";

  const folder = questionId ?? "answer";
  const objectPath = `${submission.learner_id}/${submission.submission_id}/${folder}/${randomUUID()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from("learner-submissions")
    .upload(objectPath, file, {
      contentType: detectedMimeType,
      upsert: false,
      cacheControl: "60",
    });

  if (uploadError) {
    console.error("Learner submission upload failed:", uploadError);
    return NextResponse.json({ error: "The file could not be stored. Please try again." }, { status: 500 });
  }

  const { data: record, error: recordError } = await supabase
    .from("submission_files")
    .insert({
      submission_id: submission.submission_id,
      learner_id: submission.learner_id,
      question_id: questionId,
      bucket_id: "learner-submissions",
      object_path: objectPath,
      original_filename: safeName,
      mime_type: detectedMimeType,
      size_bytes: file.size,
    })
    .select("id, original_filename, size_bytes, uploaded_at, question_id")
    .single();

  if (recordError || !record) {
    await supabase.storage.from("learner-submissions").remove([objectPath]);
    console.error("Submission file metadata insert failed:", recordError);
    return NextResponse.json({ error: "The file could not be linked to your submission." }, { status: 500 });
  }

  return NextResponse.json({ file: record }, { status: 201 });
}
