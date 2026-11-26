"use client";

import { useActionState } from "react";
import { ArrowRight, LockKeyhole, UserRound } from "lucide-react";
import { signIn, type LoginState } from "./actions";

const initialState: LoginState = {};

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, initialState);

  return (
    <form action={action} className="form-stack">
      <label className="field-label" htmlFor="identifier">Learner ID or admin email</label>
      <div className="input-wrap">
        <UserRound size={17} aria-hidden="true" />
        <input id="identifier" name="identifier" autoComplete="username" placeholder="e.g. NSA-26-000124" required />
      </div>

      <label className="field-label" htmlFor="password">Password</label>
      <div className="input-wrap">
        <LockKeyhole size={17} aria-hidden="true" />
        <input id="password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required />
      </div>

      {state.error ? <p className="form-error" role="alert">{state.error}</p> : null}
      <button className="button button-primary button-full" type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in to MASTERY"}<ArrowRight size={17} />
      </button>
      <p className="form-note">
  Your academy provides your MASTERY ID and initial password.
  Learners must create a personal password on their first login.
</p>
    </form>
  );
}
