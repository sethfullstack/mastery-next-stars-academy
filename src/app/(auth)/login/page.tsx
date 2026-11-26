import type { Metadata } from "next";
import { GraduationCap, ShieldCheck } from "lucide-react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="auth-page">
      <section className="auth-brand-panel">
        <div className="brand-lockup brand-lockup-light">
          <span className="brand-mark"><GraduationCap size={25} /></span>
          <span><strong>MASTERY</strong><small>BY NEXT STARS ACADEMY</small></span>
        </div>
        <div className="auth-brand-copy">
          <p className="eyebrow eyebrow-light">LEARN WITH PURPOSE</p>
          <h1>Understand deeply.<br /><em>Perform confidently.</em></h1>
          <p>A structured space to learn, practise, measure progress and build academic confidence.</p>
        </div>
        <div className="auth-brand-footer"><span>LEARN. RETRIEVE. IMPLEMENT. INTEGRATE. MASTER.</span><span>SHAPING A BETTER TOMORROW.</span></div>
        <div className="brand-orbit brand-orbit-one" /><div className="brand-orbit brand-orbit-two" />
      </section>

      <section className="auth-form-panel">
        <div className="auth-form-inner">
          <div className="mobile-brand brand-lockup">
            <span className="brand-mark"><GraduationCap size={23} /></span>
            <span><strong>MASTERY</strong><small>BY NEXT STARS ACADEMY</small></span>
          </div>
          <p className="eyebrow">LEARNER & ADMIN PORTAL</p>
          <h2>Welcome back.</h2>
          <p className="muted">Sign in with the account details provided by the academy.</p>
          <LoginForm />
          <div className="secure-note"><ShieldCheck size={16} /><span>Secure access · Your academic records stay private</span></div>
          <p className="auth-copyright">© {new Date().getFullYear()} Next Stars Academy</p>
        </div>
      </section>
    </main>
  );
}
