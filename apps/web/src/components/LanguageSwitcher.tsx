import { Globe } from "lucide-react";
import type { Locale } from "@learnforge/shared";
import { useI18n } from "../context/I18nContext";

const LOCALE_OPTIONS: ReadonlyArray<{ id: Locale; label: string }> = [
  { id: "id", label: "ID" },
  { id: "en", label: "EN" },
];

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();

  return (
    <div
      role="group"
      aria-label={t.common.switchLanguageAria}
      className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px] font-mono"
    >
      <span className="px-1.5 text-slate-500" aria-hidden="true">
        <Globe className="h-3 w-3" />
      </span>
      {LOCALE_OPTIONS.map((opt) => {
        const active = locale === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setLocale(opt.id)}
            aria-pressed={active}
            className={`rounded-md px-2 py-0.5 transition-colors ${
              active
                ? "bg-sky-500/20 text-sky-200 border border-sky-500/40 font-semibold"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
