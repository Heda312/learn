#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateCurriculum } from "./validate.js";

function resolveCurriculumDir(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dir" && argv[i + 1]) {
      return path.resolve(argv[i + 1] as string);
    }
    if (arg?.startsWith("--dir=")) {
      return path.resolve(arg.slice("--dir=".length));
    }
  }

  if (process.env.CURRICULUM_DIR) {
    return path.resolve(process.env.CURRICULUM_DIR);
  }

  const cwdCurriculum = path.resolve(process.cwd(), "curriculum");
  if (fs.existsSync(cwdCurriculum)) {
    return cwdCurriculum;
  }

  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(scriptDir, "../../../curriculum");
}

const curriculumDir = resolveCurriculumDir(process.argv.slice(2));
const result = validateCurriculum(curriculumDir);

if (result.ok) {
  console.log(
    `[validate:curriculum] PASS — ${result.pathsChecked} path(s), ${result.modulesChecked} module(s) validated in ${curriculumDir}`,
  );
  process.exit(0);
}

console.error(
  `[validate:curriculum] FAIL — ${result.errors.length} error(s) across ${result.pathsChecked} path(s) and ${result.modulesChecked} module(s):`,
);
for (const err of result.errors) {
  console.error(`  - [${err.file}] ${err.message}`);
}
process.exit(1);
