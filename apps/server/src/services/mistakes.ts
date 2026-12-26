import { and, desc, eq, type SQL } from "drizzle-orm";
import type {
  CreateMistakeLogRequest,
  Domain,
  Locale,
  MistakeLogItem,
  UpdateMistakeLogRequest,
} from "@learnforge/shared";
import {
  mistakeLogs,
  type LearnForgeDb,
  type MistakeLogRow,
} from "../db/index.js";

export interface MistakeLogFilters {
  domain?: Domain;
  moduleId?: string;
  topicTag?: string;
}

export function toMistakeLogItem(row: MistakeLogRow): MistakeLogItem {
  return {
    id: row.id,
    moduleId: row.moduleId,
    domain: row.domain,
    topicTag: row.topicTag,
    symptom: row.symptom,
    rootCause: row.rootCause,
    takeaway: row.takeaway,
    reviewCnt: row.reviewCnt,
    lastReview: row.lastReview,
    createdAt: row.createdAt,
  };
}

export function listMistakes(
  db: LearnForgeDb,
  filters?: MistakeLogFilters,
): MistakeLogItem[] {
  const conditions: SQL[] = [];

  if (filters?.domain) {
    conditions.push(eq(mistakeLogs.domain, filters.domain));
  }
  if (filters?.moduleId) {
    conditions.push(eq(mistakeLogs.moduleId, filters.moduleId));
  }
  if (filters?.topicTag) {
    conditions.push(eq(mistakeLogs.topicTag, filters.topicTag));
  }

  const query =
    conditions.length > 0
      ? db
          .select()
          .from(mistakeLogs)
          .where(and(...conditions))
          .orderBy(desc(mistakeLogs.createdAt), desc(mistakeLogs.id))
      : db
          .select()
          .from(mistakeLogs)
          .orderBy(desc(mistakeLogs.createdAt), desc(mistakeLogs.id));

  return query.all().map(toMistakeLogItem);
}

export function getMistakeById(
  db: LearnForgeDb,
  id: number,
): MistakeLogItem | null {
  const row = db
    .select()
    .from(mistakeLogs)
    .where(eq(mistakeLogs.id, id))
    .get();
  return row ? toMistakeLogItem(row) : null;
}

export function createMistake(
  db: LearnForgeDb,
  input: CreateMistakeLogRequest,
): MistakeLogItem {
  const inserted = db
    .insert(mistakeLogs)
    .values({
      moduleId: input.moduleId,
      domain: input.domain,
      topicTag: input.topicTag,
      symptom: input.symptom,
      rootCause: input.rootCause,
      takeaway: input.takeaway,
      reviewCnt: 0,
      lastReview: null,
      createdAt: Date.now(),
    })
    .returning()
    .get();

  return toMistakeLogItem(inserted);
}

export function updateMistake(
  db: LearnForgeDb,
  id: number,
  patch: UpdateMistakeLogRequest,
): MistakeLogItem | null {
  const existing = db
    .select()
    .from(mistakeLogs)
    .where(eq(mistakeLogs.id, id))
    .get();
  if (!existing) {
    return null;
  }

  const updateFields: Partial<typeof mistakeLogs.$inferInsert> = {};
  if (patch.topicTag !== undefined) {
    updateFields.topicTag = patch.topicTag;
  }
  if (patch.symptom !== undefined) {
    updateFields.symptom = patch.symptom;
  }
  if (patch.rootCause !== undefined) {
    updateFields.rootCause = patch.rootCause;
  }
  if (patch.takeaway !== undefined) {
    updateFields.takeaway = patch.takeaway;
  }
  if (patch.markReviewed === true) {
    updateFields.reviewCnt = existing.reviewCnt + 1;
    updateFields.lastReview = Date.now();
  }

  if (Object.keys(updateFields).length === 0) {
    return toMistakeLogItem(existing);
  }

  const updated = db
    .update(mistakeLogs)
    .set(updateFields)
    .where(eq(mistakeLogs.id, id))
    .returning()
    .get();

  return updated ? toMistakeLogItem(updated) : null;
}

export function deleteMistake(db: LearnForgeDb, id: number): boolean {
  const deleted = db
    .delete(mistakeLogs)
    .where(eq(mistakeLogs.id, id))
    .returning({ id: mistakeLogs.id })
    .get();
  return deleted !== undefined;
}

const DOMAIN_HEADINGS: Record<Locale, Record<Domain, string>> = {
  en: {
    web: "Web Development",
    network: "Networking & Infra",
    ml: "Data Science & AI/ML",
  },
  id: {
    web: "Pengembangan Web",
    network: "Jaringan & Infrastruktur",
    ml: "Sains Data & AI/ML",
  },
};

export function exportMistakesMarkdown(
  items: ReadonlyArray<MistakeLogItem>,
  locale: Locale = "en",
): string {
  const isId = locale === "id";
  const exportedAt = new Date().toISOString();
  const lines: string[] = [
    isId ? "# Catatan Kesalahan LearnForge" : "# LearnForge Mistake Log",
    "",
    `- **${isId ? "Diekspor" : "Exported"}:** ${exportedAt}`,
    `- **${isId ? "Total Entri" : "Total Entries"}:** ${items.length}`,
    "",
  ];

  if (items.length === 0) {
    lines.push(
      isId
        ? "_Belum ada catatan kesalahan yang terekam._"
        : "_No mistake logs recorded yet._",
      "",
    );
    return lines.join("\n");
  }

  const byDomain = new Map<Domain, MistakeLogItem[]>();
  for (const item of items) {
    const list = byDomain.get(item.domain) ?? [];
    list.push(item);
    byDomain.set(item.domain, list);
  }

  const domainOrder: Domain[] = ["web", "network", "ml"];
  for (const domain of domainOrder) {
    const domainItems = byDomain.get(domain);
    if (!domainItems || domainItems.length === 0) continue;

    lines.push(`## ${DOMAIN_HEADINGS[locale][domain]} (\`${domain}\`)`, "");

    const byModule = new Map<string, MistakeLogItem[]>();
    for (const item of domainItems) {
      const modList = byModule.get(item.moduleId) ?? [];
      modList.push(item);
      byModule.set(item.moduleId, modList);
    }

    for (const [moduleId, moduleItems] of byModule.entries()) {
      lines.push(`### ${isId ? "Modul" : "Module"}: \`${moduleId}\``, "");
      for (const item of moduleItems) {
        const lastReviewText =
          item.lastReview !== null
            ? new Date(item.lastReview).toISOString()
            : isId
              ? "Belum pernah"
              : "Never";
        lines.push(`#### ${item.topicTag} (#${item.id})`);
        lines.push("");
        lines.push(`- **${isId ? "Gejala" : "Symptom"}:** ${item.symptom}`);
        lines.push(
          `- **${isId ? "Akar Masalah" : "Root Cause"}:** ${item.rootCause}`,
        );
        lines.push(
          `- **${isId ? "Pelajaran Utama" : "Takeaway"}:** ${item.takeaway}`,
        );
        lines.push(
          `- **${isId ? "Tinjauan" : "Reviews"}:** ${item.reviewCnt} (${
            isId ? "Terakhir ditinjau" : "Last reviewed"
          }: ${lastReviewText})`,
        );
        lines.push("");
      }
    }
  }

  return lines.join("\n");
}
