import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, Lightbulb } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Assessment solutions" };

type ReleasedSolution = { question_id: string; position: number; expected_answer: string | null; explanation: string | null; rubric: Record<string, unknown> | null; correct_option_ids: string[]; correct_order: string[] };

export default async function SolutionsPage({ params }: { params: Promise<{ submissionId: string }> }) {
  const { user } = await requireRole(["learner"]);
  const { submissionId } = await params;
  const supabase = await createClient();
  const { data: learner } = await supabase.from("learners").select("id").eq("auth_user_id", user.id).single();
  if (!learner) notFound();
  const { data: submission } = await supabase.from("assessment_submissions").select("id, learner_assignment_id, learner_id").eq("id", submissionId).eq("learner_id", learner.id).single();
  if (!submission) notFound();
  const { data: solutionRows, error } = await supabase.rpc("get_released_assessment_solutions", { p_submission_id: submissionId });
  if (error || !solutionRows?.length) notFound();
  const solutions = solutionRows as ReleasedSolution[];
  const questionIds = solutions.map((item) => item.question_id);
  const [{ data: questions }, { data: options }, { data: assignment }] = await Promise.all([
    supabase.from("assessment_questions").select("id, position, prompt, kind, marks").in("id", questionIds).order("position"),
    supabase.from("assessment_question_options").select("id, question_id, option_text, position").in("question_id", questionIds).order("position"),
    supabase.from("learner_assignments").select("assessment_id").eq("id", submission.learner_assignment_id).single(),
  ]);
  if (!questions || !assignment) notFound();
  const { data: assessment } = await supabase.from("assessments").select("title").eq("id", assignment.assessment_id).single();
  const optionsForQuestion = (questionId: string) => (options ?? []).filter((option) => option.question_id === questionId);

  return <div className="page-enter learner-page">
    <Link className="back-link" href="/learner"><ArrowLeft size={15} /> Back to my learning</Link>
    <div className="page-heading"><p className="eyebrow">RELEASED SOLUTIONS</p><h1>{assessment?.title ?? "Assessment solutions"}</h1><p className="muted">Use the worked answers and explanations to review your approach and plan your next attempt.</p></div>
    {questions.map((question, index) => {
      const solution = solutions.find((item) => item.question_id === question.id);
      const questionOptions = optionsForQuestion(question.id);
      const correctOptions = questionOptions.filter((option) => solution?.correct_option_ids?.includes(option.id));
      const orderedOptions = solution?.correct_order?.map((id) => questionOptions.find((option) => option.id === id)?.option_text ?? id) ?? [];
      return <article className="surface-card learner-solution-card" key={question.id}>
        <header><span className="question-editor-number">{String(index + 1).padStart(2, "0")}</span><div><strong>Question {index + 1}</strong><small>{question.marks} marks</small></div><span className="solution-released-chip"><CheckCircle2 size={13} /> Released</span></header>
        <h2>{question.prompt}</h2>
        {correctOptions.length ? <div className="solution-answer"><small>ANSWER</small>{correctOptions.map((option) => <p key={option.id}>{option.option_text}</p>)}</div> : null}
        {orderedOptions.length ? <div className="solution-answer"><small>CORRECT ORDER</small><ol>{orderedOptions.map((option, optionIndex) => <li key={`${optionIndex}-${option}`}>{option}</li>)}</ol></div> : null}
        {solution?.expected_answer ? <div className="solution-answer"><small>MODEL ANSWER</small><p>{solution.expected_answer}</p></div> : null}
        {solution?.explanation ? <div className="solution-explanation"><Lightbulb size={16} /><div><strong>Explanation</strong><p>{solution.explanation}</p></div></div> : null}
        {solution?.rubric && Object.keys(solution.rubric).length ? <details className="marking-memo"><summary>Marking criteria</summary><pre>{JSON.stringify(solution.rubric, null, 2)}</pre></details> : null}
      </article>;
    })}
  </div>;
}
