"use client";

import { useActionState } from "react";
import { setInitialPassword, type PasswordState } from "./actions";

const initialState: PasswordState = {};

export function PasswordForm() {
  const [state, action, pending] = useActionState(setInitialPassword, initialState);
  return (
    <form action={action} className="form-stack">
      <label className="field-label" htmlFor="password">Create password</label>
      <input className="text-input" id="password" name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" required />
      <label className="field-label" htmlFor="confirmation">Confirm password</label>
      <input className="text-input" id="confirmation" name="confirmation" type="password" minLength={12} maxLength={128} autoComplete="new-password" required />
      {state.error ? <p className="form-error" role="alert">{state.error}</p> : null}
      <button className="button button-primary button-full" type="submit" disabled={pending}>{pending ? "Saving…" : "Set password"}</button>
    </form>
  );
}
