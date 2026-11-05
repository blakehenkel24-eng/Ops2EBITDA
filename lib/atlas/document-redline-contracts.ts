export type SourceAnchor = {
  /** OOXML part containing the anchored paragraph. */
  part: `word/${string}.xml`;
  /** Zero-based paragraph position within the part. */
  paragraphIndex: number;
  /** Exact visible text expected in the paragraph. */
  expectedText: string;
  /** SHA-256 of normalized expectedText. */
  normalizedTextHash: string;
};

export type RevisionOperation = {
  id: string;
  anchor: SourceAnchor;
  /** UTF-16 offsets into expectedText. */
  start: number;
  end: number;
  replacementText: string;
  /** Attach an explanatory Word comment without changing the selected text. */
  commentOnly?: boolean;
  author: string;
  timestamp: string;
  frameworkVersionId: string;
  frameworkRuleId: string;
  comment: {
    author: string;
    initials?: string;
    text: string;
  };
};

export type RenderValidationResult = {
  packageValid: boolean;
  anchorsValidated: number;
  revisionsWritten: number;
  commentsWritten: number;
  changedParts: string[];
  errors: string[];
};

export type RenderRedlineResult = {
  bytes: Uint8Array;
  validation: RenderValidationResult;
};
