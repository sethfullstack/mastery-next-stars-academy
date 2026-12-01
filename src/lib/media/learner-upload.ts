"use client";

import { createBrowserStorageClient } from "@/lib/supabase/browser-storage";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

type UploadOptions = {
  submissionId: string;
  file: File;
  questionId?: string | null;
};

export type LearnerUploadedFile = {
  id: string;
  original_filename: string;
  size_bytes: number;
  uploaded_at: string;
  question_id: string | null;
};

type ApiError = { error?: string };
type UploadTicket = {
  upload?: { path: string; token: string };
} & ApiError;
type FinalizeResponse = {
  file?: LearnerUploadedFile;
} & ApiError;

function resolveMimeType(file: File): string {
  const declared = file.type.trim().toLowerCase();
  if (ALLOWED_TYPES.has(declared)) return declared;

  const extension = file.name.split(".").pop()?.toLowerCase();
  const byExtension: Record<string, string> = {
    pdf: "application/pdf",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  };

  const inferred = extension ? byExtension[extension] : undefined;
  if (inferred) return inferred;

  throw new Error("Use a PDF, JPEG, PNG or WEBP file.");
}

/**
 * Reserves an authenticated, one-use Storage path, uploads the bytes directly
 * from the browser to the private bucket, then asks the server to verify the
 * stored bytes and register them against the learner's active submission.
 */
export async function uploadLearnerSubmissionFile({
  submissionId,
  file,
  questionId = null,
}: UploadOptions): Promise<LearnerUploadedFile> {
  if (!submissionId) throw new Error("The assessment submission could not be identified.");
  if (!(file instanceof File) || file.size <= 0 || file.size > MAX_FILE_BYTES) {
    throw new Error("Files must be larger than 0 bytes and no larger than 20 MB.");
  }

  const mimeType = resolveMimeType(file);
  const metadata = {
    fileName: file.name,
    mimeType,
    sizeBytes: file.size,
    questionId,
  };
  const endpoint = `/api/submissions/${encodeURIComponent(submissionId)}/files`;

  const ticketResponse = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(metadata),
  });

  const ticket = (await ticketResponse.json().catch(() => null)) as UploadTicket | null;
  if (!ticketResponse.ok || !ticket?.upload?.path || !ticket.upload.token) {
    throw new Error(ticket?.error ?? "A secure upload link could not be created. Please try again.");
  }

  const storage = createBrowserStorageClient();
  const uploadBody = file.type === mimeType
    ? file
    : new File([file], file.name, { type: mimeType, lastModified: file.lastModified });
  const { error: storageError } = await storage.storage
    .from("learner-submissions")
    .uploadToSignedUrl(ticket.upload.path, ticket.upload.token, uploadBody, {
      contentType: mimeType,
      cacheControl: "60",
    });

  if (storageError) {
    throw new Error(storageError.message || "The file could not be uploaded to secure storage.");
  }

  const finalizeResponse = await fetch(endpoint, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...metadata, path: ticket.upload.path }),
  });

  const finalized = (await finalizeResponse.json().catch(() => null)) as FinalizeResponse | null;
  if (!finalizeResponse.ok || !finalized?.file) {
    throw new Error(finalized?.error ?? "Your file was uploaded but could not be verified. Please try again or contact the academy.");
  }

  return finalized.file;
}
