
import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, FilePlus2, ListChecks, Plus } from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { AssignmentForm } from "./assignment-form";

export const metadata: Metadata = { title: "Assessments" };

export default async function AssessmentsPage({ searchParams }: { searchParams: Promise<{ assessment?: string }> }) {
  await requireRole(["admin", "educator"]);

  const params = await searchParams;
  const requestedAssessmentId = params.assessment && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(params.assessment) ? params.assessment : undefined;

  const supabase = await createClient();

  const [
    { data: assessments },
    { data: published },
    { data: learners },
  ] = await Promise.all([
    supabase
      .from("assessments")
      .select(`
        id,
        title,
        kind,
        subject,
        status,
        duration_minutes,
        delivery_mode,
        paper_original_filename,
        created_at
      `)
      .order("created_at", { ascending: false })
      .limit(50),

    supabase
      .from("assessments")
      .select("id, title, kind, subject, grade, delivery_mode, paper_object_path")
      .eq("status", "published")
      .order("created_at", { ascending: false }),

    supabase
      .from("learners")
      .select("id, learner_name, learner_code, grade")
      .eq("account_status", "active")
      .order("learner_name", { ascending: true })
      .limit(500),
  ]);

  return (
    <div className="page-enter">

      <div className="page-heading page-heading-between">
        <div>
          <p className="eyebrow">ASSESSMENT LIBRARY</p>
          <h1>Assessments</h1>
          <p className="muted">
            Create online or PDF assessments, assign them to learners
            and review each submission.
          </p>
        </div>

        <Link
          className="button button-primary"
          href="/admin/assessments/new"
        >
          <Plus size={17} />
          Upload assessment PDF
        </Link>
        <Link className="button button-secondary" href="/admin/assessments/new/questions">
          <ListChecks size={16} /> Build online assessment
        </Link>
      </div>

      <section className="surface-card panel-card assessment-library-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">YOUR CONTENT</p>
            <h2>Assessment library</h2>
          </div>
          <span className="panel-icon">
            <ClipboardList size={18} />
          </span>
        </div>

        {assessments?.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ASSESSMENT</th>
                  <th>TYPE</th>
                  <th>SUBJECT</th>
                  <th>PAPER</th>
                  <th>STATUS</th>
                  <th>SUGGESTED TIME</th>
                </tr>
              </thead>

              <tbody>
                {assessments.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link className="table-primary learner-directory-link" href={`/admin/assessments?assessment=${item.id}#assignment-form`}>
                        {item.title}
                      </Link>
                      <small>
                        {new Date(item.created_at).toLocaleDateString("en-ZA")}
                      </small>
                    </td>

                    <td>{item.kind.replaceAll("_", " ")}</td>
                    <td>{item.subject ?? "—"}</td>

                    <td>
                      {item.delivery_mode === "pdf" ? (
                        <span className="status-chip">
                          PDF uploaded
                        </span>
                      ) : (
                        <span className="muted">
                          Online questions
                        </span>
                      )}
                    </td>

                    <td>
                      <span className="status-chip">
                        {item.status}
                      </span>
                    </td>

                    <td>
                      {item.duration_minutes
                        ? `${item.duration_minutes} min suggested`
                        : "No suggestion"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-icon">
              <ClipboardList size={24} />
            </span>
            <strong>Your assessment library is ready</strong>
            <p>Create your first PDF paper or online question assessment.</p>
            <Link
              className="button button-secondary button-small"
              href="/admin/assessments/new"
            >
              <FilePlus2 size={15} />
              Upload assessment PDF
            </Link>
          </div>
        )}
      </section>

      <div className="assignment-section-heading">
        <div>
          <p className="eyebrow">DISTRIBUTION</p>
          <h2>Assign assessments</h2>
          <p className="muted">
            Select a published assessment and the learners
            who should receive it.
          </p>
        </div>
      </div>

      <AssignmentForm
        assessments={published ?? []}
        learners={learners ?? []}
        initialAssessmentId={published?.some((item) => item.id === requestedAssessmentId) ? requestedAssessmentId : undefined}
      />

    </div>
  );
}
