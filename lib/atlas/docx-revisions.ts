import JSZip from "jszip";
import { DocxInspectionError } from "./docx-inspection";

const MAX_ENTRIES = 2_000;
const MAX_EXPANDED_BYTES = 50 * 1024 * 1024;

export type RevisionKind = "insertion" | "deletion";

export type DocxCommentEvidence = {
  id: string;
  author?: string;
  date?: string;
  text: string;
  paragraphId: string;
  baselineStart: number;
  baselineEnd: number;
  currentStart: number;
  currentEnd: number;
  baselineText: string;
  currentText: string;
};

export type DocxRevisionEvidence = {
  kind: RevisionKind;
  id?: string;
  author?: string;
  date?: string;
  text: string;
  paragraphId: string;
  baselineStart: number;
  baselineEnd: number;
  currentStart: number;
  currentEnd: number;
  commentIds: string[];
};

export type DocxRevisionParagraph = {
  id: string;
  baselineText: string;
  currentText: string;
  revisions: DocxRevisionEvidence[];
  comments: DocxCommentEvidence[];
};

export type DocxRevisionDocument = {
  paragraphs: DocxRevisionParagraph[];
  revisions: DocxRevisionEvidence[];
  comments: DocxCommentEvidence[];
  hasTrackedChanges: boolean;
};

type Position = { baseline: number; current: number };
type OpenRevision = { kind: RevisionKind; id?: string; author?: string; date?: string; text: string; start: Position };
type CommentDefinition = { author?: string; date?: string; text: string };

function decodeXml(value: string) {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16))).replace(/&amp;/g, "&");
}

function attr(tag: string, name: string) {
  const match = tag.match(new RegExp(`(?:^|\\s)${name}=(?:"([^"]*)"|'([^']*)')`));
  return match ? decodeXml(match[1] ?? match[2] ?? "") : undefined;
}

function assertSafeXml(xml: string, part: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new DocxInspectionError(`DOCX contains unsupported XML declarations in ${part}`);
  if (!xml.trimStart().startsWith("<?xml") && !xml.trimStart().startsWith("<")) throw new DocxInspectionError(`DOCX XML part is malformed: ${part}`);
}

async function loadParts(bytes: Uint8Array) {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(bytes, { checkCRC32: true }); }
  catch { throw new DocxInspectionError("File content is not a valid .docx package"); }
  const files = Object.values(zip.files).filter((file) => !file.dir);
  if (!zip.file("[Content_Types].xml") || !zip.file("word/document.xml")) throw new DocxInspectionError("File is a ZIP archive, but not a Word document");
  if (!files.length || files.length > MAX_ENTRIES) throw new DocxInspectionError("DOCX package has an unsafe number of entries");
  let expanded = 0;
  const read = async (name: string) => {
    const file = zip.file(name);
    if (!file) return undefined;
    const data = await file.async("uint8array");
    expanded += data.byteLength;
    if (expanded > MAX_EXPANDED_BYTES) throw new DocxInspectionError("DOCX package expands beyond the safe limit", 413);
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  };
  const document = await read("word/document.xml");
  const comments = await read("word/comments.xml");
  if (!document) throw new DocxInspectionError("Word document body is missing");
  assertSafeXml(document, "word/document.xml");
  if (comments) assertSafeXml(comments, "word/comments.xml");
  return { document, comments };
}

function parseCommentDefinitions(xml?: string) {
  const comments = new Map<string, CommentDefinition>();
  if (!xml) return comments;
  for (const match of xml.matchAll(/<w:comment\b([^>]*)>([\s\S]*?)<\/w:comment>/g)) {
    const id = attr(match[1], "w:id");
    if (!id) continue;
    const text = Array.from(match[2].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>/g))
      .map((part) => part[1] === undefined ? "\t" : decodeXml(part[1])).join("");
    comments.set(id, { author: attr(match[1], "w:author"), date: attr(match[1], "w:date"), text });
  }
  return comments;
}

function parseParagraph(xml: string, index: number, definitions: Map<string, CommentDefinition>): DocxRevisionParagraph {
  let baseline = ""; let current = "";
  const revisions: DocxRevisionEvidence[] = [];
  const openRevisions: OpenRevision[] = [];
  const openComments = new Map<string, Position>();
  const commentRanges: Array<{ id: string; start: Position; end: Position }> = [];
  let textTag: "w:t" | "w:delText" | null = null;
  const pos = (): Position => ({ baseline: baseline.length, current: current.length });
  const tokens = xml.match(/<[^>]+>|[^<]+/g) ?? [];
  for (const token of tokens) {
    if (token.startsWith("<")) {
      if (/^<w:(ins|del)\b/.test(token)) {
        const kind = token.startsWith("<w:ins") ? "insertion" : "deletion";
        openRevisions.push({ kind, id: attr(token, "w:id"), author: attr(token, "w:author"), date: attr(token, "w:date"), text: "", start: pos() });
      } else if (/^<\/w:(ins|del)>/.test(token)) {
        const revision = openRevisions.pop();
        if (!revision) throw new DocxInspectionError("DOCX revision markup is malformed");
        const closingKind = token.startsWith("</w:ins") ? "insertion" : "deletion";
        if (revision.kind !== closingKind) throw new DocxInspectionError("DOCX revision markup is malformed");
        const end = pos();
        revisions.push({ ...revision, text: revision.text, paragraphId: `p-${index + 1}`, baselineStart: revision.start.baseline,
          baselineEnd: end.baseline, currentStart: revision.start.current, currentEnd: end.current, commentIds: [] });
      } else if (/^<w:(t|delText)\b/.test(token)) textTag = token.startsWith("<w:delText") ? "w:delText" : "w:t";
      else if (/^<\/w:(t|delText)>/.test(token)) textTag = null;
      else if (/^<w:tab\s*\/>/.test(token)) {
        const active = openRevisions.at(-1); if (active) active.text += "\t";
        if (active?.kind !== "insertion") baseline += "\t";
        if (active?.kind !== "deletion") current += "\t";
      } else if (/^<w:commentRangeStart\b/.test(token)) {
        const id = attr(token, "w:id"); if (id) openComments.set(id, pos());
      } else if (/^<w:commentRangeEnd\b/.test(token)) {
        const id = attr(token, "w:id"); const start = id ? openComments.get(id) : undefined;
        if (id && start) { commentRanges.push({ id, start, end: pos() }); openComments.delete(id); }
      }
    } else if (textTag) {
      const value = decodeXml(token); const active = openRevisions.at(-1); if (active) active.text += value;
      if (active?.kind !== "insertion") baseline += value;
      if (active?.kind !== "deletion") current += value;
    }
  }
  if (openRevisions.length || openComments.size) throw new DocxInspectionError("DOCX revision or comment range is malformed");
  const comments = commentRanges.map(({ id, start, end }) => {
    const definition = definitions.get(id) ?? { text: "" };
    return { id, ...definition, paragraphId: `p-${index + 1}`, baselineStart: start.baseline, baselineEnd: end.baseline,
      currentStart: start.current, currentEnd: end.current, baselineText: baseline.slice(start.baseline, end.baseline), currentText: current.slice(start.current, end.current) };
  });
  for (const revision of revisions) revision.commentIds = comments.filter((comment) =>
    comment.baselineStart <= revision.baselineEnd && comment.baselineEnd >= revision.baselineStart
    && comment.currentStart <= revision.currentEnd && comment.currentEnd >= revision.currentStart).map((comment) => comment.id);
  return { id: `p-${index + 1}`, baselineText: baseline, currentText: current, revisions, comments };
}

export async function extractDocxRevisionEvidence(bytes: Uint8Array): Promise<DocxRevisionDocument> {
  const { document, comments } = await loadParts(bytes);
  const definitions = parseCommentDefinitions(comments);
  const paragraphXml = Array.from(document.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g), (match) => match[0]);
  const paragraphs = paragraphXml.map((xml, index) => parseParagraph(xml, index, definitions))
    .filter((paragraph) => paragraph.baselineText || paragraph.currentText || paragraph.revisions.length || paragraph.comments.length);
  const revisions = paragraphs.flatMap((paragraph) => paragraph.revisions);
  const parsedComments = paragraphs.flatMap((paragraph) => paragraph.comments);
  return { paragraphs, revisions, comments: parsedComments, hasTrackedChanges: revisions.length > 0 };
}
