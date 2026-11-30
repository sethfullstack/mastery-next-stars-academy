
import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{ submissionId: string }>;
};

const MAX_FILE_SIZE = 20 * 1024 * 1024;

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  const { submissionId } = await context.params;

  if (!/^[0-9a-f-]{36}$/i.test(submissionId)) {
    return NextResponse.json(
      { error: "Invalid submission." },
      { status: 400 }
    );
  }

  const contentLength = Number(
    request.headers.get("content-length") ?? 0
  );

  if (contentLength > MAX_FILE_SIZE + 1_048_576) {
    return NextResponse.json(
      { error: "The PDF must be smaller than 20 MB." },
      { status: 413 }
    );
  }

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Sign in to upload your answers." },
      { status: 401 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json(
      { error: "Choose an answer PDF." },
      { status: 400 }
    );
  }

  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: "The PDF must be smaller than 20 MB." },
      { status: 413 }
    );
  }

  if (
    file.type !== "application/pdf" ||
    !file.name.toLowerCase().endsWith(".pdf")
  ) {
    return NextResponse.json(
      { error: "Only PDF answer files are accepted." },
      { status: 415 }
    );
  }

  const signature = new TextDecoder().decode(
    new Uint8Array(await file.slice(0, 5).arrayBuffer())
  );

  if (signature !== "%PDF-") {
    return NextResponse.json(
      { error: "The selected file is not a valid PDF." },
      { status: 415 }
    );
  }

  const { data: learner } = await supabase
    .from("learners")
    .select("id")
    .eq("auth_user_id", user.id)
    .single();

  if (!learner) {
    return NextResponse.json(
      { error: "Learner record not found." },
      { status: 403 }
    );
  }

  const { data: submission } = await supabase
    .from("assessment_submissions")
    .select("id, learner_id, status, learner_assignment_id, deadline_at")
    .eq("id", submissionId)
    .eq("learner_id", learner.id)
    .single();

  if (!submission || submission.status !== "in_progress") {
    return NextResponse.json(
      { error: "This submission is not open for uploads." },
      { status: 403 }
    );
  }

  if (
    submission.deadline_at &&
    new Date(submission.deadline_at).getTime() < Date.now()
  ) {
    return NextResponse.json(
      { error: "The assessment deadline has passed." },
      { status: 403 }
    );
  }

  const { data: assignment } = await supabase
    .from("learner_assignments")
    .select("assessment_id")
    .eq("id", submission.learner_assignment_id)
    .single();

  if (!assignment) {
    return NextResponse.json(
      { error: "The assignment could not be found." },
      { status: 404 }
    );
  }

  const { data: assessment } = await supabase
    .from("assessments")
    .select("delivery_mode")
    .eq("id", assignment.assessment_id)
    .single();

  if (assessment?.delivery_mode !== "pdf") {
    return NextResponse.json(
      { error: "This assessment does not accept PDF answer uploads." },
      { status: 400 }
    );
  }

  const existingCount = await supabase
    .from("submission_files")
    .select("id", { count: "exact", head: true })
    .eq("submission_id", submission.id)
    .eq("mime_type", "application/pdf");

  if ((existingCount.count ?? 0) >= 5) {
    return NextResponse.json(
      { error: "A maximum of five answer PDFs can be uploaded." },
      { status: 400 }
    );
  }

  const safeName = file.name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(-100) || "answers.pdf";

  const objectPath =
    `${learner.id}/${submission.id}/answer/${randomUUID()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from("learner-submissions")
    .upload(objectPath, file, {
      contentType: "application/pdf",
      upsert: false,
      cacheControl: "60",
    });

  if (uploadError) {
    return NextResponse.json(
      { error: "The PDF could not be stored. Please try again." },
      { status: 500 }
    );
  }

  const { data: record, error: recordError } =
    await supabase
      .from("submission_files")
      .insert({
        submission_id: submission.id,
        learner_id: learner.id,
        question_id: null,
        bucket_id: "learner-submissions",
        object_path: objectPath,
        original_filename: safeName,
        mime_type: "application/pdf",
        size_bytes: file.size,
      })
      .select("id, original_filename, size_bytes, uploaded_at")
      .single();

  if (recordError || !record) {
    await supabase.storage
      .from("learner-submissions")
      .remove([objectPath]);

    return NextResponse.json(
      { error: "The PDF could not be linked to your submission." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { file: record },
    { status: 201 }
  );
}
