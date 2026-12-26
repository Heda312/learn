import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  GitHubGradeWebhookResponseSchema,
  MlLabReportResponseSchema,
  ModuleDetailResponseSchema,
  TimelineResponseSchema,
} from "@learnforge/shared";
import { buildApp } from "../app.js";
import { resolveDefaultCurriculumDir } from "../curriculum/loader.js";
import {
  signGitHubWebhookPayload,
  verifyGitHubWebhookSignature,
} from "../services/githubWebhook.js";

const TEST_AUTH_TOKEN = "phase4-auth-token";
const TEST_WEBHOOK_SECRET = "phase4-github-webhook-secret";

const cleanups: Array<{ app?: FastifyInstance; tmpDir: string }> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const item = cleanups.pop();
    if (!item) continue;
    if (item.app) {
      await item.app.close();
    }
    if (fs.existsSync(item.tmpDir)) {
      fs.rmSync(item.tmpDir, { recursive: true, force: true });
    }
  }
});

async function createWebhookTestApp(options?: {
  webhookSecret?: string;
  curriculumDir?: string;
}): Promise<FastifyInstance> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-webhook-"));
  const dbPath = path.join(tmpDir, "learnforge.db");
  const app = await buildApp({
    authToken: TEST_AUTH_TOKEN,
    dbPath,
    curriculumDir: options?.curriculumDir ?? resolveDefaultCurriculumDir(),
    runGitPullOnSync: false,
    webhookSecret:
      options?.webhookSecret !== undefined
        ? options.webhookSecret
        : TEST_WEBHOOK_SECRET,
  });
  cleanups.push({ app, tmpDir });
  return app;
}

function createMlCurriculumFixture(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-ml-curr-"));
  cleanups.push({ tmpDir: root });

  const pathsDir = path.join(root, "paths");
  const modDir = path.join(root, "modules", "ml-eval-fixture");
  fs.mkdirSync(pathsDir, { recursive: true });
  fs.mkdirSync(path.join(modDir, "lessons"), { recursive: true });
  fs.mkdirSync(path.join(modDir, "labs", "lab-1-colab", "starter"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(modDir, "labs", "lab-1-colab", "tests"), {
    recursive: true,
  });

  fs.writeFileSync(
    path.join(pathsDir, "ml-test.yaml"),
    [
      "id: ml-test",
      'title: "ML Test Path"',
      'description: "Fixture path for ML lab report tests."',
      "milestones:",
      "  - id: m1-ml",
      '    title: "ML Foundations"',
      "    modules:",
      "      - ml-eval-fixture",
    ].join("\n"),
    "utf8",
  );

  fs.writeFileSync(
    path.join(modDir, "module.yaml"),
    [
      "id: ml-eval-fixture",
      'title: "Gradient Descent & Leakage Hygiene"',
      "domain: ml",
      "difficulty: intermediate",
      "estimated_hours: 4",
      "prerequisites: []",
      "pass_thresholds:",
      "  pretest_skip_score: 80",
      "  posttest_pass_score: 80",
      "units:",
      "  - id: lesson-1-splits",
      "    type: feynman",
      '    title: "Train/Val Split Hygiene"',
      "    file: lessons/01-splits.md",
      '    feynman_prompt: "Explain why fitting a scaler before splitting leaks validation statistics."',
      "  - id: lab-1-colab",
      "    type: lab",
      "    level: clean_build",
      "    lab_runtime: ml",
      '    title: "Lab 1: Colab Classification Gate"',
      "    ml_thresholds:",
      "      f1:",
      "        min: 0.80",
      "      rmse:",
      "        max: 0.25",
    ].join("\n"),
    "utf8",
  );

  fs.writeFileSync(
    path.join(modDir, "lessons", "01-splits.md"),
    "# Train/Val Splits\n\nAlways fit scalers on training folds only.\n",
    "utf8",
  );

  const assessmentTemplate = (testType: "pretest" | "posttest") =>
    JSON.stringify({
      module_id: "ml-eval-fixture",
      test_type: testType,
      questions: [
        {
          id: `${testType}-q1`,
          kind: "scenario_choice",
          prompt: "Where should StandardScaler.fit be called?",
          options: [
            { id: "a", text: "On X_train only" },
            { id: "b", text: "On full dataset before splitting" },
          ],
          correct_option_id: "a",
          explanation: "Fitting before splitting leaks validation mean and variance.",
        },
      ],
    });

  fs.writeFileSync(
    path.join(modDir, "pretest.json"),
    assessmentTemplate("pretest"),
    "utf8",
  );
  fs.writeFileSync(
    path.join(modDir, "posttest.json"),
    assessmentTemplate("posttest"),
    "utf8",
  );

  return root;
}

describe("GitHub Webhook HMAC-SHA256 Verification (Unit)", () => {
  it("verifies valid raw-body HMAC signatures and rejects tampered or malformed signatures", () => {
    const rawBody = Buffer.from(
      '{\n  "module_id": "sample-http",\n  "unit_id": "lab-0-raw-http-parser",\n  "status": "passed",\n  "commit_sha": "abc1234"\n}',
      "utf8",
    );
    const validSig = signGitHubWebhookPayload(rawBody, TEST_WEBHOOK_SECRET);

    expect(validSig).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(
      verifyGitHubWebhookSignature(rawBody, validSig, TEST_WEBHOOK_SECRET),
    ).toBe(true);

    // Raw bytes sensitivity: compacting JSON invalidates signature over pretty bytes
    const reserialized = Buffer.from(
      JSON.stringify(JSON.parse(rawBody.toString("utf8"))),
      "utf8",
    );
    expect(
      verifyGitHubWebhookSignature(reserialized, validSig, TEST_WEBHOOK_SECRET),
    ).toBe(false);

    // Wrong secret
    expect(
      verifyGitHubWebhookSignature(rawBody, validSig, "different-secret"),
    ).toBe(false);

    // Missing or empty secret
    expect(verifyGitHubWebhookSignature(rawBody, validSig, undefined)).toBe(
      false,
    );
    expect(verifyGitHubWebhookSignature(rawBody, validSig, "   ")).toBe(false);

    // Malformed / missing headers must return false cleanly without throwing
    expect(
      verifyGitHubWebhookSignature(rawBody, undefined, TEST_WEBHOOK_SECRET),
    ).toBe(false);
    expect(
      verifyGitHubWebhookSignature(rawBody, [validSig], TEST_WEBHOOK_SECRET),
    ).toBe(false);
    expect(
      verifyGitHubWebhookSignature(
        rawBody,
        validSig.replace("sha256=", ""),
        TEST_WEBHOOK_SECRET,
      ),
    ).toBe(false);
    expect(
      verifyGitHubWebhookSignature(
        rawBody,
        "sha256=deadbeef",
        TEST_WEBHOOK_SECRET,
      ),
    ).toBe(false);
    expect(
      verifyGitHubWebhookSignature(
        rawBody,
        `sha256=${"z".repeat(64)}`,
        TEST_WEBHOOK_SECRET,
      ),
    ).toBe(false);
  });
});

describe("POST /api/webhooks/github & POST /api/labs/ml-report (Integration)", () => {
  it("rejects missing, invalid, or unconfigured HMAC signatures with HTTP 401", async () => {
    const app = await createWebhookTestApp();

    const payloadText = JSON.stringify({
      module_id: "sample-http",
      unit_id: "lab-0-raw-http-parser",
      status: "passed",
      commit_sha: "abc1234",
      log_tail: "ok",
    });

    // Missing header -> 401
    const noSig = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: { "content-type": "application/json" },
      payload: payloadText,
    });
    expect(noSig.statusCode).toBe(401);

    // Wrong HMAC -> 401
    const wrongSig = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": signGitHubWebhookPayload(
          payloadText,
          "wrong-secret",
        ),
      },
      payload: payloadText,
    });
    expect(wrongSig.statusCode).toBe(401);

    // Malformed JSON without valid signature must STILL return 401 (not 400)
    const badJsonNoSig = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: { "content-type": "application/json" },
      payload: "{not-valid-json",
    });
    expect(badJsonNoSig.statusCode).toBe(401);

    // Unconfigured webhook secret -> 401
    const unconfiguredApp = await createWebhookTestApp({ webhookSecret: "" });
    const unconfiguredRes = await unconfiguredApp.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": signGitHubWebhookPayload(
          payloadText,
          TEST_WEBHOOK_SECRET,
        ),
      },
      payload: payloadText,
    });
    expect(unconfiguredRes.statusCode).toBe(401);
  });

  it("updates unit_progress & learning_events for labs and unlocks Grill Me for passing capstones", async () => {
    const app = await createWebhookTestApp();

    // 1. Pretty-printed raw JSON signed with valid HMAC (NO APP_AUTH_TOKEN header!)
    const labPassRaw = JSON.stringify(
      {
        module_id: "sample-http",
        unit_id: "lab-0-raw-http-parser",
        status: "passed",
        commit_sha: "1a2b3c4d",
        log_tail: "PASS: all assertions passed",
      },
      null,
      2,
    );

    const labPassRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": signGitHubWebhookPayload(
          labPassRaw,
          TEST_WEBHOOK_SECRET,
        ),
      },
      payload: labPassRaw,
    });
    expect(labPassRes.statusCode).toBe(200);
    const parsedLabPass = GitHubGradeWebhookResponseSchema.parse(
      labPassRes.json(),
    );
    expect(parsedLabPass).toEqual({
      ok: true,
      moduleId: "sample-http",
      unitId: "lab-0-raw-http-parser",
      unitType: "lab",
      unitStatus: "passed",
      grillMeUnlocked: false,
    });

    // 2. Subsequent failed push must NOT downgrade already passed lab
    const labFailRaw = JSON.stringify({
      module_id: "sample-http",
      unit_id: "lab-0-raw-http-parser",
      status: "failed",
      commit_sha: "9f8e7d6c",
      log_tail: "FAIL: temporary regression",
    });
    const labFailRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": signGitHubWebhookPayload(
          labFailRaw,
          TEST_WEBHOOK_SECRET,
        ),
      },
      payload: labFailRaw,
    });
    expect(labFailRes.statusCode).toBe(200);
    expect(
      GitHubGradeWebhookResponseSchema.parse(labFailRes.json()).unitStatus,
    ).toBe("passed");

    // 3. Passing Capstone sets unit_progress to "passed" with commit_sha and unlocks Grill Me
    const capstonePassRaw = JSON.stringify({
      module_id: "sample-http",
      unit_id: "capstone-framing-safe-server",
      status: "passed",
      commit_sha: "deadbeef1234",
      log_tail: "PASS: capstone framing checks",
    });
    const capstonePassRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": signGitHubWebhookPayload(
          capstonePassRaw,
          TEST_WEBHOOK_SECRET,
        ),
      },
      payload: capstonePassRaw,
    });
    expect(capstonePassRes.statusCode).toBe(200);
    const parsedCap = GitHubGradeWebhookResponseSchema.parse(
      capstonePassRes.json(),
    );
    expect(parsedCap).toEqual({
      ok: true,
      moduleId: "sample-http",
      unitId: "capstone-framing-safe-server",
      unitType: "capstone",
      unitStatus: "passed",
      grillMeUnlocked: true,
    });

    // Verify DB state via REST API
    const modDetail = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http",
          headers: { authorization: `Bearer ${TEST_AUTH_TOKEN}` },
        })
      ).json(),
    );
    const labRow = modDetail.progress.find(
      (p) => p.unitId === "lab-0-raw-http-parser",
    );
    const capRow = modDetail.progress.find(
      (p) => p.unitId === "capstone-framing-safe-server",
    );
    expect(labRow?.status).toBe("passed");
    expect(labRow?.commitSha).toBe("1a2b3c4d");
    expect(capRow?.status).toBe("passed");
    expect(capRow?.commitSha).toBe("deadbeef1234");

    const timeline = TimelineResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/progress/timeline?moduleId=sample-http",
          headers: { authorization: `Bearer ${TEST_AUTH_TOKEN}` },
        })
      ).json(),
    );
    expect(timeline.events.filter((e) => e.eventType === "lab_passed")).toHaveLength(
      1,
    );
    // capstone_mastered must NOT be emitted until Grill Me passes
    expect(
      timeline.events.filter((e) => e.eventType === "capstone_mastered"),
    ).toHaveLength(0);
  });

  it("enforces data-leakage sanity checks and metric thresholds on POST /api/labs/ml-report", async () => {
    const mlCurriculumDir = createMlCurriculumFixture();
    const app = await createWebhookTestApp({ curriculumDir: mlCurriculumDir });
    const authHeaders = { authorization: `Bearer ${TEST_AUTH_TOKEN}` };

    // Unauthenticated request -> 401
    const unauth = await app.inject({
      method: "POST",
      url: "/api/labs/ml-report",
      payload: {
        module_id: "ml-eval-fixture",
        unit_id: "lab-1-colab",
        metrics: { f1: 0.85, rmse: 0.15 },
        split_meta: {
          train_rows: 800,
          val_rows: 200,
          scaler_fit_on_train_only: true,
          no_target_leakage: true,
        },
      },
    });
    expect(unauth.statusCode).toBe(401);

    // Data leakage + weak F1 -> fails gate and keeps unit in_progress
    const leakedRes = await app.inject({
      method: "POST",
      url: "/api/labs/ml-report",
      headers: authHeaders,
      payload: {
        module_id: "ml-eval-fixture",
        unit_id: "lab-1-colab",
        metrics: { f1: 0.62, rmse: 0.31 },
        split_meta: {
          train_rows: 800,
          val_rows: 200,
          scaler_fit_on_train_only: false,
          no_target_leakage: false,
        },
      },
    });
    expect(leakedRes.statusCode).toBe(200);
    const leaked = MlLabReportResponseSchema.parse(leakedRes.json());
    expect(leaked.passed).toBe(false);
    expect(leaked.unitStatus).toBe("in_progress");
    expect(leaked.checks.sanityPassed).toBe(false);
    expect(leaked.checks.metricsPassed).toBe(false);
    expect(leaked.checks.failures.length).toBeGreaterThanOrEqual(4);

    // Clean split + passing metrics -> passes lab and emits lab_passed event
    const passingRes = await app.inject({
      method: "POST",
      url: "/api/labs/ml-report",
      headers: authHeaders,
      payload: {
        module_id: "ml-eval-fixture",
        unit_id: "lab-1-colab",
        metrics: { f1: 0.88, rmse: 0.14 },
        split_meta: {
          train_rows: 800,
          val_rows: 200,
          scaler_fit_on_train_only: true,
          no_target_leakage: true,
        },
        commit_sha: "abcdef12",
      },
    });
    expect(passingRes.statusCode).toBe(200);
    const passed = MlLabReportResponseSchema.parse(passingRes.json());
    expect(passed.passed).toBe(true);
    expect(passed.unitStatus).toBe("passed");
    expect(passed.checks).toEqual({
      sanityPassed: true,
      metricsPassed: true,
      failures: [],
    });

    const timeline = TimelineResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/progress/timeline?moduleId=ml-eval-fixture",
          headers: authHeaders,
        })
      ).json(),
    );
    expect(timeline.events).toHaveLength(1);
    expect(timeline.events[0]?.eventType).toBe("lab_passed");
  });
});
