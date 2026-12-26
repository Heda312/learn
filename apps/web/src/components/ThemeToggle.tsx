import { Moon, Sun } from "lucide-react";
import { useI18n } from "../context/I18nContext";
import { useTheme } from "../context/ThemeContext";
import type { ThemeMode } from "../lib/theme";

const THEME_OPTIONS: ReadonlyArray<{
  id: ThemeMode;
  Icon: typeof Sun;
}> = [
  { id: "light", Icon: Sun },
  { id: "dark", Icon: Moon },
];

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const { t } = useI18n();

  return (
    <div
      role="group"
      aria-label={t.common.switchThemeAria}
      className="voxel-pill-group"
    >
      {THEME_OPTIONS.map(({ id, Icon }) => {
        const active = theme === id;
        const label = id === "light" ? t.common.themeLight : t.common.themeDark;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setTheme(id)}
            aria-pressed={active}
            title={label}
            aria-label={label}
            className={`inline-flex items-center justify-center rounded-[5px] px-2 py-1 text-[11px] font-semibold transition-colors ${
              active
                ? "bg-voxel-green text-[#FFFDF9]"
                : "text-ink-secondary hover:text-ink-primary hover:bg-surface-muted/70"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
    </div>
  );
}
