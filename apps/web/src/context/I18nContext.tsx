import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { DEFAULT_LOCALE, LocaleSchema, type Locale } from "@learnforge/shared";
import { setApiLocale } from "../api/client";
import { translations, type TranslationMessages } from "../i18n/translations";

const STORAGE_KEY = "learnforge:locale";

function readStoredLocale(): Locale {
  if (typeof window === "undefined") {
    return DEFAULT_LOCALE;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = LocaleSchema.safeParse(raw);
      if (parsed.success) {
        return parsed.data;
      }
    }
  } catch {
    // Ignore storage read errors.
  }
  return DEFAULT_LOCALE;
}

export interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: TranslationMessages;
  formatDateTime: (timestamp: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    const initial = readStoredLocale();
    setApiLocale(initial);
    return initial;
  });

  useEffect(() => {
    setApiLocale(locale);
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
      document.title = translations[locale].common.pageTitle;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Ignore storage quota errors.
    }
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setApiLocale(next);
    setLocaleState(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const next: Locale = prev === "id" ? "en" : "id";
      setApiLocale(next);
      return next;
    });
  }, []);

  const formatDateTime = useCallback(
    (timestamp: number): string => {
      try {
        return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(timestamp));
      } catch {
        return new Date(timestamp).toLocaleString();
      }
    },
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t: translations[locale],
      formatDateTime,
    }),
    [locale, setLocale, toggleLocale, formatDateTime],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within I18nProvider");
  }
  return ctx;
}
