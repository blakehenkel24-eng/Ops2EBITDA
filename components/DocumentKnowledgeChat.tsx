"use client";

import { useState } from "react";
import { ArrowUp, FileText, LoaderCircle } from "@/components/icons";
import type { StudioFramework } from "./DocumentStudioSetup";

type Answer = { answer: string; citations: Array<{ sourceId: string; filename: string; quote: string }> };

export function DocumentKnowledgeChat({ framework }: { framework: StudioFramework }) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = async () => {
    if (!question.trim() || !framework.knowledge?.length) return;
    setBusy(true); setError(null); setResult(null);
    try {
      const response = await fetch("/api/atlas/document-studio/knowledge-chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, sources: framework.knowledge, framework: { name: framework.name, version: framework.version, rules: framework.rules } }),
      });
      const body = await response.json() as Answer & { error?: string };
      if (!response.ok) throw new Error(body.error || "Atlas could not search precedent");
      setResult(body);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Precedent search failed"); }
    finally { setBusy(false); }
  };

  return <section className="document-studio__section document-knowledge" aria-labelledby="document-knowledge-heading">
    <div className="document-studio__section-heading"><div><p className="document-studio__eyebrow">Document knowledge</p><h2 id="document-knowledge-heading">Ask what you have done before</h2></div><span>{framework.documentCount} sources</span></div>
    <div className="document-knowledge__composer"><textarea value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Have we accepted residuals language before?" onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void ask(); } }} /><button type="button" onClick={ask} disabled={busy || !question.trim() || !framework.knowledge?.length} aria-label="Ask document knowledge">{busy ? <LoaderCircle className="studio-setup__spin" size={16} /> : <ArrowUp size={16} />}</button></div>
    {error && <p className="document-studio__error" role="alert">{error}</p>}
    {result && <div className="document-knowledge__answer"><p>{result.answer}</p>{result.citations.map((citation, index) => <blockquote key={`${citation.sourceId}-${index}`}><FileText size={14} /><div><strong>{citation.filename}</strong><span>{citation.quote}</span></div></blockquote>)}</div>}
  </section>;
}
