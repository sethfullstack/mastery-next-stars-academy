import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Image as ImageIcon } from "lucide-react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { AssetUploader } from "./asset-uploader";

export const metadata: Metadata = { title: "Assessment assets" };

export default async function AssessmentAssetsPage({ params }: { params: Promise<{ assessmentId: string }> }) {
  await requireRole(["admin", "educator"]);
  const { assessmentId } = await params;
  const supabase = await createClient();
  const [{ data: assessment }, { data: questions }] = await Promise.all([
    supabase.from("assessments").select("id, title, status").eq("id", assessmentId).single(),
    supabase.from("assessment_questions").select("id, position, prompt, media_paths").eq("assessment_id", assessmentId).order("position"),
  ]);
  if (!assessment || !questions) notFound();
  return <div className="page-enter"><Link className="back-link" href="/admin/assessments"><ArrowLeft size={15} /> Back to assessments</Link><div className="page-heading"><p className="eyebrow">ASSESSMENT MEDIA</p><h1>Question assets</h1><p className="muted">{assessment.title} · Attach diagrams, source images and PDF reference pages to individual questions.</p></div>
    <AssetUploader assessmentId={assessment.id} questions={questions.map((question) => ({ ...question, media_paths: question.media_paths ?? [] }))} />
    <section className="surface-card panel-card attached-assets"><div className="panel-heading"><div><p className="eyebrow">ATTACHMENTS</p><h2>Current question media</h2></div><span className="panel-icon"><ImageIcon size={18} /></span></div>
      {questions.length ? questions.map((question) => <div className="asset-question-row" key={question.id}><div><strong>Question {question.position + 1}</strong><p>{question.prompt}</p></div><span className="status-chip">{question.media_paths?.length ?? 0} file(s)</span></div>) : <div className="compact-empty"><strong>No questions found.</strong><span>Add questions to the assessment first.</span></div>}
    </section>
  </div>;
}
