export type DocumentVersionStatus = "inbound" | "draft" | "redline" | "executed" | "final" | "playbook" | "template" | "unknown";

export type PairableDocument = {
  id: string;
  filename: string;
  status: DocumentVersionStatus;
  text: string;
  textHash?: string;
  hasRevisions?: boolean;
};

export type DocumentPairEvidence = {
  leftId: string;
  rightId: string;
  confidence: number;
  requiresConfirmation: boolean;
  reasons: string[];
};

export type DocumentVersionGroup = {
  id: string;
  documentIds: string[];
  pairs: DocumentPairEvidence[];
  confidence: number;
  requiresConfirmation: boolean;
};

const CONFIRMATION_THRESHOLD = 0.72;
const CANDIDATE_THRESHOLD = 0.42;
const EXCLUDED = new Set<DocumentVersionStatus>(["playbook", "template"]);
const VERSION_TOKENS = new Set([
  "nda", "agreement", "confidentiality", "mutual", "unilateral", "draft", "redline", "redlined", "markup", "marked",
  "clean", "final", "executed", "signed", "signature", "inbound", "outbound", "copy", "rev", "revised", "version", "v",
]);

function round(value: number) { return Math.round(Math.max(0, Math.min(1, value)) * 1_000) / 1_000; }

function normalizedText(text: string) { return text.replace(/\s+/g, " ").trim(); }

function filenameTokens(filename: string) {
  return filename.toLowerCase().replace(/\.[^.]+$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").split(/[^a-z0-9]+/)
    .filter((token) => token && !VERSION_TOKENS.has(token) && !/^v?\d+$/.test(token) && !/^\d{4}(?:\d{2}){0,2}$/.test(token));
}

function wordShingles(text: string) {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const shingles = new Set<string>();
  if (words.length < 3) { for (const word of words) shingles.add(word); return shingles; }
  for (let index = 0; index <= words.length - 3; index += 1) shingles.add(words.slice(index, index + 3).join(" "));
  return shingles;
}

function jaccard(left: Set<string>, right: Set<string>) {
  if (!left.size || !right.size) return 0;
  let overlap = 0;
  for (const value of left) if (right.has(value)) overlap += 1;
  return overlap / (left.size + right.size - overlap);
}

function compatibleStatuses(left: PairableDocument, right: PairableDocument) {
  if (left.status === right.status && !["unknown", "draft"].includes(left.status)) return false;
  return true;
}

function pair(left: PairableDocument, right: PairableDocument): DocumentPairEvidence | null {
  if (EXCLUDED.has(left.status) || EXCLUDED.has(right.status) || !compatibleStatuses(left, right)) return null;
  const exact = left.textHash && right.textHash
    ? left.textHash === right.textHash
    : Boolean(left.text.trim()) && normalizedText(left.text) === normalizedText(right.text);
  const nameSimilarity = jaccard(new Set(filenameTokens(left.filename)), new Set(filenameTokens(right.filename)));
  const textSimilarity = jaccard(wordShingles(left.text), wordShingles(right.text));
  const reasons: string[] = [];
  let confidence = 0;
  if (exact) { confidence = 0.96; reasons.push("Exact normalized content hash"); }
  else {
    confidence = nameSimilarity * 0.45 + textSimilarity * 0.5;
    if (nameSimilarity === 1 && filenameTokens(left.filename).length) reasons.push("Same normalized filename stem");
    else if (nameSimilarity >= 0.5) reasons.push("Similar normalized filename tokens");
    if (textSimilarity >= 0.8) reasons.push("Very high text similarity");
    else if (textSimilarity >= 0.5) reasons.push("Substantial text similarity");
    if ((left.hasRevisions || right.hasRevisions) && textSimilarity >= 0.35) {
      confidence += 0.08; reasons.push("Tracked-change evidence supports a redline variant");
    }
    const redlineStatus = left.status === "redline" || right.status === "redline";
    if (redlineStatus && (left.hasRevisions || right.hasRevisions)) {
      confidence += 0.04; reasons.push("Redline status agrees with native revisions");
    }
  }
  confidence = round(confidence);
  if (confidence < CANDIDATE_THRESHOLD) return null;
  return { leftId: left.id, rightId: right.id, confidence, requiresConfirmation: confidence < CONFIRMATION_THRESHOLD, reasons };
}

/** Produces deterministic proposed version families. Low-confidence families remain confirmation-gated. */
export function pairDocumentVersions(documents: PairableDocument[]): DocumentVersionGroup[] {
  const eligible = [...documents].filter((document) => !EXCLUDED.has(document.status)).sort((a, b) => a.id.localeCompare(b.id));
  const pairs: DocumentPairEvidence[] = [];
  for (let left = 0; left < eligible.length; left += 1) {
    for (let right = left + 1; right < eligible.length; right += 1) {
      const evidence = pair(eligible[left], eligible[right]);
      if (evidence) pairs.push(evidence);
    }
  }
  pairs.sort((a, b) => b.confidence - a.confidence || a.leftId.localeCompare(b.leftId) || a.rightId.localeCompare(b.rightId));
  const parent = new Map(eligible.map((document) => [document.id, document.id]));
  const find = (id: string): string => { const value = parent.get(id)!; if (value === id) return id; const root = find(value); parent.set(id, root); return root; };
  for (const evidence of pairs) {
    const left = find(evidence.leftId); const right = find(evidence.rightId);
    if (left !== right) parent.set(right, left < right ? left : right);
  }
  const components = new Map<string, string[]>();
  for (const document of eligible) {
    const root = find(document.id); const members = components.get(root) ?? []; members.push(document.id); components.set(root, members);
  }
  return [...components.values()].filter((members) => members.length > 1).map((members) => {
    members.sort();
    const memberSet = new Set(members);
    const groupPairs = pairs.filter((evidence) => memberSet.has(evidence.leftId) && memberSet.has(evidence.rightId));
    const confidence = round(Math.min(...groupPairs.map((evidence) => evidence.confidence)));
    return { id: `versions:${members.join(":")}`, documentIds: members, pairs: groupPairs, confidence,
      requiresConfirmation: groupPairs.some((evidence) => evidence.requiresConfirmation) };
  }).sort((a, b) => a.id.localeCompare(b.id));
}

export const DOCUMENT_PAIR_CONFIRMATION_THRESHOLD = CONFIRMATION_THRESHOLD;
