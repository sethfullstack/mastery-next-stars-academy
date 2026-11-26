
import { notFound, redirect } from "next/navigation";
import type { ComponentProps } from "react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { AssessmentRunner } from "./assessment-runner";

type PageProps = {
  params: Promise<{
    assignmentId: string;
  }>;
};

type AssessmentSummary = {
  id: string;
  title: string;
  subject: string | null;
  kind: string;
  status: string;
};

type AssessmentQuestionRecord = {
  id: string;
  position: number;
  kind:
    | "single_choice"
    | "multiple_choice"
    | "ordering"
    | "short_answer"
    | "long_answer"
    | "file_upload";
  prompt: string;
  marks: number;
  config: Record<string, unknown> | null;
  media_paths: string[] | null;
};

type AssessmentOptionRecord = {
  id: string;
  question_id: string;
  position: number;
  option_text: string;
};

type AssessmentResponseRecord = {
  question_id: string;
  answer: unknown;
};

type SubmissionFileRecord = {
  id: string;
  original_filename: string;
  question_id: string | null;
};

type RunnerProps = ComponentProps<typeof AssessmentRunner>;

export default async function AssessmentAttemptPage({
  params,
}: PageProps) {
  // ==========================================
  // 1. IDENTIFY THE LEARNER AND ASSIGNMENT
  // ==========================================

  const { assignmentId } = await params;

  const { user } = await requireRole(["learner"]);

  const supabase = await createClient();

  const { data: learner, error: learnerError } = await supabase
    .from("learners")
    .select("id, onboarding_completed_at")
    .eq("auth_user_id", user.id)
    .single();

  if (learnerError || !learner) {
    redirect("/login");
  }

  if (!learner.onboarding_completed_at) {
    redirect("/learner/onboarding");
  }

  // ==========================================
  // 2. FETCH THE LEARNER'S ASSIGNMENT
  // ==========================================

  const { data: assignment, error: assignmentError } =
    await supabase
      .from("learner_assignments")
      .select(`
        id,
        assessment_id,
        learner_id,
        status,
        assessments!inner (
          id,
          title,
          subject,
          kind,
          status
        )
      `)
      .eq("id", assignmentId)
      .eq("learner_id", learner.id)
      .single();

  if (assignmentError || !assignment) {
    notFound();
  }

  if (assignment.status === "cancelled") {
    notFound();
  }

  // IMPORTANT:
  // Supabase returns the joined assessments relationship
  // as an array in this query. We must extract the record
  // before accessing title, kind, subject or status.

  const assessmentRows =
    assignment.assessments as unknown as AssessmentSummary[];

  const assessment = assessmentRows[0];

  if (!assessment) {
    notFound();
  }

  // ==========================================
  // 3. START OR RESUME THE ASSESSMENT
  // ==========================================

  const {
    data: submissionData,
    error: startError,
  } = await supabase.rpc("start_assessment", {
    p_learner_assignment_id: assignment.id,
  });

  if (startError || !submissionData) {
    return (
      <div className="surface-card waiting-card page-enter">
        <p className="eyebrow">ASSESSMENT NOT AVAILABLE</p>

        <h2>We couldn't start this assessment.</h2>

        <p>
          {startError?.message ??
            "Please check your assignment or contact the academy."}
        </p>
      </div>
    );
  }

  const submissionId = submissionData as string;

  // ==========================================
  // 4. FETCH SUBMISSION AND QUESTION DATA
  // ==========================================

  const [
    { data: submission },
    { data: questionData },
    { data: responseData },
    { data: fileData },
  ] = await Promise.all([
    supabase
      .from("assessment_submissions")
      .select("id, deadline_at, status")
      .eq("id", submissionId)
      .single(),

    supabase
      .from("assessment_questions")
      .select(`
        id,
        position,
        kind,
        prompt,
        marks,
        config,
        media_paths
      `)
      .eq("assessment_id", assignment.assessment_id)
      .order("position", { ascending: true }),

    supabase
      .from("assessment_responses")
      .select("question_id, answer")
      .eq("submission_id", submissionId),

    supabase
      .from("submission_files")
      .select("id, original_filename, question_id")
      .eq("submission_id", submissionId),
  ]);

  if (!submission || submission.status !== "in_progress") {
    redirect(
      assessment.kind === "baseline"
        ? "/learner/baseline"
        : "/learner"
    );
  }

  // Explicit local types for reliable TypeScript checking.

  const questions =
    (questionData ?? []) as AssessmentQuestionRecord[];

  const existingResponses =
    (responseData ?? []) as AssessmentResponseRecord[];

  const uploadedFiles =
    (fileData ?? []) as SubmissionFileRecord[];

  // ==========================================
  // 5. FETCH QUESTION OPTIONS
  // ==========================================

  const questionIds: string[] = questions.map(
    (question) => question.id
  );

  let optionRecords: AssessmentOptionRecord[] = [];

  if (questionIds.length > 0) {
    const { data: optionData, error: optionError } =
      await supabase
        .from("assessment_question_options")
        .select("id, question_id, position, option_text")
        .in("question_id", questionIds)
        .order("position", { ascending: true });

    if (optionError) {
      return (
        <div className="surface-card waiting-card page-enter">
          <p className="eyebrow">ASSESSMENT ERROR</p>
          <h2>We couldn't load the assessment options.</h2>
          <p>Please contact the academy for assistance.</p>
        </div>
      );
    }

    optionRecords =
      (optionData ?? []) as AssessmentOptionRecord[];
  }

  // ==========================================
  // 6. GENERATE SECURE MEDIA URLS
  // ==========================================

  const hydratedQuestions = await Promise.all(
    questions.map(async (question) => {
      // Explicitly typed paths prevent implicit-any errors.

      const mediaPaths: string[] = Array.isArray(
        question.media_paths
      )
        ? question.media_paths.filter(
            (path: unknown): path is string =>
              typeof path === "string"
          )
        : [];

      const mediaResults = await Promise.all(
        mediaPaths.map(async (path: string) => {
          const { data, error } = await supabase.storage
            .from("assessment-assets")
            .createSignedUrl(path, 900);

          if (error || !data?.signedUrl) {
            return null;
          }

          const isPdf = path.toLowerCase().endsWith(".pdf");

          return {
            url: data.signedUrl,
            type: isPdf ? "pdf" as const : "image" as const,
          };
        })
      );

      const media = mediaResults.filter(
        (
          asset
        ): asset is {
          url: string;
          type: "pdf" | "image";
        } => asset !== null
      );

      const options = optionRecords
        .filter(
          (option) => option.question_id === question.id
        )
        .map((option) => ({
          id: option.id,
          option_text: option.option_text,
          position: option.position,
        }));

      return {
        id: question.id,
        position: question.position,
        kind: question.kind,
        prompt: question.prompt,
        marks: Number(question.marks),
        config:
          question.config ?? ({} as Record<string, unknown>),
        media,
        options,
      };
    })
  );

  // ==========================================
  // 7. RESTORE PREVIOUSLY SAVED ANSWERS
  // ==========================================

  const savedAnswers = Object.fromEntries(
    existingResponses.map((response) => [
      response.question_id,
      response.answer,
    ])
  );

  // ==========================================
  // 8. RENDER THE ASSESSMENT RUNNER
  // ==========================================

  return (
    <AssessmentRunner
      title={assessment.title}
      subject={assessment.subject}
      kind={assessment.kind}
      submissionId={submissionId}
      deadlineAt={submission.deadline_at}
      questions={
        hydratedQuestions as RunnerProps["questions"]
      }
      savedAnswers={
        savedAnswers as RunnerProps["savedAnswers"]
      }
      existingFiles={
        uploadedFiles as RunnerProps["existingFiles"]
      }
    />
  );
}
