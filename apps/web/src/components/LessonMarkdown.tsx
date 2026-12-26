import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";
import { useI18n } from "../context/I18nContext";
import { MermaidDiagram } from "./MermaidDiagram";
import { StepThroughViewer } from "./StepThroughViewer";

function CodeBlock({ language, code }: { language: string; code: string }) {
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
    <div className="my-4 voxel-console overflow-hidden shadow-[0_3px_0_var(--shadow-voxel)]">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-console-border bg-console-header">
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
      <pre className="p-4 text-xs font-mono text-console-text overflow-x-auto leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

interface LessonMarkdownProps {
  markdown: string;
}

export function LessonMarkdown({ markdown }: LessonMarkdownProps) {
  return (
    <div className="space-y-3 text-sm text-ink-primary leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="font-heading text-xl font-extrabold text-ink-primary tracking-tight pb-2 border-b-[1.5px] border-border-voxel">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="font-heading text-base font-extrabold text-ink-primary pt-4 pb-1">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="font-heading text-sm font-extrabold text-voxel-green-text pt-2">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="text-sm text-ink-primary/95 leading-7">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="list-disc pl-6 space-y-1.5 text-ink-primary/95">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-6 space-y-1.5 text-ink-primary/95">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-6">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-bold text-ink-primary">{children}</strong>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-[3px] border-voxel-green bg-voxel-green-tint/45 pl-4 pr-3 py-2.5 text-ink-primary rounded-r-control">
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
            <div className="my-4 overflow-x-auto rounded-control border-[1.5px] border-border-voxel bg-surface">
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
          code: ({ className, children }) => {
            const rawText = String(children);
            const langMatch = /language-([\w-]+)/.exec(className ?? "");
            const language = langMatch?.[1] ?? "";
            const isBlock =
              Boolean(langMatch) ||
              rawText.includes("\n") ||
              rawText.endsWith("\n");

            if (!isBlock) {
              return (
                <code className="rounded-badge border border-border-voxel bg-surface-muted px-1.5 py-0.5 text-xs font-mono font-semibold text-ink-primary">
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

            return <CodeBlock language={language} code={trimmed} />;
          },
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
