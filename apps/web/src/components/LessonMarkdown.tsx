import type { ComponentProps } from "react";
import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { Check, Copy } from "lucide-react";
import { useI18n } from "../context/I18nContext";
import { normalizeMarkdownMath } from "../lib/markdownMath";
import { MermaidDiagram } from "./MermaidDiagram";
import { StepThroughViewer } from "./StepThroughViewer";

type MarkdownProps = ComponentProps<typeof ReactMarkdown>;

const REMARK_PLUGINS: MarkdownProps["remarkPlugins"] = [remarkGfm, remarkMath];
const REHYPE_PLUGINS: MarkdownProps["rehypePlugins"] = [
  [rehypeKatex, { throwOnError: false, strict: "ignore" }],
];

function CodeBlock({
  language,
  code,
  compact = false,
}: {
  language: string;
  code: string;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS origins.
    }
  };

  return (
    <div
      className={`${
        compact ? "my-2" : "my-4"
      } voxel-console overflow-hidden shadow-[0_3px_0_var(--shadow-voxel)]`}
    >
      <div
        className={`flex items-center justify-between ${
          compact ? "px-2.5 py-1.5" : "px-3.5 py-2"
        } border-b border-console-border bg-console-header`}
      >
        <span className="text-[11px] font-mono font-semibold text-console-muted uppercase tracking-wider">
          {language || t.common.text}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-badge px-2 py-0.5 text-[11px] text-console-muted hover:text-console-text hover:bg-white/10 transition-colors"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-voxel-green-mint" />
              {t.common.copied}
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              {t.common.copy}
            </>
          )}
        </button>
      </div>
      <pre
        className={`${
          compact ? "p-2.5 text-[11px]" : "p-4 text-xs"
        } font-mono text-console-text overflow-x-auto leading-relaxed`}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

interface LessonMarkdownProps {
  markdown: string;
  variant?: "lesson" | "compact";
  className?: string;
}

export function LessonMarkdown({
  markdown,
  variant = "lesson",
  className = "",
}: LessonMarkdownProps) {
  const normalized = useMemo(() => normalizeMarkdownMath(markdown), [markdown]);
  const isCompact = variant === "compact";

  return (
    <div
      className={`${
        isCompact
          ? "space-y-2 text-xs leading-relaxed katex-compact"
          : "space-y-3 text-sm text-ink-primary leading-relaxed"
      } ${className}`.trim()}
    >
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        components={{
          h1: ({ children }) => (
            <h1
              className={
                isCompact
                  ? "font-heading text-sm font-extrabold text-ink-primary pt-1"
                  : "font-heading text-xl font-extrabold text-ink-primary tracking-tight pb-2 border-b-[1.5px] border-border-voxel"
              }
            >
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2
              className={
                isCompact
                  ? "font-heading text-xs font-extrabold text-ink-primary pt-1"
                  : "font-heading text-base font-extrabold text-ink-primary pt-4 pb-1"
              }
            >
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3
              className={
                isCompact
                  ? "font-heading text-xs font-extrabold text-voxel-green-text pt-1"
                  : "font-heading text-sm font-extrabold text-voxel-green-text pt-2"
              }
            >
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p
              className={
                isCompact
                  ? "text-xs leading-relaxed break-words"
                  : "text-sm text-ink-primary/95 leading-7"
              }
            >
              {children}
            </p>
          ),
          ul: ({ children }) => (
            <ul
              className={
                isCompact
                  ? "list-disc pl-4 space-y-1"
                  : "list-disc pl-6 space-y-1.5 text-ink-primary/95"
              }
            >
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol
              className={
                isCompact
                  ? "list-decimal pl-4 space-y-1"
                  : "list-decimal pl-6 space-y-1.5 text-ink-primary/95"
              }
            >
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className={isCompact ? "leading-relaxed" : "leading-6"}>
              {children}
            </li>
          ),
          strong: ({ children }) => (
            <strong className="font-bold text-ink-primary">{children}</strong>
          ),
          blockquote: ({ children }) => (
            <blockquote
              className={`border-l-[3px] border-voxel-green bg-voxel-green-tint/45 ${
                isCompact ? "pl-3 pr-2 py-1.5" : "pl-4 pr-3 py-2.5"
              } text-ink-primary rounded-r-control`}
            >
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-cube-blue-text font-semibold hover:underline"
            >
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div
              className={`${
                isCompact ? "my-2" : "my-4"
              } overflow-x-auto rounded-control border-[1.5px] border-border-voxel bg-surface`}
            >
              <table className="w-full text-left text-xs">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-surface-muted text-ink-primary border-b-[1.5px] border-border-voxel">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3 py-2 font-heading font-extrabold">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 border-t border-border-voxel text-ink-primary">
              {children}
            </td>
          ),
          pre: ({ children }) => <>{children}</>,
          code: ({ className: codeClassName, children }) => {
            const rawText = String(children);
            const langMatch = /language-([\w-]+)/.exec(codeClassName ?? "");
            const language = langMatch?.[1] ?? "";
            const isBlock =
              Boolean(langMatch) ||
              rawText.includes("\n") ||
              rawText.endsWith("\n");

            if (!isBlock) {
              return (
                <code
                  className={`rounded-badge border border-border-voxel bg-surface-muted px-1.5 py-0.5 ${
                    isCompact ? "text-[11px]" : "text-xs"
                  } font-mono font-semibold text-ink-primary`}
                >
                  {children}
                </code>
              );
            }

            const trimmed = rawText.replace(/\n$/, "");
            if (language === "mermaid") {
              return <MermaidDiagram code={trimmed} />;
            }
            if (language === "step-through") {
              return <StepThroughViewer rawJson={trimmed} />;
            }

            return (
              <CodeBlock
                language={language}
                code={trimmed}
                compact={isCompact}
              />
            );
          },
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}

interface InlineMarkdownProps {
  text: string;
  className?: string;
}

/**
 * Lightweight inline Markdown + KaTeX math renderer safe for embedding inside
 * buttons, list items, assessment cards, step-through notes, rubric criteria,
 * and mistake log entries (renders paragraphs as spans for valid HTML5 nesting).
 */
export function InlineMarkdown({ text, className = "" }: InlineMarkdownProps) {
  const normalized = useMemo(() => normalizeMarkdownMath(text), [text]);

  return (
    <span className={`katex-compact ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        components={{
          p: ({ children }) => (
            <span className="inline [&:not(:first-child)]:ml-1">{children}</span>
          ),
          strong: ({ children }) => (
            <strong className="font-bold">{children}</strong>
          ),
          em: ({ children }) => <em className="italic">{children}</em>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-cube-blue-text font-semibold hover:underline"
            >
              {children}
            </a>
          ),
          pre: ({ children }) => <span className="inline">{children}</span>,
          code: ({ children }) => (
            <code className="rounded-badge border border-border-voxel bg-surface-muted px-1 py-0.5 text-[0.9em] font-mono font-semibold text-ink-primary">
              {children}
            </code>
          ),
        }}
      >
        {normalized}
      </ReactMarkdown>
    </span>
  );
}
