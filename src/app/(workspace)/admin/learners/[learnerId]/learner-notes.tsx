"use client";

import { useActionState } from "react";
import { CheckCircle2, MessageSquare, Pin, Trash2 } from "lucide-react";
import {
  createLearnerStaffNote,
  deleteLearnerStaffNote,
  type LearnerNoteState,
} from "./actions";

type Note = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  created_at: string;
};

const initialState: LearnerNoteState = {};

export function LearnerNotes({
  learnerId,
  notes,
}: {
  learnerId: string;
  notes: Note[];
}) {
  const [state, action, pending] = useActionState(createLearnerStaffNote, initialState);

  return (
    <section className="surface-card panel-card learner-notes-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">STAFF ONLY · PRIVATE RECORD</p>
          <h2>Administrator notes</h2>
          <p className="muted">Internal observations, parent follow-ups and academic support notes. These notes are not visible to learners.</p>
        </div>
        <span className="panel-icon"><MessageSquare size={18} /></span>
      </div>

      <form action={action} className="learner-note-form">
        <input type="hidden" name="learnerId" value={learnerId} />
        <div className="form-field">
          <label htmlFor="noteTitle">Note heading</label>
          <input className="text-input" id="noteTitle" name="title" maxLength={160} placeholder="e.g. Mathematics support discussion" required />
        </div>
        <div className="form-field">
          <label htmlFor="noteBody">Note</label>
          <textarea className="text-input text-area" id="noteBody" name="body" maxLength={6000} rows={4} placeholder="Record the context, agreed actions and follow-up required." required />
        </div>
        <label className="publish-toggle">
          <input type="checkbox" name="pinned" />
          <span><strong>Pin this note</strong><small>Keep important context at the top of this learner record.</small></span>
        </label>
        {state.error ? <div className="notice notice-error" role="alert">{state.error}</div> : null}
        {state.success ? <div className="notice notice-success" role="status"><CheckCircle2 size={15} /> {state.success}</div> : null}
        <div className="form-actions">
          <p>Only administrators can create or remove these notes.</p>
          <button className="button button-primary" type="submit" disabled={pending}>
            <MessageSquare size={15} /> {pending ? "Saving note..." : "Save private note"}
          </button>
        </div>
      </form>

      <div className="learner-note-list">
        {notes.length ? notes.map((note) => (
          <article className="learner-note-card" key={note.id}>
            <div className="learner-note-card-heading">
              <div>
                {note.pinned ? <span className="learner-note-pinned"><Pin size={12} /> PINNED</span> : null}
                <h3>{note.title}</h3>
                <small>{new Date(note.created_at).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" })}</small>
              </div>
              <form action={deleteLearnerStaffNote}>
                <input type="hidden" name="learnerId" value={learnerId} />
                <input type="hidden" name="noteId" value={note.id} />
                <button className="icon-button" type="submit" aria-label={`Delete note: ${note.title}`} title="Delete note">
                  <Trash2 size={15} />
                </button>
              </form>
            </div>
            <p>{note.body}</p>
          </article>
        )) : (
          <div className="compact-empty">
            <strong>No administrator notes yet.</strong>
            <span>Use the form above to keep a private record of learner support and follow-ups.</span>
          </div>
        )}
      </div>
    </section>
  );
}
