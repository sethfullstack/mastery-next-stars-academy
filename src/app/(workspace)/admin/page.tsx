import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, ClipboardCheck, GraduationCap, Plus, Users, Clock3 } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Academy overview" };

export default async function AdminDashboardPage() {
  const { profile } = await requireRole(["admin", "educator"]);
  const supabase = await createClient();
  const [learners, activeAssignments, ungraded, recent, resultRowsResult, recommendationsResult] = await Promise.all([
    supabase.from("learners").select("id", { count: "exact", head: true }).eq("account_status", "active"),
    supabase.from("learner_assignments").select("id", { count: "exact", head: true }).in("status", ["assigned", "in_progress"]),
    supabase.from("assessment_submissions").select("id", { count: "exact", head: true }).in("status", ["submitted", "graded"]),
    supabase.from("learners").select("id, learner_code, learner_name, grade, package_tier, created_at").order("created_at", { ascending: false }).limit(5),
    supabase.from("assessment_results").select("submission_id, learner_id, raw_score, max_score, curved_score, released_at, graded_at").order("graded_at", { ascending: false }).limit(8),
    supabase.from("learning_recommendations").select("id, learner_id, subject, title, rationale, priority").eq("status", "open").order("priority", { ascending: true }).limit(6),
  ]);

  const recentResults = resultRowsResult.data ?? [];
  const recentSubmissionIds = recentResults.map((row) => row.submission_id);
  const resultLearnerIds = [...new Set([...recentResults.map((row) => row.learner_id), ...(recommendationsResult.data ?? []).map((item) => item.learner_id)])];
  const [submissionDetailsResult, learnerDetailsResult] = await Promise.all([
    recentSubmissionIds.length ? supabase.from("assessment_submissions").select("id, learner_assignment_id").in("id", recentSubmissionIds) : Promise.resolve({ data: [] }),
    resultLearnerIds.length ? supabase.from("learners").select("id, learner_name, learner_code").in("id", resultLearnerIds) : Promise.resolve({ data: [] }),
  ]);
  const submissionDetails = submissionDetailsResult.data ?? [];
  const assignmentIds = [...new Set(submissionDetails.map((item) => item.learner_assignment_id))];
  const { data: resultAssignments } = assignmentIds.length ? await supabase.from("learner_assignments").select("id, assessment_id").in("id", assignmentIds) : { data: [] };
  const resultAssessmentIds = [...new Set((resultAssignments ?? []).map((item) => item.assessment_id))];
  const { data: resultAssessments } = resultAssessmentIds.length ? await supabase.from("assessments").select("id, title, kind").in("id", resultAssessmentIds) : { data: [] };
  const people = learnerDetailsResult.data ?? [];
  const markedRows = recentResults.map((result) => {
    const submission = submissionDetails.find((item) => item.id === result.submission_id);
    const assignment = resultAssignments?.find((item) => item.id === submission?.learner_assignment_id);
    const assessment = resultAssessments?.find((item) => item.id === assignment?.assessment_id);
    const learner = people.find((item) => item.id === result.learner_id);
    return { ...result, assessmentTitle: assessment?.title ?? "Assessment", assessmentKind: assessment?.kind ?? "assessment", learnerName: learner?.learner_name ?? "Learner", learnerCode: learner?.learner_code ?? "—" };
  });
  const recommendations = recommendationsResult.data ?? [];

  const metrics = [
    { label: "Active learners", value: learners.count ?? 0, icon: Users, note: "Enrolled learner accounts" },
    { label: "Open assignments", value: activeAssignments.count ?? 0, icon: ClipboardCheck, note: "Assigned or in progress" },
    { label: "Awaiting marking", value: ungraded.count ?? 0, icon: Clock3, note: "Submitted or draft-marked work" },
  ];

  return (
    <div className="page-enter">
      <div className="page-heading page-heading-between"><div><p className="eyebrow">ACADEMY CONTROL CENTRE</p><h1>Good day, {profile.full_name.split(" ")[0]}.</h1><p className="muted">A clear view of learner activity, academic work and what needs attention.</p></div><Link href="/admin/learners/new" className="button button-primary"><Plus size={17} /> Create learner</Link></div>

      <section className="metric-grid">
        {metrics.map(({ label, value, icon: Icon, note }) => <article className="metric-card" key={label}><div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon size={18} /></span></div><strong className="metric-value">{value.toLocaleString("en-ZA")}</strong><small>{note}</small></article>)}
      </section>

      <section className="dashboard-grid admin-grid">
        <article className="surface-card panel-card">
          <div className="panel-heading"><div><p className="eyebrow">RECENT ENROLMENTS</p><h2>Latest learners</h2></div><div className="panel-heading-actions">{profile.role === "admin" ? <Link className="text-link" href="/admin/learners">View all learners <ArrowUpRight size={14} /></Link> : null}<Link className="text-link" href="/admin/learners/new">Add learner <ArrowUpRight size={14} /></Link></div></div>
          {recent.data?.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Learner</th><th>Grade</th><th>Package</th><th>MASTERY ID</th></tr></thead><tbody>{recent.data.map((learner) => <tr key={learner.id}><td>{profile.role === "admin" ? <Link className="table-primary learner-directory-link" href={`/admin/learners/${learner.id}`}>{learner.learner_name}<ArrowUpRight size={13} /></Link> : <span className="table-primary">{learner.learner_name}</span>}<small>{new Date(learner.created_at).toLocaleDateString("en-ZA")}</small></td><td>Grade {learner.grade}</td><td><span className="package-chip">{learner.package_tier}</span></td><td className="code-cell">{learner.learner_code}</td></tr>)}</tbody></table></div> : <div className="empty-state"><span className="empty-icon"><GraduationCap size={23} /></span><strong>No learners yet</strong><p>Create your first learner account to start building the academy portal.</p><Link href="/admin/learners/new" className="button button-secondary button-small">Create learner</Link></div>}
        </article>

        <article className="surface-card panel-card quick-panel">
          <p className="eyebrow">QUICK ACTIONS</p><h2>Keep the academy moving.</h2>
          <Link href="/admin/learners/new" className="quick-action"><span className="quick-action-icon"><Users size={18} /></span><span><strong>Create learner account</strong><small>Issue an ID and send a secure invitation.</small></span><ArrowUpRight size={16} /></Link>
          <Link href="/admin/assessments" className="quick-action"><span className="quick-action-icon"><ClipboardCheck size={18} /></span><span><strong>Manage assessments</strong><small>Prepare quizzes, tests and problem sets.</small></span><ArrowUpRight size={16} /></Link>
          <div className="academy-note"><span className="academy-note-mark">N</span><span><strong>Next Stars Academy</strong><small>Learn. Retrieve. Implement. Integrate. Master.</small></span></div>
        </article>
      </section>

      <section className="dashboard-grid admin-analysis-grid">
        <article className="surface-card panel-card"><div className="panel-heading"><div><p className="eyebrow">ASSESSMENT RECORDS</p><h2>Latest marks</h2></div><Link href="/admin/marking" className="text-link">Open marking <ArrowUpRight size={13} /></Link></div>
          {markedRows.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>LEARNER</th><th>ASSESSMENT</th><th>RAW MARK</th><th>ADJUSTED</th><th>RELEASE</th></tr></thead><tbody>{markedRows.map((row) => <tr key={row.submission_id}><td><span className="table-primary">{row.learnerName}</span><small className="code-cell">{row.learnerCode}</small></td><td><span className="table-primary">{row.assessmentTitle}</span><small>{String(row.assessmentKind).replaceAll("_", " ")}</small></td><td>{row.raw_score}/{row.max_score}</td><td>{row.curved_score === null ? "—" : `${row.curved_score}/${row.max_score}`}</td><td><span className={`status-chip ${row.released_at ? "status-graded" : "status-submitted"}`}>{row.released_at ? "Released" : "Draft"}</span></td></tr>)}</tbody></table></div> : <div className="compact-empty"><strong>No marked assessments yet.</strong><span>Raw marks and moderated results will be recorded here.</span></div>}
        </article>
        <article className="surface-card panel-card"><div className="panel-heading"><div><p className="eyebrow">LEARNER INSIGHTS</p><h2>Suggested focus areas</h2></div><span className="panel-icon"><ClipboardCheck size={18} /></span></div>
          {recommendations.length ? <div className="admin-recommendation-list">{recommendations.map((item) => { const learner = people.find((person) => person.id === item.learner_id); return <div className="admin-recommendation-row" key={item.id}><span className={`priority-chip priority-${item.priority}`}>P{item.priority}</span><div><strong>{item.title}</strong><small>{learner?.learner_name ?? "Learner"} · {item.subject ?? "Learning"}</small><p>{item.rationale}</p></div></div>; })}</div> : <div className="compact-empty"><strong>No open focus flags.</strong><span>Released results below the academy&apos;s formative threshold generate recommendations. Tag questions to identify topic-level gaps.</span></div>}
        </article>
      </section>
    </div>
  );
}
