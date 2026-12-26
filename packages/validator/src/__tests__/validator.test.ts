import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { validateCurriculum } from "../validate.js";

const tempDirs: string[] = [];

function createTempCurriculum(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-val-"));
  tempDirs.push(dir);

  const repoCurriculum = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../../curriculum",
  );
  fs.cpSync(repoCurriculum, dir, { recursive: true });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("validateCurriculum", () => {
  it("validates the repository seed curriculum with zero errors", () => {
    const repoCurriculum = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../../../curriculum",
    );
    const result = validateCurriculum(repoCurriculum);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.pathsChecked).toBeGreaterThanOrEqual(1);
    expect(result.modulesChecked).toBeGreaterThanOrEqual(1);
  });

  it("fails when a lab tests/grade.sh is missing", () => {
    const dir = createTempCurriculum();
    fs.rmSync(
      path.join(dir, "modules/sample-http/labs/lab-0-raw-http-parser/tests/grade.sh"),
    );

    const result = validateCurriculum(dir);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.message.includes("tests/grade.sh"))).toBe(true);
  });

  it("fails when capstone tests/grade.sh or rubric.json is missing/invalid", () => {
    const dir = createTempCurriculum();
    fs.rmSync(path.join(dir, "modules/sample-http/capstone/tests/grade.sh"));
    fs.writeFileSync(
      path.join(dir, "modules/sample-http/capstone/rubric.json"),
      JSON.stringify({ module_id: "wrong-id", pass_criteria: [], grill_me_questions: [] }),
    );

    const result = validateCurriculum(dir);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.message.includes("capstone/tests/grade.sh"))).toBe(
      true,
    );
    expect(result.errors.some((e) => e.message.includes("rubric.json"))).toBe(true);
  });

  it("fails when pretest.json fails AssessmentFileSchema", () => {
    const dir = createTempCurriculum();
    fs.writeFileSync(
      path.join(dir, "modules/sample-http/pretest.json"),
      JSON.stringify({ module_id: "sample-http", test_type: "pretest", questions: [] }),
    );

    const result = validateCurriculum(dir);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.file.endsWith("pretest.json"))).toBe(true);
  });

  it("fails when a learning path references an unknown module", () => {
    const dir = createTempCurriculum();
    fs.writeFileSync(
      path.join(dir, "paths/sample.yaml"),
      [
        "id: sample",
        'title: "Sample"',
        'description: "Broken reference"',
        "milestones:",
        "  - id: m1",
        '    title: "M1"',
        "    modules:",
        "      - sample-http",
        "      - does-not-exist",
      ].join("\n"),
    );

    const result = validateCurriculum(dir);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.message.includes("does-not-exist"))).toBe(true);
  });

  it("fails when a module is orphaned (not registered in any path)", () => {
    const dir = createTempCurriculum();
    fs.cpSync(
      path.join(dir, "modules/sample-http"),
      path.join(dir, "modules/orphan-mod"),
      { recursive: true },
    );
    const modYaml = fs
      .readFileSync(path.join(dir, "modules/orphan-mod/module.yaml"), "utf8")
      .replace("id: sample-http", "id: orphan-mod");
    fs.writeFileSync(path.join(dir, "modules/orphan-mod/module.yaml"), modYaml);

    for (const file of ["pretest.json", "posttest.json", "capstone/rubric.json"]) {
      const p = path.join(dir, "modules/orphan-mod", file);
      fs.writeFileSync(
        p,
        fs.readFileSync(p, "utf8").replaceAll("sample-http", "orphan-mod"),
      );
    }

    const result = validateCurriculum(dir);
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((e) => e.message.includes('Module "orphan-mod" is not registered')),
    ).toBe(true);
  });

  it("detects circular prerequisite chains", () => {
    const dir = createTempCurriculum();
    fs.cpSync(
      path.join(dir, "modules/sample-http"),
      path.join(dir, "modules/mod-b"),
      { recursive: true },
    );

    const modAYaml = fs
      .readFileSync(path.join(dir, "modules/sample-http/module.yaml"), "utf8")
      .replace("prerequisites: []", "prerequisites:\n  - mod-b");
    fs.writeFileSync(path.join(dir, "modules/sample-http/module.yaml"), modAYaml);

    const modBYaml = fs
      .readFileSync(path.join(dir, "modules/mod-b/module.yaml"), "utf8")
      .replace("id: sample-http", "id: mod-b")
      .replace("prerequisites: []", "prerequisites:\n  - sample-http");
    fs.writeFileSync(path.join(dir, "modules/mod-b/module.yaml"), modBYaml);

    for (const file of ["pretest.json", "posttest.json", "capstone/rubric.json"]) {
      const p = path.join(dir, "modules/mod-b", file);
      fs.writeFileSync(p, fs.readFileSync(p, "utf8").replaceAll("sample-http", "mod-b"));
    }

    const pathYaml = fs
      .readFileSync(path.join(dir, "paths/sample.yaml"), "utf8")
      .replace("      - sample-http", "      - sample-http\n      - mod-b");
    fs.writeFileSync(path.join(dir, "paths/sample.yaml"), pathYaml);

    const result = validateCurriculum(dir);
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((e) => e.message.includes("Circular prerequisite dependency")),
    ).toBe(true);
  });

  it("validates Indonesian file_id markdown and catches broken step-through JSON in .id.md files", () => {
    const dir = createTempCurriculum();
    const idLessonPath = path.join(
      dir,
      "modules/sample-http/lessons/01-http-framing.id.md",
    );
    fs.writeFileSync(
      idLessonPath,
      [
        "# Framing HTTP",
        "```step-through",
        "{ broken json",
        "```",
      ].join("\n"),
      "utf8",
    );

    const badStepThrough = validateCurriculum(dir);
    expect(badStepThrough.ok).toBe(false);
    expect(
      badStepThrough.errors.some(
        (e) => e.file.endsWith("01-http-framing.id.md") && e.message.includes("invalid JSON"),
      ),
    ).toBe(true);

    // Fix .id.md and verify missing explicit file_id is also caught
    fs.rmSync(idLessonPath);
    const modYamlPath = path.join(dir, "modules/sample-http/module.yaml");
    const rawYaml = fs.readFileSync(modYamlPath, "utf8");
    const updatedYaml = /^\s*file_id:/m.test(rawYaml)
      ? rawYaml.replace(
          /^(\s*file_id:\s*).*$/m,
          "$1lessons/missing.id.md",
        )
      : rawYaml.replace(
          "file: lessons/01-http-framing.md",
          "file: lessons/01-http-framing.md\n    file_id: lessons/missing.id.md",
        );
    fs.writeFileSync(modYamlPath, updatedYaml, "utf8");

    const missingFileId = validateCurriculum(dir);
    expect(missingFileId.ok).toBe(false);
    expect(
      missingFileId.errors.some((e) => e.message.includes("Indonesian lesson markdown")),
    ).toBe(true);
  });
});
