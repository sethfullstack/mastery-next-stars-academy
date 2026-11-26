import type { Metadata } from "next";
import { FileText, Library } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { ResourceForm } from "./resource-form";

export const metadata: Metadata = { title: "Learning resources" };

export default async function ResourcesPage() {
  await requireRole(["admin", "educator"]);
  const supabase = await createClient();
  const [{ data: learners }, { data: resources }] = await Promise.all([
    supabase.from("learners").select("id, learner_name, learner_code, grade").eq("account_status", "active").order("learner_name").limit(500),
    supabase.from("learning_resources").select("id, title, description, subject, grade, mime_type, created_at").order("created_at", { ascending: false }).limit(40),
  ]);
  return <div className="page-enter">
    <div className="page-heading"><p className="eyebrow">ACADEMY CONTENT</p><h1>Learning resources</h1><p className="muted">Upload course notes, homework sheets and project briefs, then assign them to individual learners.</p></div>
    <ResourceForm learners={(learners ?? []) as NonNullable<typeof learners>} />
    <section className="surface-card panel-card resource-library"><div className="panel-heading"><div><p className="eyebrow">PRIVATE LIBRARY</p><h2>Recent uploads</h2></div><span className="panel-icon"><Library size={18} /></span></div>
      {resources?.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>RESOURCE</th><th>SUBJECT</th><th>GRADE</th><th>FILE TYPE</th><th>UPLOADED</th></tr></thead><tbody>{resources.map((resource) => <tr key={resource.id}><td><span className="table-primary">{resource.title}</span><small>{resource.description ?? ""}</small></td><td>{resource.subject ?? "—"}</td><td>{resource.grade ? `Grade ${resource.grade}` : "All"}</td><td><span className="resource-file-type"><FileText size={13} /> {resource.mime_type === "application/pdf" ? "PDF" : "Image"}</span></td><td>{new Date(resource.created_at).toLocaleDateString("en-ZA")}</td></tr>)}</tbody></table></div> : <div className="compact-empty"><strong>No resources uploaded yet.</strong><span>Your private academy library will appear here.</span></div>}
    </section>
  </div>;
}
