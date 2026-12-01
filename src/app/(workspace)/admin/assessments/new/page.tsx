
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileUp, ListChecks } from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { PdfAssessmentForm } from "./pdf-assessment-form";

export const metadata: Metadata = {
  title: "Create PDF assessment",
};

export default async function NewAssessmentPage() {
  await requireRole(["admin", "educator"]);

  return (
    <div className="page-enter">

      <Link
        className="back-link"
        href="/admin/assessments"
      >
        <ArrowLeft size={15} />
        Back to assessment library
      </Link>

      <div className="page-heading">
        <p className="eyebrow">ASSESSMENT DESIGN</p>
        <h1>Upload an assessment.</h1>
        <p className="muted">
          Create assignments by uploading complete question papers
          as PDFs. Learners download the paper, complete their
          workings and upload their answers.
        </p>
        <div className="assessment-mode-links">
          <Link className="button button-secondary button-small" href="/admin/assessments/new/questions">
            <ListChecks size={15} /> Build online assessment instead
          </Link>
        </div>
      </div>

      <div className="builder-intro">
        <span><FileUp size={20} /></span>
        <p>
          <strong>Document-first assessment workflow.</strong>
          MASTERY keeps the original paper, answer scripts,
          marks and feedback together under the same submission.
        </p>
      </div>

      <PdfAssessmentForm />

    </div>
  );
}
