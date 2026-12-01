
import type { Metadata } from "next";
import Link from "next/link";

import {
  ArrowUpRight,
  ClipboardCheck,
  Clock3,
  FileText,
} from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Marking queue",
};

type SubmissionRow = {
  id: string;
  learner_id: string;
  learner_assignment_id: string;
  submitted_at: string | null;
  status: string;
};

type AssignmentRow = {
  id: string;
  assessment_id: string;
  learner_id: string;
};

type LearnerRow = {
  id: string;
  learner_name: string;
  learner_code: string;
};

type AssessmentRow = {
  id: string;
  title: string;
  subject: string | null;
  kind: string;
  total_marks: number;
  delivery_mode: string;
};

type ResultRow = {
  submission_id: string;
  released_at: string | null;
  raw_score: number;
  max_score: number;
};

export default async function MarkingQueuePage() {

  const { profile } = await requireRole(["admin", "educator"]);

  const supabase = await createClient();

  const { data: submissions, error } = await supabase
    .from("assessment_submissions")
    .select(`
      id,
      learner_id,
      learner_assignment_id,
      submitted_at,
      status
    `)
    .in("status", ["submitted", "graded", "returned"])
    .order("submitted_at", { ascending: true })
    .limit(300);

  if (error) {
    console.error("Marking queue error:", error);

    return (
      <div className="surface-card waiting-card">
        <h2>Marking queue unavailable</h2>
        <p>Please refresh the page or contact technical support.</p>
      </div>
    );
  }

  const submissionRows =
    (submissions ?? []) as SubmissionRow[];

  const assignmentIds = [
    ...new Set(
      submissionRows.map(
        (item) => item.learner_assignment_id
      )
    ),
  ];

  const assignmentsResult = assignmentIds.length
    ? await supabase
        .from("learner_assignments")
        .select("id, assessment_id, learner_id")
        .in("id", assignmentIds)
    : { data: [] };

  const assignments =
    (assignmentsResult.data ?? []) as AssignmentRow[];

  const assessmentIds = [
    ...new Set(
      assignments.map((item) => item.assessment_id)
    ),
  ];

  const assessmentsResult = assessmentIds.length
    ? await supabase
        .from("assessments")
        .select(`
          id,
          title,
          subject,
          kind,
          total_marks,
          delivery_mode
        `)
        .in("id", assessmentIds)
    : { data: [] };

  const assessments =
    (assessmentsResult.data ?? []) as AssessmentRow[];

  const eligibleAssessmentIds = new Set(
    assessments.map((item) => item.id)
  );

  const eligibleAssignmentIds = new Set(
    assignments
      .filter((item) =>
        eligibleAssessmentIds.has(item.assessment_id)
      )
      .map((item) => item.id)
  );

  const eligibleSubmissions = submissionRows.filter(
    (item) =>
      eligibleAssignmentIds.has(item.learner_assignment_id)
  );

  const eligibleSubmissionIds = eligibleSubmissions.map(
    (item) => item.id
  );

  const learnerIds = [
    ...new Set(
      eligibleSubmissions.map((item) => item.learner_id)
    ),
  ];

  const [resultsResult, learnersResult] =
    await Promise.all([
      eligibleSubmissionIds.length
        ? supabase
            .from("assessment_results")
            .select(`
              submission_id,
              released_at,
              raw_score,
              max_score
            `)
            .in("submission_id", eligibleSubmissionIds)
        : Promise.resolve({ data: [] }),

      learnerIds.length
        ? supabase
            .from("learners")
            .select("id, learner_name, learner_code")
            .in("id", learnerIds)
        : Promise.resolve({ data: [] }),
    ]);

  const results =
    (resultsResult.data ?? []) as ResultRow[];

  const learners =
    (learnersResult.data ?? []) as LearnerRow[];

  const pendingRows = eligibleSubmissions.filter(
    (row) =>
      !results.some(
        (result) =>
          result.submission_id === row.id &&
          result.released_at !== null
      )
  );

  const resultMap = new Map(
    results.map((result) => [
      result.submission_id,
      result,
    ])
  );

  const assignmentMap = new Map(
    assignments.map((item) => [item.id, item])
  );

  const learnerMap = new Map(
    learners.map((item) => [item.id, item])
  );

  const assessmentMap = new Map(
    assessments.map((item) => [item.id, item])
  );

  const unmarkedCount = pendingRows.filter(
    (row) => !resultMap.has(row.id)
  ).length;

  const draftCount = pendingRows.filter(
    (row) => resultMap.has(row.id)
  ).length;

  return (
    <div className="page-enter">

      <div className="page-heading">
        <p className="eyebrow">
          ACADEMIC QUALITY · STAFF WORKSPACE
        </p>

        <h1>Marking queue</h1>

        <p className="muted">
          Review learner submissions, award marks,
          provide academic feedback and release results.
        </p>
      </div>

      <section className="learner-metric-grid marking-metrics">

        <article className="learner-metric">
          <span className="learner-metric-icon">
            <ClipboardCheck size={18} />
          </span>
          <small>AWAITING RELEASE</small>
          <strong>{pendingRows.length}</strong>
          <span>Submissions awaiting release</span>
        </article>

        <article className="learner-metric">
          <span className="learner-metric-icon">
            <Clock3 size={18} />
          </span>
          <small>UNMARKED</small>
          <strong>{unmarkedCount}</strong>
          <span>Awaiting their first mark</span>
        </article>

        <article className="learner-metric">
          <span className="learner-metric-icon">
            <FileText size={18} />
          </span>
          <small>MARKED DRAFTS</small>
          <strong>{draftCount}</strong>
          <span>Saved but not released</span>
        </article>

      </section>

      <section className="surface-card panel-card">

        <div className="panel-heading">
          <div>
            <p className="eyebrow">WORK TO REVIEW</p>
            <h2>Assessment submissions</h2>
          </div>
        </div>

        {pendingRows.length ? (
          <div className="table-wrap">

            <table className="data-table">

              <thead>
                <tr>
                  <th>LEARNER</th>
                  <th>ASSESSMENT</th>
                  <th>SUBMITTED</th>
                  <th>STATUS</th>
                  <th>RESULT</th>
                  <th />
                </tr>
              </thead>

              <tbody>
                {pendingRows.map((row) => {

                  const assignment = assignmentMap.get(
                    row.learner_assignment_id
                  );

                  const learner = learnerMap.get(
                    row.learner_id
                  );

                  const assessment = assessmentMap.get(
                    assignment?.assessment_id ?? ""
                  );

                  const result = resultMap.get(row.id);

                  return (
                    <tr key={row.id}>

                      <td>
                        {profile.role === "admin" && learner ? (
                          <Link className="table-primary learner-directory-link" href={`/admin/learners/${learner.id}`}>
                            {learner.learner_name}<ArrowUpRight size={13} />
                          </Link>
                        ) : (
                          <span className="table-primary">{learner?.learner_name ?? "Learner"}</span>
                        )}

                        <small>
                          {learner?.learner_code ?? "—"}
                        </small>
                      </td>

                      <td>
                        <span className="table-primary">
                          {assessment?.title ?? "Assessment"}
                        </span>

                        <small>
                          {assessment?.subject ?? assessment?.kind ?? ""}
                        </small>
                      </td>

                      <td>
                        {row.submitted_at
                          ? new Date(
                              row.submitted_at
                            ).toLocaleString("en-ZA", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })
                          : "—"}
                      </td>

                      <td>
                        <span
                          className={`status-chip ${
                            result
                              ? "status-graded"
                              : "status-submitted"
                          }`}
                        >
                          {result
                            ? "Marked · draft"
                            : "Awaiting marking"}
                        </span>
                      </td>

                      <td>
                        {result
                          ? `${result.raw_score}/${result.max_score}`
                          : "—"}
                      </td>

                      <td>
                        <Link
                          className="text-link"
                          href={`/admin/marking/${row.id}`}
                        >
                          Review <ArrowUpRight size={13} />
                        </Link>
                      </td>

                    </tr>
                  );
                })}
              </tbody>

            </table>
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-icon">
              <ClipboardCheck size={24} />
            </span>

            <strong>Nothing is waiting to be marked</strong>

            <p>
              Submitted PDF papers and online assessment attempts will appear here.
            </p>
          </div>
        )}

      </section>
    </div>
  );
}
