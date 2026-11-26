
import { redirect } from "next/navigation";
import { GraduationCap, ShieldCheck } from "lucide-react";

import { createClient } from "@/lib/supabase/server";
import { FirstPasswordForm } from "./password-form";

export default async function SetupPasswordPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  if (user.app_metadata?.must_change_password !== true) {
    redirect("/dashboard");
  }

  return (
    <main className="center-page setup-password-page">
      <section className="surface-card narrow-card">

        <div className="brand-lockup setup-brand">
          <span className="brand-mark">
            <GraduationCap size={23} />
          </span>

          <span>
            <strong>MASTERY</strong>
            <small>BY NEXT STARS ACADEMY</small>
          </span>
        </div>

        <p className="eyebrow setup-eyebrow">
          ACCOUNT ACTIVATION
        </p>

        <h1>Make it yours.</h1>

        <p className="muted">
          Welcome to MASTERY. Before accessing your
          academic dashboard, create a personal password.
        </p>

        <div className="setup-security-note">
          <ShieldCheck size={19} />

          <span>
            Your temporary password will stop being valid
            once your new password is saved.
          </span>
        </div>

        <FirstPasswordForm />

        <p className="setup-footer">
          LEARN. RETRIEVE. IMPLEMENT. INTEGRATE. MASTER.
        </p>

      </section>
    </main>
  );
}
