/**
 * Global Markdown + LaTeX math normalizer for LearnForge.
 *
 * Responsibilities:
 * 1. Leave fenced code blocks (``` / ~~~, including mermaid and step-through)
 *    and inline code spans (`...`) 100% untouched.
 * 2. Convert LaTeX bracket/paren delimiters `\[...\]` and `\(...\)` (often
 *    emitted by LLMs in AI Tutor / Feynman feedback or pasted from notes) into
 *    remark-math compatible `$$...$$` and `$...$`.
 * 3. Enforce Pandoc-style single-dollar inline math boundaries so engineering
 *    prose containing currency (`$8`, `$5-$10`) or shell/Nginx variables
 *    (`$binary_remote_addr ... $http_x_real_ip`) is never misparsed as math.
 */

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})/;

function isWhitespace(ch: string | undefined): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
}

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  let i = index - 1;
  while (i >= 0 && text[i] === "\\") {
    backslashes += 1;
    i -= 1;
  }
  return backslashes % 2 === 1;
}

function countRun(text: string, start: number, char: string): number {
  let count = 0;
  while (start + count < text.length && text[start + count] === char) {
    count += 1;
  }
  return count;
}

function findClosingInlineCode(
  text: string,
  openIndex: number,
  tickCount: number,
): number {
  let i = openIndex + tickCount;
  while (i < text.length) {
    if (text[i] === "`") {
      const run = countRun(text, i, "`");
      if (run === tickCount) {
        return i + run;
      }
      i += run;
      continue;
    }
    i += 1;
  }
  return -1;
}

function isBlockBoundaryAtNewline(text: string, nlIndex: number): boolean {
  const next = text[nlIndex + 1];
  if (next === "\n" || next === "\r") {
    return true;
  }
  const rest = text.slice(nlIndex + 1);
  if (/^ {0,3}(?:#{1,6}\s|[-*+]\s|\d+\.\s|>\s?|```|~~~)/.test(rest)) {
    return true;
  }
  return false;
}

function isInvalidFollowingCharForInlineMath(
  text: string,
  afterCloseIndex: number,
): boolean {
  const next = text[afterCloseIndex];
  if (!next) return false;
  // Prevents `$5-$10` or `$5/$10` currency ranges from becoming math
  if (/[0-9]/.test(next)) {
    return true;
  }
  // Prevents `$remote_addr/$http_x_real_ip` shell/Nginx variable chains
  if (/^[A-Za-z_][A-Za-z0-9_]+/.test(text.slice(afterCloseIndex))) {
    return true;
  }
  return false;
}

function findInlineMathClose(text: string, openIndex: number): number {
  const firstInner = text[openIndex + 1];
  if (!firstInner || isWhitespace(firstInner) || firstInner === "$") {
    return -1;
  }

  // Shell / JS template expansion like ${PROXY_PORT:-8084} is never inline math
  if (/^\$\{[A-Za-z_][\w.:-]*\}/.test(text.slice(openIndex))) {
    return -1;
  }

  let i = openIndex + 1;
  while (i < text.length) {
    const ch = text[i];

    // Escaped character inside math (e.g., \$, \|, \{)
    if (ch === "\\" && i + 1 < text.length) {
      i += 2;
      continue;
    }

    // Inline code backtick terminates candidate math search
    if (ch === "`") {
      return -1;
    }

    // Do not cross blank lines or markdown block boundaries
    if (ch === "\n" && isBlockBoundaryAtNewline(text, i)) {
      return -1;
    }

    if (ch === "$") {
      // Double dollar inside single-dollar scan is not a single-dollar close
      if (text[i + 1] === "$") {
        return -1;
      }
      const prevChar = text[i - 1];
      if (
        !isWhitespace(prevChar) &&
        !isInvalidFollowingCharForInlineMath(text, i + 1)
      ) {
        return i;
      }
      // This `$` cannot close inline math (e.g., `$binary_remote_addr instead of $http...`),
      // so abort searching further to avoid spanning across unrelated `$` tokens.
      return -1;
    }

    i += 1;
  }

  return -1;
}

function normalizeProseSegment(segment: string): string {
  let out = "";
  let i = 0;

  while (i < segment.length) {
    const ch = segment[i];

    // 1. Preserve inline code spans verbatim
    if (ch === "`" && !isEscaped(segment, i)) {
      const tickCount = countRun(segment, i, "`");
      const closeEnd = findClosingInlineCode(segment, i, tickCount);
      if (closeEnd !== -1) {
        out += segment.slice(i, closeEnd);
        i = closeEnd;
        continue;
      }
      out += segment.slice(i, i + tickCount);
      i += tickCount;
      continue;
    }

    // 2. Convert LaTeX display math `\[ ... \]` -> `$$\n...\n$$`
    if (ch === "\\" && segment[i + 1] === "[" && !isEscaped(segment, i)) {
      let closeIdx = -1;
      let searchFrom = i + 2;
      while (searchFrom < segment.length) {
        const candidate = segment.indexOf("\\]", searchFrom);
        if (candidate === -1) break;
        if (!isEscaped(segment, candidate)) {
          closeIdx = candidate;
          break;
        }
        searchFrom = candidate + 2;
      }
      if (closeIdx !== -1) {
        const inner = segment.slice(i + 2, closeIdx).trim();
        if (inner.length > 0) {
          const needsLeadingNewline = out.length > 0 && !out.endsWith("\n");
          const nextChar = segment[closeIdx + 2];
          const needsTrailingNewline =
            nextChar !== undefined && nextChar !== "\n" && nextChar !== "\r";
          out += `${needsLeadingNewline ? "\n" : ""}$$\n${inner}\n$$${needsTrailingNewline ? "\n" : ""}`;
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 3. Convert LaTeX inline math `\( ... \)` -> `$...$`
    if (ch === "\\" && segment[i + 1] === "(" && !isEscaped(segment, i)) {
      let closeIdx = -1;
      let searchFrom = i + 2;
      while (searchFrom < segment.length) {
        const candidate = segment.indexOf("\\)", searchFrom);
        if (candidate === -1) break;
        if (!isEscaped(segment, candidate)) {
          closeIdx = candidate;
          break;
        }
        searchFrom = candidate + 2;
      }
      if (closeIdx !== -1) {
        const inner = segment.slice(i + 2, closeIdx).trim();
        if (inner.length > 0) {
          out += `$${inner}$`;
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 4. Preserve already-escaped `\$`
    if (ch === "\\" && segment[i + 1] === "$") {
      out += "\\$";
      i += 2;
      continue;
    }

    // 5. Handle `$$ ... $$` display math blocks
    if (ch === "$" && segment[i + 1] === "$") {
      let closeIdx = -1;
      let searchFrom = i + 2;
      while (searchFrom < segment.length) {
        const candidate = segment.indexOf("$$", searchFrom);
        if (candidate === -1) break;
        if (!isEscaped(segment, candidate)) {
          closeIdx = candidate;
          break;
        }
        searchFrom = candidate + 2;
      }
      if (closeIdx !== -1) {
        const inner = segment.slice(i + 2, closeIdx);
        if (inner.trim().length > 0) {
          const atLineStart = out.length === 0 || out.endsWith("\n");
          const afterClose = segment[closeIdx + 2];
          const atLineEnd =
            afterClose === undefined ||
            afterClose === "\n" ||
            afterClose === "\r";
          if (atLineStart && atLineEnd && !inner.includes("\n")) {
            out += `$$\n${inner.trim()}\n$$`;
          } else {
            out += segment.slice(i, closeIdx + 2);
          }
          i = closeIdx + 2;
          continue;
        }
      }
      // Unmatched `$$` -> escape so it renders literally
      out += "\\$\\$";
      i += 2;
      continue;
    }

    // 6. Handle single-dollar `$ ... $` inline math with strict boundary checks
    if (ch === "$") {
      const closeIdx = findInlineMathClose(segment, i);
      if (closeIdx !== -1) {
        out += segment.slice(i, closeIdx + 1);
        i = closeIdx + 1;
        continue;
      }
      // Not valid math (e.g., `$8`, `$remote_addr`, `$binary_remote_addr`) -> escape
      out += "\\$";
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Normalizes Markdown text for safe, reliable LaTeX math rendering across the
 * entire LearnForge UI without breaking fenced code blocks, Mermaid diagrams,
 * step-through JSON, currency amounts, or shell/Nginx variables.
 */
export function normalizeMarkdownMath(source: string): string {
  if (!source) return "";
  if (
    !source.includes("$") &&
    !source.includes("\\(") &&
    !source.includes("\\[")
  ) {
    return source;
  }

  const lines = source.split(/\r?\n/);
  const outputChunks: string[] = [];
  let proseBuffer: string[] = [];
  let activeFenceChar: "`" | "~" | null = null;
  let activeFenceLen = 0;

  const flushProse = () => {
    if (proseBuffer.length === 0) return;
    outputChunks.push(normalizeProseSegment(proseBuffer.join("\n")));
    proseBuffer = [];
  };

  for (const line of lines) {
    if (activeFenceChar === null) {
      const match = FENCE_OPEN_RE.exec(line);
      if (match?.[1]) {
        const fence = match[1];
        const fenceChar = fence[0] as "`" | "~";
        // CommonMark: backtick info strings cannot contain backticks
        const info = line.slice(match[0].length);
        if (fenceChar === "~" || !info.includes("`")) {
          flushProse();
          activeFenceChar = fenceChar;
          activeFenceLen = fence.length;
          outputChunks.push(line);
          continue;
        }
      }
      proseBuffer.push(line);
    } else {
      outputChunks.push(line);
      const closeRe = new RegExp(
        `^ {0,3}${activeFenceChar}{${activeFenceLen},}[ \\t]*$`,
      );
      if (closeRe.test(line)) {
        activeFenceChar = null;
        activeFenceLen = 0;
      }
    }
  }

  flushProse();
  return outputChunks.join("\n");
}
