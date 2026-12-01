
"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  FileUp,
  Save,
  ShieldCheck,
} from "lucide-react";

import {
  createPdfAssessment,
  type PdfAssessmentState,
} from "./actions";

const initialState: PdfAssessmentState = {};

export function PdfAssessmentForm() {
  const [state, action, pending] = useActionState(
    createPdfAssessment,
    initialState
  );

  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState("");

  function handleFileChange(file?: File) {
    if (!file) {
      setFileName("");
      setFileSize("");
      return;
    }

    setFileName(file.name);
    setFileSize(
      `${(file.size / (1024 * 1024)).toFixed(2)} MB`
    );
  }

  return (
    <form action={action} className="builder-layout">

      <section className="surface-card builder-metadata">
        <div className="form-section-heading">
          <span className="step-number">01</span>
          <div>
            <h2>Assessment details</h2>
            <p>
              Configure the assessment before attaching its question paper.
            </p>
          </div>
        </div>

        <div className="form-grid">

          <div className="form-field form-field-full">
            <label htmlFor="title">Assessment title</label>
            <input
              className="text-input"
              id="title"
              name="title"
              placeholder="Grade 11 Mathematics — Functions Test 1"
              maxLength={180}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="kind">Assessment type</label>
            <select
              className="text-input"
              id="kind"
              name="kind"
              defaultValue="test"
              required
            >
              <option value="interests">Academic interests</option>
              <option value="baseline">Baseline assessment</option>
              <option value="quiz">Quiz</option>
              <option value="test">Test / examination</option>
              <option value="homework">Homework</option>
              <option value="problem_set">Problem set</option>
              <option value="project">Project</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="subject">Subject</label>
            <select
              className="text-input"
              id="subject"
              name="subject"
              defaultValue="Mathematics"
              required
            >
              <option>Mathematics</option>
              <option>Physical Sciences</option>
              <option>Life Sciences</option>
              <option>Accounting</option>
              <option>Cross-subject</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="grade">Grade</label>
            <select
              className="text-input"
              id="grade"
              name="grade"
              defaultValue="10"
            >
              <option value="10">Grade 10</option>
              <option value="11">Grade 11</option>
              <option value="12">Grade 12</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="totalMarks">Total marks</label>
            <input
              className="text-input"
              id="totalMarks"
              name="totalMarks"
              type="number"
              min="1"
              max="100000"
              step="0.5"
              defaultValue="100"
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="durationMinutes">
              Suggested time (minutes)
            </label>
            <input
              className="text-input"
              id="durationMinutes"
              name="durationMinutes"
              type="number"
              min="0"
              max="600"
              defaultValue="0"
            />
            <small>Enter 0 for an untimed assignment.</small>
          </div>

          <div className="form-field form-field-full">
            <label htmlFor="description">
              Learner-facing description
            </label>
            <textarea
              className="text-input text-area"
              id="description"
              name="description"
              maxLength={2000}
              placeholder="Briefly describe the assessment and its learning objectives."
            />
          </div>

          <div className="form-field form-field-full">
            <label htmlFor="instructions">
              Instructions for learners
            </label>
            <textarea
              className="text-input text-area"
              id="instructions"
              name="instructions"
              maxLength={5000}
              placeholder="Explain permitted resources, written workings, scanning and submission rules."
            />
          </div>

          <div className="form-field form-field-full">
            <label htmlFor="memoVideoUrl">
              Memo / explanation video URL (optional)
            </label>
            <input
              className="text-input"
              id="memoVideoUrl"
              name="memoVideoUrl"
              type="url"
              placeholder="https://..."
              maxLength={2048}
            />
          </div>

        </div>
      </section>

      <section className="surface-card form-card">
        <div className="form-section-heading">
          <span className="step-number">02</span>
          <div>
            <h2>Upload question paper</h2>
            <p>
              Upload the complete assessment paper as one PDF.
            </p>
          </div>
        </div>

        <label
          className="resource-dropzone"
          htmlFor="paperFile"
        >
          <FileUp size={26} />
          <strong>{fileName || "Choose assessment PDF"}</strong>
          <span>
            {fileName
              ? `${fileSize} · PDF selected`
              : "PDF only · Maximum 20 MB"}
          </span>

          <input
            id="paperFile"
            name="paperFile"
            type="file"
            accept="application/pdf,.pdf"
            required
            onChange={(event) =>
              handleFileChange(event.target.files?.[0])
            }
          />
        </label>

        <div className="notice-info">
          <ShieldCheck size={17} />
          <span>
            Assessment papers are stored privately.
            Only academy staff and learners assigned to this
            assessment can access them.
          </span>
        </div>
      </section>

      <section className="builder-publish-row">
        <label className="publish-toggle">
          <input
            type="checkbox"
            name="publishNow"
            defaultChecked
          />
          <span>
            <strong>Publish after upload</strong>
            <small>
              Uncheck to save as a draft.
            </small>
          </span>
        </label>

        <button
          className="button button-primary"
          type="submit"
          disabled={pending || !fileName}
        >
          <Save size={16} />
          {pending ? "Uploading assessment…" : "Create PDF assessment"}
        </button>
      </section>

      {state.error ? (
        <div className="notice notice-error" role="alert">
          {state.error}
        </div>
      ) : null}

      {state.success ? (
        <div className="notice notice-success builder-success" role="status">
          <div className="notice-title">
            <CheckCircle2 size={18} />
            Assessment saved
          </div>
          <p>{state.success}</p>
          <Link
            className="button button-secondary button-small"
            href="/admin/assessments"
          >
            Assessment library <ArrowRight size={14} />
          </Link>
        </div>
      ) : null}

    </form>
  );
}
