"use client";

import { useActionState } from "react";
import { CheckCircle2, Save } from "lucide-react";
import { recordManualBaselineMark, type BaselineMarkState } from "./actions";

type ExistingMark = {
  raw_score: number;
  max_score: number;
  feedback: string | null;
  recorded_at: string;
};

export function BaselineMarkOverride({
  learnerId,
  existingMark,
}: {
  learnerId: string;
  existingMark: ExistingMark | null;
}) {
  const [state, action, pending] = useActionState<BaselineMarkState, FormData>(recordManualBaselineMark, {});

  return (
    <section className="surface-card panel-card baseline-override-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">ADMINISTRATOR OVERRIDE</p>
          <h2>Record baseline mark and unlock learner</h2>
          <p className="muted">
            Use this when a learner cannot submit their baseline paper. The mark is recorded as staff-entered evidence, not as a learner submission.
          </p>
        </div>
        <span className="panel-icon"><CheckCircle2 size={18} /></span>
      </div>

      {existingMark ? (
        <div className="notice notice-success" role="status">
          <div className="notice-title"><CheckCircle2 size={17} /> Staff-entered baseline mark on record</div>
          <p>
            {existingMark.raw_score}/{existingMark.max_score} ({Math.round((existingMark.raw_score / existingMark.max_score) * 100)}%) · Recorded {new Date(existingMark.recorded_at).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" })}
          </p>
          <p>Saving below will update this mark and its learner-visible feedback.</p>
        </div>
      ) : null}

      <form action={action} className="baseline-override-form">
        <input type="hidden" name="learnerId" value={learnerId} />
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="baselineRawScore">Learner&apos;s baseline mark</label>
            <input className="text-input" id="baselineRawScore" name="rawScore" type="number" min="0" step="0.01" defaultValue={existingMark?.raw_score ?? ""} placeholder="e.g. 72" required />
          </div>
          <div className="form-field">
            <label htmlFor="baselineMaxScore">Maximum mark</label>
            <input className="text-input" id="baselineMaxScore" name="maxScore" type="number" min="0.01" step="0.01" defaultValue={existingMark?.max_score ?? 100} required />
          </div>
          <div className="form-field form-field-full">
            <label htmlFor="baselineFeedback">Feedback visible to the learner (optional)</label>
            <textarea className="text-input text-area" id="baselineFeedback" name="feedback" rows={3} maxLength={5000} defaultValue={existingMark?.feedback ?? ""} placeholder="Add diagnostic feedback or next steps." />
          </div>
        </div>

        {state.error ? <div className="notice notice-error" role="alert">{state.error}</div> : null}
        {state.success ? <div className="notice notice-success" role="status"><CheckCircle2 size={15} /> {state.success}</div> : null}

        <div className="form-actions">
          <p>Saving a mark unlocks the learner dashboard and cancels unfinished baseline assignments. It does not mark their learning questionnaire as completed; if they have not completed it, the profile remains clearly marked as incomplete in the admin record.</p>
          <button className="button button-primary" type="submit" disabled={pending}>
            <Save size={16} /> {pending ? "Saving baseline mark…" : existingMark ? "Update mark and access" : "Save mark and unlock learner"}
          </button>
        </div>
      </form>
    </section>
  );
}
