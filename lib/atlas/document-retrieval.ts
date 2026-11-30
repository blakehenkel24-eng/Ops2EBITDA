export type RetrievalSource = { id: string; filename: string; text: string };
export type RetrievedPassage = { sourceId: string; filename: string; text: string; score: number };

function terms(value: string) {
  return [...new Set((value.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((term) => term.length > 2))];
}

export function retrieveDocumentPassages(question: string, sources: RetrievalSource[], options: { limit?: number; maxChars?: number } = {}): RetrievedPassage[] {
  const queryTerms = terms(question);
  const candidates = sources.flatMap((source) => source.text.split(/\n\n+/).filter(Boolean).map((text, index) => {
    const lower = text.toLowerCase();
    const matches = queryTerms.reduce((count, term) => count + (lower.includes(term) ? 1 : 0), 0);
    const exactBoost = question.trim().length > 3 && lower.includes(question.trim().toLowerCase()) ? 3 : 0;
    const evidenceBoost = /evidence kind=(tracked-deletion|tracked-insertion|word-comment|executed-current)/i.test(text) ? 0.5 : 0;
    return { sourceId: source.id, filename: source.filename, text, score: matches + exactBoost + evidenceBoost, index };
  }));
  candidates.sort((a, b) => b.score - a.score || a.sourceId.localeCompare(b.sourceId) || a.index - b.index);
  const limit = options.limit ?? 30;
  const maxChars = options.maxChars ?? 75_000;
  const selected: RetrievedPassage[] = [];
  let chars = 0;
  for (const candidate of candidates) {
    if (selected.length >= limit || chars + candidate.text.length > maxChars) continue;
    if (candidate.score <= 0 && selected.some((item) => item.sourceId === candidate.sourceId)) continue;
    selected.push({ sourceId: candidate.sourceId, filename: candidate.filename, text: candidate.text, score: candidate.score });
    chars += candidate.text.length;
  }
  return selected;
}
