import { createHash } from "node:crypto";
import JSZip from "jszip";
import type { RenderRedlineResult, RevisionOperation, SourceAnchor } from "./document-redline-contracts";

const WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
const COMMENTS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments";
const COMMENTS_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml";

export class DocumentRedlineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentRedlineError";
  }
}

export function normalizeAnchorText(text: string) {
  return text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

export function hashAnchorText(text: string) {
  return createHash("sha256").update(normalizeAnchorText(text), "utf8").digest("hex");
}

export function createSourceAnchor(input: Omit<SourceAnchor, "normalizedTextHash">): SourceAnchor {
  return { ...input, normalizedTextHash: hashAnchorText(input.expectedText) };
}

function escapeXml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function decodeXml(text: string) {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n: string) => String.fromCodePoint(Number.parseInt(n, 16))).replace(/&amp;/g, "&");
}

function paragraphText(xml: string) {
  return Array.from(xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>/g))
    .map((match) => match[1] === undefined ? "\t" : decodeXml(match[1])).join("");
}

function xmlRun(text: string, runProperties = "") {
  if (!text) return "";
  const preserve = /^\s|\s$|\s{2}/.test(text) ? ' xml:space="preserve"' : "";
  return `<w:r>${runProperties}<w:t${preserve}>${escapeXml(text)}</w:t></w:r>`;
}

function patchParagraph(paragraph: string, operation: RevisionOperation, revisionId: number, commentId: number) {
  if (/<w:(?:fldChar|instrText|hyperlink|ins|del|moveFrom|moveTo)\b/.test(paragraph)) {
    throw new DocumentRedlineError(`Operation ${operation.id} targets unsupported field, hyperlink, or existing revision content`);
  }
  const open = paragraph.match(/^<w:p(?:\s[^>]*)?>/)?.[0];
  if (!open) throw new DocumentRedlineError(`Operation ${operation.id} has malformed target paragraph`);
  const pPr = paragraph.match(/<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/)?.[0] ?? "";
  const rPr = paragraph.match(/<w:rPr(?:\s[^>]*)?>[\s\S]*?<\/w:rPr>/)?.[0] ?? "";
  const current = paragraphText(paragraph);
  if (current !== operation.anchor.expectedText || hashAnchorText(current) !== operation.anchor.normalizedTextHash) {
    throw new DocumentRedlineError(`Operation ${operation.id} source anchor does not match document`);
  }
  if (operation.start < 0 || operation.end <= operation.start || operation.end > current.length) {
    throw new DocumentRedlineError(`Operation ${operation.id} has invalid text offsets`);
  }
  const before = current.slice(0, operation.start);
  const deleted = current.slice(operation.start, operation.end);
  const after = current.slice(operation.end);
  const author = escapeXml(operation.author);
  const date = escapeXml(operation.timestamp);
  if (operation.commentOnly) {
    return `${open}${pPr}${xmlRun(before, rPr)}<w:commentRangeStart w:id="${commentId}"/>${xmlRun(deleted, rPr)}` +
      `<w:commentRangeEnd w:id="${commentId}"/><w:r><w:commentReference w:id="${commentId}"/></w:r>${xmlRun(after, rPr)}</w:p>`;
  }
  return `${open}${pPr}${xmlRun(before, rPr)}<w:commentRangeStart w:id="${commentId}"/>` +
    `<w:del w:id="${revisionId}" w:author="${author}" w:date="${date}"><w:r>${rPr}<w:delText xml:space="preserve">${escapeXml(deleted)}</w:delText></w:r></w:del>` +
    `<w:ins w:id="${revisionId + 1}" w:author="${author}" w:date="${date}">${xmlRun(operation.replacementText, rPr)}</w:ins>` +
    `<w:commentRangeEnd w:id="${commentId}"/><w:r><w:commentReference w:id="${commentId}"/></w:r>${xmlRun(after, rPr)}</w:p>`;
}

function addCommentsRelationship(xml: string) {
  if (xml.includes(COMMENTS_REL)) return xml;
  const ids = Array.from(xml.matchAll(/Id="rId(\d+)"/g), (m) => Number(m[1]));
  const id = (ids.length ? Math.max(...ids) : 0) + 1;
  return xml.replace(/<\/Relationships>\s*$/, `<Relationship Id="rId${id}" Type="${COMMENTS_REL}" Target="comments.xml"/></Relationships>`);
}

function addCommentsContentType(xml: string) {
  if (xml.includes(COMMENTS_CONTENT_TYPE)) return xml;
  return xml.replace(/<\/Types>\s*$/, `<Override PartName="/word/comments.xml" ContentType="${COMMENTS_CONTENT_TYPE}"/></Types>`);
}

function enableTrackRevisions(xml: string) {
  if (/<w:trackRevisions\b/.test(xml)) return xml;
  return xml.replace(/<w:settings([^>]*)>/, `<w:settings$1><w:trackRevisions/>`);
}

function commentsXml(operations: RevisionOperation[], firstId: number, existing?: string) {
  const body = operations.map((operation, index) => {
    const id = firstId + index;
    const initials = escapeXml(operation.comment.initials ?? operation.comment.author.split(/\s+/).map((part) => part[0]).join("").slice(0, 4));
    return `<w:comment w:id="${id}" w:author="${escapeXml(operation.comment.author)}" w:initials="${initials}" w:date="${escapeXml(operation.timestamp)}"><w:p><w:r><w:t xml:space="preserve">${escapeXml(operation.comment.text)}</w:t></w:r></w:p></w:comment>`;
  }).join("");
  if (existing) {
    if (/<w:comments\b[^>]*\/>\s*$/.test(existing)) {
      return existing.replace(/<w:comments\b([^>]*)\/>\s*$/, `<w:comments$1>${body}</w:comments>`);
    }
    return existing.replace(/<\/w:comments>\s*$/, `${body}</w:comments>`);
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments xmlns:w="${WORD_NS}">${body}</w:comments>`;
}

export async function renderDocumentRedline(bytes: Uint8Array, operations: RevisionOperation[]): Promise<RenderRedlineResult> {
  if (!operations.length) throw new DocumentRedlineError("At least one revision operation is required");
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(bytes, { checkCRC32: true }); }
  catch { throw new DocumentRedlineError("Input is not a valid DOCX package"); }
  if (!zip.file("[Content_Types].xml") || !zip.file("word/document.xml")) throw new DocumentRedlineError("Input package is not a Word document");

  const grouped = new Map<string, RevisionOperation[]>();
  for (const operation of operations) {
    if (operation.anchor.part !== "word/document.xml") throw new DocumentRedlineError(`Unsupported OOXML part: ${operation.anchor.part}`);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(operation.timestamp)) throw new DocumentRedlineError(`Operation ${operation.id} timestamp must be ISO UTC`);
    const list = grouped.get(operation.anchor.part) ?? [];
    list.push(operation); grouped.set(operation.anchor.part, list);
  }

  const changedParts = new Set<string>();
  let revisionId = 1;
  const priorComments = zip.file("word/comments.xml") ? await zip.file("word/comments.xml")!.async("string") : undefined;
  const priorCommentIds = priorComments ? Array.from(priorComments.matchAll(/<w:comment\b[^>]*w:id="(\d+)"/g), (match) => Number(match[1])) : [];
  const firstCommentId = priorCommentIds.length ? Math.max(...priorCommentIds) + 1 : 0;
  let commentId = firstCommentId;
  for (const [part, partOperations] of grouped) {
    const file = zip.file(part);
    if (!file) throw new DocumentRedlineError(`Anchored OOXML part is missing: ${part}`);
    let xml = await file.async("string");
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new DocumentRedlineError(`Unsafe XML declaration in ${part}`);
    const paragraphs = Array.from(xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g));
    const indexes = new Set<number>();
    for (const operation of partOperations) {
      if (indexes.has(operation.anchor.paragraphIndex)) throw new DocumentRedlineError("Multiple operations on one paragraph are not supported");
      indexes.add(operation.anchor.paragraphIndex);
      const match = paragraphs[operation.anchor.paragraphIndex];
      if (!match || match.index === undefined) throw new DocumentRedlineError(`Operation ${operation.id} paragraph anchor is missing`);
      const replacement = patchParagraph(match[0], operation, revisionId, commentId);
      xml = xml.slice(0, match.index) + replacement + xml.slice(match.index + match[0].length);
      const delta = replacement.length - match[0].length;
      for (const later of paragraphs) if (later.index !== undefined && later.index > match.index) later.index += delta;
      if (!operation.commentOnly) revisionId += 2;
      commentId += 1;
    }
    zip.file(part, xml); changedParts.add(part);
  }

  zip.file("word/comments.xml", commentsXml(operations, firstCommentId, priorComments)); changedParts.add("word/comments.xml");
  const relPath = "word/_rels/document.xml.rels";
  const rels = zip.file(relPath) ? await zip.file(relPath)!.async("string") : `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${REL_NS}"></Relationships>`;
  zip.file(relPath, addCommentsRelationship(rels)); changedParts.add(relPath);
  const types = await zip.file("[Content_Types].xml")!.async("string");
  zip.file("[Content_Types].xml", addCommentsContentType(types)); changedParts.add("[Content_Types].xml");
  const settingsPath = "word/settings.xml";
  if (zip.file(settingsPath)) {
    zip.file(settingsPath, enableTrackRevisions(await zip.file(settingsPath)!.async("string"))); changedParts.add(settingsPath);
  }

  const output = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
  try { await JSZip.loadAsync(output, { checkCRC32: true }); }
  catch { throw new DocumentRedlineError("Rendered DOCX package failed validation"); }
  const revisionsWritten = operations.filter((operation) => !operation.commentOnly).length * 2;
  return { bytes: output, validation: { packageValid: true, anchorsValidated: operations.length, revisionsWritten, commentsWritten: operations.length, changedParts: [...changedParts], errors: [] } };
}
