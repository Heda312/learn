import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";
import { MermaidDiagram } from "./MermaidDiagram";
import { StepThroughViewer } from "./StepThroughViewer";

function CodeBlock({ language, code }: { language: string; code: string }) {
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
    <div className="my-4 rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-slate-800 bg-slate-900/70">
        <span className="text-[11px] font-mono text-slate-400">
          {language || "text"}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="p-4 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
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
    <div className="space-y-3 text-sm text-slate-300 leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-xl font-bold text-slate-100 tracking-tight pb-2 border-b border-slate-800">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-base font-semibold text-slate-100 pt-4 pb-1">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-semibold text-sky-300 pt-2">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="text-sm text-slate-300 leading-7">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="list-disc pl-6 space-y-1.5 text-slate-300">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-6 space-y-1.5 text-slate-300">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-6">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-slate-100">{children}</strong>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-sky-500/60 bg-slate-900/60 pl-4 py-2 text-slate-300 rounded-r-lg">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-sky-400 hover:underline"
            >
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="my-4 overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-xs">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-slate-900 text-slate-200 border-b border-slate-800">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3 py-2 font-semibold">{children}</th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 border-t border-slate-800/70">
              {children}
            </td>
          ),
          // Unwrap <pre> so block components (Mermaid / StepThrough / CodeBlock) never nest <div> inside <pre>.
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
                <code className="rounded bg-slate-800/90 px-1.5 py-0.5 text-xs font-mono text-sky-300">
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
