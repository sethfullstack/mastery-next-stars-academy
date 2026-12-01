"use client";

import { useActionState } from "react";
import { ArrowRight, Brain, BookOpen, Target } from "lucide-react";
import { saveOnboarding, type OnboardingState } from "./actions";

const initialState: OnboardingState = {};
const interests = ["Mathematics", "Physical Sciences", "Life Sciences", "Accounting", "Technology", "Problem-solving", "Competitions"];

export function OnboardingForm() {
  const [state, action, pending] = useActionState(saveOnboarding, initialState);
  return (
    <form action={action} className="surface-card onboarding-card">
      <div className="onboarding-section"><div className="onboarding-heading"><span className="onboarding-icon"><Brain size={19} /></span><div><h2>How do you learn best?</h2><p>There is no right or wrong answer. Choose what helps you understand.</p></div></div>
        <div className="choice-grid"><label className="choice-card"><input type="radio" name="learningPreferences" value="visual" required /><span><strong>Visual explanations</strong><small>Diagrams, graphs and visual models.</small></span></label><label className="choice-card"><input type="radio" name="learningPreferences" value="worked_examples" /><span><strong>Worked examples</strong><small>Step-by-step demonstrations.</small></span></label><label className="choice-card"><input type="radio" name="learningPreferences" value="reading" /><span><strong>Reading and notes</strong><small>Structured written explanations.</small></span></label><label className="choice-card"><input type="radio" name="learningPreferences" value="discussion" /><span><strong>Discussion</strong><small>Talking through ideas and questions.</small></span></label><label className="choice-card choice-card-wide"><input type="radio" name="learningPreferences" value="mixed" /><span><strong>A mixture of approaches</strong><small>I benefit from different methods.</small></span></label></div>
      </div>

      <div className="form-divider" />
      <div className="onboarding-section"><div className="onboarding-heading"><span className="onboarding-icon"><BookOpen size={19} /></span><div><h2>What are you interested in?</h2><p>Select all areas that interest you.</p></div></div>
        <div className="interest-grid">{interests.map((interest) => <label className="interest-option" key={interest}><input type="checkbox" name="interests" value={interest} /><span>{interest}</span></label>)}</div>
      </div>

      <div className="form-divider" />
      <div className="onboarding-section"><div className="onboarding-heading"><span className="onboarding-icon"><Target size={19} /></span><div><h2>Your goals and study habits</h2><p>Help us understand what support will be most useful.</p></div></div>
        <div className="form-grid"><div className="form-field"><label htmlFor="confidence">How confident do you currently feel about your schoolwork?</label><select className="text-input" name="confidence" id="confidence" defaultValue="" required><option value="" disabled>Select an option</option><option value="very_confident">Very confident</option><option value="mostly_confident">Mostly confident</option><option value="unsure">I&apos;m not always sure</option><option value="need_support">I need more support</option></select></div><div className="form-field"><label htmlFor="studyHabits">Which best describes your study routine?</label><select className="text-input" name="studyHabits" id="studyHabits" defaultValue="" required><option value="" disabled>Select an option</option><option value="planned">I follow a study plan</option><option value="short_sessions">I prefer shorter sessions</option><option value="deadline_driven">I tend to study near deadlines</option><option value="still_developing">I&apos;m still developing a routine</option></select></div><div className="form-field form-field-full"><label htmlFor="goals">What would you most like to achieve with Next Stars Academy?</label><textarea className="text-input text-area" name="goals" id="goals" minLength={10} maxLength={1000} placeholder="For example: strengthen my foundations, improve exam technique, become more confident with unfamiliar problems…" required /></div></div>
      </div>
      {state.error ? <div className="notice notice-error" role="alert">{state.error}</div> : null}
      <div className="form-actions"><p>This profile helps us personalise learning. It is not a personality diagnosis or a fixed label.</p><button className="button button-primary" type="submit" disabled={pending}>{pending ? "Saving profile…" : "Save and continue"}<ArrowRight size={17} /></button></div>
    </form>
  );
}
