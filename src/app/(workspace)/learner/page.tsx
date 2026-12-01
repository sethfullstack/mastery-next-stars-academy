import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, BookOpen, CalendarDays, CheckCircle2, ClipboardList, FileText, Target, TrendingUp } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { ProgressChart } from "@/components/dashboard/progress-chart";
import { MemoVideo } from "@/components/media/memo-video";

export const metadata: Metadata = { title: "My learning" };

type AssignmentAssessment = {
  title: string | null;
  kind: string | null;
  subject: string | null;
  duration_minutes: number | null;
};

type LearnerAssignmentRow = {
  id: string;
  status: string;
  due_at: string | null;
  assessments: AssignmentAssessment | AssignmentAssessment[] | null;
};

export default async function LearnerDashboardPage() {
  const { user } = await requireRole(["learner"]);
  const supabase = await createClient();
  const { data: learner } = await supabase.from("learners").select("id, learner_code, learner_name, grade, package_tier, onboarding_completed_at, baseline_completed_at").eq("auth_user_id", user.id).single();
  if (!learner) redirect("/login");
  if (!learner.onboarding_completed_at) redirect("/learner/onboarding");
  if (!learner.baseline_completed_at) redirect("/learner/baseline");

  const [assignmentsResult, submissionsResult, recommendationsResult, resourceAssignmentsResult, baselineMarkResult] = await Promise.all([
    supabase.from("learner_assignments").select("id, status, due_at, assessments(title, kind, subject, duration_minutes)").eq("learner_id", learner.id).in("status", ["assigned", "in_progress", "overdue"]).order("due_at", { ascending: true }).limit(50),
    supabase.from("assessment_results").select("submission_id, raw_score, max_score, curved_score, feedback, released_at, assessment_submissions(submitted_at)").eq("learner_id", learner.id).not("released_at", "is", null).order("released_at", { ascending: false }).limit(12),
    supabase.from("learning_recommendations").select("id, title, rationale, suggested_action, priority, subject").eq("learner_id", learner.id).eq("status", "open").order("priority", { ascending: true }).limit(3),
    supabase.from("learner_resource_assignments").select("resource_id").eq("learner_id", learner.id).order("assigned_at", { ascending: false }).limit(20),
    supabase.from("learner_baseline_marks").select("raw_score, max_score, feedback, recorded_at").eq("learner_id", learner.id).maybeSingle(),
  ]);

  const baselineMark = baselineMarkResult.data ? {
    raw_score: Number(baselineMarkResult.data.raw_score),
    max_score: Number(baselineMarkResult.data.max_score),
    feedback: baselineMarkResult.data.feedback,
    recorded_at: baselineMarkResult.data.recorded_at,
  } : null;
  const submissions = [...(submissionsResult.data ?? [])].reverse();
  const graphData = submissions.filter((item) => item.raw_score !== null && item.max_score && item.max_score > 0).map((item, index) => ({
    label: `Test ${index + 1}`,
    percentage: Math.round((Number(item.raw_score) / Number(item.max_score)) * 100),
  }));
  const totalRaw = submissions.reduce((sum, item) => sum + Number(item.raw_score ?? 0), 0);
  const totalMaximum = submissions.reduce((sum, item) => sum + Number(item.max_score ?? 0), 0);
  const average = totalMaximum > 0 ? Math.round((totalRaw / totalMaximum) * 100) : null;
  const assignments = (assignmentsResult.data ?? []) as unknown as LearnerAssignmentRow[];
  const recommendations = recommendationsResult.data ?? [];
  const releasedSubmissionIds = submissions.map((item) => item.submission_id);
  const [submissionDetailsResult, resourceRowsResult] = await Promise.all([
    releasedSubmissionIds.length ? supabase.from("assessment_submissions").select("id, learner_assignment_id").in("id", releasedSubmissionIds) : Promise.resolve({ data: [] }),
    resourceAssignmentsResult.data?.length ? supabase.from("learning_resources").select("id, title, description, subject, grade, bucket_id, object_path, mime_type").in("id", resourceAssignmentsResult.data.map((item) => item.resource_id)) : Promise.resolve({ data: [] }),
  ]);
  const submissionDetails = submissionDetailsResult.data ?? [];
  const assignmentIds = [...new Set(submissionDetails.map((item) => item.learner_assignment_id))];
  const { data: learnerAssignmentsForResults } = assignmentIds.length
    ? await supabase.from("learner_assignments").select("id, assessment_id").in("id", assignmentIds)
    : { data: [] };
  const assessmentIds = [...new Set((learnerAssignmentsForResults ?? []).map((item) => item.assessment_id))];
  const { data: assessmentNames } = assessmentIds.length
    ? await supabase.from("assessments").select("id, title, memo_video_url").in("id", assessmentIds)
    : { data: [] };
  const resultsWithTitles = submissions.map((result) => {
    const submission = submissionDetails.find((item) => item.id === result.submission_id);
    const assignment = learnerAssignmentsForResults?.find((item) => item.id === submission?.learner_assignment_id);
    const assessment = assessmentNames?.find((item) => item.id === assignment?.assessment_id);
    return { ...result, title: assessment?.title ?? "Assessment", memoVideoUrl: assessment?.memo_video_url ?? null };
  });
  const resources = await Promise.all((resourceRowsResult.data ?? []).map(async (resource) => {
    const { data } = await supabase.storage.from(resource.bucket_id).createSignedUrl(resource.object_path, 600);
    return { ...resource, url: data?.signedUrl ?? null };
  }));

  return (
    <div className="page-enter learner-page">
      <div className="learner-welcome"><div><p className="eyebrow">YOUR ACADEMIC JOURNEY</p><h1>Welcome back, {learner.learner_name.split(" ")[0]}.</h1><p className="muted">Every concept understood and every problem attempted moves you forward.</p></div><div className="learner-id-card"><small>YOUR MASTERY ID</small><strong>{learner.learner_code}</strong><span>GRADE {learner.grade} · {learner.package_tier.toUpperCase()}</span></div></div>

      <section className="learner-metric-grid">
        <article className="learner-metric"><span className="learner-metric-icon"><Target size={18} /></span><small>RAW ASSESSMENT AVERAGE</small><strong>{average === null ? "—" : `${average}%`}</strong><span>{average === null ? "Your first graded results will appear here" : "Across released assessments"}</span></article>
        <article className="learner-metric"><span className="learner-metric-icon"><ClipboardList size={18} /></span><small>OPEN TASKS</small><strong>{assignments.length}</strong><span>Assignments requiring attention</span></article>
        <article className="learner-metric"><span className="learner-metric-icon"><CheckCircle2 size={18} /></span><small>ASSESSED</small><strong>{submissions.length}</strong><span>Results released to your portal</span></article>
      </section>

      {baselineMark ? (
        <section className="surface-card panel-card learner-baseline-result">
          <div className="panel-heading"><div><p className="eyebrow">BASELINE · STAFF-RECORDED RESULT</p><h2>Your starting-point mark</h2></div><span className="panel-icon"><Target size={18} /></span></div>
          <div className="learner-baseline-result-score"><strong>{baselineMark.raw_score}/{baselineMark.max_score}</strong><span>{Math.round((baselineMark.raw_score / baselineMark.max_score) * 100)}%</span></div>
          <p className="muted">Recorded by Next Stars Academy on {new Date(baselineMark.recorded_at).toLocaleDateString("en-ZA")}.</p>
          {baselineMark.feedback ? <div className="learner-baseline-feedback"><strong>Academy feedback</strong><p>{baselineMark.feedback}</p></div> : null}
        </section>
      ) : null}

      <section className="dashboard-grid learner-dashboard-grid">
        <article className="surface-card panel-card progress-panel"><div className="panel-heading"><div><p className="eyebrow">PERFORMANCE OVER TIME</p><h2>Your progress</h2></div><span className="panel-icon"><TrendingUp size={18} /></span></div><ProgressChart data={graphData} /></article>
        <article className="surface-card panel-card task-panel"><div className="panel-heading"><div><p className="eyebrow">NEXT STEPS</p><h2>My assignments</h2></div><span className="panel-icon"><CalendarDays size={18} /></span></div>
          {assignments.length ? <div className="assignment-list">{assignments.map((item) => {
            const relation = Array.isArray(item.assessments) ? item.assessments[0] : item.assessments;
            return <Link href={`/learner/assessments/${item.id}`} className="assignment-row" key={item.id}>
              <span className="assignment-list-icon"><BookOpen size={17} /></span>
              <span className="assignment-list-copy"><strong>{relation?.title ?? "Learning task"}</strong><small>{relation?.subject ?? relation?.kind ?? "Assignment"}</small></span>
              <span className={`status-chip status-${item.status}`}>{item.status.replaceAll("_", " ")}</span>
              <ArrowUpRight size={14} className="assignment-open-icon" />
            </Link>;
          })}</div> : <div className="compact-empty"><strong>You&apos;re all caught up.</strong><span>New assignments will appear here.</span></div>}
        </article>
      </section>

      <section className="surface-card panel-card learner-results-panel"><div className="panel-heading"><div><p className="eyebrow">MARKED AND RELEASED</p><h2>Assessment results</h2></div><span className="panel-icon"><ClipboardList size={18} /></span></div>
        {resultsWithTitles.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>ASSESSMENT</th><th>RAW MARK</th><th>ADJUSTED MARK</th><th>FEEDBACK</th><th>SOLUTIONS</th><th>MEMO</th></tr></thead><tbody>{resultsWithTitles.map((result) => <tr key={result.submission_id}><td><span className="table-primary">{result.title}</span><small>{new Date(result.released_at ?? "").toLocaleDateString("en-ZA")}</small></td><td>{result.raw_score}/{result.max_score}</td><td>{result.curved_score === null ? "—" : `${result.curved_score}/${result.max_score}`}</td><td>{result.feedback ? <details className="learner-feedback"><summary>Read feedback</summary><p>{result.feedback}</p></details> : "—"}</td><td><Link className="text-link" href={`/learner/solutions/${result.submission_id}`}>View solutions <ArrowUpRight size={13} /></Link></td><td>{result.memoVideoUrl ? <details className="learner-feedback"><summary>Watch explanation</summary><MemoVideo url={result.memoVideoUrl} title={`${result.title} memo`} /></details> : "—"}</td></tr>)}</tbody></table></div> : <div className="compact-empty"><strong>Your released results will appear here.</strong><span>Detailed feedback becomes visible when the academy releases your marks.</span></div>}
      </section>

      <section className="surface-card panel-card learner-resources-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR STUDY LIBRARY</p><h2>Assigned resources</h2></div><span className="panel-icon"><FileText size={18} /></span></div>
        {resources.length ? <div className="resource-card-grid">{resources.map((resource) => <article className="resource-card" key={resource.id}><span className="resource-file-type"><FileText size={14} /> {resource.mime_type === "application/pdf" ? "PDF RESOURCE" : "IMAGE RESOURCE"}</span><h3>{resource.title}</h3><p>{resource.description ?? resource.subject ?? "Learning material"}</p>{resource.url ? <a className="text-link" href={resource.url} target="_blank" rel="noreferrer">Open material <ArrowUpRight size={13} /></a> : <small>File unavailable</small>}</article>)}</div> : <div className="compact-empty"><strong>No resources assigned yet.</strong><span>Worksheets, PDFs and project briefs from the academy will appear here.</span></div>}
      </section>

      <section className="surface-card recommendations-panel"><div className="panel-heading"><div><p className="eyebrow">PERSONALISED LEARNING</p><h2>Suggested focus areas</h2></div><span className="panel-icon"><Target size={18} /></span></div>
        {recommendations.length ? <div className="recommendation-grid">{recommendations.map((item) => <article className="recommendation-card" key={item.id}><span className="recommendation-subject">{item.subject ?? "LEARNING FOCUS"}</span><h3>{item.title}</h3><p>{item.rationale}</p><small>{item.suggested_action}</small></article>)}</div> : <div className="recommendation-empty"><span>✦</span><div><strong>Your learning recommendations will grow with your results.</strong><p>After assessments are marked, the academy can identify topic-level gaps and recommend targeted practice.</p></div><ArrowUpRight size={17} /></div>}
      </section>
    </div>
  );
}
