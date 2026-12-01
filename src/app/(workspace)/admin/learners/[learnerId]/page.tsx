import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft, ArrowUpRight, BookOpen, CalendarDays, CheckCircle2,
  ClipboardList, Clock3, Mail, Phone, Target, TrendingUp, UserRound,
} from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { ProgressChart } from "@/components/dashboard/progress-chart";
import { LearnerNotes } from "./learner-notes";
import { BaselineMarkOverride } from "./baseline-mark-override";

export const metadata: Metadata = { title: "Learner profile" };

type ResultRow = {
  submission_id: string;
  learner_id: string;
  raw_score: number;
  max_score: number;
  curved_score: number | null;
  curve_notes: string | null;
  feedback: string | null;
  released_at: string | null;
  graded_at: string;
};

type SubmissionRow = {
  id: string;
  learner_assignment_id: string;
  status: string;
  submitted_at: string | null;
  created_at: string;
};

export default async function AdminLearnerProfilePage({
  params,
}: {
  params: Promise<{ learnerId: string }>;
}) {
  await requireRole(["admin"]);
  const { learnerId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(learnerId)) notFound();

  const supabase = await createClient();
  const [learnerResult, profileResult, resultsResult, submissionsResult, notesResult, recommendationsResult, baselineMarkResult] = await Promise.all([
    supabase.from("learners").select("*").eq("id", learnerId).maybeSingle(),
    supabase.from("learner_learning_profiles").select("*").eq("learner_id", learnerId).maybeSingle(),
    supabase.from("assessment_results").select("submission_id, learner_id, raw_score, max_score, curved_score, curve_notes, feedback, released_at, graded_at").eq("learner_id", learnerId).order("graded_at", { ascending: false }).limit(40),
    supabase.from("assessment_submissions").select("id, learner_assignment_id, status, submitted_at, created_at").eq("learner_id", learnerId).order("created_at", { ascending: false }).limit(40),
    supabase.from("learner_staff_notes").select("id, title, body, pinned, created_at").eq("learner_id", learnerId).order("pinned", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("learning_recommendations").select("id, subject, topic_id, title, rationale, suggested_action, priority, status, created_at").eq("learner_id", learnerId).order("priority", { ascending: true }).order("created_at", { ascending: false }).limit(30),
    supabase.from("learner_baseline_marks").select("raw_score, max_score, feedback, recorded_at").eq("learner_id", learnerId).maybeSingle(),
  ]);

  const learner = learnerResult.data;
  if (!learner) notFound();

  const results = (resultsResult.data ?? []) as ResultRow[];
  const submissions = (submissionsResult.data ?? []) as SubmissionRow[];
  const assignmentIds = [...new Set(submissions.map((item) => item.learner_assignment_id))];

  const { data: assignments } = assignmentIds.length
    ? await supabase.from("learner_assignments").select("id, assessment_id, due_at").in("id", assignmentIds)
    : { data: [] };

  const assessmentIds = [...new Set((assignments ?? []).map((item) => item.assessment_id))];
  const { data: assessments } = assessmentIds.length
    ? await supabase.from("assessments").select("id, title, subject, kind, delivery_mode, total_marks").in("id", assessmentIds)
    : { data: [] };

  const assignmentMap = new Map((assignments ?? []).map((item) => [item.id, item]));
  const assessmentMap = new Map((assessments ?? []).map((item) => [item.id, item]));
  const resultMap = new Map(results.map((item) => [item.submission_id, item]));
  const attempts = submissions.map((submission) => {
    const assignment = assignmentMap.get(submission.learner_assignment_id);
    const assessment = assignment ? assessmentMap.get(assignment.assessment_id) : null;
    return {
      ...submission,
      assessmentTitle: assessment?.title ?? "Assessment",
      subject: assessment?.subject ?? null,
      kind: assessment?.kind ?? "assessment",
      deliveryMode: assessment?.delivery_mode ?? "pdf",
      result: resultMap.get(submission.id) ?? null,
    };
  });

  const markedResults = results.filter((item) => Number(item.max_score) > 0);
  const totalRaw = markedResults.reduce((sum, item) => sum + Number(item.raw_score), 0);
  const totalMax = markedResults.reduce((sum, item) => sum + Number(item.max_score), 0);
  const weightedAverage = totalMax > 0 ? Math.round((totalRaw / totalMax) * 100) : null;
  const openCount = submissions.filter((item) => item.status === "in_progress").length;
  const chartData = [...attempts]
    .filter((item) => item.result && Number(item.result.max_score) > 0)
    .reverse()
    .map((item, index) => ({
      label: item.assessmentTitle.length > 16 ? item.assessmentTitle.slice(0, 14) + "…" : item.assessmentTitle || `Test ${index + 1}`,
      percentage: Math.round((Number(item.result!.raw_score) / Number(item.result!.max_score)) * 100),
    }));

  const learningProfile = profileResult.data;
  const baselineMark = baselineMarkResult.data ? {
    raw_score: Number(baselineMarkResult.data.raw_score),
    max_score: Number(baselineMarkResult.data.max_score),
    feedback: baselineMarkResult.data.feedback,
    recorded_at: baselineMarkResult.data.recorded_at,
  } : null;
  const notes = notesResult.data ?? [];
  const recommendations = recommendationsResult.data ?? [];
  const topicIds = [...new Set(recommendations.map((item) => item.topic_id).filter((id): id is string => Boolean(id)))];
  const { data: topicRows } = topicIds.length
    ? await supabase.from("topics").select("id, name").in("id", topicIds)
    : { data: [] };
  const topicNames = new Map((topicRows ?? []).map((topic) => [topic.id, topic.name]));
  const initials = learner.learner_name.split(" ").filter(Boolean).slice(0, 2).map((part: string) => part[0]).join("").toUpperCase();

  return (
    <div className="page-enter admin-learner-profile">
      <Link className="back-link" href="/admin/learners"><ArrowLeft size={15} /> Back to learners</Link>

      <header className="learner-profile-hero surface-card">
        <div className="learner-profile-avatar">{initials || <UserRound size={26} />}</div>
        <div className="learner-profile-identity">
          <p className="eyebrow">LEARNER RECORD · {learner.learner_code}</p>
          <h1>{learner.learner_name}</h1>
          <p className="muted">Grade {learner.grade} · {String(learner.package_tier).toUpperCase()} package</p>
          <div className="learner-profile-tags">
            <span className={`status-chip status-${learner.account_status}`}>{String(learner.account_status).replaceAll("_", " ")}</span>
            <span className="package-chip">Enrolled {new Date(learner.created_at).toLocaleDateString("en-ZA")}</span>
          </div>
        </div>
        <div className="learner-profile-actions">
          <Link className="button button-secondary button-small" href="/admin/assessments"><BookOpen size={15} /> Assign assessment</Link>
        </div>
      </header>

      <section className="learner-metric-grid">
        <article className="learner-metric"><span className="learner-metric-icon"><Target size={18} /></span><small>WEIGHTED RAW AVERAGE</small><strong>{weightedAverage === null ? "—" : `${weightedAverage}%`}</strong><span>Across {markedResults.length} marked attempt(s)</span></article>
        <article className="learner-metric"><span className="learner-metric-icon"><ClipboardList size={18} /></span><small>ASSESSMENT ATTEMPTS</small><strong>{submissions.length}</strong><span>Submitted and active work</span></article>
        <article className="learner-metric"><span className="learner-metric-icon"><Clock3 size={18} /></span><small>IN PROGRESS</small><strong>{openCount}</strong><span>Open assessment attempt(s)</span></article>
        <article className="learner-metric"><span className="learner-metric-icon"><CheckCircle2 size={18} /></span><small>RESULTS RELEASED</small><strong>{results.filter((item) => item.released_at).length}</strong><span>Visible in learner portal</span></article>
      </section>

      <BaselineMarkOverride learnerId={learner.id} existingMark={baselineMark} />

      <section className="dashboard-grid admin-learner-overview-grid">
        <article className="surface-card panel-card">
          <div className="panel-heading"><div><p className="eyebrow">ACADEMIC PERFORMANCE</p><h2>Progress over time</h2></div><span className="panel-icon"><TrendingUp size={18} /></span></div>
          <ProgressChart data={chartData} />
        </article>

        <article className="surface-card panel-card learner-contact-card">
          <div className="panel-heading"><div><p className="eyebrow">ENROLMENT RECORD</p><h2>Learner and guardian</h2></div><span className="panel-icon"><UserRound size={18} /></span></div>
          <div className="learner-contact-list">
            <div><Mail size={15} /><span><small>LEARNER EMAIL</small><a href={`mailto:${learner.learner_email}`}>{learner.learner_email}</a></span></div>
            <div><UserRound size={15} /><span><small>PARENT / GUARDIAN</small><strong>{learner.parent_guardian_name}</strong></span></div>
            <div><Mail size={15} /><span><small>GUARDIAN EMAIL</small><a href={`mailto:${learner.parent_email}`}>{learner.parent_email}</a></span></div>
            <div><Phone size={15} /><span><small>GUARDIAN PHONE</small><a href={`tel:${learner.parent_phone}`}>{learner.parent_phone}</a></span></div>
            <div><CalendarDays size={15} /><span><small>BASELINE COMPLETED</small><strong>{learner.baseline_completed_at ? new Date(learner.baseline_completed_at).toLocaleDateString("en-ZA") : "Not completed"}</strong></span></div>
          </div>
        </article>
      </section>

      <section className="surface-card panel-card learner-learning-profile-card">
        <div className="panel-heading"><div><p className="eyebrow">LEARNER PROFILE</p><h2>Learning preferences and goals</h2></div><span className="panel-icon"><Target size={18} /></span></div>
        {learningProfile?.completed_at ? (
          <div className="learner-profile-detail-grid">
            <div><small>INTERESTS</small><div className="learner-interest-tags">{(learningProfile.interests ?? []).length ? learningProfile.interests.map((interest: string) => <span key={interest}>{interest}</span>) : <em>Not specified</em>}</div></div>
            <div><small>LEARNING PREFERENCES</small><p>{learningProfile.learning_preferences || "Not specified"}</p></div>
            <div><small>CONFIDENCE</small><p>{learningProfile.confidence_level || "Not specified"}</p></div>
            <div><small>STUDY HABITS</small><p>{learningProfile.study_habits || "Not specified"}</p></div>
            <div className="learner-profile-detail-full"><small>LEARNER GOALS</small><p>{learningProfile.goals || "Not specified"}</p></div>
            {learningProfile.answers && Object.keys(learningProfile.answers).length ? <details className="learner-profile-raw-answers learner-profile-detail-full"><summary>View full questionnaire responses</summary><pre>{JSON.stringify(learningProfile.answers, null, 2)}</pre></details> : null}
          </div>
        ) : <div className="compact-empty"><strong>Learning profile not completed.</strong><span>The learner&apos;s questionnaire responses will appear here after onboarding.</span></div>}
      </section>

      <section className="surface-card panel-card learner-analysis-panel">
        <div className="panel-heading"><div><p className="eyebrow">EVIDENCE-BASED SUPPORT</p><h2>Learning analysis and focus areas</h2></div><span className="panel-icon"><Target size={18} /></span></div>
        {recommendations.length ? (
          <div className="learner-recommendation-grid">
            {recommendations.map((item) => (
              <article className="learner-recommendation-card" key={item.id}>
                <div className="learner-recommendation-heading">
                  <span className={`recommendation-priority priority-${item.priority}`}>Priority {item.priority}</span>
                  <span className={`status-chip status-${item.status}`}>{item.status.replaceAll("_", " ")}</span>
                </div>
                <small>{item.subject ?? "General"}{item.topic_id ? ` · ${topicNames.get(item.topic_id) ?? "Topic"}` : ""}</small>
                <h3>{item.title}</h3>
                <p>{item.rationale}</p>
                <div className="learner-recommendation-action"><strong>Suggested next step</strong><span>{item.suggested_action}</span></div>
                <time dateTime={item.created_at}>Added {new Date(item.created_at).toLocaleDateString("en-ZA")}</time>
              </article>
            ))}
          </div>
        ) : (
          <div className="compact-empty">
            <strong>No focus recommendations have been generated.</strong>
            <span>MASTERY will add topic and subject focus areas when released marks provide evidence of a learning gap.</span>
          </div>
        )}
      </section>

      <section className="surface-card panel-card learner-assessment-history">
        <div className="panel-heading"><div><p className="eyebrow">ACADEMIC RECORD</p><h2>Assessment attempts and marks</h2></div><span className="panel-icon"><ClipboardList size={18} /></span></div>
        {attempts.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>ASSESSMENT</th><th>SUBJECT</th><th>STATUS</th><th>RAW MARK</th><th>MODERATED</th><th>FEEDBACK / ACTION</th></tr></thead>
              <tbody>
                {attempts.map((attempt) => (
                  <tr key={attempt.id}>
                    <td><span className="table-primary">{attempt.assessmentTitle}</span><small>{attempt.kind.replaceAll("_", " ")}</small></td>
                    <td>{attempt.subject ?? "—"}</td>
                    <td><span className={`status-chip status-${attempt.status}`}>{attempt.status.replaceAll("_", " ")}</span></td>
                    <td>{attempt.result ? `${attempt.result.raw_score}/${attempt.result.max_score} (${Math.round((Number(attempt.result.raw_score) / Math.max(1, Number(attempt.result.max_score))) * 100)}%)` : "—"}</td>
                    <td>{attempt.result?.curved_score === null || !attempt.result ? "—" : `${attempt.result.curved_score}/${attempt.result.max_score}`}</td>
                    <td>
                      {["submitted", "graded", "returned"].includes(attempt.status) ? <Link className="text-link" href={`/admin/marking/${attempt.id}`}>Review submission <ArrowUpRight size={13} /></Link> : null}
                      {attempt.result?.feedback ? <details className="learner-feedback"><summary>Read feedback</summary><p>{attempt.result.feedback}</p></details> : null}
                      {attempt.result?.released_at ? <small className="learner-release-date">Released {new Date(attempt.result.released_at).toLocaleDateString("en-ZA")}</small> : attempt.result ? <small className="learner-release-date">Staff draft · not released</small> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="compact-empty"><strong>No assessment attempts yet.</strong><span>Assignments and marks will build this academic record.</span><Link className="text-link" href="/admin/assessments">Open assessment library <ArrowUpRight size={13} /></Link></div>}
      </section>

      <LearnerNotes learnerId={learner.id} notes={notes} />
    </div>
  );
}
