import { useEffect, useId, useRef, useState } from "react";
import mermaid from "mermaid";
import { AlertTriangle, Code2 } from "lucide-react";
import { useI18n } from "../context/I18nContext";
import { useTheme } from "../context/ThemeContext";
import { getMermaidThemeVariables, type ThemeMode } from "../lib/theme";

let lastMermaidTheme: ThemeMode | null = null;
let renderSequence = 0;

const GEIST_FONT_STACK = '"Geist", ui-sans-serif, system-ui, sans-serif';

function configureMermaidTheme(theme: ThemeMode): void {
  if (lastMermaidTheme === theme) return;
  const themeVariables = getMermaidThemeVariables(theme);
  mermaid.initialize({
    startOnLoad: false,
    theme: "base",
    securityLevel: "strict",
    suppressErrorRendering: true,
    fontFamily: GEIST_FONT_STACK,
    themeVariables: {
      fontFamily: GEIST_FONT_STACK,
      ...themeVariables,
    },
  });
  lastMermaidTheme = theme;
}

interface MermaidDiagramProps {
  code: string;
}

export function MermaidDiagram({ code }: MermaidDiagramProps) {
  const { t } = useI18n();
  const { theme } = useTheme();
  const reactId = useId();
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    configureMermaidTheme(theme);

    const sanitizedBase = reactId.replace(/[^a-zA-Z0-9_-]/g, "");
    renderSequence += 1;
    const diagramId = `mermaid-${sanitizedBase || "diagram"}-${theme}-${renderSequence}`;

    void (async () => {
      try {
        const result = await mermaid.render(diagramId, code);
        if (mountedRef.current) {
          setSvg(result.svg);
          setError(null);
        }
      } catch (err) {
        document.getElementById(`d${diagramId}`)?.remove();
        document.getElementById(diagramId)?.remove();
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
  }, [code, reactId, theme, t.mermaid.defaultError]);

  return (
    <div className="my-5 rounded-card border-[1.5px] border-border-voxel bg-surface shadow-[0_3px_0_var(--shadow-voxel)] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b-[1.5px] border-border-voxel bg-surface-subtle">
        <span className="text-[11px] font-heading font-extrabold uppercase tracking-wider text-cube-blue-text">
          {t.mermaid.title}
        </span>
        <button
          type="button"
          onClick={() => setShowSource((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-badge px-2 py-0.5 text-[11px] font-semibold text-ink-secondary hover:text-ink-primary hover:bg-surface-muted transition-colors"
        >
          <Code2 className="h-3.5 w-3.5" />
          {showSource ? t.mermaid.hideSource : t.mermaid.showSource}
        </button>
      </div>

      {error ? (
        <div className="p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-sunny-amber-text">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{t.mermaid.renderFailed(error)}</span>
          </div>
          <pre className="voxel-console p-3 text-xs overflow-x-auto">
            {code}
          </pre>
        </div>
      ) : svg ? (
        <div
          className="mermaid-svg-host p-5 overflow-x-auto bg-surface"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="p-6 text-center text-xs font-metric text-ink-muted">
          {t.mermaid.rendering}
        </div>
      )}

      {showSource && !error && (
        <pre className="border-t-[1.5px] border-console-border bg-console text-console-text p-3.5 text-xs font-mono overflow-x-auto">
          {code}
        </pre>
      )}
    </div>
  );
}
