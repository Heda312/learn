import fs from "node:fs";
import path from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import {
  AssessmentFileSchema,
  AssessmentQuestionSchema,
  CapstoneRubricSchema,
  KebabIdSchema,
  ModuleBundlePayloadSchema,
  ModuleSchema,
  StarterArchiveFileSchema,
  type AssessmentQuestion,
  type CapstoneRubric,
  type CurriculumEditorOverviewResponse,
  type DeleteModuleOverlayResponse,
  type DeleteModuleUnitResponse,
  type EditableLessonContent,
  type EditableModuleDetailResponse,
  type EditableModuleListItem,
  type EditablePathMilestoneOption,
  type EditablePathOption,
  type HiddenGitModuleItem,
  type ModuleBundlePayload,
  type ModuleConfig,
  type ModulePlacement,
  type ParseModuleUploadRequest,
  type ParseModuleUploadResponse,
  type RestoreHiddenModuleResponse,
  type SaveModuleOverlayRequest,
  type SaveModuleOverlayResponse,
  type StarterArchiveFile,
} from "@learnforge/shared";
import {
  buildDefaultPlaceholderQuestion,
  normalizeModuleConfigNames,
  type CurriculumLoader,
  type CurriculumSnapshot,
  type CustomModuleOverlayRecord,
  type CustomPathPlacementRecord,
  type HiddenGitModuleRecord,
  type LoadedModule,
} from "../curriculum/loader.js";
import {
  createZipBuffer,
  parseZipBuffer,
  stripSingleRootFolder,
  type ZipFileEntry,
} from "../curriculum/zip.js";
import {
  customModules,
  customPathPlacements,
  customQuestions,
  customQuestionSets,
  hiddenGitModules,
  type DatabaseHandle,
  type LearnForgeDb,
} from "../db/index.js";
import { buildLabStarterArchive } from "./starterArchive.js";

const MAX_UPLOAD_BASE64_BYTES = 16 * 1024 * 1024; // ~12 MB decoded

export class CurriculumEditorError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "CurriculumEditorError";
    this.statusCode = statusCode;
  }
}

function formatZodIssues(
  issues: ReadonlyArray<{ path: Array<string | number>; message: string }>,
): string {
  return issues
    .map((issue) => {
      const loc = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
      return `${loc}${issue.message}`;
    })
    .join("; ");
}

function parseJsonSafe<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function parseStarterFilesJson(
  raw: string | null | undefined,
): Record<string, StarterArchiveFile[]> {
  const parsed = parseJsonSafe<Record<string, unknown>>(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  const result: Record<string, StarterArchiveFile[]> = {};
  for (const [unitId, value] of Object.entries(parsed)) {
    if (!Array.isArray(value)) continue;
    const files: StarterArchiveFile[] = [];
    for (const item of value) {
      const validated = StarterArchiveFileSchema.safeParse(item);
      if (validated.success) {
        files.push(validated.data);
      }
    }
    if (files.length > 0) {
      result[unitId] = files;
    }
  }
  return result;
}

export function listAllCustomModuleOverlays(
  db: LearnForgeDb,
): CustomModuleOverlayRecord[] {
  const rows = db
    .select()
    .from(customModules)
    .orderBy(asc(customModules.createdAt), asc(customModules.moduleId))
    .all();

  const records: CustomModuleOverlayRecord[] = [];
  for (const row of rows) {
    const parsedConfig = ModuleSchema.safeParse(parseJsonSafe(row.configJson));
    if (!parsedConfig.success) continue;

    const rawLessons = parseJsonSafe<Record<string, unknown>>(row.lessonsJson);
    const lessonsByUnitId: Record<string, string> = {};
    if (rawLessons && typeof rawLessons === "object" && !Array.isArray(rawLessons)) {
      for (const [unitId, md] of Object.entries(rawLessons)) {
        if (typeof md === "string") {
          lessonsByUnitId[unitId] = md;
        }
      }
    }

    const rawLessonsId = parseJsonSafe<Record<string, unknown>>(
      row.lessonsIdJson,
    );
    const lessonsIdByUnitId: Record<string, string> = {};
    if (
      rawLessonsId &&
      typeof rawLessonsId === "object" &&
      !Array.isArray(rawLessonsId)
    ) {
      for (const [unitId, md] of Object.entries(rawLessonsId)) {
        if (typeof md === "string") {
          lessonsIdByUnitId[unitId] = md;
        }
      }
    }

    let capstoneRubric: CapstoneRubric | null = null;
    if (row.capstoneRubricJson) {
      const parsedRubric = CapstoneRubricSchema.safeParse(
        parseJsonSafe(row.capstoneRubricJson),
      );
      if (parsedRubric.success) {
        capstoneRubric = parsedRubric.data;
      }
    }

    records.push({
      moduleId: row.moduleId,
      source: row.source,
      config: normalizeModuleConfigNames(parsedConfig.data),
      lessonsByUnitId,
      lessonsIdByUnitId,
      capstoneReadme: row.capstoneReadme ?? null,
      capstoneReadmeId: row.capstoneReadmeId ?? null,
      capstoneRubric,
      starterFiles: parseStarterFilesJson(row.starterFilesJson),
    });
  }
  return records;
}

export function listAllCustomPathPlacements(
  db: LearnForgeDb,
): CustomPathPlacementRecord[] {
  const rows = db
    .select()
    .from(customPathPlacements)
    .orderBy(asc(customPathPlacements.position), asc(customPathPlacements.id))
    .all();

  return rows.map((row) => ({
    moduleId: row.moduleId,
    pathId: row.pathId,
    milestoneId: row.milestoneId,
    milestoneTitle: row.milestoneTitle,
    position: row.position,
  }));
}

export function listAllHiddenGitModules(
  db: LearnForgeDb,
): HiddenGitModuleRecord[] {
  const rows = db
    .select()
    .from(hiddenGitModules)
    .orderBy(asc(hiddenGitModules.moduleId))
    .all();

  return rows.map((row) => ({
    moduleId: row.moduleId,
    hiddenAt: row.hiddenAt,
  }));
}

function getModulePlacementsFromSnapshot(
  snapshot: CurriculumSnapshot,
  moduleId: string,
): ModulePlacement[] {
  const placements: ModulePlacement[] = [];
  for (const learningPath of snapshot.pathsById.values()) {
    for (const milestone of learningPath.milestones) {
      if (milestone.modules.includes(moduleId)) {
        placements.push({
          pathId: learningPath.id,
          milestoneId: milestone.id,
          milestoneTitle: milestone.title,
        });
      }
    }
  }
  return placements;
}

function countStarterFilesForModule(
  snapshot: CurriculumSnapshot,
  loaded: LoadedModule,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const unit of loaded.config.units) {
    if (unit.type !== "lab" && unit.type !== "capstone") continue;
    const overlayFiles = loaded.overlayStarterFiles?.[unit.id];
    if (overlayFiles && overlayFiles.length > 0) {
      counts[unit.id] = overlayFiles.length;
      continue;
    }
    const archive = buildLabStarterArchive(snapshot, loaded.config.id, unit.id);
    if (archive) {
      counts[unit.id] = archive.files.length;
    } else {
      counts[unit.id] = 0;
    }
  }
  return counts;
}

export function getCurriculumEditorOverview(
  snapshot: CurriculumSnapshot,
): CurriculumEditorOverviewResponse {
  const modules: EditableModuleListItem[] = Array.from(
    snapshot.modulesById.values(),
  )
    .sort((a, b) => a.config.id.localeCompare(b.config.id))
    .map((loaded) => ({
      moduleId: loaded.config.id,
      title: loaded.config.title,
      domain: loaded.config.domain,
      difficulty: loaded.config.difficulty,
      estimatedHours: loaded.config.estimated_hours,
      source: loaded.source,
      unitCount: loaded.config.units.length,
      pretestCount: loaded.pretest.questions.length,
      posttestCount: loaded.posttest.questions.length,
      placements: getModulePlacementsFromSnapshot(snapshot, loaded.config.id),
    }));

  const paths: EditablePathOption[] = Array.from(snapshot.pathsById.values())
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((learningPath) => {
      const gitPath = snapshot.gitPathsById.get(learningPath.id);
      const gitMilestoneIds = new Set(
        gitPath?.milestones.map((m) => m.id) ?? [],
      );
      const milestones: EditablePathMilestoneOption[] = [];
      const seenMsIds = new Set<string>();

      for (const gm of gitPath?.milestones ?? []) {
        seenMsIds.add(gm.id);
        milestones.push({
          id: gm.id,
          title: gm.title,
          isCustom: false,
        });
      }
      for (const m of learningPath.milestones) {
        if (seenMsIds.has(m.id)) continue;
        seenMsIds.add(m.id);
        milestones.push({
          id: m.id,
          title: m.title,
          isCustom: !gitMilestoneIds.has(m.id),
        });
      }

      return {
        id: learningPath.id,
        title: learningPath.title,
        milestones,
      };
    });

  const hiddenModules: HiddenGitModuleItem[] = Array.from(
    snapshot.hiddenGitModulesById.values(),
  ).sort((a, b) => a.moduleId.localeCompare(b.moduleId));

  return { modules, paths, hiddenModules };
}

export function getEditableModuleDetail(
  snapshot: CurriculumSnapshot,
  moduleId: string,
): EditableModuleDetailResponse {
  const loaded = snapshot.modulesById.get(moduleId);
  if (!loaded) {
    throw new CurriculumEditorError(`Module "${moduleId}" not found`, 404);
  }

  const canonicalConfig = normalizeModuleConfigNames(loaded.config);
  const lessonsIdMap = new Map<string, string>();
  for (const lessonId of loaded.lessonsId ?? []) {
    lessonsIdMap.set(lessonId.unitId, lessonId.markdown);
  }
  const lessons: EditableLessonContent[] = loaded.lessons.map((lesson) => {
    const idMd = lessonsIdMap.get(lesson.unitId);
    return {
      unitId: lesson.unitId,
      markdown: lesson.markdown,
      ...(idMd ? { markdown_id: idMd } : {}),
    };
  });

  const bundle: ModuleBundlePayload = {
    config: canonicalConfig,
    lessons,
    capstoneReadme: loaded.capstoneReadme,
    capstoneReadmeId: loaded.capstoneReadmeId ?? null,
    capstoneRubric: loaded.capstoneRubric,
    starterFiles: {},
    placements: getModulePlacementsFromSnapshot(snapshot, moduleId),
  };

  return {
    moduleId: loaded.config.id,
    source: loaded.source,
    hasGitBase: loaded.hasGitBase,
    bundle,
    starterFileCounts: countStarterFilesForModule(snapshot, loaded),
  };
}

function parseAssessmentQuestionsFromRaw(
  rawJson: unknown,
  label: string,
): AssessmentQuestion[] {
  let rawList: unknown[] = [];
  if (Array.isArray(rawJson)) {
    rawList = rawJson;
  } else if (
    rawJson !== null &&
    typeof rawJson === "object" &&
    "questions" in rawJson &&
    Array.isArray((rawJson as { questions?: unknown }).questions)
  ) {
    rawList = (rawJson as { questions: unknown[] }).questions;
  } else {
    throw new CurriculumEditorError(
      `${label} must be an AssessmentFile object or an array of questions`,
      400,
    );
  }

  const validated: AssessmentQuestion[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < rawList.length; i += 1) {
    const parsed = AssessmentQuestionSchema.safeParse(rawList[i]);
    if (!parsed.success) {
      throw new CurriculumEditorError(
        `Invalid ${label} question #${i + 1}: ${formatZodIssues(parsed.error.issues)}`,
        400,
      );
    }
    if (seenIds.has(parsed.data.id)) {
      throw new CurriculumEditorError(
        `Duplicate question id "${parsed.data.id}" in ${label}`,
        400,
      );
    }
    seenIds.add(parsed.data.id);
    validated.push(parsed.data);
  }

  return validated;
}

function parseUploadedZipModule(
  snapshot: CurriculumSnapshot,
  buffer: Buffer,
): ParseModuleUploadResponse {
  let entries: ZipFileEntry[];
  try {
    entries = stripSingleRootFolder(parseZipBuffer(buffer));
  } catch (err) {
    throw new CurriculumEditorError(
      err instanceof Error ? err.message : "Failed to parse ZIP archive",
      400,
    );
  }

  const entryMap = new Map<string, Buffer>();
  for (const entry of entries) {
    entryMap.set(entry.path, entry.content);
  }

  const moduleYamlBuf = entryMap.get("module.yaml") ?? entryMap.get("module.yml");
  if (!moduleYamlBuf) {
    throw new CurriculumEditorError(
      'Uploaded ZIP must contain a "module.yaml" file at its root (or inside a single top-level folder).',
      400,
    );
  }

  let rawModule: unknown;
  try {
    rawModule = parseYaml(moduleYamlBuf.toString("utf8")) as unknown;
  } catch (err) {
    throw new CurriculumEditorError(
      `Invalid YAML in module.yaml: ${err instanceof Error ? err.message : String(err)}`,
      400,
    );
  }

  const parsedModule = ModuleSchema.safeParse(rawModule);
  if (!parsedModule.success) {
    throw new CurriculumEditorError(
      `Invalid module.yaml: ${formatZodIssues(parsedModule.error.issues)}`,
      400,
    );
  }

  const config = normalizeModuleConfigNames(parsedModule.data);
  const warnings: string[] = [];
  const lessons: EditableLessonContent[] = [];
  let capstoneReadme: string | null = null;
  let capstoneReadmeId: string | null = null;
  let capstoneRubric: CapstoneRubric | null = null;
  const starterFiles: Record<string, StarterArchiveFile[]> = {};

  for (const unit of config.units) {
    if (unit.type === "feynman") {
      const normalizedFile = unit.file.replace(/\\/g, "/").replace(/^\.\//, "");
      const lessonBuf = entryMap.get(normalizedFile);

      const candidateIdFile = unit.file_id
        ? unit.file_id.replace(/\\/g, "/").replace(/^\.\//, "")
        : /\.md$/i.test(normalizedFile) && !/\.id\.md$/i.test(normalizedFile)
          ? normalizedFile.replace(/\.md$/i, ".id.md")
          : null;
      const lessonIdBuf = candidateIdFile
        ? entryMap.get(candidateIdFile)
        : undefined;
      const markdownId =
        lessonIdBuf && lessonIdBuf.toString("utf8").trim().length > 0
          ? lessonIdBuf.toString("utf8")
          : undefined;

      if (lessonBuf && lessonBuf.toString("utf8").trim().length > 0) {
        lessons.push({
          unitId: unit.id,
          markdown: lessonBuf.toString("utf8"),
          ...(markdownId ? { markdown_id: markdownId } : {}),
        });
      } else if (markdownId) {
        lessons.push({
          unitId: unit.id,
          markdown: markdownId,
          markdown_id: markdownId,
        });
      } else {
        warnings.push(
          `Lesson file "${unit.file}" was missing or empty in ZIP; a starter markdown template was prepared for review.`,
        );
        lessons.push({
          unitId: unit.id,
          markdown: `# ${unit.title ?? unit.id}\n\nWrite the lesson content here.\n`,
        });
      }
    } else if (unit.type === "lab") {
      const prefix = `labs/${unit.id}/starter/`;
      const unitStarter: StarterArchiveFile[] = [];
      for (const entry of entries) {
        if (entry.path.startsWith(prefix)) {
          const relPath = entry.path.slice(prefix.length);
          if (relPath.length > 0) {
            unitStarter.push({
              path: relPath,
              contentBase64: entry.content.toString("base64"),
            });
          }
        }
      }
      if (unitStarter.length > 0) {
        starterFiles[unit.id] = unitStarter;
      }
    } else if (unit.type === "capstone") {
      const readmeBuf = entryMap.get("capstone/README.md");
      if (readmeBuf && readmeBuf.toString("utf8").trim().length > 0) {
        capstoneReadme = readmeBuf.toString("utf8");
      }
      const readmeIdBuf = entryMap.get("capstone/README.id.md");
      if (readmeIdBuf && readmeIdBuf.toString("utf8").trim().length > 0) {
        capstoneReadmeId = readmeIdBuf.toString("utf8");
      }

      const rubricBuf = entryMap.get("capstone/rubric.json");
      if (rubricBuf) {
        try {
          const rawRubric = JSON.parse(rubricBuf.toString("utf8")) as unknown;
          const parsedRubric = CapstoneRubricSchema.safeParse(rawRubric);
          if (parsedRubric.success) {
            capstoneRubric = {
              module_id: config.id,
              pass_criteria: [...parsedRubric.data.pass_criteria],
              ...(parsedRubric.data.pass_criteria_id
                ? { pass_criteria_id: [...parsedRubric.data.pass_criteria_id] }
                : {}),
              grill_me_questions: [...parsedRubric.data.grill_me_questions],
              ...(parsedRubric.data.grill_me_questions_id
                ? {
                    grill_me_questions_id: [
                      ...parsedRubric.data.grill_me_questions_id,
                    ],
                  }
                : {}),
            };
          } else {
            warnings.push(
              `capstone/rubric.json had validation issues (${formatZodIssues(parsedRubric.error.issues)}); please review rubric before saving.`,
            );
          }
        } catch {
          warnings.push(
            "capstone/rubric.json contained invalid JSON; please fill the rubric before saving.",
          );
        }
      }

      const capPrefix = "capstone/starter/";
      const capStarter: StarterArchiveFile[] = [];
      for (const entry of entries) {
        if (entry.path.startsWith(capPrefix)) {
          const relPath = entry.path.slice(capPrefix.length);
          if (relPath.length > 0) {
            capStarter.push({
              path: relPath,
              contentBase64: entry.content.toString("base64"),
            });
          }
        }
      }
      if (capStarter.length > 0) {
        starterFiles[unit.id] = capStarter;
      }
    }
  }

  let pretest: AssessmentQuestion[] | undefined;
  const pretestBuf = entryMap.get("pretest.json");
  if (pretestBuf) {
    let rawPre: unknown;
    try {
      rawPre = JSON.parse(pretestBuf.toString("utf8")) as unknown;
    } catch {
      throw new CurriculumEditorError("pretest.json contains invalid JSON", 400);
    }
    pretest = parseAssessmentQuestionsFromRaw(rawPre, "pretest.json");
  } else {
    warnings.push(
      "No pretest.json found in ZIP. A starter question will be ready in Question Editor if saved as a new module.",
    );
  }

  let posttest: AssessmentQuestion[] | undefined;
  const posttestBuf = entryMap.get("posttest.json");
  if (posttestBuf) {
    let rawPost: unknown;
    try {
      rawPost = JSON.parse(posttestBuf.toString("utf8")) as unknown;
    } catch {
      throw new CurriculumEditorError(
        "posttest.json contains invalid JSON",
        400,
      );
    }
    posttest = parseAssessmentQuestionsFromRaw(rawPost, "posttest.json");
  } else {
    warnings.push(
      "No posttest.json found in ZIP. A starter question will be ready in Question Editor if saved as a new module.",
    );
  }

  const existing = snapshot.modulesById.get(config.id);
  const existingPlacements = existing
    ? getModulePlacementsFromSnapshot(snapshot, config.id)
    : [];

  if (existing?.hasGitBase) {
    warnings.push(
      `Module "${config.id}" exists in Git. Confirming will save an SQLite overlay override while keeping Git files read-only.`,
    );
  } else if (existing) {
    warnings.push(
      `Module "${config.id}" already exists in SQLite overlay. Confirming will update it.`,
    );
  }

  const starterFileCounts: Record<string, number> = {};
  for (const [unitId, files] of Object.entries(starterFiles)) {
    starterFileCounts[unitId] = files.length;
  }

  const bundle = ModuleBundlePayloadSchema.parse({
    config,
    lessons,
    capstoneReadme,
    ...(capstoneReadmeId ? { capstoneReadmeId } : {}),
    capstoneRubric,
    ...(pretest ? { pretest } : {}),
    ...(posttest ? { posttest } : {}),
    starterFiles,
    placements: existingPlacements,
  });

  return {
    ok: true,
    moduleExistsInGit: existing?.hasGitBase ?? false,
    moduleExistsInOverlay: existing ? existing.source !== "git" : false,
    warnings,
    bundle,
    starterFileCounts,
  };
}

function parseUploadedJsonModule(
  snapshot: CurriculumSnapshot,
  buffer: Buffer,
): ParseModuleUploadResponse {
  let rawJson: unknown;
  try {
    rawJson = JSON.parse(buffer.toString("utf8")) as unknown;
  } catch (err) {
    throw new CurriculumEditorError(
      `Invalid JSON file: ${err instanceof Error ? err.message : String(err)}`,
      400,
    );
  }

  const parsedBundle = ModuleBundlePayloadSchema.safeParse(rawJson);
  if (!parsedBundle.success) {
    throw new CurriculumEditorError(
      `Invalid module JSON bundle: ${formatZodIssues(parsedBundle.error.issues)}`,
      400,
    );
  }

  const bundle = parsedBundle.data;
  const canonicalConfig = normalizeModuleConfigNames(bundle.config);
  const existing = snapshot.modulesById.get(canonicalConfig.id);
  const warnings: string[] = [];

  if (existing?.hasGitBase) {
    warnings.push(
      `Module "${canonicalConfig.id}" exists in Git. Confirming will save an SQLite overlay override while keeping Git files read-only.`,
    );
  } else if (existing) {
    warnings.push(
      `Module "${canonicalConfig.id}" already exists in SQLite overlay. Confirming will update it.`,
    );
  }

  const starterFileCounts: Record<string, number> = {};
  for (const [unitId, files] of Object.entries(bundle.starterFiles)) {
    starterFileCounts[unitId] = files.length;
  }

  const placements =
    bundle.placements.length > 0
      ? bundle.placements
      : existing
        ? getModulePlacementsFromSnapshot(snapshot, canonicalConfig.id)
        : [];

  return {
    ok: true,
    moduleExistsInGit: existing?.hasGitBase ?? false,
    moduleExistsInOverlay: existing ? existing.source !== "git" : false,
    warnings,
    bundle: {
      ...bundle,
      config: canonicalConfig,
      placements,
    },
    starterFileCounts,
  };
}

export function parseUploadedModule(
  snapshot: CurriculumSnapshot,
  req: ParseModuleUploadRequest,
): ParseModuleUploadResponse {
  if (req.contentBase64.length > MAX_UPLOAD_BASE64_BYTES) {
    throw new CurriculumEditorError(
      "Uploaded file exceeds maximum allowed size (~12 MB).",
      400,
    );
  }

  const buffer = Buffer.from(req.contentBase64, "base64");
  if (buffer.length === 0) {
    throw new CurriculumEditorError("Uploaded file is empty.", 400);
  }

  if (req.format === "zip") {
    return parseUploadedZipModule(snapshot, buffer);
  }
  return parseUploadedJsonModule(snapshot, buffer);
}

function assertNoPrerequisiteCycles(
  snapshot: CurriculumSnapshot,
  targetModuleId: string,
  targetPrereqs: ReadonlyArray<string>,
): void {
  const prereqGraph = new Map<string, string[]>();
  for (const [id, loaded] of snapshot.modulesById.entries()) {
    prereqGraph.set(id, [...loaded.config.prerequisites]);
  }
  prereqGraph.set(targetModuleId, [...targetPrereqs]);

  for (const prereqId of targetPrereqs) {
    if (prereqId === targetModuleId) {
      throw new CurriculumEditorError(
        `Module "${targetModuleId}" cannot list itself as a prerequisite.`,
        400,
      );
    }
    if (!prereqGraph.has(prereqId)) {
      throw new CurriculumEditorError(
        `Unknown prerequisite module "${prereqId}".`,
        400,
      );
    }
  }

  // DFS from targetModuleId to ensure we never cycle back to targetModuleId
  const visited = new Set<string>();
  const stack = [...targetPrereqs];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    if (current === targetModuleId) {
      throw new CurriculumEditorError(
        `Circular prerequisite detected involving "${targetModuleId}".`,
        400,
      );
    }
    if (visited.has(current)) continue;
    visited.add(current);
    const deps = prereqGraph.get(current) ?? [];
    for (const dep of deps) {
      stack.push(dep);
    }
  }
}

export function saveModuleOverlay(
  handle: DatabaseHandle,
  curriculumLoader: CurriculumLoader,
  req: SaveModuleOverlayRequest,
): SaveModuleOverlayResponse {
  const snapshot = curriculumLoader.getSnapshot();
  const rawBundle = req.bundle;
  const config: ModuleConfig = normalizeModuleConfigNames(rawBundle.config);
  const moduleId = config.id;

  // Check unique unit IDs
  const seenUnitIds = new Set<string>();
  for (const unit of config.units) {
    if (seenUnitIds.has(unit.id)) {
      throw new CurriculumEditorError(
        `Duplicate unit id "${unit.id}" in module "${moduleId}".`,
        400,
      );
    }
    seenUnitIds.add(unit.id);
  }

  assertNoPrerequisiteCycles(snapshot, moduleId, config.prerequisites);

  // Build lesson markdown maps (EN & ID) and validate every feynman unit has markdown
  const lessonsMap: Record<string, string> = {};
  const lessonsIdMap: Record<string, string> = {};
  for (const lesson of rawBundle.lessons) {
    const enMd = lesson.markdown.trim();
    const idMd = lesson.markdown_id?.trim() ?? "";
    if (enMd.length > 0) {
      lessonsMap[lesson.unitId] = lesson.markdown;
    } else if (idMd.length > 0) {
      lessonsMap[lesson.unitId] = lesson.markdown_id!;
    }
    if (idMd.length > 0) {
      lessonsIdMap[lesson.unitId] = lesson.markdown_id!;
    }
  }
  for (const unit of config.units) {
    if (unit.type === "feynman") {
      const md = lessonsMap[unit.id];
      if (!md || md.trim().length === 0) {
        throw new CurriculumEditorError(
          `Lesson "${unit.id}" requires non-empty Markdown content.`,
          400,
        );
      }
    }
  }

  // Validate placements
  const validPlacements: ModulePlacement[] = [];
  const seenPlacementKeys = new Set<string>();
  for (const placement of rawBundle.placements) {
    if (!snapshot.pathsById.has(placement.pathId)) {
      throw new CurriculumEditorError(
        `Unknown learning path "${placement.pathId}" in placement.`,
        400,
      );
    }
    const key = `${placement.pathId}:${placement.milestoneId}`;
    if (seenPlacementKeys.has(key)) continue;
    seenPlacementKeys.add(key);
    validPlacements.push(placement);
  }

  const existingLoaded = snapshot.modulesById.get(moduleId);
  const hasGitBase =
    existingLoaded?.hasGitBase ?? snapshot.hiddenGitModulesById.has(moduleId);
  const source: "git_override" | "custom" = hasGitBase
    ? "git_override"
    : "custom";

  // Ensure capstone rubric has matching module_id if capstone unit exists
  const hasCapstone = config.units.some((u) => u.type === "capstone");
  let capstoneRubric: CapstoneRubric | null = rawBundle.capstoneRubric
    ? {
        module_id: moduleId,
        pass_criteria: [...rawBundle.capstoneRubric.pass_criteria],
        ...(rawBundle.capstoneRubric.pass_criteria_id &&
        rawBundle.capstoneRubric.pass_criteria_id.length > 0
          ? {
              pass_criteria_id: [...rawBundle.capstoneRubric.pass_criteria_id],
            }
          : {}),
        grill_me_questions: [...rawBundle.capstoneRubric.grill_me_questions],
        ...(rawBundle.capstoneRubric.grill_me_questions_id &&
        rawBundle.capstoneRubric.grill_me_questions_id.length > 0
          ? {
              grill_me_questions_id: [
                ...rawBundle.capstoneRubric.grill_me_questions_id,
              ],
            }
          : {}),
      }
    : null;

  if (hasCapstone && !capstoneRubric) {
    capstoneRubric = {
      module_id: moduleId,
      pass_criteria: [
        "Implements all core module requirements cleanly with passing verification tests.",
      ],
      pass_criteria_id: [
        "Mengimplementasikan seluruh kebutuhan inti modul secara bersih dengan verification tests yang lulus.",
      ],
      grill_me_questions: [
        "Walk through your core design tradeoffs and failure-handling paths.",
      ],
      grill_me_questions_id: [
        "Jelaskan trade-off desain utama serta alur penanganan kegagalan (failure-handling) pada implementasi Anda.",
      ],
    };
  }

  const now = Date.now();
  let savedPretestCount = 0;
  let savedPosttestCount = 0;

  const runTx = handle.sqlite.transaction(() => {
    // If this module ID was previously hidden from Git, un-hide it automatically
    handle.db
      .delete(hiddenGitModules)
      .where(eq(hiddenGitModules.moduleId, moduleId))
      .run();

    const existingRow = handle.db
      .select()
      .from(customModules)
      .where(eq(customModules.moduleId, moduleId))
      .get();

    const existingStarterFiles = parseStarterFilesJson(
      existingRow?.starterFilesJson,
    );
    const mergedStarterFiles: Record<string, StarterArchiveFile[]> = {
      ...existingStarterFiles,
    };
    for (const [unitId, files] of Object.entries(rawBundle.starterFiles)) {
      if (files.length > 0) {
        mergedStarterFiles[unitId] = files;
      }
    }

    const capstoneReadmeEn = rawBundle.capstoneReadme ?? null;
    const capstoneReadmeId =
      rawBundle.capstoneReadmeId !== undefined
        ? rawBundle.capstoneReadmeId
        : null;

    if (existingRow) {
      handle.db
        .update(customModules)
        .set({
          source,
          configJson: JSON.stringify(config),
          lessonsJson: JSON.stringify(lessonsMap),
          lessonsIdJson: JSON.stringify(lessonsIdMap),
          capstoneReadme: capstoneReadmeEn,
          capstoneReadmeId,
          capstoneRubricJson: capstoneRubric
            ? JSON.stringify(capstoneRubric)
            : null,
          starterFilesJson: JSON.stringify(mergedStarterFiles),
          updatedAt: now,
        })
        .where(eq(customModules.moduleId, moduleId))
        .run();
    } else {
      handle.db
        .insert(customModules)
        .values({
          moduleId,
          source,
          configJson: JSON.stringify(config),
          lessonsJson: JSON.stringify(lessonsMap),
          lessonsIdJson: JSON.stringify(lessonsIdMap),
          capstoneReadme: capstoneReadmeEn,
          capstoneReadmeId,
          capstoneRubricJson: capstoneRubric
            ? JSON.stringify(capstoneRubric)
            : null,
          starterFilesJson: JSON.stringify(mergedStarterFiles),
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    // Replace placements when placements array was provided
    if (validPlacements.length > 0) {
      handle.db
        .delete(customPathPlacements)
        .where(eq(customPathPlacements.moduleId, moduleId))
        .run();

      for (let i = 0; i < validPlacements.length; i += 1) {
        const p = validPlacements[i];
        if (!p) continue;
        handle.db
          .insert(customPathPlacements)
          .values({
            moduleId,
            pathId: p.pathId,
            milestoneId: p.milestoneId,
            milestoneTitle: p.milestoneTitle ?? null,
            position: i,
            updatedAt: now,
          })
          .run();
      }
    }

    // Persist uploaded assessments or auto-seed starter questions for brand-new custom modules
    const persistQuestionsIfNeeded = (
      testType: "pretest" | "posttest",
      incoming?: AssessmentQuestion[],
    ): number => {
      if (incoming && incoming.length > 0) {
        handle.db
          .delete(customQuestions)
          .where(
            and(
              eq(customQuestions.moduleId, moduleId),
              eq(customQuestions.testType, testType),
            ),
          )
          .run();
        handle.db
          .delete(customQuestionSets)
          .where(
            and(
              eq(customQuestionSets.moduleId, moduleId),
              eq(customQuestionSets.testType, testType),
            ),
          )
          .run();

        for (const question of incoming) {
          handle.db
            .insert(customQuestions)
            .values({
              moduleId,
              testType,
              questionId: question.id,
              questionJson: JSON.stringify(question),
              createdAt: now,
              updatedAt: now,
            })
            .run();
        }
        return incoming.length;
      }

      if (!hasGitBase) {
        const existingCount = handle.db
          .select()
          .from(customQuestions)
          .where(
            and(
              eq(customQuestions.moduleId, moduleId),
              eq(customQuestions.testType, testType),
            ),
          )
          .all().length;

        if (existingCount === 0) {
          const starter = buildDefaultPlaceholderQuestion(moduleId, testType);
          handle.db
            .insert(customQuestions)
            .values({
              moduleId,
              testType,
              questionId: starter.id,
              questionJson: JSON.stringify(starter),
              createdAt: now,
              updatedAt: now,
            })
            .run();
          return 1;
        }
        return existingCount;
      }

      return 0;
    };

    savedPretestCount = persistQuestionsIfNeeded("pretest", rawBundle.pretest);
    savedPosttestCount = persistQuestionsIfNeeded(
      "posttest",
      rawBundle.posttest,
    );
  });

  runTx();
  curriculumLoader.load();

  return {
    ok: true,
    moduleId,
    source,
    savedPretestCount,
    savedPosttestCount,
  };
}

export type DeleteModuleMode = "auto" | "reset" | "delete";

export function deleteOrResetModuleOverlay(
  handle: DatabaseHandle,
  curriculumLoader: CurriculumLoader,
  moduleId: string,
  mode: DeleteModuleMode = "auto",
): DeleteModuleOverlayResponse {
  const snapshot = curriculumLoader.getSnapshot();
  const loaded = snapshot.modulesById.get(moduleId);
  if (!loaded) {
    throw new CurriculumEditorError(`Module "${moduleId}" not found`, 404);
  }

  if (!loaded.hasGitBase) {
    if (mode === "reset") {
      throw new CurriculumEditorError(
        `Custom module "${moduleId}" has no Git base to reset to.`,
        400,
      );
    }

    // Prevent deleting a custom module if another module depends on it
    for (const [otherId, other] of snapshot.modulesById.entries()) {
      if (otherId !== moduleId && other.config.prerequisites.includes(moduleId)) {
        throw new CurriculumEditorError(
          `Cannot delete "${moduleId}" because module "${otherId}" lists it as a prerequisite.`,
          409,
        );
      }
    }

    const runTx = handle.sqlite.transaction(() => {
      handle.db
        .delete(customModules)
        .where(eq(customModules.moduleId, moduleId))
        .run();
      handle.db
        .delete(customPathPlacements)
        .where(eq(customPathPlacements.moduleId, moduleId))
        .run();
      handle.db
        .delete(customQuestions)
        .where(eq(customQuestions.moduleId, moduleId))
        .run();
      handle.db
        .delete(customQuestionSets)
        .where(eq(customQuestionSets.moduleId, moduleId))
        .run();
    });

    runTx();
    curriculumLoader.load();

    return {
      ok: true,
      moduleId,
      action: "deleted_custom",
    };
  }

  const shouldReset =
    mode === "reset" || (mode === "auto" && loaded.source === "git_override");

  if (shouldReset) {
    const runTx = handle.sqlite.transaction(() => {
      handle.db
        .delete(customModules)
        .where(eq(customModules.moduleId, moduleId))
        .run();
      handle.db
        .delete(customPathPlacements)
        .where(eq(customPathPlacements.moduleId, moduleId))
        .run();
      handle.db
        .delete(hiddenGitModules)
        .where(eq(hiddenGitModules.moduleId, moduleId))
        .run();
    });

    runTx();
    curriculumLoader.load();

    return {
      ok: true,
      moduleId,
      action: "reset_to_git",
    };
  }

  // Delete (hide) a Git module via SQLite overlay while keeping CURRICULUM_DIR read-only
  const now = Date.now();
  const runTx = handle.sqlite.transaction(() => {
    handle.db
      .delete(customModules)
      .where(eq(customModules.moduleId, moduleId))
      .run();
    handle.db
      .delete(customPathPlacements)
      .where(eq(customPathPlacements.moduleId, moduleId))
      .run();
    handle.db
      .insert(hiddenGitModules)
      .values({
        moduleId,
        hiddenAt: now,
      })
      .onConflictDoUpdate({
        target: hiddenGitModules.moduleId,
        set: { hiddenAt: now },
      })
      .run();
  });

  runTx();
  curriculumLoader.load();

  return {
    ok: true,
    moduleId,
    action: "hidden_git",
  };
}

export function restoreHiddenGitModule(
  handle: DatabaseHandle,
  curriculumLoader: CurriculumLoader,
  moduleId: string,
): RestoreHiddenModuleResponse {
  const snapshot = curriculumLoader.getSnapshot();
  if (!snapshot.hiddenGitModulesById.has(moduleId)) {
    throw new CurriculumEditorError(
      `Hidden Git module "${moduleId}" not found`,
      404,
    );
  }

  handle.db
    .delete(hiddenGitModules)
    .where(eq(hiddenGitModules.moduleId, moduleId))
    .run();

  curriculumLoader.load();

  return {
    ok: true,
    moduleId,
    action: "restored_git",
  };
}

export function deleteUnitFromModuleOverlay(
  handle: DatabaseHandle,
  curriculumLoader: CurriculumLoader,
  moduleId: string,
  unitId: string,
): DeleteModuleUnitResponse {
  const snapshot = curriculumLoader.getSnapshot();
  const loaded = snapshot.modulesById.get(moduleId);
  if (!loaded) {
    throw new CurriculumEditorError(`Module "${moduleId}" not found`, 404);
  }

  const unitExists = loaded.config.units.some((u) => u.id === unitId);
  if (!unitExists) {
    throw new CurriculumEditorError(
      `Unit "${unitId}" not found in module "${moduleId}"`,
      404,
    );
  }

  if (loaded.config.units.length <= 1) {
    throw new CurriculumEditorError(
      `Cannot delete the last remaining unit in module "${moduleId}".`,
      400,
    );
  }

  const nextUnits = loaded.config.units.filter((u) => u.id !== unitId);
  const nextConfig: ModuleConfig = normalizeModuleConfigNames({
    ...loaded.config,
    units: nextUnits,
  });

  const lessonsMap: Record<string, string> = {};
  for (const lesson of loaded.lessons) {
    if (lesson.unitId !== unitId) {
      lessonsMap[lesson.unitId] = lesson.markdown;
    }
  }

  const lessonsIdMap: Record<string, string> = {};
  for (const lessonId of loaded.lessonsId ?? []) {
    if (lessonId.unitId !== unitId) {
      lessonsIdMap[lessonId.unitId] = lessonId.markdown;
    }
  }

  const hasRemainingCapstone = nextUnits.some((u) => u.type === "capstone");
  const nextCapstoneReadme = hasRemainingCapstone
    ? loaded.capstoneReadme
    : null;
  const nextCapstoneReadmeId = hasRemainingCapstone
    ? (loaded.capstoneReadmeId ?? null)
    : null;
  const nextCapstoneRubric = hasRemainingCapstone
    ? loaded.capstoneRubric
    : null;

  const source: "git_override" | "custom" = loaded.hasGitBase
    ? "git_override"
    : "custom";
  const now = Date.now();

  const runTx = handle.sqlite.transaction(() => {
    const existingRow = handle.db
      .select()
      .from(customModules)
      .where(eq(customModules.moduleId, moduleId))
      .get();

    const nextStarterFiles = parseStarterFilesJson(
      existingRow?.starterFilesJson,
    );
    delete nextStarterFiles[unitId];

    if (existingRow) {
      handle.db
        .update(customModules)
        .set({
          source,
          configJson: JSON.stringify(nextConfig),
          lessonsJson: JSON.stringify(lessonsMap),
          lessonsIdJson: JSON.stringify(lessonsIdMap),
          capstoneReadme: nextCapstoneReadme,
          capstoneReadmeId: nextCapstoneReadmeId,
          capstoneRubricJson: nextCapstoneRubric
            ? JSON.stringify(nextCapstoneRubric)
            : null,
          starterFilesJson: JSON.stringify(nextStarterFiles),
          updatedAt: now,
        })
        .where(eq(customModules.moduleId, moduleId))
        .run();
    } else {
      handle.db
        .insert(customModules)
        .values({
          moduleId,
          source,
          configJson: JSON.stringify(nextConfig),
          lessonsJson: JSON.stringify(lessonsMap),
          lessonsIdJson: JSON.stringify(lessonsIdMap),
          capstoneReadme: nextCapstoneReadme,
          capstoneReadmeId: nextCapstoneReadmeId,
          capstoneRubricJson: nextCapstoneRubric
            ? JSON.stringify(nextCapstoneRubric)
            : null,
          starterFilesJson: JSON.stringify(nextStarterFiles),
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }
  });

  runTx();
  curriculumLoader.load();

  return {
    ok: true,
    moduleId,
    unitId,
    remainingUnitCount: nextUnits.length,
    source,
  };
}

export function exportModuleBundleJson(
  snapshot: CurriculumSnapshot,
  moduleId: string,
): ModuleBundlePayload {
  const loaded = snapshot.modulesById.get(moduleId);
  if (!loaded) {
    throw new CurriculumEditorError(`Module "${moduleId}" not found`, 404);
  }

  const starterFiles: Record<string, StarterArchiveFile[]> = {};
  for (const unit of loaded.config.units) {
    if (unit.type !== "lab" && unit.type !== "capstone") continue;
    const archive = buildLabStarterArchive(snapshot, moduleId, unit.id);
    if (archive && archive.files.length > 0) {
      starterFiles[unit.id] = archive.files;
    }
  }

  const lessonsIdMap = new Map<string, string>();
  for (const lessonId of loaded.lessonsId ?? []) {
    lessonsIdMap.set(lessonId.unitId, lessonId.markdown);
  }

  return ModuleBundlePayloadSchema.parse({
    config: normalizeModuleConfigNames(loaded.config),
    lessons: loaded.lessons.map((l) => {
      const idMd = lessonsIdMap.get(l.unitId);
      return {
        unitId: l.unitId,
        markdown: l.markdown,
        ...(idMd ? { markdown_id: idMd } : {}),
      };
    }),
    capstoneReadme: loaded.capstoneReadme,
    capstoneReadmeId: loaded.capstoneReadmeId ?? null,
    capstoneRubric: loaded.capstoneRubric,
    pretest: loaded.pretest.questions,
    posttest: loaded.posttest.questions,
    starterFiles,
    placements: getModulePlacementsFromSnapshot(snapshot, moduleId),
  });
}

export function exportModuleBundleZip(
  snapshot: CurriculumSnapshot,
  moduleId: string,
): Buffer {
  const bundle = exportModuleBundleJson(snapshot, moduleId);
  const loaded = snapshot.modulesById.get(moduleId);
  const entries: ZipFileEntry[] = [];
  const root = `${moduleId}/`;

  entries.push({
    path: `${root}module.yaml`,
    content: Buffer.from(stringifyYaml(bundle.config), "utf8"),
  });

  const lessonByUnit = new Map<string, string>();
  const lessonIdByUnit = new Map<string, string>();
  for (const l of bundle.lessons) {
    lessonByUnit.set(l.unitId, l.markdown);
    if (l.markdown_id && l.markdown_id.trim().length > 0) {
      lessonIdByUnit.set(l.unitId, l.markdown_id);
    }
  }

  for (const unit of bundle.config.units) {
    if (unit.type === "feynman") {
      const rel = unit.file.replace(/\\/g, "/").replace(/^\.\//, "");
      const md = lessonByUnit.get(unit.id) ?? `# ${unit.title ?? unit.id}\n`;
      entries.push({
        path: `${root}${rel}`,
        content: Buffer.from(md, "utf8"),
      });

      const idMd = lessonIdByUnit.get(unit.id);
      if (idMd && idMd !== md) {
        const idRel = unit.file_id
          ? unit.file_id.replace(/\\/g, "/").replace(/^\.\//, "")
          : /\.md$/i.test(rel) && !/\.id\.md$/i.test(rel)
            ? rel.replace(/\.md$/i, ".id.md")
            : `${rel}.id.md`;
        entries.push({
          path: `${root}${idRel}`,
          content: Buffer.from(idMd, "utf8"),
        });
      }
    } else if (unit.type === "lab") {
      const files = bundle.starterFiles[unit.id] ?? [];
      for (const file of files) {
        entries.push({
          path: `${root}labs/${unit.id}/starter/${file.path}`,
          content: Buffer.from(file.contentBase64, "base64"),
        });
      }
      // Include Git tests/grade.sh if present on disk
      if (loaded?.moduleDir) {
        const gradePath = path.join(
          loaded.moduleDir,
          "labs",
          unit.id,
          "tests",
          "grade.sh",
        );
        if (fs.existsSync(gradePath) && fs.statSync(gradePath).isFile()) {
          entries.push({
            path: `${root}labs/${unit.id}/tests/grade.sh`,
            content: fs.readFileSync(gradePath),
          });
        }
      }
    } else if (unit.type === "capstone") {
      const files = bundle.starterFiles[unit.id] ?? [];
      for (const file of files) {
        entries.push({
          path: `${root}capstone/starter/${file.path}`,
          content: Buffer.from(file.contentBase64, "base64"),
        });
      }
      if (loaded?.moduleDir) {
        const gradePath = path.join(
          loaded.moduleDir,
          "capstone",
          "tests",
          "grade.sh",
        );
        if (fs.existsSync(gradePath) && fs.statSync(gradePath).isFile()) {
          entries.push({
            path: `${root}capstone/tests/grade.sh`,
            content: fs.readFileSync(gradePath),
          });
        }
      }
    }
  }

  if (bundle.capstoneReadme) {
    entries.push({
      path: `${root}capstone/README.md`,
      content: Buffer.from(bundle.capstoneReadme, "utf8"),
    });
  }

  if (
    bundle.capstoneReadmeId &&
    bundle.capstoneReadmeId.trim().length > 0 &&
    bundle.capstoneReadmeId !== bundle.capstoneReadme
  ) {
    entries.push({
      path: `${root}capstone/README.id.md`,
      content: Buffer.from(bundle.capstoneReadmeId, "utf8"),
    });
  }

  if (bundle.capstoneRubric) {
    entries.push({
      path: `${root}capstone/rubric.json`,
      content: Buffer.from(
        `${JSON.stringify(bundle.capstoneRubric, null, 2)}\n`,
        "utf8",
      ),
    });
  }

  if (bundle.pretest && bundle.pretest.length > 0) {
    const pretestFile = AssessmentFileSchema.parse({
      module_id: moduleId,
      test_type: "pretest",
      questions: bundle.pretest,
    });
    entries.push({
      path: `${root}pretest.json`,
      content: Buffer.from(`${JSON.stringify(pretestFile, null, 2)}\n`, "utf8"),
    });
  }

  if (bundle.posttest && bundle.posttest.length > 0) {
    const posttestFile = AssessmentFileSchema.parse({
      module_id: moduleId,
      test_type: "posttest",
      questions: bundle.posttest,
    });
    entries.push({
      path: `${root}posttest.json`,
      content: Buffer.from(`${JSON.stringify(posttestFile, null, 2)}\n`, "utf8"),
    });
  }

  return createZipBuffer(entries);
}

export function validateKebabIdOrThrow(id: string, label: string): string {
  const parsed = KebabIdSchema.safeParse(id);
  if (!parsed.success) {
    throw new CurriculumEditorError(
      `Invalid ${label} "${id}": must be kebab-case`,
      400,
    );
  }
  return parsed.data;
}
