import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Plus, Search, Users } from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Learners" };

type SearchParams = { q?: string; grade?: string; status?: string };

export default async function LearnersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireRole(["admin"]);
  const params = await searchParams;
  const query = (params.q ?? "").trim().slice(0, 80);
  const grade = ["10", "11", "12"].includes(params.grade ?? "") ? Number(params.grade) : null;
  const status = ["active", "paused", "completed", "archived"].includes(params.status ?? "") ? params.status : null;

  const supabase = await createClient();
  let request = supabase
    .from("learners")
    .select("id, learner_code, learner_name, learner_email, grade, package_tier, account_status, created_at")
    .order("learner_name", { ascending: true })
    .limit(500);

  if (query) request = request.ilike("learner_name", `%${query.replace(/[%_]/g, "")}%`);
  if (grade) request = request.eq("grade", grade);
  if (status) request = request.eq("account_status", status);

  const { data: learners, error } = await request;
  const rows = learners ?? [];
  const active = rows.filter((item) => item.account_status === "active").length;
  const paused = rows.filter((item) => item.account_status === "paused").length;

  return (
    <div className="page-enter">
      <div className="page-heading page-heading-between">
        <div>
          <p className="eyebrow">ACADEMY RECORDS</p>
          <h1>Learners</h1>
          <p className="muted">Open a learner record to review their profile, academic history, marks, progress graph and private admin notes.</p>
        </div>
        <Link href="/admin/learners/new" className="button button-primary"><Plus size={17} /> Create learner</Link>
      </div>

      <section className="metric-grid">
        <article className="metric-card"><div className="metric-top"><span>Matching learners</span><span className="metric-icon"><Users size={18} /></span></div><strong className="metric-value">{rows.length}</strong><small>Up to 500 records shown</small></article>
        <article className="metric-card"><div className="metric-top"><span>Active</span></div><strong className="metric-value">{active}</strong><small>Active learner accounts in this result</small></article>
        <article className="metric-card"><div className="metric-top"><span>Paused</span></div><strong className="metric-value">{paused}</strong><small>Paused accounts in this result</small></article>
      </section>

      <section className="surface-card panel-card">
        <form method="get" className="learner-directory-filters">
          <label className="form-field">
            <span>Search learner name</span>
            <input className="text-input" type="search" name="q" defaultValue={query} placeholder="Enter learner name" />
          </label>
          <label className="form-field">
            <span>Grade</span>
            <select className="text-input" name="grade" defaultValue={grade?.toString() ?? ""}>
              <option value="">All grades</option>
              <option value="10">Grade 10</option>
              <option value="11">Grade 11</option>
              <option value="12">Grade 12</option>
            </select>
          </label>
          <label className="form-field">
            <span>Account status</span>
            <select className="text-input" name="status" defaultValue={status ?? ""}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <button className="button button-secondary" type="submit"><Search size={15} /> Search</button>
        </form>

        {error ? (
          <div className="notice notice-error" role="alert">Learner records could not be loaded. Check database permissions and refresh.</div>
        ) : rows.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>LEARNER</th><th>GRADE</th><th>PACKAGE</th><th>STATUS</th><th>MASTERY ID</th><th>PROFILE</th></tr></thead>
              <tbody>
                {rows.map((learner) => (
                  <tr key={learner.id}>
                    <td><Link className="table-primary learner-directory-link" href={`/admin/learners/${learner.id}`}>{learner.learner_name}<ArrowUpRight size={13} /></Link><small>{learner.learner_email}</small></td>
                    <td>Grade {learner.grade}</td>
                    <td><span className="package-chip">{learner.package_tier}</span></td>
                    <td><span className={`status-chip status-${learner.account_status}`}>{learner.account_status}</span></td>
                    <td className="code-cell">{learner.learner_code}</td>
                    <td><Link className="text-link" href={`/admin/learners/${learner.id}`}>Open record <ArrowUpRight size={13} /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state"><span className="empty-icon"><Users size={24} /></span><strong>No matching learners</strong><p>Try changing your filters or create a new learner account.</p><Link href="/admin/learners/new" className="button button-secondary button-small"><Plus size={14} /> Create learner</Link></div>
        )}
      </section>
    </div>
  );
}
