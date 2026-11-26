import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PasswordForm } from "./password-form";

export default async function AcceptInvitePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <main className="center-page">
      <section className="surface-card narrow-card">
        <p className="eyebrow">WELCOME TO MASTERY</p>
        <h1>Set up your account</h1>
        <p className="muted">Choose a secure password. Your academy ID will be provided by Next Stars Academy.</p>
        <PasswordForm />
      </section>
    </main>
  );
}
