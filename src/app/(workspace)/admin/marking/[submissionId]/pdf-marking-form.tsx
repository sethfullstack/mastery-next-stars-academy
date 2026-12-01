
"use client";

import { useActionState } from "react";
import { CheckCircle2, Save } from "lucide-react";

import {
  gradePdfSubmission,
  type PdfMarkingState,
} from "./pdf-marking-actions";

const initialState: PdfMarkingState = {};

type ExistingResult = {
  raw_score: number;
  max_score: number;
  curved_score: number | null;
  curve_notes: string | null;
  feedback: string | null;
  released_at: string | null;
} | null;

export function PdfMarkingForm({
  submissionId,
  maxScore,
  existingResult,
}: {
  submissionId: string;
  maxScore: number;
  existingResult: ExistingResult;
}) {
  const [state, action, pending] = useActionState(
    gradePdfSubmission,
    initialState
  );

  return (
    <form
      action={action}
      className="surface-card marking-form pdf-marking-form"
    >
      <input
        type="hidden"
        name="submissionId"
        value={submissionId}
      />

      <div className="marking-total">
        <div>
          <small>ASSESSMENT TOTAL</small>
          <strong>
            {maxScore} <span>marks</span>
          </strong>
        </div>

        <p>
          Assess the learner&apos;s full written submission
          and record the overall result.
        </p>
      </div>

      <div className="form-grid marking-summary-fields">

        <div className="form-field form-field-full">
          <label htmlFor="rawScore">Raw mark awarded</label>
          <input
            className="text-input"
            id="rawScore"
            name="rawScore"
            type="number"
            min="0"
            max={maxScore}
            step="0.5"
            defaultValue={existingResult?.raw_score ?? ""}
            required
          />
          <small>
            Original mark before any moderation.
          </small>
        </div>

        <div className="form-field">
          <label htmlFor="curvedScore">
            Moderated mark (optional)
          </label>
          <input
            className="text-input"
            id="curvedScore"
            name="curvedScore"
            type="number"
            min="0"
            max={maxScore}
            step="0.5"
            defaultValue={existingResult?.curved_score ?? ""}
            placeholder="Leave blank to use raw mark"
          />
        </div>

        <div className="form-field">
          <label htmlFor="curveNotes">
            Moderation notes
          </label>
          <input
            className="text-input"
            id="curveNotes"
            name="curveNotes"
            maxLength={2000}
            defaultValue={existingResult?.curve_notes ?? ""}
            placeholder="Reason for adjustment"
          />
        </div>

        <div className="form-field form-field-full">
          <label htmlFor="feedback">
            Overall learner feedback
          </label>
          <textarea
            className="text-input text-area"
            id="feedback"
            name="feedback"
            maxLength={5000}
            defaultValue={existingResult?.feedback ?? ""}
            placeholder="Explain strengths, mistakes, next steps and recommended practice."
          />
        </div>

      </div>

      <label className="publish-toggle marking-release-toggle">
        <input
          type="checkbox"
          name="release"
          defaultChecked={Boolean(existingResult?.released_at)}
        />

        <span>
          <strong>
            Release mark and feedback to learner
          </strong>
          <small>
            Until released, the mark and comments remain
            visible only to academy staff.
          </small>
        </span>
      </label>

      {state.error ? (
        <div className="notice notice-error" role="alert">
          {state.error}
        </div>
      ) : null}

      {state.success ? (
        <div className="notice notice-success" role="status">
          <div className="notice-title">
            <CheckCircle2 size={17} />
            Marking saved
          </div>
          <p>{state.success}</p>
        </div>
      ) : null}

      <div className="form-actions">
        <p>
          Raw and moderated marks are recorded separately.
        </p>

        <button
          className="button button-primary"
          type="submit"
          disabled={pending}
        >
          <Save size={16} />
          {pending ? "Saving marks..." : "Save marking"}
        </button>
      </div>

    </form>
  );
}
