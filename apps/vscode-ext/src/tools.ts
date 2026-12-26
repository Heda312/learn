import fs from "node:fs";
import path from "node:path";
import type { Layer2ToolArgs, Layer2ToolName } from "@learnforge/shared";
import {
  WorkspaceIgnoreFilter,
  resolveWorkspaceSafePath,
} from "./pathSandbox.js";
import { stripBase64AndHtml } from "./snapshot.js";

export const LAYER2_MAX_LINES = 80;
const MAX_TEXT_FILE_BYTES = 1_048_576; // 1 MiB guard for search/read

export interface Layer2ToolResult {
  ok: boolean;
  data: string;
}

export interface ExecuteLayer2ToolOptions {
  symbolProvider?: (absPath: string) => Promise<string[] | null>;
}

function isBinaryBuffer(buf: Buffer): boolean {
  const sampleLen = Math.min(buf.length, 4096);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buf[i] === 0) {
      return true;
    }
  }
  return false;
}

function capLines(lines: ReadonlyArray<string>, maxLines = LAYER2_MAX_LINES): string {
  return lines.slice(0, maxLines).join("\n");
}

function extractNotebookSourceLines(rawJson: string): string[] {
  try {
    const parsed = JSON.parse(rawJson) as {
      cells?: Array<{ cell_type?: unknown; source?: unknown }>;
    };
    if (!Array.isArray(parsed.cells)) {
      return stripBase64AndHtml(rawJson).replace(/\r\n/g, "\n").split("\n");
    }
    const out: string[] = [];
    parsed.cells.forEach((cell, idx) => {
      const cellType = typeof cell.cell_type === "string" ? cell.cell_type : "code";
      out.push(`# --- Cell ${idx} (${cellType}) ---`);
      const sourceText = Array.isArray(cell.source)
        ? cell.source.map(String).join("")
        : typeof cell.source === "string"
          ? cell.source
          : "";
      const cleanLines = stripBase64AndHtml(sourceText)
        .replace(/\r\n/g, "\n")
        .split("\n");
      out.push(...cleanLines);
    });
    return out;
  } catch {
    return stripBase64AndHtml(rawJson).replace(/\r\n/g, "\n").split("\n");
  }
}

function readTextFileLines(absPath: string): { ok: true; lines: string[] } | { ok: false; error: string } {
  const stat = fs.statSync(absPath);
  if (!stat.isFile()) {
    return { ok: false, error: "Target path is not a regular file" };
  }
  if (stat.size > MAX_TEXT_FILE_BYTES) {
    return { ok: false, error: "Target file exceeds 1 MiB Layer 2 read limit" };
  }
  const buf = fs.readFileSync(absPath);
  if (isBinaryBuffer(buf)) {
    return { ok: false, error: "Binary files are not supported by Layer 2 tools" };
  }

  const text = buf.toString("utf8");
  if (absPath.toLowerCase().endsWith(".ipynb")) {
    return { ok: true, lines: extractNotebookSourceLines(text) };
  }

  return { ok: true, lines: text.replace(/\r\n/g, "\n").split("\n") };
}

function buildFallbackOutline(lines: ReadonlyArray<string>): string[] {
  const outline: string[] = [];
  const patterns: Array<{ label: string; regex: RegExp }> = [
    {
      label: "symbol",
      regex:
        /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|class|interface|type|enum)\s+([A-Za-z0-9_$]+)/,
    },
    {
      label: "const",
      regex:
        /^\s*(?:export\s+)?(?:const|let)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z0-9_$]+)\s*=>/,
    },
    {
      label: "python",
      regex: /^\s*(?:async\s+)?(?:def|class)\s+([A-Za-z0-9_]+)/,
    },
    {
      label: "heading",
      regex: /^(#{1,4})\s+(.+)$/,
    },
    {
      label: "section",
      regex: /^([a-zA-Z0-9_.-]+):\s*(?:#.*)?$/,
    },
  ];

  for (let i = 0; i < lines.length && outline.length < LAYER2_MAX_LINES; i += 1) {
    const rawLine = lines[i] ?? "";
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) continue;

    for (const pat of patterns) {
      if (pat.regex.test(rawLine)) {
        outline.push(`L${i + 1}: ${trimmed.slice(0, 120)}`);
        break;
      }
    }
  }

  if (outline.length === 0 && lines.length > 0) {
    for (let i = 0; i < Math.min(lines.length, 20); i += 1) {
      const trimmed = (lines[i] ?? "").trim();
      if (trimmed.length > 0) {
        outline.push(`L${i + 1}: ${trimmed.slice(0, 120)}`);
      }
    }
  }

  return outline.slice(0, LAYER2_MAX_LINES);
}

async function handleReadLines(
  workspacePath: string,
  ignoreFilter: WorkspaceIgnoreFilter,
  args: Layer2ToolArgs,
): Promise<Layer2ToolResult> {
  if (!args.path) {
    return { ok: false, data: "read_lines requires args.path" };
  }

  const resolved = resolveWorkspaceSafePath(workspacePath, args.path);
  if (!resolved.ok) {
    return { ok: false, data: resolved.error };
  }
  if (ignoreFilter.isIgnored(resolved.relPosixPath, false)) {
    return { ok: false, data: "Access denied: path is excluded by .gitignore" };
  }
  if (!fs.existsSync(resolved.absPath)) {
    return { ok: false, data: `File not found: ${resolved.relPosixPath}` };
  }

  const fileLines = readTextFileLines(resolved.absPath);
  if (!fileLines.ok) {
    return { ok: false, data: fileLines.error };
  }

  const total = fileLines.lines.length;
  if (total === 0) {
    return { ok: true, data: "" };
  }

  const requestedStart = args.startLine ?? 1;
  const startLine = Math.min(total, Math.max(1, requestedStart));
  const requestedEnd = args.endLine ?? startLine + LAYER2_MAX_LINES - 1;
  const clampedEnd = Math.min(
    total,
    Math.max(startLine, requestedEnd),
    startLine + LAYER2_MAX_LINES - 1,
  );

  const out: string[] = [];
  for (let lineNum = startLine; lineNum <= clampedEnd; lineNum += 1) {
    out.push(`${lineNum}: ${fileLines.lines[lineNum - 1] ?? ""}`);
  }

  return { ok: true, data: capLines(out, LAYER2_MAX_LINES) };
}

async function handleGetFileOutline(
  workspacePath: string,
  ignoreFilter: WorkspaceIgnoreFilter,
  args: Layer2ToolArgs,
  options?: ExecuteLayer2ToolOptions,
): Promise<Layer2ToolResult> {
  if (!args.path) {
    return { ok: false, data: "get_file_outline requires args.path" };
  }

  const resolved = resolveWorkspaceSafePath(workspacePath, args.path);
  if (!resolved.ok) {
    return { ok: false, data: resolved.error };
  }
  if (ignoreFilter.isIgnored(resolved.relPosixPath, false)) {
    return { ok: false, data: "Access denied: path is excluded by .gitignore" };
  }
  if (!fs.existsSync(resolved.absPath)) {
    return { ok: false, data: `File not found: ${resolved.relPosixPath}` };
  }

  if (options?.symbolProvider) {
    try {
      const lspOutline = await options.symbolProvider(resolved.absPath);
      if (lspOutline && lspOutline.length > 0) {
        return { ok: true, data: capLines(lspOutline, LAYER2_MAX_LINES) };
      }
    } catch {
      // Fall back to structural outline parser
    }
  }

  const fileLines = readTextFileLines(resolved.absPath);
  if (!fileLines.ok) {
    return { ok: false, data: fileLines.error };
  }

  const outline = buildFallbackOutline(fileLines.lines);
  return {
    ok: true,
    data:
      outline.length > 0
        ? capLines(outline, LAYER2_MAX_LINES)
        : `(no symbols found in ${resolved.relPosixPath})`,
  };
}

function searchFileForQuery(
  absPath: string,
  relPosixPath: string,
  lowerQuery: string,
  matches: string[],
): void {
  const fileLines = readTextFileLines(absPath);
  if (!fileLines.ok) {
    return;
  }

  for (let i = 0; i < fileLines.lines.length; i += 1) {
    if (matches.length >= LAYER2_MAX_LINES) {
      return;
    }
    const line = fileLines.lines[i] ?? "";
    if (line.toLowerCase().includes(lowerQuery)) {
      matches.push(`${relPosixPath}:${i + 1}: ${line.trim().slice(0, 160)}`);
    }
  }
}

async function handleSearchWorkspace(
  workspacePath: string,
  ignoreFilter: WorkspaceIgnoreFilter,
  args: Layer2ToolArgs,
): Promise<Layer2ToolResult> {
  const query = args.query?.trim();
  if (!query || query.length === 0) {
    return { ok: false, data: "search_workspace requires a non-empty args.query" };
  }

  const baseTarget = resolveWorkspaceSafePath(
    workspacePath,
    args.path ?? ".",
    { allowWorkspaceRoot: true },
  );
  if (!baseTarget.ok) {
    return { ok: false, data: baseTarget.error };
  }
  if (!fs.existsSync(baseTarget.absPath)) {
    return { ok: false, data: `Search path not found: ${baseTarget.relPosixPath}` };
  }

  const lowerQuery = query.toLowerCase();
  const matches: string[] = [];
  const realWorkspace = fs.realpathSync(workspacePath);

  const baseStat = fs.statSync(baseTarget.absPath);
  if (baseStat.isFile()) {
    if (ignoreFilter.isIgnored(baseTarget.relPosixPath, false)) {
      return { ok: false, data: "Access denied: path is excluded by .gitignore" };
    }
    searchFileForQuery(
      baseTarget.absPath,
      baseTarget.relPosixPath,
      lowerQuery,
      matches,
    );
    return { ok: true, data: capLines(matches, LAYER2_MAX_LINES) };
  }

  const walk = (dirAbsPath: string): void => {
    if (matches.length >= LAYER2_MAX_LINES) {
      return;
    }
    ignoreFilter.loadNestedGitignore(dirAbsPath);

    let entries: fs.Dirent[];
    try {
      entries = fs
        .readdirSync(dirAbsPath, { withFileTypes: true })
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      return;
    }

    for (const entry of entries) {
      if (matches.length >= LAYER2_MAX_LINES) {
        return;
      }
      if (entry.isSymbolicLink()) {
        continue;
      }

      const fullPath = path.join(dirAbsPath, entry.name);
      const relPosix = path.relative(realWorkspace, fullPath).replace(/\\/g, "/");
      if (relPosix.startsWith("..") || path.isAbsolute(relPosix)) {
        continue;
      }

      if (entry.isDirectory()) {
        if (ignoreFilter.isIgnored(relPosix, true)) {
          continue;
        }
        walk(fullPath);
      } else if (entry.isFile()) {
        if (ignoreFilter.isIgnored(relPosix, false)) {
          continue;
        }
        searchFileForQuery(fullPath, relPosix, lowerQuery, matches);
      }
    }
  };

  walk(baseTarget.absPath);
  return { ok: true, data: capLines(matches, LAYER2_MAX_LINES) };
}

export async function executeLayer2Tool(
  workspacePath: string,
  tool: Layer2ToolName,
  args: Layer2ToolArgs,
  options?: ExecuteLayer2ToolOptions,
): Promise<Layer2ToolResult> {
  if (!workspacePath || !fs.existsSync(workspacePath)) {
    return { ok: false, data: "No open workspace folder in VS Code" };
  }

  const ignoreFilter = new WorkspaceIgnoreFilter(workspacePath);

  switch (tool) {
    case "read_lines":
      return handleReadLines(workspacePath, ignoreFilter, args);
    case "get_file_outline":
      return handleGetFileOutline(workspacePath, ignoreFilter, args, options);
    case "search_workspace":
      return handleSearchWorkspace(workspacePath, ignoreFilter, args);
  }
}
