import fs from "node:fs";
import path from "node:path";
import {
  LabStarterArchiveSchema,
  type Domain,
  type LabStarterArchive,
  type StarterArchiveFile,
} from "@learnforge/shared";
import type { CurriculumSnapshot } from "../curriculum/loader.js";

function isInsideRealDir(realBaseDir: string, candidatePath: string): boolean {
  const realCandidate = fs.realpathSync(candidatePath);
  const rel = path.relative(realBaseDir, realCandidate);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function collectStarterFiles(
  realStarterDir: string,
  currentDir: string,
  results: StarterArchiveFile[],
): void {
  const entries = fs
    .readdirSync(currentDir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      continue;
    }

    const fullPath = path.join(currentDir, entry.name);
    if (!isInsideRealDir(realStarterDir, fullPath)) {
      continue;
    }

    if (entry.isDirectory()) {
      collectStarterFiles(realStarterDir, fullPath, results);
    } else if (entry.isFile()) {
      const relPosix = path
        .relative(realStarterDir, fullPath)
        .replace(/\\/g, "/");
      const contentBase64 = fs.readFileSync(fullPath).toString("base64");
      results.push({
        path: relPosix,
        contentBase64,
      });
    }
  }
}

function selectMainFile(
  files: ReadonlyArray<StarterArchiveFile>,
  labType: Domain,
): string | null {
  if (files.length === 0) {
    return null;
  }

  const paths = files.map((f) => f.path);

  if (labType === "ml") {
    const notebook = paths.find((p) => p.toLowerCase().endsWith(".ipynb"));
    if (notebook) return notebook;
    const pyFile = paths.find((p) => p.toLowerCase().endsWith(".py"));
    if (pyFile) return pyFile;
  }

  if (labType === "network") {
    const nonMeta = paths.find((p) => {
      const base = path.posix.basename(p).toLowerCase();
      return (
        base !== "readme.md" &&
        base !== "docker-compose.yml" &&
        base !== "docker-compose.yaml" &&
        !base.endsWith(".lock")
      );
    });
    if (nonMeta) return nonMeta;
    const compose = paths.find((p) => {
      const base = path.posix.basename(p).toLowerCase();
      return base === "docker-compose.yml" || base === "docker-compose.yaml";
    });
    if (compose) return compose;
  }

  const preferredStems = new Set(["index", "main", "server", "app", "parser"]);
  const preferred = paths.find((p) => {
    const base = path.posix.basename(p).toLowerCase();
    const stem = base.replace(/\.[^.]+$/, "");
    return preferredStems.has(stem);
  });
  if (preferred) return preferred;

  const firstCodeFile = paths.find((p) => {
    const base = path.posix.basename(p).toLowerCase();
    return base !== "readme.md" && base !== "package.json";
  });
  if (firstCodeFile) return firstCodeFile;

  return paths[0] ?? null;
}

export function buildLabStarterArchive(
  snapshot: CurriculumSnapshot,
  moduleId: string,
  labId: string,
): LabStarterArchive | null {
  const loadedModule = snapshot.modulesById.get(moduleId);
  if (!loadedModule) {
    return null;
  }

  const matchedUnit = loadedModule.config.units.find(
    (unit) =>
      unit.id === labId && (unit.type === "lab" || unit.type === "capstone"),
  );
  if (!matchedUnit || matchedUnit.type === "feynman") {
    return null;
  }

  const overlayFiles = loadedModule.overlayStarterFiles?.[matchedUnit.id];
  if (overlayFiles && overlayFiles.length > 0) {
    const sorted = [...overlayFiles].sort((a, b) =>
      a.path.localeCompare(b.path),
    );
    return LabStarterArchiveSchema.parse({
      moduleId,
      labId,
      labType: matchedUnit.lab_runtime,
      mainFile: selectMainFile(sorted, matchedUnit.lab_runtime),
      files: sorted,
    });
  }

  if (!loadedModule.moduleDir) {
    return null;
  }

  const starterDir =
    matchedUnit.type === "lab"
      ? path.join(loadedModule.moduleDir, "labs", matchedUnit.id, "starter")
      : path.join(loadedModule.moduleDir, "capstone", "starter");

  if (!fs.existsSync(starterDir) || !fs.statSync(starterDir).isDirectory()) {
    return null;
  }

  const realModuleDir = fs.realpathSync(loadedModule.moduleDir);
  if (!isInsideRealDir(realModuleDir, starterDir)) {
    return null;
  }

  const realStarterDir = fs.realpathSync(starterDir);
  const files: StarterArchiveFile[] = [];
  collectStarterFiles(realStarterDir, realStarterDir, files);
  files.sort((a, b) => a.path.localeCompare(b.path));

  if (files.length === 0) {
    return null;
  }

  return LabStarterArchiveSchema.parse({
    moduleId,
    labId,
    labType: matchedUnit.lab_runtime,
    mainFile: selectMainFile(files, matchedUnit.lab_runtime),
    files,
  });
}
