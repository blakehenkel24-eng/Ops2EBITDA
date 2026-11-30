"use client";

import { useRef, useState } from "react";
import { FileText, LoaderCircle, UploadCloud, X } from "@/components/icons";
import { DocumentFrameworkEditor } from "./DocumentFrameworkEditor";

export type StudioFramework = {
  id: string;
  version: number;
  status: "proposed" | "active";
  name: string;
  summary: string;
  documentCount: number;
  knowledge?: Array<{ id: string; filename: string; text: string }>;
  proposedVersionGroups?: Array<{ id: string; documentIds: string[]; confidence: number; reasons: string[]; requiresConfirmation: boolean }>;
  rules: Array<{ clause: string; position: string; replacement: string; comment: string; confidence: number; sourceIds: string[]; evidence?: Array<{ sourceId: string; quote: string; kind: string }> }>;
};

export const STUDIO_FRAMEWORK_KEY = "atlas-document-studio-framework";
type SourceStatus = "inbound-draft" | "firm-redline" | "executed" | "template" | "playbook";
type SourceUpload = { file: File; status: SourceStatus };

export function readStudioFramework(): StudioFramework | null {
  if (typeof window === "undefined") return null;
  try { return JSON.parse(localStorage.getItem(STUDIO_FRAMEWORK_KEY) || "null") as StudioFramework | null; }
  catch { return null; }
}

export function DocumentStudioSetup({ onReady }: { onReady: (framework: StudioFramework) => void }) {
  const [files, setFiles] = useState<SourceUpload[]>([]);
  const [guidance, setGuidance] = useState("");
  const [useBaseTemplate, setUseBaseTemplate] = useState(false);
  const [proposal, setProposal] = useState<StudioFramework | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const next = Array.from(incoming).filter((file) => /\.(docx|pdf)$/i.test(file.name)).map((file): SourceUpload => ({
      file,
      status: /redline|markup|track/i.test(file.name) ? "firm-redline" : /execut|signed|final/i.test(file.name) ? "executed" : /playbook|framework|matrix/i.test(file.name) ? "playbook" : "inbound-draft",
    }));
    setFiles((current) => [...current, ...next].slice(0, 100));
    setProposal(null);
    setError(next.length === incoming.length ? null : "Only Word .docx files were added.");
  };

  const analyze = async () => {
    setBusy(true); setError(null); setProposal(null);
    try {
      const form = new FormData();
      files.forEach(({ file }) => form.append("files", file));
      form.append("metadata", JSON.stringify(files.map(({ file, status }) => ({ filename: file.name, status }))));
      form.append("baseTemplate", String(useBaseTemplate));
      form.append("guidance", guidance);
      const response = await fetch("/api/atlas/document-studio/framework", { method: "POST", body: form });
      const body = await response.json() as { framework?: StudioFramework; error?: string };
      if (!response.ok || !body.framework) throw new Error(body.error || "Atlas could not build framework");
      setProposal(body.framework);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Framework analysis failed"); }
    finally { setBusy(false); }
  };

  const activate = (active: StudioFramework) => {
    try {
      localStorage.setItem(STUDIO_FRAMEWORK_KEY, JSON.stringify(active));
      onReady(active);
    } catch {
      setError("This preview corpus is too large for browser storage. Use fewer documents or smaller collections.");
    }
  };

  return (
    <section className="document-studio__section studio-setup" aria-labelledby="studio-setup-heading">
      <div className="document-studio__section-heading">
        <div><p className="document-studio__eyebrow">One-time setup</p><h2 id="studio-setup-heading">Build your NDA framework</h2></div>
        <span>{files.length} document{files.length === 1 ? "" : "s"}</span>
      </div>
      <p className="studio-setup__intro">Upload prior NDAs or your existing playbook. Atlas finds recurring positions and proposes one house framework used automatically on future uploads.</p>
      <input ref={inputRef} className="sr-only" type="file" multiple accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => addFiles(event.target.files)} />
      <button type="button" className="document-dropzone studio-setup__picker" onClick={() => inputRef.current?.click()} disabled={busy}>
        <UploadCloud size={22} /><span><strong>Add historical NDAs</strong><small>Word .docx or PDF · up to 100 files</small></span>
      </button>
      <button type="button" className={`studio-setup__base ${useBaseTemplate ? "is-selected" : ""}`} aria-pressed={useBaseTemplate} onClick={() => setUseBaseTemplate((current) => !current)}><FileText size={16} /><span><strong>Recommended starting framework</strong><small>Use as fallback where your uploaded history has no clear position.</small></span></button>
      {files.length > 0 && <div className="studio-setup__files">{files.map(({ file, status }, index) => <div key={`${file.name}-${index}`}><FileText size={14} /><span>{file.name}</span><select aria-label={`Document status for ${file.name}`} value={status} onChange={(event) => setFiles((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, status: event.target.value as SourceStatus } : item))}><option value="inbound-draft">Inbound draft</option><option value="firm-redline">Firm redline</option><option value="executed">Executed/final</option><option value="template">Template</option><option value="playbook">Playbook</option></select><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((current) => current.filter((_, item) => item !== index))}><X size={14} /></button></div>)}</div>}
      <label className="studio-setup__guidance"><span>Existing guidance <small>optional</small></span><textarea value={guidance} onChange={(event) => setGuidance(event.target.value)} placeholder="Example: We reject broad residuals language and prefer Delaware governing law." /></label>
      {error && <p className="document-studio__error" role="alert">{error}</p>}
      {proposal?.proposedVersionGroups?.some((group) => group.requiresConfirmation) && (
        <p className="document-studio__inline-message" role="status">Some similarly named drafts could not be paired confidently. Atlas treated them as separate evidence so uncertain document matches do not teach the framework.</p>
      )}
      {!proposal && <button type="button" className="document-studio__primary" disabled={(!files.length && !useBaseTemplate) || busy} onClick={analyze}>{busy ? <LoaderCircle className="studio-setup__spin" size={16} /> : <FileText size={16} />}{busy ? "Analyzing corpus…" : "Build proposed framework"}</button>}
      {proposal && <DocumentFrameworkEditor framework={proposal} onActivate={activate} />}
    </section>
  );
}
