import { useEffect, useId, useRef, useState } from "react";
import mermaid from "mermaid";
import { AlertTriangle, Code2 } from "lucide-react";
import { useI18n } from "../context/I18nContext";

let mermaidInitialized = false;
let renderSequence = 0;

const GEIST_FONT_STACK = '"Geist", ui-sans-serif, system-ui, sans-serif';

function ensureMermaidInitialized(): void {
  if (mermaidInitialized) return;
  mermaid.initialize({
    startOnLoad: false,
    theme: "dark",
    securityLevel: "strict",
    fontFamily: GEIST_FONT_STACK,
    themeVariables: {
      fontFamily: GEIST_FONT_STACK,
    },
  });
  mermaidInitialized = true;
}

interface MermaidDiagramProps {
  code: string;
}

export function MermaidDiagram({ code }: MermaidDiagramProps) {
  const { t } = useI18n();
  const reactId = useId();
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    ensureMermaidInitialized();

    const sanitizedBase = reactId.replace(/[^a-zA-Z0-9_-]/g, "");
    renderSequence += 1;
    const diagramId = `mermaid-${sanitizedBase || "diagram"}-${renderSequence}`;

    void (async () => {
      try {
        const result = await mermaid.render(diagramId, code);
        if (mountedRef.current) {
          setSvg(result.svg);
          setError(null);
        }
      } catch (err) {
        if (mountedRef.current) {
          setSvg(null);
          setError(
            err instanceof Error ? err.message : t.mermaid.defaultError,
          );
        }
      }
    })();

    return () => {
      mountedRef.current = false;
    };
  }, [code, reactId, t.mermaid.defaultError]);

  return (
    <div className="my-5 rounded-xl border border-slate-800 bg-slate-950/90 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800 bg-slate-900/70">
        <span className="text-[11px] font-mono uppercase tracking-wider text-sky-300">
          {t.mermaid.title}
        </span>
        <button
          type="button"
          onClick={() => setShowSource((prev) => !prev)}
          className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
        >
          <Code2 className="h-3.5 w-3.5" />
          {showSource ? t.mermaid.hideSource : t.mermaid.showSource}
        </button>
      </div>

      {error ? (
        <div className="p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{t.mermaid.renderFailed(error)}</span>
          </div>
          <pre className="rounded-lg bg-slate-900 p-3 text-xs font-mono text-slate-300 overflow-x-auto">
            {code}
          </pre>
        </div>
      ) : svg ? (
        <div
          className="mermaid-svg-host p-5 overflow-x-auto"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="p-6 text-center text-xs font-mono text-slate-500">
          {t.mermaid.rendering}
        </div>
      )}

      {showSource && !error && (
        <pre className="border-t border-slate-800 bg-slate-900/80 p-3.5 text-xs font-mono text-slate-300 overflow-x-auto">
          {code}
        </pre>
      )}
    </div>
  );
}
