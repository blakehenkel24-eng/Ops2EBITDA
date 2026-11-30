"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  FileCheck2,
  FileText,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  UploadCloud,
  X,
} from "@/components/icons";
import { validateDocxFile } from "@/lib/atlas/document-studio";
import { DocumentStudioSetup, readStudioFramework, STUDIO_FRAMEWORK_KEY, type StudioFramework } from "./DocumentStudioSetup";
import { DocumentKnowledgeChat } from "./DocumentKnowledgeChat";
import { PRODUCT_NAME } from "@/lib/product";

type IntakeState = "idle" | "drag-valid" | "drag-invalid" | "ready" | "processing" | "success" | "error";
const steps = ["Add NDA", "Apply house framework", "Download Word"];

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function DocumentStudio({ onBack }: { onBack: () => void }) {
  const [framework, setFramework] = useState<StudioFramework | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [intakeState, setIntakeState] = useState<IntakeState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [downloadReady, setDownloadReady] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const dragDepth = useRef(0);

  useEffect(() => {
    headingRef.current?.focus();
    const timer = window.setTimeout(() => setFramework(readStudioFramework()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const resetResults = () => {
    setDownloadReady(false);
  };

  const chooseFile = (nextFile: File | undefined) => {
    if (!nextFile) return;
    const validationError = validateDocxFile(nextFile);
    resetResults();
    if (validationError) {
      setFile(null);
      setError(validationError);
      setIntakeState("error");
      return;
    }
    setFile(nextFile);
    setError(null);
    setIntakeState("ready");
  };

  const removeFile = () => {
    setFile(null);
    setError(null);
    setIntakeState("idle");
    resetResults();
    if (inputRef.current) inputRef.current.value = "";
    requestAnimationFrame(() => dropRef.current?.focus());
  };

  const createRedline = async () => {
    if (!file || !framework) return;
    setError(null);
    setIntakeState("processing");
    resetResults();
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("framework", JSON.stringify(framework));
      const response = await fetch("/api/atlas/document-studio/redline", { method: "POST", body: form });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(payload.error || "Atlas could not redline this document");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name.replace(/\.docx$/i, "-Atlas-redline.docx");
      link.click();
      URL.revokeObjectURL(url);
      setDownloadReady(true);
      setIntakeState("success");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Atlas could not redline this document");
      setIntakeState("error");
    }
  };

  const fileDrag = (event: React.DragEvent) => event.dataTransfer.types.includes("Files");
  const onDragEnter = (event: React.DragEvent) => {
    if (!fileDrag(event) || intakeState === "processing") return;
    event.preventDefault();
    dragDepth.current += 1;
    const candidate = event.dataTransfer.items[0];
    const invalid = event.dataTransfer.items.length !== 1 || (candidate?.type && candidate.type !== "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    setIntakeState(invalid ? "drag-invalid" : "drag-valid");
  };
  const onDragOver = (event: React.DragEvent) => {
    if (!fileDrag(event) || intakeState === "processing") return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };
  const onDragLeave = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIntakeState(file ? "ready" : "idle");
  };
  const onDrop = (event: React.DragEvent) => {
    if (!fileDrag(event) || intakeState === "processing") return;
    event.preventDefault();
    dragDepth.current = 0;
    if (event.dataTransfer.files.length !== 1) {
      setError("Drop one Word .docx file at a time.");
      setIntakeState("error");
      return;
    }
    chooseFile(event.dataTransfer.files[0]);
  };

  const stepIndex = downloadReady ? 2 : file ? 1 : 0;

  return (
    <main className="document-studio" aria-labelledby="document-studio-title">
      <div className="document-studio__topbar">
        <button type="button" className="document-studio__back" onClick={onBack}><ArrowLeft size={15} /> Back to Atlas navigation</button>
        <span className="document-studio__prototype">Private preview</span>
      </div>

      <div className="document-studio__content">
        <header className="document-studio__hero">
          <div className="document-studio__mark"><FileText size={22} /></div>
          <p className="document-studio__eyebrow">{PRODUCT_NAME} Document Studio</p>
          <h1 id="document-studio-title" ref={headingRef} tabIndex={-1}>Review an inbound NDA</h1>
          <p>Upload an inbound NDA. Atlas applies your house framework automatically, then prepares a Word redline with explanatory comments.</p>
          <div className="document-studio__notice"><ShieldCheck size={16} /> Files are processed in memory for this preview and are not saved to the document library. Legal review remains required.</div>
        </header>

        <ol className="document-studio__steps" aria-label="NDA workflow steps">
          {steps.map((step, index) => <li key={step} className={index <= stepIndex ? "is-current" : ""}><span>{index + 1}</span>{step}</li>)}
        </ol>

        {!framework ? <DocumentStudioSetup onReady={setFramework} /> : <div className="studio-active-framework"><div><Check size={15} /><span><strong>{framework.name}</strong><small>Active, version {framework.version}, {framework.rules.length} rules</small></span></div><button type="button" onClick={() => { localStorage.removeItem(STUDIO_FRAMEWORK_KEY); setFramework(null); removeFile(); }}>Rebuild</button></div>}

        {framework && (
          <section className="document-studio__section" aria-labelledby="upload-heading">
            <div className="document-studio__section-heading">
              <div><p className="document-studio__eyebrow">Auto-redline</p><h2 id="upload-heading">Add inbound NDA</h2></div>
              <span>15 MB max</span>
            </div>
            <input id="document-studio-file" ref={inputRef} className="sr-only" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => chooseFile(event.target.files?.[0])} />
            <div
              ref={dropRef}
              className="document-dropzone"
              data-state={intakeState}
              role={file ? undefined : "button"}
              tabIndex={file ? undefined : 0}
              aria-label={file ? undefined : "Add Word NDA"}
              aria-describedby={file ? "document-dropzone-status" : "document-dropzone-meta document-dropzone-status"}
              data-invalid={error ? "true" : "false"}
              aria-disabled={intakeState === "processing"}
              onClick={() => !file && intakeState !== "processing" && inputRef.current?.click()}
              onKeyDown={(event) => {
                if (!file && (event.key === "Enter" || event.key === " ") && intakeState !== "processing") {
                  event.preventDefault(); inputRef.current?.click();
                }
              }}
              onDragEnter={onDragEnter}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
            >
              {file ? (
                <div className="document-file-row">
                  <div className="document-file-row__icon">{intakeState === "processing" ? <LoaderCircle size={22} /> : <FileCheck2 size={22} />}</div>
                  <div className="document-file-row__copy"><strong>{file.name}</strong><small>{formatBytes(file.size)} · {intakeState === "processing" ? "Applying framework…" : intakeState === "success" ? "Redline complete" : "Ready to redline"}</small></div>
                  {intakeState !== "processing" && <button type="button" className="document-file-row__remove" onClick={(event) => { event.stopPropagation(); removeFile(); }} aria-label={`Remove ${file.name}`}><X size={16} /></button>}
                </div>
              ) : (
                <div className="document-dropzone__empty">
                  <span className="document-dropzone__icon"><UploadCloud size={24} /></span>
                  <strong>{intakeState === "drag-valid" ? "Release to add NDA" : intakeState === "drag-invalid" ? "Only one Word .docx file" : "Drop your NDA here"}</strong>
                  <span>or <u>choose a file</u></span>
                  <small id="document-dropzone-meta">Word .docx · maximum 15 MB</small>
                </div>
              )}
              {intakeState === "processing" && <div className="document-dropzone__progress" aria-hidden="true"><span /></div>}
            </div>
            <div id="document-dropzone-status" className="document-dropzone__status" aria-live="polite">
              {error && <span role="alert"><AlertCircle size={14} /> {error}</span>}
              {intakeState === "success" && downloadReady && <span><Check size={14} /> Word redline downloaded with tracked changes and explanatory comments.</span>}
            </div>
            {file && intakeState === "ready" && (
              <button type="button" className="document-studio__primary document-studio__analyze" onClick={createRedline}><FileText size={16} /> Create Word redline</button>
            )}
            {file && intakeState === "error" && <button type="button" className="document-studio__text-button" onClick={createRedline}><RotateCcw size={14} /> Try redline again</button>}
          </section>
        )}
        {framework && <DocumentKnowledgeChat framework={framework} />}
      </div>
    </main>
  );
}
