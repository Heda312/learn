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
      className="voxel-pill-group text-[11px] font-metric font-bold uppercase"
    >
      {LOCALE_OPTIONS.map((opt) => {
        const active = locale === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setLocale(opt.id)}
            aria-pressed={active}
            className={`rounded-[5px] px-2 py-0.5 transition-colors ${
              active
                ? "bg-voxel-green text-[#FFFDF9]"
                : "text-ink-secondary hover:text-ink-primary hover:bg-surface-muted/70"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
