import {
  SnapshotPayloadSchema,
  type CodeSlice,
  type SnapshotDiagnostic,
  type SnapshotPayload,
} from "@learnforge/shared";
import { stripAnsiAndOsc } from "./ringBuffer.js";

export const LAYER1_SLICE_RADIUS = 25; // ±25 lines => max 51 lines
export const MAX_DIAGNOSTICS = 30;
export const MAX_NOTEBOOK_TRACEBACK_LINES = 40;

const DATA_URI_BASE64_REGEX =
  /data:[a-zA-Z0-9/+.-]+;base64,[A-Za-z0-9+/=\r\n]+/gi;
const LONG_BASE64_BLOB_REGEX = /\b[A-Za-z0-9+/]{160,}={0,2}\b/g;
const HTML_BLOCK_REGEX = /<(?:html|style|script|svg)[\s\S]*?<\/(?:html|style|script|svg)>/gi;
const HTML_TAG_REGEX = /<\/?[a-zA-Z][^>]*>/g;

export function stripBase64AndHtml(raw: string): string {
  return stripAnsiAndOsc(raw)
    .replace(DATA_URI_BASE64_REGEX, "[base64-image-stripped]")
    .replace(HTML_BLOCK_REGEX, "[html-output-stripped]")
    .replace(LONG_BASE64_BLOB_REGEX, "[base64-blob-stripped]");
}

export function stripHtmlTags(raw: string): string {
  return stripBase64AndHtml(raw).replace(HTML_TAG_REGEX, "");
}

export interface RawDiagnosticInput {
  line: number; // 1-based line number
  severity: "error" | "warning" | "info" | "hint";
  source?: string;
  message: string;
}

export function normalizeDiagnostics(
  diagnostics: ReadonlyArray<RawDiagnosticInput>,
): SnapshotDiagnostic[] {
  const filtered: SnapshotDiagnostic[] = [];

  for (const diag of diagnostics) {
    if (diag.severity !== "error" && diag.severity !== "warning") {
      continue;
    }
    filtered.push({
      line: Math.max(0, Math.floor(diag.line)),
      severity: diag.severity,
      source: diag.source && diag.source.trim().length > 0 ? diag.source : "lsp",
      message: stripBase64AndHtml(diag.message).trim(),
    });
  }

  // Prioritize errors before warnings, then ascending line number
  filtered.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === "error" ? -1 : 1;
    }
    return a.line - b.line;
  });

  return filtered.slice(0, MAX_DIAGNOSTICS);
}

export function computeSurgicalCodeSlice(
  lines: ReadonlyArray<string>,
  cursorLine1Based: number,
  selectedRange1Based: [number, number] | null,
  radius = LAYER1_SLICE_RADIUS,
): CodeSlice {
  const totalLines = lines.length;
  if (totalLines === 0) {
    return { startLine: 1, endLine: 1, content: "" };
  }

  const clampedCursor = Math.min(totalLines, Math.max(1, cursorLine1Based));
  const maxWindowLines = radius * 2 + 1;

  let anchorLine = clampedCursor;
  if (selectedRange1Based) {
    const selStart = Math.min(totalLines, Math.max(1, selectedRange1Based[0]));
    const selEnd = Math.min(totalLines, Math.max(selStart, selectedRange1Based[1]));
    if (selEnd - selStart + 1 <= maxWindowLines) {
      anchorLine = Math.floor((selStart + selEnd) / 2);
    }
  }

  const startLine = Math.max(1, anchorLine - radius);
  const endLine = Math.min(totalLines, anchorLine + radius);

  const numbered: string[] = [];
  for (let lineNum = startLine; lineNum <= endLine; lineNum += 1) {
    const text = lines[lineNum - 1] ?? "";
    numbered.push(`${lineNum}: ${text}`);
  }

  return {
    startLine,
    endLine,
    content: numbered.join("\n"),
  };
}

export interface TextDocumentSnapshotInput {
  file: string | null;
  languageId: string | null;
  text: string;
  cursorLine: number; // 1-based
  selectedRange: [number, number] | null; // 1-based inclusive
  diagnostics: ReadonlyArray<RawDiagnosticInput>;
  lastTerminalLog: string;
}

export function buildTextDocumentSnapshot(
  input: TextDocumentSnapshotInput,
): SnapshotPayload {
  const isRawIpynb = Boolean(input.file?.toLowerCase().endsWith(".ipynb"));
  const sanitizedText = isRawIpynb ? stripBase64AndHtml(input.text) : input.text;
  const rawLines = sanitizedText.replace(/\r\n/g, "\n").split("\n");
  const totalLines = Math.max(1, rawLines.length);
  const cursorLine = Math.min(totalLines, Math.max(1, input.cursorLine));

  const codeSlice = computeSurgicalCodeSlice(
    rawLines,
    cursorLine,
    input.selectedRange,
    LAYER1_SLICE_RADIUS,
  );

  return SnapshotPayloadSchema.parse({
    file: input.file,
    languageId: input.languageId,
    cursorLine,
    selectedRange: input.selectedRange,
    codeSlice,
    diagnostics: normalizeDiagnostics(input.diagnostics),
    lastTerminalLog: stripBase64AndHtml(input.lastTerminalLog),
  });
}

export interface NotebookOutputItemInput {
  mime: string;
  dataText: string;
}

export interface NotebookSnapshotInput {
  file: string | null;
  cellIndex: number;
  languageId: string;
  cellSource: string;
  cursorLine?: number | null; // 1-based inside cell
  selectedRange?: [number, number] | null;
  outputs: ReadonlyArray<NotebookOutputItemInput>;
  diagnostics: ReadonlyArray<RawDiagnosticInput>;
  lastTerminalLog: string;
}

const ALLOWED_NOTEBOOK_TEXT_MIMES = new Set<string>([
  "application/vnd.code.notebook.error",
  "application/vnd.code.notebook.stderr",
  "text/plain",
]);

function looksLikeTraceback(text: string): boolean {
  return (
    /traceback\s*\(most recent call last\)/i.test(text) ||
    /\b(?:Error|Exception|AssertionError|TypeError|ValueError|KeyError|NameError|RuntimeError|IndexError|ZeroDivisionError|ModuleNotFoundError):/.test(
      text,
    )
  );
}

export function extractNotebookErrorTraceback(
  outputs: ReadonlyArray<NotebookOutputItemInput>,
): string {
  const blocks: string[] = [];

  for (const item of outputs) {
    const mime = item.mime.toLowerCase().trim();
    // Explicitly strip all image/*, text/html, plotly, javascript, binary outputs
    if (!ALLOWED_NOTEBOOK_TEXT_MIMES.has(mime)) {
      continue;
    }

    if (mime === "application/vnd.code.notebook.error") {
      try {
        const parsed = JSON.parse(item.dataText) as {
          name?: unknown;
          message?: unknown;
          stack?: unknown;
        };
        const name = typeof parsed.name === "string" ? parsed.name : "Error";
        const message =
          typeof parsed.message === "string" ? parsed.message : "";
        const stack = typeof parsed.stack === "string" ? parsed.stack : "";
        const formatted = stack
          ? stripHtmlTags(stack)
          : stripHtmlTags(`${name}: ${message}`);
        if (formatted.trim().length > 0) {
          blocks.push(formatted.trim());
        }
      } catch {
        const fallback = stripHtmlTags(item.dataText).trim();
        if (fallback.length > 0) {
          blocks.push(fallback);
        }
      }
      continue;
    }

    if (mime === "application/vnd.code.notebook.stderr") {
      const cleaned = stripHtmlTags(item.dataText).trim();
      if (cleaned.length > 0) {
        blocks.push(cleaned);
      }
      continue;
    }

    if (mime === "text/plain") {
      const cleaned = stripHtmlTags(item.dataText).trim();
      if (cleaned.length > 0 && looksLikeTraceback(cleaned)) {
        blocks.push(cleaned);
      }
    }
  }

  if (blocks.length === 0) {
    return "";
  }

  const allLines = blocks.join("\n").split("\n");
  return allLines.slice(-MAX_NOTEBOOK_TRACEBACK_LINES).join("\n");
}

export function buildNotebookSnapshot(
  input: NotebookSnapshotInput,
): SnapshotPayload {
  const cleanSource = stripBase64AndHtml(input.cellSource).replace(/\r\n/g, "\n");
  const cellLines = cleanSource.split("\n");
  const totalCellLines = Math.max(1, cellLines.length);
  const cursorLine =
    input.cursorLine !== null && input.cursorLine !== undefined
      ? Math.min(totalCellLines, Math.max(1, input.cursorLine))
      : 1;

  const slice = computeSurgicalCodeSlice(
    cellLines,
    cursorLine,
    input.selectedRange ?? null,
    LAYER1_SLICE_RADIUS,
  );

  const traceback = extractNotebookErrorTraceback(input.outputs);
  const contentParts = [
    `# Active Notebook Cell [${input.cellIndex}]`,
    slice.content,
  ];
  if (traceback.length > 0) {
    contentParts.push("# Plain-Text Error Traceback", traceback);
  }

  return SnapshotPayloadSchema.parse({
    file: input.file,
    languageId: input.languageId || "python",
    cursorLine,
    selectedRange: input.selectedRange ?? null,
    codeSlice: {
      startLine: slice.startLine,
      endLine: slice.endLine,
      content: contentParts.join("\n"),
    },
    diagnostics: normalizeDiagnostics(input.diagnostics),
    lastTerminalLog: stripBase64AndHtml(input.lastTerminalLog),
  });
}

export function buildEmptySnapshot(lastTerminalLog: string): SnapshotPayload {
  return SnapshotPayloadSchema.parse({
    file: null,
    languageId: null,
    cursorLine: null,
    selectedRange: null,
    codeSlice: null,
    diagnostics: [],
    lastTerminalLog: stripBase64AndHtml(lastTerminalLog),
  });
}
