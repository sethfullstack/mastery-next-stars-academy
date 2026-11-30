
"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export type AssetState = {
  error?: string;
  success?: string;
};

const MAX_FILE_SIZE = 20 * 1024 * 1024;

const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

function safeFilename(filename: string): string {
  return (
    filename
      .normalize("NFKD")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(-120) || "assessment-asset"
  );
}

async function validateFileSignature(file: File): Promise<boolean> {
  const bytes = new Uint8Array(
    await file.slice(0, 12).arrayBuffer()
  );

  if (file.type === "application/pdf") {
    return new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
  }

  if (file.type === "image/png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (file.type === "image/jpeg") {
    return (
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }

  if (file.type === "image/webp") {
    return (
      new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
      new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP"
    );
  }

  return false;
}

export async function attachAssessmentAsset(
  _previous: AssetState,
  formData: FormData
): Promise<AssetState> {
  const { user } = await requireRole(["admin", "educator"]);

  const assessmentId = String(
    formData.get("assessmentId") ?? ""
  ).trim();

  const questionId = String(
    formData.get("questionId") ?? ""
  ).trim();

  const file = formData.get("file");

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (
    !uuidPattern.test(assessmentId) ||
    !uuidPattern.test(questionId)
  ) {
    return {
      error: "The assessment or question reference is invalid.",
    };
  }

  if (!(file instanceof File) || file.size <= 0) {
    return {
      error: "Please select a file to upload.",
    };
  }

  if (file.size > MAX_FILE_SIZE) {
    return {
      error: "Files must be 20 MB or smaller.",
    };
  }

  if (
    !ALLOWED_TYPES.includes(
      file.type as (typeof ALLOWED_TYPES)[number]
    )
  ) {
    return {
      error: "Only PDF, JPEG, PNG and WEBP files are supported.",
    };
  }

  const validSignature = await validateFileSignature(file);

  if (!validSignature) {
    return {
      error: "The file content does not match its file type.",
    };
  }

  const supabase = await createClient();

  // Verify that the assessment exists and that the
  // selected question belongs to that assessment.
  const { data: question, error: questionError } =
    await supabase
      .from("assessment_questions")
      .select("id, media_paths")
      .eq("id", questionId)
      .eq("assessment_id", assessmentId)
      .single();

  if (questionError || !question) {
    console.error(
      "Assessment asset question lookup failed:",
      questionError
    );

    return {
      error: "The selected assessment question could not be found.",
    };
  }

  const safeName = safeFilename(file.name);

  const objectPath = [
    assessmentId,
    "questions",
    questionId,
    `${randomUUID()}-${safeName}`,
  ].join("/");

  // Upload into the existing private assessment-assets bucket.
  const { error: uploadError } = await supabase.storage
    .from("assessment-assets")
    .upload(objectPath, file, {
      contentType: file.type,
      upsert: false,
      cacheControl: "60",
    });

  if (uploadError) {
    console.error("Assessment asset upload failed:", uploadError);

    return {
      error: "The file could not be uploaded to assessment storage.",
    };
  }

  const existingPaths: string[] = Array.isArray(question.media_paths)
    ? question.media_paths.filter(
        (path: unknown): path is string =>
          typeof path === "string"
      )
    : [];

  const updatedPaths = [...existingPaths, objectPath];

  const { error: updateError } = await supabase
    .from("assessment_questions")
    .update({
      media_paths: updatedPaths,
    })
    .eq("id", questionId)
    .eq("assessment_id", assessmentId);

  if (updateError) {
    // Do not leave an orphaned Storage object.
    await supabase.storage
      .from("assessment-assets")
      .remove([objectPath]);

    console.error(
      "Assessment question asset association failed:",
      updateError
    );

    return {
      error: "The file uploaded, but could not be attached to the question.",
    };
  }

  revalidatePath(
    `/admin/assessments/${assessmentId}/assets`
  );

  revalidatePath("/admin/assessments");

  return {
    success: `${safeName} successfully attached to the question.`,
  };
}
