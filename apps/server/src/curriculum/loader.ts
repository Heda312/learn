import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import {
  AssessmentFileSchema,
  CapstoneRubricSchema,
  CurriculumSyncResponseSchema,
  LearningPathSchema,
  ModuleSchema,
  type AssessmentFile,
  type AssessmentQuestion,
  type CapstoneRubric,
  type CurriculumSyncResponse,
  type LearningPath,
  type ModuleConfig,
  type ModuleLessonContent,
  type PublicAssessmentQuestion,
  type PublicAssessmentResponse,
} from "@learnforge/shared";

export interface LoadedModule {
  config: ModuleConfig;
  pretest: AssessmentFile;
  posttest: AssessmentFile;
  lessons: ModuleLessonContent[];
  capstoneReadme: string | null;
  capstoneRubric: CapstoneRubric | null;
  moduleDir: string;
}

export interface CurriculumSnapshot {
  pathsById: Map<string, LearningPath>;
  modulesById: Map<string, LoadedModule>;
  commitSha?: string;
  loadedAt: number;
}

export interface CurriculumLoaderOptions {
  runGitPull?: boolean;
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
): PublicAssessmentQuestion {
  switch (question.kind) {
    case "spot_the_bug":
      return {
        id: question.id,
        kind: "spot_the_bug",
        prompt: question.prompt,
        language: question.language,
        code: question.code,
      };
    case "parsons_order":
      return {
        id: question.id,
        kind: "parsons_order",
        prompt: question.prompt,
        items: question.items,
      };
    case "config_fix":
      return {
        id: question.id,
        kind: "config_fix",
        prompt: question.prompt,
        template_with_blank: question.template_with_blank,
      };
    case "scenario_choice":
      return {
        id: question.id,
        kind: "scenario_choice",
        prompt: question.prompt,
        options: question.options,
      };
  }
}

export function sanitizeAssessmentForClient(
  assessment: AssessmentFile,
): PublicAssessmentResponse {
  return {
    moduleId: assessment.module_id,
    testType: assessment.test_type,
    questions: assessment.questions.map(sanitizeQuestionForClient),
  };
}

export class CurriculumLoader {
  private readonly curriculumDir: string;
  private readonly defaultRunGitPull: boolean;
  private snapshot: CurriculumSnapshot;

  constructor(curriculumDir?: string, options?: CurriculumLoaderOptions) {
    this.curriculumDir = path.resolve(
      curriculumDir ?? resolveDefaultCurriculumDir(),
    );
    this.defaultRunGitPull = options?.runGitPull ?? true;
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
      // Not a git repo or no upstream tracking branch configured; skip pull cleanly.
      return;
    }

    try {
      execFileSync("git", ["pull", "--ff-only"], {
        cwd: this.curriculumDir,
        stdio: ["ignore", "pipe", "pipe"],
        encoding: "utf8",
      });
    } catch {
      // In local dev/offline environments without remote access, continue with local reload.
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

      const config = parsedModule.data;
      if (config.id !== dirName) {
        throw new Error(
          `module.yaml id "${config.id}" does not match directory "${dirName}"`,
        );
      }

      const pretest = loadAssessmentFile(moduleDir, config.id, "pretest");
      const posttest = loadAssessmentFile(moduleDir, config.id, "posttest");

      const lessons: ModuleLessonContent[] = [];
      let capstoneRubric: CapstoneRubric | null = null;
      let capstoneReadme: string | null = null;

      for (const unit of config.units) {
        if (unit.type === "feynman") {
          const lessonPath = resolveInsideDir(moduleDir, unit.file);
          if (!lessonPath) {
            throw new Error(
              `Lesson file "${unit.file}" escapes module directory "${config.id}"`,
            );
          }
          if (!isFile(lessonPath)) {
            throw new Error(
              `Missing lesson markdown file "${unit.file}" in module "${config.id}"`,
            );
          }
          const markdown = fs.readFileSync(lessonPath, "utf8");
          if (markdown.trim().length === 0) {
            throw new Error(
              `Empty lesson markdown file "${unit.file}" in module "${config.id}"`,
            );
          }
          lessons.push({
            unitId: unit.id,
            title: unit.title ?? unit.id,
            feynmanPrompt: unit.feynman_prompt,
            markdown,
          });
        } else if (unit.type === "capstone") {
          const rubricPath = path.join(moduleDir, "capstone", "rubric.json");
          const rawRubric = readJsonOrThrow(rubricPath);
          const parsedRubric = CapstoneRubricSchema.safeParse(rawRubric);
          if (!parsedRubric.success) {
            throw new Error(
              `Invalid capstone/rubric.json in "${config.id}": ${formatZodIssues(
                parsedRubric.error.issues,
              )}`,
            );
          }
          if (parsedRubric.data.module_id !== config.id) {
            throw new Error(
              `capstone/rubric.json module_id "${parsedRubric.data.module_id}" does not match "${config.id}"`,
            );
          }
          capstoneRubric = parsedRubric.data;

          const readmePath = path.join(moduleDir, "capstone", "README.md");
          if (isFile(readmePath)) {
            capstoneReadme = fs.readFileSync(readmePath, "utf8");
          }
        }
      }

      modulesById.set(config.id, {
        config,
        pretest,
        posttest,
        lessons,
        capstoneReadme,
        capstoneRubric,
        moduleDir,
      });
    }

    for (const [moduleId, loaded] of modulesById.entries()) {
      for (const prereqId of loaded.config.prerequisites) {
        if (!modulesById.has(prereqId)) {
          throw new Error(
            `Module "${moduleId}" references unknown prerequisite "${prereqId}"`,
          );
        }
      }
    }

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
          if (!modulesById.has(moduleId)) {
            throw new Error(
              `Path "${learningPath.id}" milestone "${milestone.id}" references unknown module "${moduleId}"`,
            );
          }
        }
      }

      pathsById.set(learningPath.id, learningPath);
    }

    return {
      pathsById,
      modulesById,
      ...(commitSha ? { commitSha } : {}),
      loadedAt: Date.now(),
    };
  }
}
