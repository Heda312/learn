import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import {
  AssessmentFileSchema,
  CapstoneRubricSchema,
  LearningPathSchema,
  ModuleSchema,
  StepThroughBlockSchema,
  type LearningPath,
  type ModuleConfig,
} from "@learnforge/shared";

export interface ValidationError {
  file: string;
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  modulesChecked: number;
  pathsChecked: number;
  errors: ValidationError[];
}

function toRel(rootDir: string, targetPath: string): string {
  return path.relative(rootDir, targetPath).replace(/\\/g, "/") || ".";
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

function isNonEmptyFile(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) return false;
  return fs.readFileSync(filePath, "utf8").trim().length > 0;
}

function isDirectory(dirPath: string): boolean {
  return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
}

function readJsonFile(
  rootDir: string,
  filePath: string,
  errors: ValidationError[],
): unknown | undefined {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    errors.push({ file: toRel(rootDir, filePath), message: "Required JSON file is missing" });
    return undefined;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
  } catch (err) {
    errors.push({
      file: toRel(rootDir, filePath),
      message: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    });
    return undefined;
  }
}

function readYamlFile(
  rootDir: string,
  filePath: string,
  errors: ValidationError[],
): unknown | undefined {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    errors.push({ file: toRel(rootDir, filePath), message: "Required YAML file is missing" });
    return undefined;
  }
  try {
    return parseYaml(fs.readFileSync(filePath, "utf8")) as unknown;
  } catch (err) {
    errors.push({
      file: toRel(rootDir, filePath),
      message: `Invalid YAML: ${err instanceof Error ? err.message : String(err)}`,
    });
    return undefined;
  }
}

function formatZodIssues(issues: ReadonlyArray<{ path: Array<string | number>; message: string }>): string {
  return issues
    .map((issue) => {
      const loc = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
      return `${loc}${issue.message}`;
    })
    .join("; ");
}

function validateStepThroughBlocks(
  rootDir: string,
  lessonPath: string,
  markdown: string,
  errors: ValidationError[],
): void {
  const fenceRegex = /```step-through\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = fenceRegex.exec(markdown)) !== null) {
    index += 1;
    const rawBlock = match[1]?.trim() ?? "";
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBlock) as unknown;
    } catch (err) {
      errors.push({
        file: toRel(rootDir, lessonPath),
        message: `step-through block #${index} is invalid JSON: ${
          err instanceof Error ? err.message : String(err)
        }`,
      });
      continue;
    }

    const res = StepThroughBlockSchema.safeParse(parsedJson);
    if (!res.success) {
      errors.push({
        file: toRel(rootDir, lessonPath),
        message: `step-through block #${index} schema error: ${formatZodIssues(res.error.issues)}`,
      });
    }
  }
}

function validateAssessmentFile(
  rootDir: string,
  moduleDir: string,
  moduleId: string,
  expectedType: "pretest" | "posttest",
  errors: ValidationError[],
): void {
  const filePath = path.join(moduleDir, `${expectedType}.json`);
  const raw = readJsonFile(rootDir, filePath, errors);
  if (raw === undefined) return;

  const parsed = AssessmentFileSchema.safeParse(raw);
  if (!parsed.success) {
    errors.push({
      file: toRel(rootDir, filePath),
      message: `Assessment schema invalid: ${formatZodIssues(parsed.error.issues)}`,
    });
    return;
  }

  if (parsed.data.module_id !== moduleId) {
    errors.push({
      file: toRel(rootDir, filePath),
      message: `module_id "${parsed.data.module_id}" does not match module "${moduleId}"`,
    });
  }

  if (parsed.data.test_type !== expectedType) {
    errors.push({
      file: toRel(rootDir, filePath),
      message: `test_type "${parsed.data.test_type}" must be "${expectedType}"`,
    });
  }
}

function detectPrerequisiteCycles(
  modulesById: Map<string, ModuleConfig>,
  errors: ValidationError[],
): void {
  // 0 = unvisited, 1 = visiting, 2 = visited
  const state = new Map<string, number>();
  const stack: string[] = [];

  const dfs = (moduleId: string): void => {
    state.set(moduleId, 1);
    stack.push(moduleId);

    const mod = modulesById.get(moduleId);
    if (mod) {
      for (const prereqId of mod.prerequisites) {
        if (!modulesById.has(prereqId)) {
          continue;
        }
        const prereqState = state.get(prereqId) ?? 0;
        if (prereqState === 1) {
          const cycleStart = stack.indexOf(prereqId);
          const cyclePath = [...stack.slice(cycleStart), prereqId].join(" -> ");
          errors.push({
            file: `modules/${moduleId}/module.yaml`,
            message: `Circular prerequisite dependency detected: ${cyclePath}`,
          });
        } else if (prereqState === 0) {
          dfs(prereqId);
        }
      }
    }

    stack.pop();
    state.set(moduleId, 2);
  };

  for (const moduleId of modulesById.keys()) {
    if ((state.get(moduleId) ?? 0) === 0) {
      dfs(moduleId);
    }
  }
}

export function validateCurriculum(curriculumDir: string): ValidationResult {
  const rootDir = path.resolve(curriculumDir);
  const errors: ValidationError[] = [];

  const pathsDir = path.join(rootDir, "paths");
  const modulesDir = path.join(rootDir, "modules");

  if (!isDirectory(pathsDir)) {
    errors.push({ file: "paths", message: "Missing curriculum/paths directory" });
  }
  if (!isDirectory(modulesDir)) {
    errors.push({ file: "modules", message: "Missing curriculum/modules directory" });
  }

  if (errors.length > 0) {
    return { ok: false, modulesChecked: 0, pathsChecked: 0, errors };
  }

  const moduleEntries = fs
    .readdirSync(modulesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  if (moduleEntries.length === 0) {
    errors.push({ file: "modules", message: "No module directories found in curriculum/modules" });
  }

  const modulesById = new Map<string, ModuleConfig>();

  for (const entry of moduleEntries) {
    const dirName = entry.name;
    const moduleDir = path.join(modulesDir, dirName);
    const moduleYamlPath = path.join(moduleDir, "module.yaml");

    const rawYaml = readYamlFile(rootDir, moduleYamlPath, errors);
    if (rawYaml === undefined) continue;

    const parsedModule = ModuleSchema.safeParse(rawYaml);
    if (!parsedModule.success) {
      errors.push({
        file: toRel(rootDir, moduleYamlPath),
        message: `module.yaml schema invalid: ${formatZodIssues(parsedModule.error.issues)}`,
      });
      continue;
    }

    const mod = parsedModule.data;
    if (mod.id !== dirName) {
      errors.push({
        file: toRel(rootDir, moduleYamlPath),
        message: `module.yaml id "${mod.id}" must match directory name "${dirName}"`,
      });
    }

    modulesById.set(mod.id, mod);

    validateAssessmentFile(rootDir, moduleDir, mod.id, "pretest", errors);
    validateAssessmentFile(rootDir, moduleDir, mod.id, "posttest", errors);

    const seenUnitIds = new Set<string>();
    for (const unit of mod.units) {
      if (seenUnitIds.has(unit.id)) {
        errors.push({
          file: toRel(rootDir, moduleYamlPath),
          message: `Duplicate unit id "${unit.id}" in module "${mod.id}"`,
        });
      }
      seenUnitIds.add(unit.id);

      if (unit.type === "feynman") {
        const lessonPath = resolveInsideDir(moduleDir, unit.file);
        if (!lessonPath) {
          errors.push({
            file: toRel(rootDir, moduleYamlPath),
            message: `Lesson file "${unit.file}" escapes module directory`,
          });
          continue;
        }
        if (!isNonEmptyFile(lessonPath)) {
          errors.push({
            file: toRel(rootDir, lessonPath),
            message: `Missing or empty lesson markdown file for unit "${unit.id}"`,
          });
          continue;
        }
        const markdown = fs.readFileSync(lessonPath, "utf8");
        validateStepThroughBlocks(rootDir, lessonPath, markdown, errors);

        if (unit.file_id) {
          const lessonIdPath = resolveInsideDir(moduleDir, unit.file_id);
          if (!lessonIdPath) {
            errors.push({
              file: toRel(rootDir, moduleYamlPath),
              message: `Indonesian lesson file "${unit.file_id}" escapes module directory`,
            });
          } else if (!isNonEmptyFile(lessonIdPath)) {
            errors.push({
              file: toRel(rootDir, lessonIdPath),
              message: `Missing or empty Indonesian lesson markdown file for unit "${unit.id}"`,
            });
          } else {
            const idMarkdown = fs.readFileSync(lessonIdPath, "utf8");
            validateStepThroughBlocks(rootDir, lessonIdPath, idMarkdown, errors);
          }
        } else if (/\.md$/i.test(unit.file) && !/\.id\.md$/i.test(unit.file)) {
          const derivedRel = unit.file.replace(/\.md$/i, ".id.md");
          const derivedPath = resolveInsideDir(moduleDir, derivedRel);
          if (derivedPath && fs.existsSync(derivedPath)) {
            if (!isNonEmptyFile(derivedPath)) {
              errors.push({
                file: toRel(rootDir, derivedPath),
                message: `Empty Indonesian lesson markdown file for unit "${unit.id}"`,
              });
            } else {
              const idMarkdown = fs.readFileSync(derivedPath, "utf8");
              validateStepThroughBlocks(rootDir, derivedPath, idMarkdown, errors);
            }
          }
        }
      } else if (unit.type === "lab") {
        const labDir = resolveInsideDir(moduleDir, path.join("labs", unit.id));
        if (!labDir) {
          errors.push({
            file: toRel(rootDir, moduleYamlPath),
            message: `Lab id "${unit.id}" resolves outside module directory`,
          });
          continue;
        }
        const starterDir = path.join(labDir, "starter");
        const gradeScript = path.join(labDir, "tests", "grade.sh");

        if (!isDirectory(starterDir)) {
          errors.push({
            file: toRel(rootDir, starterDir),
            message: `Missing starter/ directory for lab "${unit.id}"`,
          });
        }
        if (!isNonEmptyFile(gradeScript)) {
          errors.push({
            file: toRel(rootDir, gradeScript),
            message: `Missing or empty tests/grade.sh for lab "${unit.id}"`,
          });
        }
        if (unit.lab_runtime === "network") {
          const composeFile = path.join(starterDir, "docker-compose.yml");
          if (!isNonEmptyFile(composeFile)) {
            errors.push({
              file: toRel(rootDir, composeFile),
              message: `Network lab "${unit.id}" must include starter/docker-compose.yml`,
            });
          }
        }
      } else if (unit.type === "capstone") {
        const capstoneDir = path.join(moduleDir, "capstone");
        const starterDir = path.join(capstoneDir, "starter");
        const gradeScript = path.join(capstoneDir, "tests", "grade.sh");
        const rubricPath = path.join(capstoneDir, "rubric.json");

        if (!isDirectory(starterDir)) {
          errors.push({
            file: toRel(rootDir, starterDir),
            message: `Missing capstone/starter/ directory for unit "${unit.id}"`,
          });
        }
        if (!isNonEmptyFile(gradeScript)) {
          errors.push({
            file: toRel(rootDir, gradeScript),
            message: `Missing or empty capstone/tests/grade.sh for unit "${unit.id}"`,
          });
        }
        const readmeIdPath = path.join(capstoneDir, "README.id.md");
        if (fs.existsSync(readmeIdPath)) {
          if (!isNonEmptyFile(readmeIdPath)) {
            errors.push({
              file: toRel(rootDir, readmeIdPath),
              message: `Empty Indonesian capstone README.id.md for unit "${unit.id}"`,
            });
          } else {
            const readmeIdMarkdown = fs.readFileSync(readmeIdPath, "utf8");
            validateStepThroughBlocks(rootDir, readmeIdPath, readmeIdMarkdown, errors);
          }
        }

        const rawRubric = readJsonFile(rootDir, rubricPath, errors);
        if (rawRubric !== undefined) {
          const parsedRubric = CapstoneRubricSchema.safeParse(rawRubric);
          if (!parsedRubric.success) {
            errors.push({
              file: toRel(rootDir, rubricPath),
              message: `capstone/rubric.json schema invalid: ${formatZodIssues(
                parsedRubric.error.issues,
              )}`,
            });
          } else if (parsedRubric.data.module_id !== mod.id) {
            errors.push({
              file: toRel(rootDir, rubricPath),
              message: `rubric.json module_id "${parsedRubric.data.module_id}" does not match module "${mod.id}"`,
            });
          }
        }
      }
    }
  }

  const pathFiles = fs
    .readdirSync(pathsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.ya?ml$/i.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (pathFiles.length === 0) {
    errors.push({ file: "paths", message: "No learning path YAML files found in curriculum/paths" });
  }

  const pathsById = new Map<string, LearningPath>();
  const referencedModules = new Set<string>();

  for (const entry of pathFiles) {
    const pathFile = path.join(pathsDir, entry.name);
    const stem = path.basename(entry.name, path.extname(entry.name));
    const rawPath = readYamlFile(rootDir, pathFile, errors);
    if (rawPath === undefined) continue;

    const parsedPath = LearningPathSchema.safeParse(rawPath);
    if (!parsedPath.success) {
      errors.push({
        file: toRel(rootDir, pathFile),
        message: `Learning path YAML invalid: ${formatZodIssues(parsedPath.error.issues)}`,
      });
      continue;
    }

    const learningPath = parsedPath.data;
    if (learningPath.id !== stem) {
      errors.push({
        file: toRel(rootDir, pathFile),
        message: `Path id "${learningPath.id}" must match filename stem "${stem}"`,
      });
    }
    if (pathsById.has(learningPath.id)) {
      errors.push({
        file: toRel(rootDir, pathFile),
        message: `Duplicate learning path id "${learningPath.id}"`,
      });
    }
    pathsById.set(learningPath.id, learningPath);

    for (const milestone of learningPath.milestones) {
      for (const modId of milestone.modules) {
        referencedModules.add(modId);
        if (!modulesById.has(modId)) {
          errors.push({
            file: toRel(rootDir, pathFile),
            message: `Milestone "${milestone.id}" references unknown module "${modId}"`,
          });
        }
      }
    }
  }

  for (const [moduleId, mod] of modulesById.entries()) {
    if (!referencedModules.has(moduleId)) {
      errors.push({
        file: `modules/${moduleId}/module.yaml`,
        message: `Module "${moduleId}" is not registered in any learning path under curriculum/paths/`,
      });
    }
    for (const prereqId of mod.prerequisites) {
      if (!modulesById.has(prereqId)) {
        errors.push({
          file: `modules/${moduleId}/module.yaml`,
          message: `Prerequisite "${prereqId}" does not exist in curriculum/modules/`,
        });
      }
    }
  }

  detectPrerequisiteCycles(modulesById, errors);

  return {
    ok: errors.length === 0,
    modulesChecked: moduleEntries.length,
    pathsChecked: pathFiles.length,
    errors,
  };
}
