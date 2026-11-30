import { describe, expect, it } from "vitest";
import { inflateRawSync } from "node:zlib";
import { generateMemoDocx, generateMemoPdf, memoCoverLine, type ExportMemo } from "./export";
import type { ResearchMemo } from "./types";
import { PRODUCT_ENDORSED } from "@/lib/product";

function readZipEntry(archive: Buffer, entryName: string): Buffer {
  const endOfCentralDirectory = archive.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (endOfCentralDirectory === -1) throw new Error("Invalid ZIP: central directory missing");

  const centralDirectoryOffset = archive.readUInt32LE(endOfCentralDirectory + 16);
  const entryCount = archive.readUInt16LE(endOfCentralDirectory + 10);
  let offset = centralDirectoryOffset;

  for (let index = 0; index < entryCount; index++) {
    if (archive.readUInt32LE(offset) !== 0x02014b50) throw new Error("Invalid ZIP: malformed directory entry");

    const compression = archive.readUInt16LE(offset + 10);
    const compressedSize = archive.readUInt32LE(offset + 20);
    const fileNameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    const localHeaderOffset = archive.readUInt32LE(offset + 42);
    const name = archive.subarray(offset + 46, offset + 46 + fileNameLength).toString("utf8");

    if (name === entryName) {
      if (archive.readUInt32LE(localHeaderOffset) !== 0x04034b50) throw new Error("Invalid ZIP: local header missing");
      const localNameLength = archive.readUInt16LE(localHeaderOffset + 26);
      const localExtraLength = archive.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
      const compressed = archive.subarray(dataStart, dataStart + compressedSize);

      if (compression === 0) return compressed;
      if (compression === 8) return inflateRawSync(compressed);
      throw new Error(`Unsupported ZIP compression method: ${compression}`);
    }

    offset += 46 + fileNameLength + extraLength + commentLength;
  }

  throw new Error(`ZIP entry not found: ${entryName}`);
}

function sampleMemo(markdown: string): ResearchMemo {
  return {
    mode: "chat",
    query: "Jewelry Retail. Geography: North America.",
    markdown,
    sources: [],
    confidence: "medium",
    createdAt: "Jul 4, 2026",
    scores: {},
  };
}

describe("Bridge PDF export", () => {
  it("renders markdown structure instead of leaking raw markdown syntax", () => {
    const pdf = generateMemoPdf(sampleMemo([
      "# PE Market Research Memo",
      "> **Executive Read:** Fragmented market with margin pressure.",
      "",
      "## Industry Metrics",
      "| Metric / KPI | Directional Range | Diligence Implication |",
      "|---|---|---|",
      "| Gross margin | **40-85%** | Validate by channel mix |",
      "",
      "### Critical Gaps",
      "- **EBITDA margin:** private benchmark still needed.",
    ].join("\n")));

    const raw = Buffer.from(pdf).toString("latin1");
    expect(raw).toContain("Executive");
    expect(raw).toContain("Read:");
    expect(raw).toContain("Gross margin");
    expect(raw).not.toContain("CHAT MODE");
    expect(raw).not.toContain("CONFIDENCE:");
    expect(raw).not.toContain("0 SOURCES");
    expect(raw).not.toContain("> **Executive Read:**");
    expect(raw).not.toContain("### Critical Gaps");
    expect(raw).not.toContain("|---|---|---|");
    expect(raw).not.toContain("**EBITDA margin:**");
  });
});

describe("Bridge DOCX export", () => {
  it("creates a structurally valid OOXML document from markdown", async () => {
    const docx = await generateMemoDocx(sampleMemo([
      "# PE Market Research Memo",
      "> **Executive Read:** Fragmented market with margin pressure.",
      "",
      "## Industry Metrics",
      "| Metric / KPI | Directional Range | Diligence Implication |",
      "|---|---|---|",
      "| Gross margin | **40-85%** | Validate by channel mix |",
      "",
      "### Critical Gaps",
      "- **EBITDA margin:** private benchmark still needed.",
      "1. Validate channel mix.",
    ].join("\n")));

    const archive = Buffer.from(docx);
    expect(archive.subarray(0, 4).toString("hex")).toBe("504b0304");

    const contentTypes = readZipEntry(archive, "[Content_Types].xml").toString("utf8");
    const relationships = readZipEntry(archive, "_rels/.rels").toString("utf8");
    const document = readZipEntry(archive, "word/document.xml").toString("utf8");
    const numbering = readZipEntry(archive, "word/numbering.xml").toString("utf8");
    const footer = readZipEntry(archive, "word/footer1.xml").toString("utf8");

    expect(contentTypes).toContain("application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml");
    expect(relationships).toContain("officeDocument");
    expect(document).toContain("PE Market Research Memo");
    expect(document).toContain("Executive Read:");
    expect(document).toContain("Gross margin");
    expect(document).toContain("40-85%");
    expect(document).toContain("<w:tbl>");
    expect(document).toContain('<w:gridCol w:w="3120"');
    expect(document).not.toContain('<w:gridCol w:w="100"');
    expect(document).toContain("<w:numPr>");
    expect(document).not.toContain("# PE Market Research Memo");
    expect(document).not.toContain("**Executive Read:**");
    expect(document).not.toContain("|---|---|---|");
    expect(numbering).toContain('w:numFmt w:val="decimal"');
    expect(footer).toContain('w:fldChar w:fldCharType="begin"');
    expect(footer).toContain("PAGE");
  });
});

const REPORT_BLOCK_MARKDOWN = [
  "# PE Market Research Memo",
  "## Executive Read",
  "> **TL;DR:** Fragmented market.",
  "```kpis",
  JSON.stringify([{ label: "Market size", value: "$9.4bn", cite: [3] }, { label: "CAGR", value: "6.1%" }, { label: "Margin", value: "18%" }]),
  "```",
  "## Bull vs Bear",
  "```bullbear",
  JSON.stringify({ rows: [{ bull: "Recurring revenue", bear: "Route density risk" }], swing: "Technician retention" }),
  "```",
  "## Red Flags and Underwriting Risks",
  "```risks",
  JSON.stringify([{ risk: "Labour inflation", severity: "high", mitigant: "Price pass-through" }]),
  "```",
].join("\n");

describe("report blocks in exports", () => {
  it("PDF draws KPI, bull/bear and risk blocks as tables, not JSON", () => {
    const raw = Buffer.from(generateMemoPdf(sampleMemo(REPORT_BLOCK_MARKDOWN))).toString("latin1");
    for (const text of ["Market", "Bull", "Technician", "Labour", "Severity", "Swing"]) {
      expect(raw).toContain(text);
    }
    expect(raw).not.toContain('"severity"');
    expect(raw).not.toContain("```");
  });

  it("DOCX draws the three blocks as tables", async () => {
    const docx = Buffer.from(await generateMemoDocx(sampleMemo(REPORT_BLOCK_MARKDOWN)));
    const document = readZipEntry(docx, "word/document.xml").toString("utf8");
    expect((document.match(/<w:tbl>/g) ?? []).length).toBe(3);
    for (const text of ["Market size", "Bull case", "Swing factor:", "Technician retention", "Labour inflation", "High"]) {
      expect(document).toContain(text);
    }
    expect(document).not.toContain('"severity"');
  });
});

const BRIDGE_MARKDOWN = [
  "# Acme - Private Company Research Memo",
  "## Executive Read",
  "> **TL;DR:** Pricing carries the case.",
  "## From operations to EBITDA",
  "Pricing and density carry most of the bridge; the add-on is an assumption.",
  "```bridge",
  JSON.stringify({
    unit: "$M",
    basis: "sourced",
    start: { label: "Entry EBITDA", value: 12, cite: [4] },
    steps: [
      { label: "Price realisation", value: 2.1, cite: [3] },
      { label: "Wage inflation", value: -0.8 },
    ],
    end: { label: "Exit EBITDA" },
  }),
  "```",
].join("\n");

function reportMemo(markdown: string): ExportMemo {
  return {
    ...sampleMemo(markdown),
    mode: "company",
    query: "Acme",
    cover: { subject: "Acme", createdAt: 1764000000000, receipts: 277 },
  };
}

describe("memo identity on export covers", () => {
  it("builds the cover line from the run meta", () => {
    expect(memoCoverLine(reportMemo("x"))).toBe(`${PRODUCT_ENDORSED}  ·  Nov 24, 2025  ·  277 receipts`);
    expect(memoCoverLine(sampleMemo("x"))).toBe(`${PRODUCT_ENDORSED}  ·  Jul 4, 2026`);
  });

  it("PDF cover carries the wordmark, product line and receipt count, with no memo number or tagline; the bridge exports as a table", () => {
    const raw = Buffer.from(generateMemoPdf(reportMemo(BRIDGE_MARKDOWN))).toString("latin1");
    for (const text of ["EBITDA", PRODUCT_ENDORSED, "277 receipts", "Lever", "Running total", "Price realisation [3]", "+$2.1M", "$14.1M", "-$0.8M", "$13.3M", "Basis:", "Sourced."]) {
      expect(raw).toContain(text);
    }
    expect(raw).not.toMatch(/Bridge memo \d/);
    expect(raw).not.toContain("Operations become EBITDA.");
    expect(raw).not.toContain("```bridge");
    expect(raw).not.toContain('"steps"');
  });

  it("Word cover carries the same identity, a bridge-glyph divider between sections, and the bridge table", async () => {
    const docx = Buffer.from(await generateMemoDocx(reportMemo(BRIDGE_MARKDOWN)));
    const document = readZipEntry(docx, "word/document.xml").toString("utf8");
    for (const text of ["Ops", "EBITDA", PRODUCT_ENDORSED, "277 receipts", "Lever", "Running total", "+$2.1M", "$13.3M", "Basis: Sourced"]) {
      expect(document).toContain(text);
    }
    expect(document).toContain('w:color w:val="B98935"');
    expect((document.match(/<w:drawing>/g) ?? []).length).toBe(1);
    expect(document).toContain("<w:titlePg/>");
    expect(document).not.toContain('"steps"');
  });
});
