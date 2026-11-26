
"use client";

import { useActionState } from "react";
import {
  ArrowRight,
  LockKeyhole,
} from "lucide-react";

import {
  setFirstPassword,
  type FirstPasswordState,
} from "./actions";
const initialState: FirstPasswordState = {};

export function FirstPasswordForm() {
  const [state, action, pending] = useActionState(
    setFirstPassword,
    initialState
  );

  return (
    <form action={action} className="form-stack setup-password-form">

      <label className="field-label" htmlFor="password">
        New password
      </label>

      <div className="input-wrap">
        <LockKeyhole size={17} />

        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="Create a secure password"
          minLength={12}
          maxLength={128}
          required
        />
      </div>

      <label className="field-label" htmlFor="confirmation">
        Confirm new password
      </label>

      <div className="input-wrap">
        <LockKeyhole size={17} />

        <input
          id="confirmation"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          placeholder="Enter your password again"
          minLength={12}
          maxLength={128}
          required
        />
      </div>

      <p className="password-guidance">
        Use at least 12 characters. Avoid using a password
        that you already use elsewhere.
      </p>

      {state.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}

      <button
        className="button button-primary button-full"
        type="submit"
        disabled={pending}
      >
        {pending ? "Securing your account..." : "Save password"}

        <ArrowRight size={17} />
      </button>

    </form>
  );
}
