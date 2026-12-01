
"use client";

import { useActionState } from "react";
import {
  CheckCircle2,
  Copy,
  KeyRound,
  ShieldCheck,
  UserPlus,
} from "lucide-react";

import {
  createLearner,
  type CreateLearnerState,
} from "./actions";

const initialState: CreateLearnerState = {};

export function CreateLearnerForm() {
  const [state, action, pending] = useActionState(
    createLearner,
    initialState
  );

  async function copyCredential(value: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Clipboard access may be unavailable in some browsers.
      // The credential remains visible for manual copying.
    }
  }

  return (
    <form action={action} className="surface-card form-card">

      {/* GUARDIAN INFORMATION */}

      <div className="form-section-heading">
        <span className="step-number">01</span>

        <div>
          <h2>Parent / guardian details</h2>
          <p>
            Contact information associated with the learner&apos;s enrolment.
          </p>
        </div>
      </div>

      <div className="form-grid">

        <div className="form-field">
          <label htmlFor="guardianName">Full name</label>

          <input
            className="text-input"
            id="guardianName"
            name="guardianName"
            placeholder="Parent or guardian full name"
            required
            maxLength={120}
          />
        </div>

        <div className="form-field">
          <label htmlFor="guardianEmail">Email address</label>

          <input
            className="text-input"
            id="guardianEmail"
            name="guardianEmail"
            type="email"
            placeholder="guardian@example.com"
            required
            maxLength={254}
          />
        </div>

        <div className="form-field">
          <label htmlFor="guardianPhone">Phone number</label>

          <input
            className="text-input"
            id="guardianPhone"
            name="guardianPhone"
            type="tel"
            placeholder="+27 ..."
            required
            maxLength={32}
          />
        </div>

      </div>

      <div className="form-divider" />

      {/* LEARNER INFORMATION */}

      <div className="form-section-heading">
        <span className="step-number">02</span>

        <div>
          <h2>Learner details</h2>
          <p>
            Configure the learner&apos;s academic profile and programme.
          </p>
        </div>
      </div>

      <div className="form-grid">

        <div className="form-field">
          <label htmlFor="learnerName">Learner full name</label>

          <input
            className="text-input"
            id="learnerName"
            name="learnerName"
            placeholder="Learner full name"
            required
            maxLength={120}
          />
        </div>

        <div className="form-field">
          <label htmlFor="learnerEmail">Learner email address</label>

          <input
            className="text-input"
            id="learnerEmail"
            name="learnerEmail"
            type="email"
            placeholder="learner@example.com"
            required
            maxLength={254}
          />

          <small>
            Used as the account&apos;s authentication email.
            MASTERY will not send an email.
          </small>
        </div>

        <div className="form-field">
          <label htmlFor="grade">Current grade</label>

          <select
            className="text-input"
            id="grade"
            name="grade"
            defaultValue=""
            required
          >
            <option value="" disabled>Select grade</option>
            <option value="10">Grade 10</option>
            <option value="11">Grade 11</option>
            <option value="12">Grade 12</option>
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="packageTier">Selected package</label>

          <select
            className="text-input"
            id="packageTier"
            name="packageTier"
            defaultValue="core"
            required
          >
            <option value="core">Core</option>
            <option value="extended">Extended</option>
            <option value="complete">Complete</option>
          </select>
        </div>

      </div>

      {/* ERROR */}

      {state.error && (
        <div className="notice notice-error" role="alert">
          {state.error}
        </div>
      )}

      {/* CREATED CREDENTIALS */}

      {state.success && state.learnerCode && state.temporaryPassword && (
        <div className="credentials-panel" role="status">

          <div className="credentials-heading">
            <div className="credentials-heading-icon">
              <CheckCircle2 size={20} />
            </div>

            <div>
              <strong>Learner account created</strong>
              <p>
                The account is ready for its first login.
              </p>
            </div>
          </div>

          <div className="credentials-record">

            <div className="credential-item">
              <div>
                <small>MASTERY LEARNER ID</small>
                <strong>{state.learnerCode}</strong>
              </div>

              <button
                className="button button-secondary button-small"
                type="button"
                onClick={() => copyCredential(state.learnerCode!)}
              >
                <Copy size={14} />
                Copy
              </button>
            </div>

            <div className="credential-divider" />

            <div className="credential-item">
              <div>
                <small>TEMPORARY PASSWORD</small>
                <code>{state.temporaryPassword}</code>
              </div>

              <button
                className="button button-secondary button-small"
                type="button"
                onClick={() => copyCredential(state.temporaryPassword!)}
              >
                <Copy size={14} />
                Copy
              </button>
            </div>

          </div>

          <div className="credentials-instructions">
            <ShieldCheck size={17} />

            <p>
              Provide these credentials privately to the learner
              or their guardian. The learner must create a new
              password on their first login.
            </p>
          </div>

          <div className="credentials-warning">
            <KeyRound size={15} />
            <span>
              The temporary password is displayed only in this
              creation result. It is not saved as plaintext in
              your database. Record and hand it over securely
              before leaving this page.
            </span>
          </div>

          <p className="credentials-success">
            {state.success}
          </p>

        </div>
      )}

      {/* FORM FOOTER */}

      <div className="form-actions">

        <p>
          <ShieldCheck size={15} />
          Academy-controlled account creation
        </p>

        <button
          className="button button-primary"
          type="submit"
          disabled={pending}
        >
          <UserPlus size={17} />

          {pending
            ? "Creating learner..."
            : "Create learner account"}
        </button>

      </div>

    </form>
  );
}
