import { DEFAULT_LOCALE, LocaleSchema, type Locale } from "@learnforge/shared";

export interface LocaleRequestLike {
  query?: unknown;
  headers: Record<string, string | string[] | undefined>;
}

export function resolveRequestLocale(
  request: LocaleRequestLike,
  explicitLocale?: Locale,
): Locale {
  const rawQuery = request.query;
  if (rawQuery !== null && typeof rawQuery === "object" && "lang" in rawQuery) {
    const parsed = LocaleSchema.safeParse(
      (rawQuery as { lang?: unknown }).lang,
    );
    if (parsed.success) {
      return parsed.data;
    }
  }

  if (explicitLocale) {
    return explicitLocale;
  }

  const rawAccept = request.headers["accept-language"];
  const acceptHeader = Array.isArray(rawAccept) ? rawAccept[0] : rawAccept;
  if (typeof acceptHeader === "string" && acceptHeader.trim().length > 0) {
    const primary = acceptHeader.split(",")[0]?.trim().toLowerCase() ?? "";
    if (
      primary === "en" ||
      primary.startsWith("en-") ||
      primary.startsWith("en;")
    ) {
      return "en";
    }
    if (
      primary === "id" ||
      primary.startsWith("id-") ||
      primary.startsWith("id;")
    ) {
      return "id";
    }
  }

  return DEFAULT_LOCALE;
}
