import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

type RouteContext = { params: Promise<{ submissionId: string }> };
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export async function POST(request: NextRequest, context: RouteContext) {
  const { submissionId } = await context.params;
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_FILE_SIZE + 1_048_576) {
    return NextResponse.json({ error: "Each file must be smaller than 20 MB." }, { status: 413 });
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to upload your working." }, { status: 401 });

  const formData = await request.formData();
  const file = formData.get("file");
  const questionId = String(formData.get("questionId") ?? "");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  if (!ALLOWED_TYPES.has(file.type)) return NextResponse.json({ error: "Only PDF, JPEG, PNG and WEBP files are accepted." }, { status: 415 });
  if (file.size <= 0 || file.size > MAX_FILE_SIZE) return NextResponse.json({ error: "Each file must be smaller than 20 MB." }, { status: 413 });

  const { data: learner } = await supabase.from("learners").select("id").eq("auth_user_id", user.id).single();
  if (!learner) return NextResponse.json({ error: "Learner record not found." }, { status: 403 });
  const { data: submission } = await supabase.from("assessment_submissions").select("id, learner_id, status, learner_assignment_id, deadline_at").eq("id", submissionId).eq("learner_id", learner.id).single();
  if (!submission || submission.status !== "in_progress") return NextResponse.json({ error: "This submission is not available for uploads." }, { status: 403 });
  if (submission.deadline_at && new Date(submission.deadline_at).getTime() < Date.now()) return NextResponse.json({ error: "The assessment deadline has passed; no further files can be uploaded." }, { status: 403 });

  if (questionId) {
    const { data: assignment } = await supabase.from("learner_assignments").select("assessment_id").eq("id", submission.learner_assignment_id).single();
    const { data: question } = assignment ? await supabase.from("assessment_questions").select("id").eq("id", questionId).eq("assessment_id", assignment.assessment_id).maybeSingle() : { data: null };
    if (!question) return NextResponse.json({ error: "The selected question does not belong to this assessment." }, { status: 400 });
  }

  const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "working";
  const objectPath = `${learner.id}/${submission.id}/${questionId || "general"}/${randomUUID()}-${safeName}`;
  const { error: uploadError } = await supabase.storage.from("learner-submissions").upload(objectPath, file, { contentType: file.type, upsert: false, cacheControl: "60" });
  if (uploadError) return NextResponse.json({ error: "The file could not be stored. Please try again." }, { status: 500 });

  const { data: record, error: recordError } = await supabase.from("submission_files").insert({
    submission_id: submission.id,
    learner_id: learner.id,
    question_id: questionId || null,
    bucket_id: "learner-submissions",
    object_path: objectPath,
    original_filename: safeName,
    mime_type: file.type,
    size_bytes: file.size,
  }).select("id, original_filename, question_id").single();

  if (recordError || !record) {
    await supabase.storage.from("learner-submissions").remove([objectPath]);
    return NextResponse.json({ error: "The uploaded file could not be linked to your submission." }, { status: 500 });
  }
  return NextResponse.json({ file: record }, { status: 201 });
}
