import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { stringify as stringifyYaml } from "yaml";
import {
  CurriculumEditorOverviewResponseSchema,
  DeleteModuleOverlayResponseSchema,
  DeleteModuleUnitResponseSchema,
  EditableModuleDetailResponseSchema,
  LabStarterArchiveSchema,
  ModuleBundlePayloadSchema,
  ModuleDetailResponseSchema,
  ParseModuleUploadResponseSchema,
  PathListResponseSchema,
  PathProgressResponseSchema,
  PublicAssessmentResponseSchema,
  RestoreHiddenModuleResponseSchema,
  SaveModuleOverlayResponseSchema,
  UiWsMessageSchema,
  type UiWsMessage,
} from "@learnforge/shared";
import { buildApp } from "../app.js";
import { resolveDefaultCurriculumDir } from "../curriculum/loader.js";
import {
  createZipBuffer,
  parseZipBuffer,
  stripSingleRootFolder,
} from "../curriculum/zip.js";

const TEST_TOKEN = "curriculum-editor-test-token";
const bearerHeaders = { authorization: `Bearer ${TEST_TOKEN}` };
const cleanups: Array<{ app: FastifyInstance; tmpDir: string }> = [];

function sha256File(filePath: string): string {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(filePath))
    .digest("hex");
}

async function createIsolatedServer(): Promise<{
  app: FastifyInstance;
  curriculumDir: string;
}> {
  const tmpDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "learnforge-curriculum-editor-"),
  );
  const curriculumCopy = path.join(tmpDir, "curriculum");
  fs.cpSync(resolveDefaultCurriculumDir(), curriculumCopy, { recursive: true });

  const dbPath = path.join(tmpDir, "learnforge.db");
  const app = await buildApp({
    authToken: TEST_TOKEN,
    dbPath,
    curriculumDir: curriculumCopy,
    runGitPullOnSync: false,
  });

  cleanups.push({ app, tmpDir });
  return { app, curriculumDir: curriculumCopy };
}

afterEach(async () => {
  while (cleanups.length > 0) {
    const entry = cleanups.pop();
    if (!entry) continue;
    await entry.app.close();
    if (fs.existsSync(entry.tmpDir)) {
      fs.rmSync(entry.tmpDir, { recursive: true, force: true });
    }
  }
});

describe("Pure-Node ZIP reader/writer & security checks", () => {
  it("round-trips ZIP archives and rejects path traversal or corrupted CRC32", () => {
    const zipBuf = createZipBuffer([
      { path: "my-mod/module.yaml", content: Buffer.from("id: my-mod\n", "utf8") },
      {
        path: "my-mod/lessons/01.md",
        content: Buffer.from("# Lesson 1\n".repeat(40), "utf8"),
      },
    ]);

    const parsed = stripSingleRootFolder(parseZipBuffer(zipBuf));
    expect(parsed.map((e) => e.path)).toEqual(["lessons/01.md", "module.yaml"]);
    expect(parsed[1]?.content.toString("utf8")).toBe("id: my-mod\n");

    expect(() =>
      createZipBuffer([{ path: "../escape.txt", content: Buffer.from("bad") }]),
    ).toThrow(/Path traversal/);

    // Corrupt a byte inside the stored payload ("id: my-mod\n" starts at byte 30 + 18 = 48) -> CRC32 mismatch
    const corrupted = Buffer.from(zipBuf);
    corrupted[50] = (corrupted[50] ?? 0) ^ 0xff;
    expect(() => parseZipBuffer(corrupted)).toThrow(/CRC32/);
  });
});

describe("Curriculum Editor Overlay APIs (.zip/.json upload, confirmation editor, SQLite overlay, export, live WS progress)", () => {
  it("enforces authentication on curriculum editor routes", async () => {
    const { app } = await createIsolatedServer();
    for (const route of [
      { method: "GET" as const, url: "/api/curriculum-editor/overview" },
      {
        method: "GET" as const,
        url: "/api/curriculum-editor/modules/sample-http",
      },
      {
        method: "POST" as const,
        url: "/api/curriculum-editor/modules/parse-upload",
      },
      { method: "POST" as const, url: "/api/curriculum-editor/modules" },
      {
        method: "DELETE" as const,
        url: "/api/curriculum-editor/modules/sample-http",
      },
      {
        method: "POST" as const,
        url: "/api/curriculum-editor/modules/sample-http/restore",
      },
      {
        method: "DELETE" as const,
        url: "/api/curriculum-editor/modules/sample-http/units/lab-0",
      },
      {
        method: "GET" as const,
        url: "/api/curriculum-editor/modules/sample-http/export?format=zip",
      },
    ]) {
      const res = await app.inject(route);
      expect(res.statusCode).toBe(401);
    }
  });

  it("parses uploaded .zip into preview without mutating DB, confirms into SQLite overlay with custom milestone & starter files, exports .zip/.json, and keeps Git CURRICULUM_DIR read-only", async () => {
    const { app, curriculumDir } = await createIsolatedServer();
    const gitModuleYamlPath = path.join(
      curriculumDir,
      "modules",
      "sample-http",
      "module.yaml",
    );
    const gitHashBefore = sha256File(gitModuleYamlPath);

    const uploadedZip = createZipBuffer([
      {
        path: "net-tls-handshake/module.yaml",
        content: Buffer.from(
          stringifyYaml({
            id: "net-tls-handshake",
            title: "TLS 1.3 Handshake & Certificate Verification",
            domain: "network",
            difficulty: "intermediate",
            estimated_hours: 5,
            prerequisites: ["web-http-rest-internals"],
            pass_thresholds: {
              pretest_skip_score: 80,
              posttest_pass_score: 80,
            },
            units: [
              {
                id: "lesson-1-tls-flow",
                type: "feynman",
                title: "Key Exchange & Certificate Chains",
                file: "lessons/01-tls-flow.md",
                file_id: "lessons/01-tls-flow.id.md",
                feynman_prompt:
                  "Explain why TLS 1.3 completes key negotiation in 1-RTT.",
                feynman_prompt_id:
                  "Jelaskan mengapa TLS 1.3 menyelesaikan key negotiation dalam 1-RTT.",
              },
              {
                id: "lab-0-cert-check",
                type: "lab",
                level: "under_the_hood",
                lab_runtime: "network",
                title: "Lab 0: Inspecting X.509 Chains",
              },
            ],
          }),
          "utf8",
        ),
      },
      {
        path: "net-tls-handshake/lessons/01-tls-flow.md",
        content: Buffer.from("# Key Exchange & Certificate Chains\n\nDeep dive on handshake.\n", "utf8"),
      },
      {
        path: "net-tls-handshake/lessons/01-tls-flow.id.md",
        content: Buffer.from("# Key Exchange & Certificate Chains\n\nPenjelasan mendalam alur TLS 1.3 handshake.\n", "utf8"),
      },
      {
        path: "net-tls-handshake/labs/lab-0-cert-check/starter/README.md",
        content: Buffer.from("# Starter Lab 0\n", "utf8"),
      },
      {
        path: "net-tls-handshake/labs/lab-0-cert-check/starter/check.sh",
        content: Buffer.from("#!/bin/sh\necho ok\n", "utf8"),
      },
      {
        path: "net-tls-handshake/pretest.json",
        content: Buffer.from(
          JSON.stringify({
            module_id: "net-tls-handshake",
            test_type: "pretest",
            questions: [
              {
                id: "tls-pre-1",
                kind: "config_fix",
                prompt: "Set nginx to require TLS 1.3 only.",
                template_with_blank: "ssl_protocols ____;",
                accepted_patterns: ["^TLSv1\\.3$"],
                explanation: "TLSv1.3 disables legacy ciphers.",
              },
            ],
          }),
          "utf8",
        ),
      },
    ]);

    // 1. Parse-upload returns validated draft WITHOUT saving yet
    const parseRes = await app.inject({
      method: "POST",
      url: "/api/curriculum-editor/modules/parse-upload",
      headers: bearerHeaders,
      payload: {
        format: "zip",
        filename: "net-tls-handshake.zip",
        contentBase64: uploadedZip.toString("base64"),
      },
    });
    expect(parseRes.statusCode).toBe(200);
    const parsedUpload = ParseModuleUploadResponseSchema.parse(parseRes.json());
    expect(parsedUpload.bundle.config.id).toBe("net-tls-handshake");
    expect(parsedUpload.bundle.pretest).toHaveLength(1);
    expect(parsedUpload.starterFileCounts["lab-0-cert-check"]).toBe(2);
    expect(parsedUpload.warnings.some((w) => w.includes("posttest.json"))).toBe(
      true,
    );

    // Module must NOT exist in live CurriculumLoader before confirmation
    const notSavedYet = await app.inject({
      method: "GET",
      url: "/api/modules/net-tls-handshake",
      headers: bearerHeaders,
    });
    expect(notSavedYet.statusCode).toBe(404);

    // 2. Confirm & save into SQLite overlay with a brand-new custom milestone inside networking-infra
    const confirmBundle = {
      ...parsedUpload.bundle,
      config: {
        ...parsedUpload.bundle.config,
        title: "TLS 1.3 Handshake & Zero-Trust Verification",
      },
      placements: [
        {
          pathId: "networking-infra",
          milestoneId: "m3-tls-security",
          milestoneTitle: "Milestone 3: TLS & Transport Security",
        },
      ],
    };

    const saveRes = await app.inject({
      method: "POST",
      url: "/api/curriculum-editor/modules",
      headers: bearerHeaders,
      payload: { bundle: confirmBundle },
    });
    expect(saveRes.statusCode).toBe(200);
    const saved = SaveModuleOverlayResponseSchema.parse(saveRes.json());
    expect(saved.moduleId).toBe("net-tls-handshake");
    expect(saved.source).toBe("custom");
    expect(saved.savedPretestCount).toBe(1);
    expect(saved.savedPosttestCount).toBe(1); // auto-seeded starter question

    // 3. Module immediately appears in Dashboard progress under custom milestone with children
    const pathProg = PathProgressResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/paths/networking-infra/progress",
          headers: bearerHeaders,
        })
      ).json(),
    );
    const customMs = pathProg.milestones.find(
      (m) => m.milestoneId === "m3-tls-security",
    );
    expect(customMs?.title).toBe("Milestone 3: TLS & Transport Security");
    expect(customMs?.modules[0]?.moduleId).toBe("net-tls-handshake");
    expect(customMs?.modules[0]?.source).toBe("custom");
    expect(customMs?.modules[0]?.children.map((c) => c.type)).toEqual([
      "pretest",
      "feynman",
      "lab",
      "posttest",
    ]);

    // 4. Lab starter archive serves files directly from SQLite overlay!
    const starterRes = await app.inject({
      method: "GET",
      url: "/api/labs/net-tls-handshake/lab-0-cert-check/starter",
      headers: bearerHeaders,
    });
    expect(starterRes.statusCode).toBe(200);
    const archive = LabStarterArchiveSchema.parse(starterRes.json());
    expect([...archive.files.map((f) => f.path)].sort()).toEqual([
      "README.md",
      "check.sh",
    ]);

    // 5. Export .zip and .json both succeed and round-trip cleanly via parse-upload
    const exportZipRes = await app.inject({
      method: "GET",
      url: "/api/curriculum-editor/modules/net-tls-handshake/export?format=zip",
      headers: bearerHeaders,
    });
    expect(exportZipRes.statusCode).toBe(200);
    expect(exportZipRes.headers["content-type"]).toContain("application/zip");
    const reParsedZip = ParseModuleUploadResponseSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/api/curriculum-editor/modules/parse-upload",
          headers: bearerHeaders,
          payload: {
            format: "zip",
            filename: "exported.zip",
            contentBase64: exportZipRes.rawPayload.toString("base64"),
          },
        })
      ).json(),
    );
    expect(reParsedZip.bundle.config.title).toBe(
      "TLS 1.3 Handshake & Zero-Trust Verification",
    );

    const exportJsonRes = await app.inject({
      method: "GET",
      url: "/api/curriculum-editor/modules/net-tls-handshake/export?format=json",
      headers: bearerHeaders,
    });
    expect(exportJsonRes.statusCode).toBe(200);
    expect(
      ModuleBundlePayloadSchema.parse(exportJsonRes.json()).config.id,
    ).toBe("net-tls-handshake");

    // 6. Survives curriculum sync, serves ID by default & EN on ?lang=en, keeps names English, and leaves Git CURRICULUM_DIR untouched
    const syncRes = await app.inject({
      method: "POST",
      url: "/api/curriculum/sync",
      headers: bearerHeaders,
    });
    expect(syncRes.statusCode).toBe(200);
    const syncedIdMod = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/net-tls-handshake",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(syncedIdMod.module.title).toBe(
      "TLS 1.3 Handshake & Zero-Trust Verification",
    );
    expect(syncedIdMod.lessons[0]?.title).toBe(
      "Key Exchange & Certificate Chains",
    );
    expect(syncedIdMod.lessons[0]?.markdown).toContain(
      "Penjelasan mendalam alur TLS 1.3 handshake.",
    );
    expect(syncedIdMod.lessons[0]?.feynmanPrompt).toContain("Jelaskan mengapa");

    const syncedEnMod = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/net-tls-handshake?lang=en",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(syncedEnMod.lessons[0]?.markdown).toContain(
      "Deep dive on handshake.",
    );
    expect(syncedEnMod.lessons[0]?.feynmanPrompt).toContain(
      "Explain why TLS 1.3",
    );
    expect(sha256File(gitModuleYamlPath)).toBe(gitHashBefore);

    // 7. Delete custom module cleanly removes it from snapshot and path
    const deleteRes = await app.inject({
      method: "DELETE",
      url: "/api/curriculum-editor/modules/net-tls-handshake",
      headers: bearerHeaders,
    });
    expect(deleteRes.statusCode).toBe(200);
    expect(DeleteModuleOverlayResponseSchema.parse(deleteRes.json())).toEqual({
      ok: true,
      moduleId: "net-tls-handshake",
      action: "deleted_custom",
    });

    const afterDelete = await app.inject({
      method: "GET",
      url: "/api/modules/net-tls-handshake",
      headers: bearerHeaders,
    });
    expect(afterDelete.statusCode).toBe(404);
  });

  it("edits a Git module via SQLite overlay, rejects prerequisite cycles, and resets cleanly to Git base", async () => {
    const { app } = await createIsolatedServer();

    const overview = CurriculumEditorOverviewResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/curriculum-editor/overview",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(overview.modules.some((m) => m.moduleId === "sample-http")).toBe(
      true,
    );

    const editable = EditableModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/curriculum-editor/modules/sample-http",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(editable.source).toBe("git");

    // Reject self-prerequisite cycle
    const selfCycleRes = await app.inject({
      method: "POST",
      url: "/api/curriculum-editor/modules",
      headers: bearerHeaders,
      payload: {
        bundle: {
          ...editable.bundle,
          config: {
            ...editable.bundle.config,
            prerequisites: ["sample-http"],
          },
        },
      },
    });
    expect(selfCycleRes.statusCode).toBe(400);

    // Save edited title & bilingual lesson markdown as git_override
    const editedTitle = "Sample HTTP (Customized via Overlay)";
    const saveOverrideRes = await app.inject({
      method: "POST",
      url: "/api/curriculum-editor/modules",
      headers: bearerHeaders,
      payload: {
        bundle: {
          ...editable.bundle,
          config: {
            ...editable.bundle.config,
            title: editedTitle,
          },
          lessons: editable.bundle.lessons.map((l) => ({
            ...l,
            markdown: "# Updated Lesson\n\nEdited cleanly in SQLite overlay.\n",
            markdown_id:
              "# Updated Lesson\n\nDiedit secara bersih di SQLite overlay.\n",
          })),
        },
      },
    });
    expect(saveOverrideRes.statusCode).toBe(200);
    expect(
      SaveModuleOverlayResponseSchema.parse(saveOverrideRes.json()).source,
    ).toBe("git_override");

    const updatedDetail = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(updatedDetail.module.title).toBe(editedTitle);
    expect(updatedDetail.lessons[0]?.markdown).toContain(
      "Diedit secara bersih di SQLite overlay.",
    );

    const updatedDetailEn = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http?lang=en",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(updatedDetailEn.lessons[0]?.markdown).toContain(
      "Edited cleanly in SQLite overlay.",
    );

    // Reset back to Git base
    const resetRes = await app.inject({
      method: "DELETE",
      url: "/api/curriculum-editor/modules/sample-http",
      headers: bearerHeaders,
    });
    expect(resetRes.statusCode).toBe(200);
    expect(DeleteModuleOverlayResponseSchema.parse(resetRes.json())).toEqual({
      ok: true,
      moduleId: "sample-http",
      action: "reset_to_git",
    });

    const restored = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(restored.module.title).not.toBe(editedTitle);
  });

  it("deletes (hides) a Git module via SQLite overlay without mutating Git files, keeps paths & dependent modules valid, and restores cleanly", async () => {
    const { app, curriculumDir } = await createIsolatedServer();
    const gitYamlPath = path.join(
      curriculumDir,
      "modules",
      "web-http-rest-internals",
      "module.yaml",
    );
    const gitHashBefore = sha256File(gitYamlPath);

    // Delete (hide) a Git module that another Git module (net-docker-reverse-proxy) depends on
    const deleteGitRes = await app.inject({
      method: "DELETE",
      url: "/api/curriculum-editor/modules/web-http-rest-internals?mode=delete",
      headers: bearerHeaders,
    });
    expect(deleteGitRes.statusCode).toBe(200);
    expect(DeleteModuleOverlayResponseSchema.parse(deleteGitRes.json())).toEqual({
      ok: true,
      moduleId: "web-http-rest-internals",
      action: "hidden_git",
    });

    // Git file on disk remains untouched
    expect(sha256File(gitYamlPath)).toBe(gitHashBefore);

    // Module returns 404 while hidden, overview lists it in hiddenModules, and paths/progress stay valid
    const hiddenDetailRes = await app.inject({
      method: "GET",
      url: "/api/modules/web-http-rest-internals",
      headers: bearerHeaders,
    });
    expect(hiddenDetailRes.statusCode).toBe(404);

    const overviewHidden = CurriculumEditorOverviewResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/curriculum-editor/overview",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(
      overviewHidden.modules.some(
        (m) => m.moduleId === "web-http-rest-internals",
      ),
    ).toBe(false);
    expect(
      overviewHidden.hiddenModules.some(
        (m) => m.moduleId === "web-http-rest-internals",
      ),
    ).toBe(true);

    // Dependent module still loads cleanly with hidden prerequisite stripped
    const dependentRes = await app.inject({
      method: "GET",
      url: "/api/modules/net-docker-reverse-proxy",
      headers: bearerHeaders,
    });
    expect(dependentRes.statusCode).toBe(200);
    const dependentDetail = ModuleDetailResponseSchema.parse(
      dependentRes.json(),
    );
    expect(dependentDetail.module.prerequisites).not.toContain(
      "web-http-rest-internals",
    );

    // Also hiding the sole module in `sample` path keeps `/api/paths` and `/api/paths/sample/progress` valid
    const hideSampleRes = await app.inject({
      method: "DELETE",
      url: "/api/curriculum-editor/modules/sample-http",
      headers: bearerHeaders,
    });
    expect(hideSampleRes.statusCode).toBe(200);
    expect(DeleteModuleOverlayResponseSchema.parse(hideSampleRes.json())).toEqual({
      ok: true,
      moduleId: "sample-http",
      action: "hidden_git",
    });

    const pathsList = PathListResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/paths",
          headers: bearerHeaders,
        })
      ).json(),
    );
    const sampleSummary = pathsList.paths.find((p) => p.id === "sample");
    expect(sampleSummary?.totalModules).toBe(0);

    const sampleProgress = PathProgressResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/paths/sample/progress",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(sampleProgress.skillMap).toHaveLength(0);

    // Restore hidden Git module brings it and dependent prerequisites back cleanly
    const restoreRes = await app.inject({
      method: "POST",
      url: "/api/curriculum-editor/modules/web-http-rest-internals/restore",
      headers: bearerHeaders,
    });
    expect(restoreRes.statusCode).toBe(200);
    expect(
      RestoreHiddenModuleResponseSchema.parse(restoreRes.json()),
    ).toEqual({
      ok: true,
      moduleId: "web-http-rest-internals",
      action: "restored_git",
    });

    const restoredModRes = await app.inject({
      method: "GET",
      url: "/api/modules/web-http-rest-internals",
      headers: bearerHeaders,
    });
    expect(restoredModRes.statusCode).toBe(200);

    const dependentAfterRestore = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/net-docker-reverse-proxy",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(dependentAfterRestore.module.prerequisites).toContain(
      "web-http-rest-internals",
    );
  });

  it("deletes individual units/materials from a module via SQLite overlay, cleans up capstone data, and blocks deleting the last remaining unit", async () => {
    const { app } = await createIsolatedServer();

    const beforeDetail = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http",
          headers: bearerHeaders,
        })
      ).json(),
    );
    const initialUnitCount = beforeDetail.module.units.length;
    expect(initialUnitCount).toBeGreaterThanOrEqual(3);

    // Delete capstone unit and verify capstone README + rubric are cleaned up
    const capstoneUnit = beforeDetail.module.units.find(
      (u) => u.type === "capstone",
    );
    expect(capstoneUnit).toBeDefined();

    const delCapstoneRes = await app.inject({
      method: "DELETE",
      url: `/api/curriculum-editor/modules/sample-http/units/${capstoneUnit!.id}`,
      headers: bearerHeaders,
    });
    expect(delCapstoneRes.statusCode).toBe(200);
    expect(
      DeleteModuleUnitResponseSchema.parse(delCapstoneRes.json()),
    ).toEqual({
      ok: true,
      moduleId: "sample-http",
      unitId: capstoneUnit!.id,
      remainingUnitCount: initialUnitCount - 1,
      source: "git_override",
    });

    const afterCapstoneDel = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(afterCapstoneDel.capstoneReadme).toBeNull();
    expect(afterCapstoneDel.capstoneRubric).toBeNull();

    // Delete remaining units until only 1 is left, then verify deleting the last unit returns 400
    let remainingUnits = [...afterCapstoneDel.module.units];
    while (remainingUnits.length > 1) {
      const target = remainingUnits.pop()!;
      const res = await app.inject({
        method: "DELETE",
        url: `/api/curriculum-editor/modules/sample-http/units/${target.id}`,
        headers: bearerHeaders,
      });
      expect(res.statusCode).toBe(200);
    }

    const lastUnit = remainingUnits[0]!;
    const delLastRes = await app.inject({
      method: "DELETE",
      url: `/api/curriculum-editor/modules/sample-http/units/${lastUnit.id}`,
      headers: bearerHeaders,
    });
    expect(delLastRes.statusCode).toBe(400);
  });

  it("broadcasts PROGRESS_UPDATED over /ws/ui when an assessment is submitted", async () => {
    const { app } = await createIsolatedServer();
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const wsUrl = address.replace(/^http/, "ws") + "/ws/ui";

    const received: UiWsMessage[] = [];
    const uiWs = new WebSocket(wsUrl, {
      headers: bearerHeaders,
    });

    await new Promise<void>((resolve, reject) => {
      uiWs.once("open", () => resolve());
      uiWs.once("error", (err) => reject(err));
    });

    const progressPromise = new Promise<UiWsMessage>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Timed out waiting for PROGRESS_UPDATED")),
        3000,
      );
      uiWs.on("message", (raw) => {
        const parsed = UiWsMessageSchema.safeParse(
          JSON.parse(raw.toString("utf8")) as unknown,
        );
        if (!parsed.success) return;
        received.push(parsed.data);
        if (parsed.data.type === "PROGRESS_UPDATED") {
          clearTimeout(timeout);
          resolve(parsed.data);
        }
      });
    });

    const pretest = PublicAssessmentResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http/assessments/pretest",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(pretest.questions.length).toBeGreaterThan(0);

    await app.inject({
      method: "POST",
      url: "/api/assessments/submit",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        testType: "pretest",
        answers: [
          {
            questionId: "pre-q1-byte-length",
            kind: "spot_the_bug",
            selectedLines: [2],
          },
          {
            questionId: "pre-q2-parse-order",
            kind: "parsons_order",
            orderedIds: ["s1", "s2", "s3", "s4"],
          },
          {
            questionId: "pre-q3-header-delimiter",
            kind: "config_fix",
            value: "'\\r\\n\\r\\n'",
          },
          {
            questionId: "pre-q4-keepalive-coalesce",
            kind: "scenario_choice",
            selectedOptionId: "opt-a",
          },
        ],
      },
    });

    const event = await progressPromise;
    expect(event.type).toBe("PROGRESS_UPDATED");
    if (event.type === "PROGRESS_UPDATED") {
      expect(event.moduleId).toBe("sample-http");
      expect(event.unitId).toBe("pretest");
    }

    uiWs.close();
  });
});
