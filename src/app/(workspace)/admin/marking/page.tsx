import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, ClipboardCheck, Clock3 } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Marking queue" };

export default async function MarkingQueuePage() {
  await requireRole(["admin", "educator"]);
  const supabase = await createClient();
  const { data: submissions } = await supabase
    .from("assessment_submissions")
    .select("id, learner_id, learner_assignment_id, submitted_at, status")
    .in("status", ["submitted", "graded", "returned"])
    .order("submitted_at", { ascending: true })
    .limit(200);

  const submissionRows = submissions ?? [];
  const ids = submissionRows.map((item) => item.id);
  const [resultsResult, assignmentsResult, learnersResult] = await Promise.all([
    ids.length ? supabase.from("assessment_results").select("submission_id, released_at, raw_score, max_score").in("submission_id", ids) : Promise.resolve({ data: [] }),
    submissionRows.length ? supabase.from("learner_assignments").select("id, assessment_id, learner_id").in("id", submissionRows.map((item) => item.learner_assignment_id)) : Promise.resolve({ data: [] }),
    submissionRows.length ? supabase.from("learners").select("id, learner_name, learner_code").in("id", submissionRows.map((item) => item.learner_id)) : Promise.resolve({ data: [] }),
  ]);
  const results = resultsResult.data ?? [];
  const pendingRows = submissionRows.filter((row) => !results.some((result) => result.submission_id === row.id && result.released_at));
  const assignments = assignmentsResult.data ?? [];
  const learnerRecords = learnersResult.data ?? [];
  const assessmentIds = [...new Set(assignments.map((item) => item.assessment_id))];
  const { data: assessments } = assessmentIds.length
    ? await supabase.from("assessments").select("id, title, subject, kind, total_marks").in("id", assessmentIds)
    : { data: [] };

  const resultBySubmission = new Map(results.map((item) => [item.submission_id, item]));

  return (
    <div className="page-enter">
      <div className="page-heading"><p className="eyebrow">ACADEMIC QUALITY · STAFF WORKSPACE</p><h1>Marking queue</h1><p className="muted">Review submitted work, apply the assessment rubric and release results when they are ready.</p></div>
      <section className="learner-metric-grid marking-metrics">
        <article className="learner-metric"><span className="learner-metric-icon"><ClipboardCheck size={18} /></span><small>AWAITING RELEASE</small><strong>{pendingRows.length}</strong><span>Submitted or saved for review</span></article>
        <article className="learner-metric"><span className="learner-metric-icon"><Clock3 size={18} /></span><small>UNMARKED</small><strong>{pendingRows.filter((row) => !resultBySubmission.has(row.id)).length}</strong><span>Awaiting first marking</span></article>
        <article className="learner-metric"><span className="learner-metric-icon"><ClipboardCheck size={18} /></span><small>MARKED DRAFTS</small><strong>{pendingRows.filter((row) => resultBySubmission.has(row.id)).length}</strong><span>Not yet visible to learners</span></article>
      </section>
      <section className="surface-card panel-card">
        <div className="panel-heading"><div><p className="eyebrow">WORK TO REVIEW</p><h2>Submissions</h2></div></div>
        {pendingRows.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>LEARNER</th><th>ASSESSMENT</th><th>SUBMITTED</th><th>STATUS</th><th>RESULT</th><th /></tr></thead><tbody>{pendingRows.map((row) => {
          const assignment = assignments.find((item) => item.id === row.learner_assignment_id);
          const learner = learnerRecords.find((item) => item.id === row.learner_id);
          const assessment = assessments?.find((item) => item.id === assignment?.assessment_id);
          const result = resultBySubmission.get(row.id);
          return <tr key={row.id}><td><span className="table-primary">{learner?.learner_name ?? "Learner"}</span><small className="code-cell">{learner?.learner_code ?? "—"}</small></td><td><span className="table-primary">{assessment?.title ?? "Assessment"}</span><small>{assessment?.subject ?? assessment?.kind ?? ""}</small></td><td>{row.submitted_at ? new Date(row.submitted_at).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—"}</td><td><span className={`status-chip ${result ? "status-graded" : "status-submitted"}`}>{result ? "Marked · draft" : "Awaiting marking"}</span></td><td>{result ? `${result.raw_score}/${result.max_score}` : "—"}</td><td><Link className="text-link" href={`/admin/marking/${row.id}`}>Review <ArrowUpRight size={13} /></Link></td></tr>;
        })}</tbody></table></div> : <div className="empty-state"><span className="empty-icon"><ClipboardCheck size={24} /></span><strong>Nothing is waiting to be marked</strong><p>Submitted learner work will appear here, including results saved as drafts but not yet released.</p></div>}
      </section>
    </div>
  );
}
