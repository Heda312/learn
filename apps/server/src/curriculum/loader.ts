import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import {
  AssessmentFileSchema,
  CapstoneRubricSchema,
  CurriculumSyncResponseSchema,
  DEFAULT_LOCALE,
  LearningPathSchema,
  ModuleSchema,
  type AssessmentFile,
  type AssessmentQuestion,
  type AssessmentTestType,
  type CapstoneRubric,
  type CurriculumSyncResponse,
  type HiddenGitModuleItem,
  type LearningPath,
  type Locale,
  type ModuleConfig,
  type ModuleLessonContent,
  type ModuleOverlaySource,
  type PublicAssessmentQuestion,
  type PublicAssessmentResponse,
  type StarterArchiveFile,
} from "@learnforge/shared";

export interface CustomQuestionOverlayRecord {
  moduleId: string;
  testType: AssessmentTestType;
  question: AssessmentQuestion;
}

export interface CustomQuestionSetRecord {
  moduleId: string;
  testType: AssessmentTestType;
  orderedIds: string[];
  hiddenBaseIds: string[];
}

export interface CustomModuleOverlayRecord {
  moduleId: string;
  source: "git_override" | "custom";
  config: ModuleConfig;
  lessonsByUnitId: Record<string, string>;
  lessonsIdByUnitId: Record<string, string>;
  capstoneReadme: string | null;
  capstoneReadmeId: string | null;
  capstoneRubric: CapstoneRubric | null;
  starterFiles: Record<string, StarterArchiveFile[]>;
}

export interface CustomPathPlacementRecord {
  moduleId: string;
  pathId: string;
  milestoneId: string;
  milestoneTitle: string | null;
  position: number;
}

export interface HiddenGitModuleRecord {
  moduleId: string;
  hiddenAt: number;
}

export interface QuestionSetOverlayConfig {
  orderedIds: string[];
  hiddenBaseIds: string[];
}

export interface LoadedModule {
  config: ModuleConfig;
  source: ModuleOverlaySource;
  hasGitBase: boolean;
  basePretest?: AssessmentFile;
  basePosttest?: AssessmentFile;
  pretest: AssessmentFile;
  posttest: AssessmentFile;
  lessons: ModuleLessonContent[];
  lessonsId?: ModuleLessonContent[];
  capstoneReadme: string | null;
  capstoneReadmeId?: string | null;
  capstoneRubric: CapstoneRubric | null;
  overlayStarterFiles?: Record<string, StarterArchiveFile[]>;
  questionSetConfig?: {
    pretest: QuestionSetOverlayConfig;
    posttest: QuestionSetOverlayConfig;
  };
  moduleDir: string;
}

export function buildDefaultPlaceholderQuestion(
  moduleId: string,
  testType: AssessmentTestType,
): AssessmentQuestion {
  const testLabel = testType === "pretest" ? "Pre-test" : "Post-test";
  return {
    id: `${moduleId}-${testType}-starter-q1`,
    kind: "scenario_choice",
    prompt: `Starter ${testLabel} question for ${moduleId}. Replace this question in the Question Editor.`,
    prompt_id: `Soal starter ${testLabel} untuk modul ${moduleId}. Ganti soal ini di Question Editor.`,
    options: [
      {
        id: "opt-a",
        text: "Review the module lessons and update this assessment in Curriculum Editor",
        text_id:
          "Pelajari materi modul ini dan perbarui asesmen di Curriculum Editor",
      },
      {
        id: "opt-b",
        text: "Skip editing this placeholder question",
        text_id: "Lewati pengeditan soal placeholder ini",
      },
    ],
    correct_option_id: "opt-a",
    explanation:
      "This starter question was automatically created for a custom module so the assessment remains runnable until edited.",
    explanation_id:
      "Soal starter ini dibuat otomatis untuk modul custom agar asesmen tetap dapat dijalankan sebelum diedit.",
  };
}

export function mergeAssessmentQuestions(
  baseFile: AssessmentFile,
  customQuestions: ReadonlyArray<AssessmentQuestion>,
  setConfig?: QuestionSetOverlayConfig,
): AssessmentFile {
  const hiddenSet = new Set(setConfig?.hiddenBaseIds ?? []);
  const orderedIds = setConfig?.orderedIds ?? [];

  const customById = new Map<string, AssessmentQuestion>();
  for (const question of customQuestions) {
    customById.set(question.id, question);
  }

  const baseIds = new Set(baseFile.questions.map((q) => q.id));
  const merged: AssessmentQuestion[] = [];

  for (const baseQ of baseFile.questions) {
    if (hiddenSet.has(baseQ.id) && !customById.has(baseQ.id)) {
      continue;
    }
    merged.push(customById.get(baseQ.id) ?? baseQ);
  }

  const appendedIds = new Set<string>();
  for (const question of customQuestions) {
    if (!baseIds.has(question.id) && !appendedIds.has(question.id)) {
      merged.push(customById.get(question.id) ?? question);
      appendedIds.add(question.id);
    }
  }

  let finalQuestions = merged;
  if (finalQuestions.length === 0) {
    finalQuestions =
      baseFile.questions.length > 0
        ? [...baseFile.questions]
        : [
            buildDefaultPlaceholderQuestion(
              baseFile.module_id,
              baseFile.test_type,
            ),
          ];
  }

  if (orderedIds.length > 0) {
    const orderIndex = new Map<string, number>();
    for (let i = 0; i < orderedIds.length; i += 1) {
      const id = orderedIds[i];
      if (id !== undefined && !orderIndex.has(id)) {
        orderIndex.set(id, i);
      }
    }

    finalQuestions = [...finalQuestions].sort((a, b) => {
      const idxA = orderIndex.get(a.id);
      const idxB = orderIndex.get(b.id);
      if (idxA !== undefined && idxB !== undefined) {
        return idxA - idxB;
      }
      if (idxA !== undefined) return -1;
      if (idxB !== undefined) return 1;
      return 0;
    });
  }

  return {
    module_id: baseFile.module_id,
    test_type: baseFile.test_type,
    questions: finalQuestions,
  };
}

/**
 * Global Language Policy:
 * - Curriculum body prose (path descriptions, lesson Markdown, Feynman prompts,
 *   Capstone READMEs/rubrics, assessment prompts/options/items/explanations)
 *   follows the active app locale (default: Bahasa Indonesia "id").
 * - Proper names (Learning Path titles, Milestone titles, Module titles,
 *   Lesson/Lab/Capstone titles) and technical terms ALWAYS remain in English.
 */
export function pickLocaleText(
  locale: Locale,
  enText: string,
  idText?: string,
): string {
  if (locale === "id" && idText && idText.trim().length > 0) {
    return idText;
  }
  return enText;
}

export function pickLocaleArray(
  locale: Locale,
  enItems: ReadonlyArray<string>,
  idItems?: ReadonlyArray<string>,
): string[] {
  if (locale === "id" && idItems && idItems.length > 0) {
    return [...idItems];
  }
  return [...enItems];
}

/**
 * Strips translated proper-name overrides (`title_id`) while preserving
 * bilingual prose fields (`feynman_prompt_id`, `grill_me_focus_id`, `file_id`).
 */
export function normalizeModuleConfigNames(config: ModuleConfig): ModuleConfig {
  return {
    id: config.id,
    title: config.title,
    domain: config.domain,
    difficulty: config.difficulty,
    estimated_hours: config.estimated_hours,
    prerequisites: [...config.prerequisites],
    pass_thresholds: { ...config.pass_thresholds },
    units: config.units.map((unit) => {
      if (unit.type === "feynman") {
        return {
          id: unit.id,
          type: "feynman",
          ...(unit.title ? { title: unit.title } : {}),
          file: unit.file,
          ...(unit.file_id ? { file_id: unit.file_id } : {}),
          feynman_prompt: unit.feynman_prompt,
          ...(unit.feynman_prompt_id
            ? { feynman_prompt_id: unit.feynman_prompt_id }
            : {}),
        };
      }
      if (unit.type === "lab") {
        return {
          id: unit.id,
          type: "lab",
          level: unit.level,
          lab_runtime: unit.lab_runtime,
          title: unit.title,
          ...(unit.ml_thresholds ? { ml_thresholds: unit.ml_thresholds } : {}),
        };
      }
      return {
        id: unit.id,
        type: "capstone",
        lab_runtime: unit.lab_runtime,
        title: unit.title,
        ...(unit.grill_me_focus
          ? { grill_me_focus: [...unit.grill_me_focus] }
          : {}),
        ...(unit.grill_me_focus_id
          ? { grill_me_focus_id: [...unit.grill_me_focus_id] }
          : {}),
        ...(unit.ml_thresholds ? { ml_thresholds: unit.ml_thresholds } : {}),
      };
    }),
  };
}

export function localizeLearningPath(
  learningPath: LearningPath,
  locale: Locale = DEFAULT_LOCALE,
): LearningPath {
  return {
    id: learningPath.id,
    // Learning Path & Milestone names ALWAYS remain in English
    title: learningPath.title,
    description: pickLocaleText(
      locale,
      learningPath.description,
      learningPath.description_id,
    ),
    milestones: learningPath.milestones.map((m) => ({
      id: m.id,
      title: m.title,
      modules: [...m.modules],
    })),
  };
}

export function localizeModuleConfig(
  config: ModuleConfig,
  locale: Locale = DEFAULT_LOCALE,
): ModuleConfig {
  return {
    id: config.id,
    // Module & Unit names ALWAYS remain in English
    title: config.title,
    domain: config.domain,
    difficulty: config.difficulty,
    estimated_hours: config.estimated_hours,
    prerequisites: [...config.prerequisites],
    pass_thresholds: { ...config.pass_thresholds },
    units: config.units.map((unit) => {
      if (unit.type === "feynman") {
        return {
          id: unit.id,
          type: "feynman",
          ...(unit.title ? { title: unit.title } : {}),
          file: unit.file,
          feynman_prompt: pickLocaleText(
            locale,
            unit.feynman_prompt,
            unit.feynman_prompt_id,
          ),
        };
      }
      if (unit.type === "lab") {
        return {
          id: unit.id,
          type: "lab",
          level: unit.level,
          lab_runtime: unit.lab_runtime,
          title: unit.title,
          ...(unit.ml_thresholds ? { ml_thresholds: unit.ml_thresholds } : {}),
        };
      }
      return {
        id: unit.id,
        type: "capstone",
        lab_runtime: unit.lab_runtime,
        title: unit.title,
        ...(unit.grill_me_focus
          ? {
              grill_me_focus: pickLocaleArray(
                locale,
                unit.grill_me_focus,
                unit.grill_me_focus_id,
              ),
            }
          : {}),
        ...(unit.ml_thresholds ? { ml_thresholds: unit.ml_thresholds } : {}),
      };
    }),
  };
}

export function localizeModuleLessons(
  loaded: LoadedModule,
  locale: Locale = DEFAULT_LOCALE,
): ModuleLessonContent[] {
  if (locale === "id" && loaded.lessonsId && loaded.lessonsId.length > 0) {
    return loaded.lessonsId;
  }
  return loaded.lessons;
}

export function localizeCapstoneReadme(
  loaded: LoadedModule,
  locale: Locale = DEFAULT_LOCALE,
): string | null {
  if (locale === "id" && loaded.capstoneReadmeId) {
    return loaded.capstoneReadmeId;
  }
  return loaded.capstoneReadme;
}

export function localizeCapstoneRubric(
  rubric: CapstoneRubric | null,
  locale: Locale = DEFAULT_LOCALE,
): CapstoneRubric | null {
  if (!rubric) {
    return null;
  }
  return {
    module_id: rubric.module_id,
    pass_criteria: pickLocaleArray(
      locale,
      rubric.pass_criteria,
      rubric.pass_criteria_id,
    ),
    grill_me_questions: pickLocaleArray(
      locale,
      rubric.grill_me_questions,
      rubric.grill_me_questions_id,
    ),
  };
}

export function localizeQuestionExplanation(
  question: AssessmentQuestion,
  locale: Locale = DEFAULT_LOCALE,
): string {
  return pickLocaleText(locale, question.explanation, question.explanation_id);
}

export interface CurriculumSnapshot {
  pathsById: Map<string, LearningPath>;
  gitPathsById: Map<string, LearningPath>;
  modulesById: Map<string, LoadedModule>;
  hiddenGitModulesById: Map<string, HiddenGitModuleItem>;
  commitSha?: string;
  loadedAt: number;
}

export interface CurriculumLoaderOptions {
  runGitPull?: boolean;
  loadCustomQuestions?: () => ReadonlyArray<CustomQuestionOverlayRecord>;
  loadCustomQuestionSets?: () => ReadonlyArray<CustomQuestionSetRecord>;
  loadCustomModules?: () => ReadonlyArray<CustomModuleOverlayRecord>;
  loadCustomPathPlacements?: () => ReadonlyArray<CustomPathPlacementRecord>;
  loadHiddenGitModules?: () => ReadonlyArray<HiddenGitModuleRecord>;
}

function isDirectory(dirPath: string): boolean {
  return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
}

function isFile(filePath: string): boolean {
  return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
}

function resolveInsideDir(baseDir: string, relativePath: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relativePath);
  const rel = path.relative(resolvedBase, resolvedTarget);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
    return null;
  }
  return resolvedTarget;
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

export function resolveDefaultCurriculumDir(): string {
  const envDir = process.env.CURRICULUM_DIR?.trim();
  if (envDir) {
    return path.resolve(envDir);
  }

  const cwdCandidate = path.resolve(process.cwd(), "curriculum");
  if (
    isDirectory(path.join(cwdCandidate, "paths")) &&
    isDirectory(path.join(cwdCandidate, "modules"))
  ) {
    return cwdCandidate;
  }

  let current = path.dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 6; depth += 1) {
    const candidate = path.join(current, "curriculum");
    if (
      isDirectory(path.join(candidate, "paths")) &&
      isDirectory(path.join(candidate, "modules"))
    ) {
      return candidate;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }

  return cwdCandidate;
}

function readJsonOrThrow(filePath: string): unknown {
  if (!isFile(filePath)) {
    throw new Error(`Missing required JSON file: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
}

function readYamlOrThrow(filePath: string): unknown {
  if (!isFile(filePath)) {
    throw new Error(`Missing required YAML file: ${filePath}`);
  }
  return parseYaml(fs.readFileSync(filePath, "utf8")) as unknown;
}

function loadAssessmentFile(
  moduleDir: string,
  moduleId: string,
  expectedType: "pretest" | "posttest",
): AssessmentFile {
  const filePath = path.join(moduleDir, `${expectedType}.json`);
  const raw = readJsonOrThrow(filePath);
  const parsed = AssessmentFileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Invalid ${expectedType}.json for module "${moduleId}": ${formatZodIssues(
        parsed.error.issues,
      )}`,
    );
  }
  if (parsed.data.module_id !== moduleId) {
    throw new Error(
      `${expectedType}.json module_id "${parsed.data.module_id}" does not match "${moduleId}"`,
    );
  }
  if (parsed.data.test_type !== expectedType) {
    throw new Error(
      `${expectedType}.json test_type "${parsed.data.test_type}" must be "${expectedType}"`,
    );
  }
  return parsed.data;
}

export function sanitizeQuestionForClient(
  question: AssessmentQuestion,
  locale: Locale = DEFAULT_LOCALE,
): PublicAssessmentQuestion {
  const prompt = pickLocaleText(locale, question.prompt, question.prompt_id);
  switch (question.kind) {
    case "spot_the_bug":
      return {
        id: question.id,
        kind: "spot_the_bug",
        prompt,
        language: question.language,
        code: question.code,
      };
    case "parsons_order":
      return {
        id: question.id,
        kind: "parsons_order",
        prompt,
        items: question.items.map((item) => ({
          id: item.id,
          text: pickLocaleText(locale, item.text, item.text_id),
        })),
      };
    case "config_fix":
      return {
        id: question.id,
        kind: "config_fix",
        prompt,
        template_with_blank: question.template_with_blank,
      };
    case "scenario_choice":
      return {
        id: question.id,
        kind: "scenario_choice",
        prompt,
        options: question.options.map((opt) => ({
          id: opt.id,
          text: pickLocaleText(locale, opt.text, opt.text_id),
        })),
      };
  }
}

export function sanitizeAssessmentForClient(
  assessment: AssessmentFile,
  locale: Locale = DEFAULT_LOCALE,
): PublicAssessmentResponse {
  return {
    moduleId: assessment.module_id,
    testType: assessment.test_type,
    questions: assessment.questions.map((q) =>
      sanitizeQuestionForClient(q, locale),
    ),
  };
}

function buildLessonsFromOverlay(
  config: ModuleConfig,
  lessonsByUnitId: Record<string, string>,
  fallbackLessons: ReadonlyArray<ModuleLessonContent> = [],
  locale: Locale = "en",
  secondaryFallbackLessons: ReadonlyArray<ModuleLessonContent> = [],
): ModuleLessonContent[] {
  const fallbackMap = new Map<string, ModuleLessonContent>();
  for (const item of fallbackLessons) {
    fallbackMap.set(item.unitId, item);
  }
  const secondaryMap = new Map<string, ModuleLessonContent>();
  for (const item of secondaryFallbackLessons) {
    secondaryMap.set(item.unitId, item);
  }

  const results: ModuleLessonContent[] = [];
  for (const unit of config.units) {
    if (unit.type !== "feynman") continue;
    const overrideMarkdown = lessonsByUnitId[unit.id];
    const fallback = fallbackMap.get(unit.id);
    const secondary = secondaryMap.get(unit.id);
    const markdown =
      overrideMarkdown && overrideMarkdown.trim().length > 0
        ? overrideMarkdown
        : fallback?.markdown ??
          secondary?.markdown ??
          `# ${unit.title ?? unit.id}\n\nLesson content pending.`;

    results.push({
      unitId: unit.id,
      // Lesson / material name ALWAYS stays in English
      title: unit.title ?? unit.id,
      feynmanPrompt: pickLocaleText(
        locale,
        unit.feynman_prompt,
        unit.feynman_prompt_id,
      ),
      markdown,
    });
  }
  return results;
}

export class CurriculumLoader {
  private readonly curriculumDir: string;
  private readonly defaultRunGitPull: boolean;
  private readonly loadCustomQuestions?: () => ReadonlyArray<CustomQuestionOverlayRecord>;
  private readonly loadCustomQuestionSets?: () => ReadonlyArray<CustomQuestionSetRecord>;
  private readonly loadCustomModules?: () => ReadonlyArray<CustomModuleOverlayRecord>;
  private readonly loadCustomPathPlacements?: () => ReadonlyArray<CustomPathPlacementRecord>;
  private readonly loadHiddenGitModules?: () => ReadonlyArray<HiddenGitModuleRecord>;
  private snapshot: CurriculumSnapshot;

  constructor(curriculumDir?: string, options?: CurriculumLoaderOptions) {
    this.curriculumDir = path.resolve(
      curriculumDir ?? resolveDefaultCurriculumDir(),
    );
    this.defaultRunGitPull = options?.runGitPull ?? true;
    this.loadCustomQuestions = options?.loadCustomQuestions;
    this.loadCustomQuestionSets = options?.loadCustomQuestionSets;
    this.loadCustomModules = options?.loadCustomModules;
    this.loadCustomPathPlacements = options?.loadCustomPathPlacements;
    this.loadHiddenGitModules = options?.loadHiddenGitModules;
    this.snapshot = this.buildSnapshot(this.readGitCommitSha());
  }

  public getCurriculumDir(): string {
    return this.curriculumDir;
  }

  public getSnapshot(): CurriculumSnapshot {
    return this.snapshot;
  }

  public load(commitSha?: string): CurriculumSnapshot {
    const nextSnapshot = this.buildSnapshot(
      commitSha ?? this.readGitCommitSha(),
    );
    this.snapshot = nextSnapshot;
    return nextSnapshot;
  }

  public sync(options?: CurriculumLoaderOptions): CurriculumSyncResponse {
    const shouldPull = options?.runGitPull ?? this.defaultRunGitPull;
    if (shouldPull) {
      this.tryGitPullFastForward();
    }

    const commitSha = this.readGitCommitSha();
    const loaded = this.load(commitSha);

    return CurriculumSyncResponseSchema.parse({
      ok: true,
      modulesLoaded: loaded.modulesById.size,
      pathsLoaded: loaded.pathsById.size,
      ...(loaded.commitSha ? { commitSha: loaded.commitSha } : {}),
    });
  }

  private readGitCommitSha(): string | undefined {
    try {
      const output = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
        cwd: this.curriculumDir,
        stdio: ["ignore", "pipe", "ignore"],
        encoding: "utf8",
      }).trim();
      return output.length > 0 ? output : undefined;
    } catch {
      return undefined;
    }
  }

  private tryGitPullFastForward(): void {
    try {
      execFileSync(
        "git",
        ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
        {
          cwd: this.curriculumDir,
          stdio: ["ignore", "pipe", "ignore"],
          encoding: "utf8",
        },
      );
    } catch {
      return;
    }

    try {
      execFileSync("git", ["pull", "--ff-only"], {
        cwd: this.curriculumDir,
        stdio: ["ignore", "pipe", "pipe"],
        encoding: "utf8",
      });
    } catch {
      // Continue with local reload when offline.
    }
  }

  private buildSnapshot(commitSha?: string): CurriculumSnapshot {
    const pathsDir = path.join(this.curriculumDir, "paths");
    const modulesDir = path.join(this.curriculumDir, "modules");

    if (!isDirectory(pathsDir)) {
      throw new Error(`Missing curriculum paths directory: ${pathsDir}`);
    }
    if (!isDirectory(modulesDir)) {
      throw new Error(`Missing curriculum modules directory: ${modulesDir}`);
    }

    const customOverlays = this.loadCustomQuestions
      ? this.loadCustomQuestions()
      : [];
    const customQuestionsByKey = new Map<string, AssessmentQuestion[]>();
    for (const overlay of customOverlays) {
      const key = `${overlay.moduleId}:${overlay.testType}`;
      const list = customQuestionsByKey.get(key) ?? [];
      list.push(overlay.question);
      customQuestionsByKey.set(key, list);
    }

    const customSets = this.loadCustomQuestionSets
      ? this.loadCustomQuestionSets()
      : [];
    const customSetsByKey = new Map<string, QuestionSetOverlayConfig>();
    for (const setRow of customSets) {
      customSetsByKey.set(`${setRow.moduleId}:${setRow.testType}`, {
        orderedIds: [...setRow.orderedIds],
        hiddenBaseIds: [...setRow.hiddenBaseIds],
      });
    }

    const customModuleRecords = this.loadCustomModules
      ? this.loadCustomModules()
      : [];
    const customModulesById = new Map<string, CustomModuleOverlayRecord>();
    for (const modRecord of customModuleRecords) {
      customModulesById.set(modRecord.moduleId, modRecord);
    }

    const hiddenRecords = this.loadHiddenGitModules
      ? this.loadHiddenGitModules()
      : [];
    const hiddenAtById = new Map<string, number>();
    for (const rec of hiddenRecords) {
      hiddenAtById.set(rec.moduleId, rec.hiddenAt);
    }

    const hiddenGitModulesById = new Map<string, HiddenGitModuleItem>();
    const modulesById = new Map<string, LoadedModule>();
    const moduleEntries = fs
      .readdirSync(modulesDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of moduleEntries) {
      const dirName = entry.name;
      const moduleDir = path.join(modulesDir, dirName);
      const moduleYamlPath = path.join(moduleDir, "module.yaml");
      const rawModule = readYamlOrThrow(moduleYamlPath);
      const parsedModule = ModuleSchema.safeParse(rawModule);

      if (!parsedModule.success) {
        throw new Error(
          `Invalid module.yaml in "${dirName}": ${formatZodIssues(
            parsedModule.error.issues,
          )}`,
        );
      }

      const gitConfig = parsedModule.data;
      if (gitConfig.id !== dirName) {
        throw new Error(
          `module.yaml id "${gitConfig.id}" does not match directory "${dirName}"`,
        );
      }

      const hiddenAt = hiddenAtById.get(gitConfig.id);
      if (hiddenAt !== undefined) {
        hiddenGitModulesById.set(gitConfig.id, {
          moduleId: gitConfig.id,
          title: gitConfig.title,
          domain: gitConfig.domain,
          difficulty: gitConfig.difficulty,
          estimatedHours: gitConfig.estimated_hours,
          unitCount: gitConfig.units.length,
          hiddenAt,
        });
        continue;
      }

      const basePretest = loadAssessmentFile(moduleDir, gitConfig.id, "pretest");
      const basePosttest = loadAssessmentFile(
        moduleDir,
        gitConfig.id,
        "posttest",
      );

      const pretestSetConfig = customSetsByKey.get(`${gitConfig.id}:pretest`) ?? {
        orderedIds: [],
        hiddenBaseIds: [],
      };
      const posttestSetConfig = customSetsByKey.get(
        `${gitConfig.id}:posttest`,
      ) ?? {
        orderedIds: [],
        hiddenBaseIds: [],
      };

      const pretest = mergeAssessmentQuestions(
        basePretest,
        customQuestionsByKey.get(`${gitConfig.id}:pretest`) ?? [],
        pretestSetConfig,
      );
      const posttest = mergeAssessmentQuestions(
        basePosttest,
        customQuestionsByKey.get(`${gitConfig.id}:posttest`) ?? [],
        posttestSetConfig,
      );

      const gitLessons: ModuleLessonContent[] = [];
      const gitLessonsId: ModuleLessonContent[] = [];
      let gitCapstoneRubric: CapstoneRubric | null = null;
      let gitCapstoneReadme: string | null = null;
      let gitCapstoneReadmeId: string | null = null;

      for (const unit of gitConfig.units) {
        if (unit.type === "feynman") {
          const lessonPath = resolveInsideDir(moduleDir, unit.file);
          if (!lessonPath) {
            throw new Error(
              `Lesson file "${unit.file}" escapes module directory "${gitConfig.id}"`,
            );
          }
          if (!isFile(lessonPath)) {
            throw new Error(
              `Missing lesson markdown file "${unit.file}" in module "${gitConfig.id}"`,
            );
          }
          const markdown = fs.readFileSync(lessonPath, "utf8");
          if (markdown.trim().length === 0) {
            throw new Error(
              `Empty lesson markdown file "${unit.file}" in module "${gitConfig.id}"`,
            );
          }
          const englishLessonTitle = unit.title ?? unit.id;
          gitLessons.push({
            unitId: unit.id,
            title: englishLessonTitle,
            feynmanPrompt: unit.feynman_prompt,
            markdown,
          });

          let idMarkdown = markdown;
          const explicitIdRel = unit.file_id;
          const derivedIdRel =
            !explicitIdRel &&
            /\.md$/i.test(unit.file) &&
            !/\.id\.md$/i.test(unit.file)
              ? unit.file.replace(/\.md$/i, ".id.md")
              : undefined;
          const candidateIdRel = explicitIdRel ?? derivedIdRel;
          if (candidateIdRel) {
            const idLessonPath = resolveInsideDir(moduleDir, candidateIdRel);
            if (!idLessonPath) {
              throw new Error(
                `Indonesian lesson file "${candidateIdRel}" escapes module directory "${gitConfig.id}"`,
              );
            }
            if (isFile(idLessonPath)) {
              const rawIdMd = fs.readFileSync(idLessonPath, "utf8");
              if (rawIdMd.trim().length > 0) {
                idMarkdown = rawIdMd;
              }
            }
          }

          gitLessonsId.push({
            unitId: unit.id,
            // Lesson name ALWAYS stays in English
            title: englishLessonTitle,
            feynmanPrompt: pickLocaleText(
              "id",
              unit.feynman_prompt,
              unit.feynman_prompt_id,
            ),
            markdown: idMarkdown,
          });
        } else if (unit.type === "capstone") {
          const rubricPath = path.join(moduleDir, "capstone", "rubric.json");
          const rawRubric = readJsonOrThrow(rubricPath);
          const parsedRubric = CapstoneRubricSchema.safeParse(rawRubric);
          if (!parsedRubric.success) {
            throw new Error(
              `Invalid capstone/rubric.json in "${gitConfig.id}": ${formatZodIssues(
                parsedRubric.error.issues,
              )}`,
            );
          }
          if (parsedRubric.data.module_id !== gitConfig.id) {
            throw new Error(
              `capstone/rubric.json module_id "${parsedRubric.data.module_id}" does not match "${gitConfig.id}"`,
            );
          }
          gitCapstoneRubric = parsedRubric.data;

          const readmePath = path.join(moduleDir, "capstone", "README.md");
          if (isFile(readmePath)) {
            gitCapstoneReadme = fs.readFileSync(readmePath, "utf8");
          }
          const readmeIdPath = path.join(moduleDir, "capstone", "README.id.md");
          if (isFile(readmeIdPath)) {
            const rawReadmeId = fs.readFileSync(readmeIdPath, "utf8");
            if (rawReadmeId.trim().length > 0) {
              gitCapstoneReadmeId = rawReadmeId;
            }
          }
        }
      }

      const moduleOverlay = customModulesById.get(gitConfig.id);
      if (moduleOverlay) {
        const normalizedOverlayConfig = normalizeModuleConfigNames(
          moduleOverlay.config,
        );
        const mergedLessons = buildLessonsFromOverlay(
          normalizedOverlayConfig,
          moduleOverlay.lessonsByUnitId,
          gitLessons,
          "en",
        );
        const mergedLessonsId = buildLessonsFromOverlay(
          normalizedOverlayConfig,
          moduleOverlay.lessonsIdByUnitId,
          gitLessonsId,
          "id",
          mergedLessons,
        );
        const hasOverlayCapstone = normalizedOverlayConfig.units.some(
          (u) => u.type === "capstone",
        );
        const mergedCapstoneReadme = hasOverlayCapstone
          ? (moduleOverlay.capstoneReadme ?? gitCapstoneReadme)
          : null;
        const mergedCapstoneReadmeId = hasOverlayCapstone
          ? (moduleOverlay.capstoneReadmeId ??
            gitCapstoneReadmeId ??
            mergedCapstoneReadme)
          : null;
        const mergedCapstoneRubric = hasOverlayCapstone
          ? (moduleOverlay.capstoneRubric ?? gitCapstoneRubric)
          : null;

        modulesById.set(gitConfig.id, {
          config: normalizedOverlayConfig,
          source: "git_override",
          hasGitBase: true,
          basePretest,
          basePosttest,
          pretest,
          posttest,
          lessons: mergedLessons,
          lessonsId: mergedLessonsId,
          capstoneReadme: mergedCapstoneReadme,
          capstoneReadmeId: mergedCapstoneReadmeId,
          capstoneRubric: mergedCapstoneRubric,
          overlayStarterFiles: moduleOverlay.starterFiles,
          questionSetConfig: {
            pretest: pretestSetConfig,
            posttest: posttestSetConfig,
          },
          moduleDir,
        });
      } else {
        modulesById.set(gitConfig.id, {
          config: normalizeModuleConfigNames(gitConfig),
          source: "git",
          hasGitBase: true,
          basePretest,
          basePosttest,
          pretest,
          posttest,
          lessons: gitLessons,
          lessonsId: gitLessonsId,
          capstoneReadme: gitCapstoneReadme,
          capstoneReadmeId: gitCapstoneReadmeId,
          capstoneRubric: gitCapstoneRubric,
          questionSetConfig: {
            pretest: pretestSetConfig,
            posttest: posttestSetConfig,
          },
          moduleDir,
        });
      }
    }

    // Load pure custom modules (uploaded / created in SQLite overlay, not in Git)
    for (const [moduleId, overlay] of customModulesById.entries()) {
      if (modulesById.has(moduleId) || hiddenGitModulesById.has(moduleId)) {
        continue;
      }

      const emptyBasePre: AssessmentFile = {
        module_id: moduleId,
        test_type: "pretest",
        questions: [],
      } as unknown as AssessmentFile;
      const emptyBasePost: AssessmentFile = {
        module_id: moduleId,
        test_type: "posttest",
        questions: [],
      } as unknown as AssessmentFile;

      const pretestSetConfig = customSetsByKey.get(`${moduleId}:pretest`) ?? {
        orderedIds: [],
        hiddenBaseIds: [],
      };
      const posttestSetConfig = customSetsByKey.get(`${moduleId}:posttest`) ?? {
        orderedIds: [],
        hiddenBaseIds: [],
      };

      const pretest = mergeAssessmentQuestions(
        emptyBasePre,
        customQuestionsByKey.get(`${moduleId}:pretest`) ?? [],
        pretestSetConfig,
      );
      const posttest = mergeAssessmentQuestions(
        emptyBasePost,
        customQuestionsByKey.get(`${moduleId}:posttest`) ?? [],
        posttestSetConfig,
      );

      const normalizedConfig = normalizeModuleConfigNames(overlay.config);
      const lessons = buildLessonsFromOverlay(
        normalizedConfig,
        overlay.lessonsByUnitId,
        [],
        "en",
      );
      const lessonsId = buildLessonsFromOverlay(
        normalizedConfig,
        overlay.lessonsIdByUnitId,
        [],
        "id",
        lessons,
      );

      modulesById.set(moduleId, {
        config: normalizedConfig,
        source: "custom",
        hasGitBase: false,
        basePretest: emptyBasePre,
        basePosttest: emptyBasePost,
        pretest,
        posttest,
        lessons,
        lessonsId,
        capstoneReadme: overlay.capstoneReadme,
        capstoneReadmeId: overlay.capstoneReadmeId ?? overlay.capstoneReadme,
        capstoneRubric: overlay.capstoneRubric,
        overlayStarterFiles: overlay.starterFiles,
        questionSetConfig: {
          pretest: pretestSetConfig,
          posttest: posttestSetConfig,
        },
        moduleDir: "",
      });
    }

    for (const [moduleId, loaded] of modulesById.entries()) {
      if (hiddenGitModulesById.size > 0) {
        loaded.config.prerequisites = loaded.config.prerequisites.filter(
          (prereqId) => !hiddenGitModulesById.has(prereqId),
        );
      }
      for (const prereqId of loaded.config.prerequisites) {
        if (!modulesById.has(prereqId)) {
          throw new Error(
            `Module "${moduleId}" references unknown prerequisite "${prereqId}"`,
          );
        }
      }
    }

    const gitPathsById = new Map<string, LearningPath>();
    const pathsById = new Map<string, LearningPath>();
    const pathEntries = fs
      .readdirSync(pathsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.ya?ml$/i.test(entry.name))
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of pathEntries) {
      const pathFile = path.join(pathsDir, entry.name);
      const stem = path.basename(entry.name, path.extname(entry.name));
      const rawPath = readYamlOrThrow(pathFile);
      const parsedPath = LearningPathSchema.safeParse(rawPath);

      if (!parsedPath.success) {
        throw new Error(
          `Invalid learning path "${entry.name}": ${formatZodIssues(
            parsedPath.error.issues,
          )}`,
        );
      }

      const learningPath = parsedPath.data;
      if (learningPath.id !== stem) {
        throw new Error(
          `Path id "${learningPath.id}" does not match filename stem "${stem}"`,
        );
      }
      if (pathsById.has(learningPath.id)) {
        throw new Error(`Duplicate learning path id "${learningPath.id}"`);
      }

      for (const milestone of learningPath.milestones) {
        for (const moduleId of milestone.modules) {
          if (
            !modulesById.has(moduleId) &&
            !hiddenGitModulesById.has(moduleId)
          ) {
            throw new Error(
              `Path "${learningPath.id}" milestone "${milestone.id}" references unknown module "${moduleId}"`,
            );
          }
        }
      }

      // Keep English path & milestone titles while preserving bilingual description_id
      const normalizedPath: LearningPath = {
        id: learningPath.id,
        title: learningPath.title,
        description: learningPath.description,
        ...(learningPath.description_id
          ? { description_id: learningPath.description_id }
          : {}),
        milestones: learningPath.milestones.map((m) => ({
          id: m.id,
          title: m.title,
          modules: [...m.modules],
        })),
      };
      gitPathsById.set(learningPath.id, normalizedPath);
      pathsById.set(learningPath.id, {
        ...normalizedPath,
        milestones: normalizedPath.milestones
          .map((m) => ({
            ...m,
            modules: m.modules.filter((id) => !hiddenGitModulesById.has(id)),
          }))
          .filter((m) => m.modules.length > 0),
      });
    }

    // Apply SQLite path placement overlays
    const placements = this.loadCustomPathPlacements
      ? this.loadCustomPathPlacements()
      : [];

    if (placements.length > 0) {
      const placementsByModule = new Map<string, CustomPathPlacementRecord[]>();
      for (const placement of placements) {
        if (
          !modulesById.has(placement.moduleId) ||
          !pathsById.has(placement.pathId)
        ) {
          continue;
        }
        const list = placementsByModule.get(placement.moduleId) ?? [];
        list.push(placement);
        placementsByModule.set(placement.moduleId, list);
      }

      for (const [moduleId, modulePlacements] of placementsByModule.entries()) {
        // Remove existing occurrences of this module before applying its explicit overlay placements
        for (const pathObj of pathsById.values()) {
          for (const milestone of pathObj.milestones) {
            milestone.modules = milestone.modules.filter(
              (id) => id !== moduleId,
            );
          }
        }

        const sorted = [...modulePlacements].sort(
          (a, b) => a.position - b.position,
        );
        for (const placement of sorted) {
          const targetPath = pathsById.get(placement.pathId);
          if (!targetPath) continue;

          let milestone = targetPath.milestones.find(
            (m) => m.id === placement.milestoneId,
          );
          if (!milestone) {
            milestone = {
              id: placement.milestoneId,
              title: placement.milestoneTitle?.trim() || placement.milestoneId,
              modules: [],
            };
            targetPath.milestones.push(milestone);
          } else if (
            placement.milestoneTitle &&
            placement.milestoneTitle.trim().length > 0 &&
            !gitPathsById
              .get(placement.pathId)
              ?.milestones.some((gm) => gm.id === placement.milestoneId)
          ) {
            milestone.title = placement.milestoneTitle.trim();
          }

          if (!milestone.modules.includes(moduleId)) {
            milestone.modules.push(moduleId);
          }
        }
      }

      // Drop milestones that became empty (while keeping at least existing non-empty milestones)
      for (const pathObj of pathsById.values()) {
        pathObj.milestones = pathObj.milestones.filter(
          (m) => m.modules.length > 0,
        );
      }
    }

    return {
      pathsById,
      gitPathsById,
      modulesById,
      hiddenGitModulesById,
      ...(commitSha ? { commitSha } : {}),
      loadedAt: Date.now(),
    };
  }
}
