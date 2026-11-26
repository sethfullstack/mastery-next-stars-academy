import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { AssessmentRunner } from "./assessment-runner";

type PageProps = { params: Promise<{ assignmentId: string }> };

export default async function AssessmentAttemptPage({ params }: PageProps) {
  const { assignmentId } = await params;
  const { user } = await requireRole(["learner"]);
  const supabase = await createClient();
  const { data: learner } = await supabase.from("learners").select("id, onboarding_completed_at").eq("auth_user_id", user.id).single();
  if (!learner) redirect("/login");
  if (!learner.onboarding_completed_at) redirect("/learner/onboarding");

  const { data: assignment } = await supabase
    .from("learner_assignments")
    .select("id, assessment_id, learner_id, status, assessments!inner(id, title, subject, kind, status)")
    .eq("id", assignmentId)
    .eq("learner_id", learner.id)
    .single();
  if (!assignment || assignment.status === "cancelled") notFound();

  const { data: submissionData, error: startError } = await supabase.rpc("start_assessment", { p_learner_assignment_id: assignment.id });
  if (startError || !submissionData) {
    return <div className="surface-card waiting-card page-enter"><p className="eyebrow">ASSESSMENT NOT AVAILABLE</p><h2>We couldn't start this assessment.</h2><p>{startError?.message ?? "Please check your assignment or contact the academy."}</p></div>;
  }
  const submissionId = submissionData as string;
  const [{ data: submission }, { data: questions }, { data: existingResponses }, { data: uploadedFiles }] = await Promise.all([
    supabase.from("assessment_submissions").select("id, deadline_at, status").eq("id", submissionId).single(),
    supabase.from("assessment_questions").select("id, position, kind, prompt, marks, config, media_paths").eq("assessment_id", assignment.assessment_id).order("position", { ascending: true }),
    supabase.from("assessment_responses").select("question_id, answer").eq("submission_id", submissionId),
    supabase.from("submission_files").select("id, original_filename, question_id").eq("submission_id", submissionId),
  ]);
  if (!submission || submission.status !== "in_progress") redirect(assignment.assessments.kind === "baseline" ? "/learner/baseline" : "/learner");

  const questionIds = (questions ?? []).map((question) => question.id);
  const { data: options } = questionIds.length
    ? await supabase.from("assessment_question_options").select("id, question_id, position, option_text").in("question_id", questionIds).order("position", { ascending: true })
    : { data: [] as { id: string; question_id: string; position: number; option_text: string }[] };

  const hydratedQuestions = await Promise.all((questions ?? []).map(async (question) => {
    const mediaPaths = question.media_paths ?? [];
    const media = await Promise.all(mediaPaths.map(async (path) => {
      const { data } = await supabase.storage.from("assessment-assets").createSignedUrl(path, 900);
      return data?.signedUrl ? { url: data.signedUrl, type: path.toLowerCase().endsWith(".pdf") ? "pdf" as const : "image" as const } : null;
    }));
    return {
      id: question.id,
      position: question.position,
      kind: question.kind,
      prompt: question.prompt,
      marks: Number(question.marks),
      config: question.config as Record<string, unknown>,
      media: media.filter((asset): asset is { url: string; type: "pdf" | "image" } => asset !== null),
      options: (options ?? []).filter((option) => option.question_id === question.id).map(({ id, option_text, position }) => ({ id, option_text, position })),
    };
  }));

  const savedAnswers = Object.fromEntries((existingResponses ?? []).map((response) => [response.question_id, response.answer]));
  const assessment = assignment.assessments as unknown as { title: string; subject: string | null; kind: string };
  return (
    <AssessmentRunner
      title={assessment.title}
      subject={assessment.subject}
      kind={assessment.kind}
      submissionId={submissionId}
      deadlineAt={submission.deadline_at}
      questions={hydratedQuestions as Parameters<typeof AssessmentRunner>[0]["questions"]}
      savedAnswers={savedAnswers as Parameters<typeof AssessmentRunner>[0]["savedAnswers"]}
      existingFiles={uploadedFiles ?? []}
    />
  );
}
