import { redirect } from "next/navigation";

/**
 * Backwards-compatible route.
 *
 * Learner assessment links now use /learner/assessments/[assignmentId].
 * Keep the original singular URL working so bookmarked links never 404.
 */
export default async function LegacyLearnerAssessmentPage({
  params,
}: {
  params: Promise<{ assignmentId: string }>;
}) {
  const { assignmentId } = await params;
  redirect(`/learner/assessments/${encodeURIComponent(assignmentId)}`);
}
