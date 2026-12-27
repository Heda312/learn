import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  CurriculumSyncResponseSchema,
  HealthResponseSchema,
  MistakeLogItemSchema,
  MistakeLogListResponseSchema,
  ModuleDetailResponseSchema,
  PathListResponseSchema,
  PathProgressResponseSchema,
  PublicAssessmentResponseSchema,
  SubmitAssessmentResponseSchema,
  SubmitWarmupResponseSchema,
  TimelineResponseSchema,
  WarmupResponseSchema,
} from "@learnforge/shared";
import { buildApp } from "../app.js";
import { resolveDefaultCurriculumDir } from "../curriculum/loader.js";

const TEST_TOKEN = "test-super-secret-token";
const TEST_USERNAME = "owner";
const TEST_PASSWORD = "InitialPassword123!";
const cleanups: Array<{ app: FastifyInstance; tmpDir: string }> = [];

async function createTestServer(): Promise<FastifyInstance> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-api-"));
  const dbPath = path.join(tmpDir, "learnforge.db");
  const app = await buildApp({
    authToken: TEST_TOKEN,
    authUsername: TEST_USERNAME,
    authPassword: TEST_PASSWORD,
    dbPath,
    curriculumDir: resolveDefaultCurriculumDir(),
    runGitPullOnSync: false,
  });
  cleanups.push({ app, tmpDir });
  return app;
}

afterEach(async () => {
  while (cleanups.length > 0) {
    const item = cleanups.pop();
    if (!item) continue;
    await item.app.close();
    if (fs.existsSync(item.tmpDir)) {
      fs.rmSync(item.tmpDir, { recursive: true, force: true });
    }
  }
});

const bearerHeaders = {
  authorization: `Bearer ${TEST_TOKEN}`,
};

describe("Fastify Server Core API (Phase 2A)", () => {
  it("serves /api/health publicly and enforces username/password cookie + Bearer auth + password change", async () => {
    const app = await createTestServer();

    const healthRes = await app.inject({ method: "GET", url: "/api/health" });
    expect(healthRes.statusCode).toBe(200);
    expect(HealthResponseSchema.safeParse(healthRes.json()).success).toBe(true);

    // Unauthenticated protected requests -> 401
    for (const url of [
      "/api/paths",
      "/api/paths/sample/progress",
      "/api/mistakes",
      "/api/warmup",
    ]) {
      const unauth = await app.inject({ method: "GET", url });
      expect(unauth.statusCode).toBe(401);
    }

    // Wrong Bearer token -> 401
    const wrongBearer = await app.inject({
      method: "GET",
      url: "/api/paths",
      headers: { authorization: "Bearer wrong-token" },
    });
    expect(wrongBearer.statusCode).toBe(401);

    // Invalid username / password -> 401
    const badUsername = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "wrong-user", password: TEST_PASSWORD },
    });
    expect(badUsername.statusCode).toBe(401);

    const badPassword = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: TEST_USERNAME, password: "wrong-password" },
    });
    expect(badPassword.statusCode).toBe(401);

    // Valid username + password login sets signed HttpOnly SameSite=Lax cookie
    const loginRes = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: TEST_USERNAME, password: TEST_PASSWORD },
    });
    expect(loginRes.statusCode).toBe(200);
    expect(loginRes.json()).toEqual({
      authenticated: true,
      username: TEST_USERNAME,
    });

    const setCookieHeader = loginRes.headers["set-cookie"];
    const cookieStr = Array.isArray(setCookieHeader)
      ? setCookieHeader[0]
      : setCookieHeader;
    expect(cookieStr).toBeDefined();
    expect(cookieStr).toContain("learnforge_token=lf1.");
    expect(cookieStr).toContain("HttpOnly");
    expect(cookieStr).toContain("SameSite=Lax");
    expect(cookieStr).not.toContain(TEST_PASSWORD);

    const cookiePair = cookieStr?.split(";")[0] ?? "";

    // Auth status + protected route work with signed session cookie
    const statusWithCookie = await app.inject({
      method: "GET",
      url: "/api/auth/status",
      headers: { cookie: cookiePair },
    });
    expect(statusWithCookie.json()).toEqual({
      authenticated: true,
      username: TEST_USERNAME,
    });

    const pathsWithCookie = await app.inject({
      method: "GET",
      url: "/api/paths",
      headers: { cookie: cookiePair },
    });
    expect(pathsWithCookie.statusCode).toBe(200);

    // Bearer header works too (for VS Code extension & API clients)
    const pathsWithBearer = await app.inject({
      method: "GET",
      url: "/api/paths",
      headers: bearerHeaders,
    });
    expect(pathsWithBearer.statusCode).toBe(200);

    // Change password rejects wrong current password (401) & short/identical new password (400)
    const wrongCurrentRes = await app.inject({
      method: "POST",
      url: "/api/auth/change-password",
      headers: { cookie: cookiePair },
      payload: {
        currentPassword: "WrongCurrentPassword",
        newPassword: "BrandNewPassword99!",
      },
    });
    expect(wrongCurrentRes.statusCode).toBe(401);

    const shortNewRes = await app.inject({
      method: "POST",
      url: "/api/auth/change-password",
      headers: { cookie: cookiePair },
      payload: {
        currentPassword: TEST_PASSWORD,
        newPassword: "short",
      },
    });
    expect(shortNewRes.statusCode).toBe(400);

    const samePasswordRes = await app.inject({
      method: "POST",
      url: "/api/auth/change-password",
      headers: { cookie: cookiePair },
      payload: {
        currentPassword: TEST_PASSWORD,
        newPassword: TEST_PASSWORD,
      },
    });
    expect(samePasswordRes.statusCode).toBe(400);

    // Valid password change updates SQLite hash, rotates session_version, and issues a fresh cookie
    const newPassword = "UpdatedOwnerPassword#2026";
    const changeRes = await app.inject({
      method: "POST",
      url: "/api/auth/change-password",
      headers: { cookie: cookiePair },
      payload: {
        currentPassword: TEST_PASSWORD,
        newPassword,
      },
    });
    expect(changeRes.statusCode).toBe(200);
    expect(changeRes.json()).toEqual({ ok: true, username: TEST_USERNAME });

    const rotatedSetCookie = changeRes.headers["set-cookie"];
    const rotatedCookieStr = Array.isArray(rotatedSetCookie)
      ? rotatedSetCookie[0]
      : rotatedSetCookie;
    expect(rotatedCookieStr).toBeDefined();
    const rotatedCookiePair = rotatedCookieStr?.split(";")[0] ?? "";

    // Old session cookie is now invalidated -> 401
    const staleCookieRes = await app.inject({
      method: "GET",
      url: "/api/paths",
      headers: { cookie: cookiePair },
    });
    expect(staleCookieRes.statusCode).toBe(401);

    // New rotated cookie remains authenticated -> 200
    const freshCookieRes = await app.inject({
      method: "GET",
      url: "/api/paths",
      headers: { cookie: rotatedCookiePair },
    });
    expect(freshCookieRes.statusCode).toBe(200);

    // Old password no longer logs in; new password logs in cleanly
    const oldPassLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: TEST_USERNAME, password: TEST_PASSWORD },
    });
    expect(oldPassLogin.statusCode).toBe(401);

    const newPassLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: TEST_USERNAME, password: newPassword },
    });
    expect(newPassLogin.statusCode).toBe(200);

    // Logout clears cookie
    const logoutRes = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
    });
    expect(logoutRes.statusCode).toBe(200);
    expect(logoutRes.json()).toEqual({ authenticated: false });
  });

  it("loads curriculum, strips assessment answer keys, grades pre/post-tests, and updates path progress", async () => {
    const app = await createTestServer();

    const syncRes = await app.inject({
      method: "POST",
      url: "/api/curriculum/sync",
      headers: bearerHeaders,
    });
    expect(syncRes.statusCode).toBe(200);
    const syncParsed = CurriculumSyncResponseSchema.parse(syncRes.json());
    expect(syncParsed.ok).toBe(true);
    expect(syncParsed.pathsLoaded).toBeGreaterThanOrEqual(1);
    expect(syncParsed.modulesLoaded).toBeGreaterThanOrEqual(1);

    const pathsRes = await app.inject({
      method: "GET",
      url: "/api/paths",
      headers: bearerHeaders,
    });
    expect(pathsRes.statusCode).toBe(200);
    const pathList = PathListResponseSchema.parse(pathsRes.json());
    expect(pathList.paths.some((p) => p.id === "sample")).toBe(true);

    const initialProgRes = await app.inject({
      method: "GET",
      url: "/api/paths/sample/progress",
      headers: bearerHeaders,
    });
    expect(initialProgRes.statusCode).toBe(200);
    const initialProg = PathProgressResponseSchema.parse(initialProgRes.json());
    expect(initialProg.percentDone).toBe(0);
    expect(initialProg.percentRemaining).toBe(100);
    expect(initialProg.remaining).toEqual({
      modules: 1,
      feynmanGates: 1,
      labs: 1,
      posttests: 1,
      capstones: 1,
    });

    const modRes = await app.inject({
      method: "GET",
      url: "/api/modules/sample-http",
      headers: bearerHeaders,
    });
    expect(modRes.statusCode).toBe(200);
    const modDetail = ModuleDetailResponseSchema.parse(modRes.json());
    expect(modDetail.lessons).toHaveLength(1);
    expect(modDetail.capstoneRubric?.module_id).toBe("sample-http");

    // Sanitized pretest must NOT expose answer keys or explanations
    const pretestGet = await app.inject({
      method: "GET",
      url: "/api/modules/sample-http/assessments/pretest",
      headers: bearerHeaders,
    });
    expect(pretestGet.statusCode).toBe(200);
    const rawPretest = pretestGet.json() as {
      questions: Array<Record<string, unknown>>;
    };
    PublicAssessmentResponseSchema.parse(rawPretest);
    for (const q of rawPretest.questions) {
      expect(q).not.toHaveProperty("correct_lines");
      expect(q).not.toHaveProperty("correct_order");
      expect(q).not.toHaveProperty("accepted_patterns");
      expect(q).not.toHaveProperty("correct_option_id");
      expect(q).not.toHaveProperty("explanation");
    }

    // Submit 100% pretest for sample-http -> skips lesson-1-http-framing (10%) + lab-0-raw-http-parser (40%) => 50%
    const pretestSubmit = await app.inject({
      method: "POST",
      url: "/api/assessments/submit",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        testType: "pretest",
        answers: [
          { questionId: "pre-q1-byte-length", kind: "spot_the_bug", selectedLines: [2] },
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
    expect(pretestSubmit.statusCode).toBe(200);
    const preParsed = SubmitAssessmentResponseSchema.parse(pretestSubmit.json());
    expect(preParsed.score).toBe(100);
    expect(preParsed.passed).toBe(true);
    expect(preParsed.skippedBasicUnits).toBe(true);

    const afterPretest = PathProgressResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/paths/sample/progress",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(afterPretest.percentDone).toBe(50);
    expect(afterPretest.remaining).toEqual({
      modules: 1,
      feynmanGates: 0,
      labs: 0,
      posttests: 1,
      capstones: 1,
    });

    // Submit 75% posttest (1 missed question) -> fails (< 80%)
    const failedPosttest = await app.inject({
      method: "POST",
      url: "/api/assessments/submit",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        testType: "posttest",
        answers: [
          { questionId: "post-q1-header-case", kind: "spot_the_bug", selectedLines: [4] },
          {
            questionId: "post-q2-slowloris-defense",
            kind: "parsons_order",
            orderedIds: ["p1", "p2", "p3", "p4"],
          },
          { questionId: "post-q3-status-413", kind: "config_fix", value: "413" },
          {
            questionId: "post-q4-colon-in-header",
            kind: "scenario_choice",
            selectedOptionId: "opt-b", // wrong!
          },
        ],
      },
    });
    expect(failedPosttest.statusCode).toBe(200);
    expect(SubmitAssessmentResponseSchema.parse(failedPosttest.json()).passed).toBe(
      false,
    );

    // Submit 100% posttest -> passes (+20% => 70%) and appends posttest_passed event
    const passedPosttest = await app.inject({
      method: "POST",
      url: "/api/assessments/submit",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        testType: "posttest",
        answers: [
          { questionId: "post-q1-header-case", kind: "spot_the_bug", selectedLines: [4] },
          {
            questionId: "post-q2-slowloris-defense",
            kind: "parsons_order",
            orderedIds: ["p1", "p2", "p3", "p4"],
          },
          { questionId: "post-q3-status-413", kind: "config_fix", value: "413" },
          {
            questionId: "post-q4-colon-in-header",
            kind: "scenario_choice",
            selectedOptionId: "opt-a",
          },
        ],
      },
    });
    expect(passedPosttest.statusCode).toBe(200);
    expect(SubmitAssessmentResponseSchema.parse(passedPosttest.json()).passed).toBe(
      true,
    );

    const afterPosttest = PathProgressResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/paths/sample/progress",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(afterPosttest.percentDone).toBe(70);
    expect(afterPosttest.remaining.posttests).toBe(0);
    expect(afterPosttest.timeline).toHaveLength(1);
    expect(afterPosttest.timeline[0]?.eventType).toBe("posttest_passed");

    const globalTimeline = TimelineResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/progress/timeline?moduleId=sample-http",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(globalTimeline.events).toHaveLength(1);
  });

  it("supports Mistake Logs CRUD, filtering, and Markdown export", async () => {
    const app = await createTestServer();

    const createRes = await app.inject({
      method: "POST",
      url: "/api/mistakes",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        domain: "web",
        topicTag: "content-length",
        symptom: "Body truncated for UTF-8 emoji",
        rootCause: "Used body.length instead of Buffer.byteLength",
        takeaway: "Always calculate Content-Length in UTF-8 bytes",
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = MistakeLogItemSchema.parse(createRes.json());
    expect(created.reviewCnt).toBe(0);
    expect(created.lastReview).toBeNull();

    const listRes = await app.inject({
      method: "GET",
      url: "/api/mistakes?domain=web&moduleId=sample-http",
      headers: bearerHeaders,
    });
    expect(listRes.statusCode).toBe(200);
    expect(MistakeLogListResponseSchema.parse(listRes.json()).items).toHaveLength(
      1,
    );

    const patchRes = await app.inject({
      method: "PATCH",
      url: `/api/mistakes/${created.id}`,
      headers: bearerHeaders,
      payload: {
        takeaway: "Use Buffer.byteLength(body, 'utf8')",
        markReviewed: true,
      },
    });
    expect(patchRes.statusCode).toBe(200);
    const patched = MistakeLogItemSchema.parse(patchRes.json());
    expect(patched.reviewCnt).toBe(1);
    expect(patched.lastReview).not.toBeNull();
    expect(patched.takeaway).toBe("Use Buffer.byteLength(body, 'utf8')");

    const exportRes = await app.inject({
      method: "GET",
      url: "/api/mistakes/export.md",
      headers: bearerHeaders,
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.headers["content-type"]).toContain("text/markdown");
    expect(exportRes.body).toContain("# LearnForge Mistake Log");
    expect(exportRes.body).toContain("content-length");
    expect(exportRes.body).toContain("Use Buffer.byteLength(body, 'utf8')");

    const deleteRes = await app.inject({
      method: "DELETE",
      url: `/api/mistakes/${created.id}`,
      headers: bearerHeaders,
    });
    expect(deleteRes.statusCode).toBe(200);
    expect(deleteRes.json()).toEqual({ ok: true });

    const missingRes = await app.inject({
      method: "GET",
      url: `/api/mistakes/${created.id}`,
      headers: bearerHeaders,
    });
    expect(missingRes.statusCode).toBe(404);
  });

  it("selects 3 spaced-repetition 5-Minute Warmup items and records warmup completion", async () => {
    const app = await createTestServer();

    // Seed 2 mistakes (mark #1 reviewed so #2 has higher spaced-repetition priority)
    const m1 = MistakeLogItemSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/api/mistakes",
          headers: bearerHeaders,
          payload: {
            moduleId: "sample-http",
            domain: "web",
            topicTag: "header-case",
            symptom: "Lowercase header missed",
            rootCause: "Did not normalize header keys",
            takeaway: "Lowercase HTTP header names",
          },
        })
      ).json(),
    );
    await app.inject({
      method: "PATCH",
      url: `/api/mistakes/${m1.id}`,
      headers: bearerHeaders,
      payload: { markReviewed: true },
    });

    const m2 = MistakeLogItemSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/api/mistakes",
          headers: bearerHeaders,
          payload: {
            moduleId: "sample-http",
            domain: "web",
            topicTag: "crlf-split",
            symptom: "Keep-alive request dropped",
            rootCause: "Cleared entire buffer after first frame",
            takeaway: "Slice exact frame bytes and retain remainder",
          },
        })
      ).json(),
    );

    // Record a posttest attempt where post-q4-colon-in-header was missed
    await app.inject({
      method: "POST",
      url: "/api/assessments/submit",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        testType: "posttest",
        answers: [
          { questionId: "post-q1-header-case", kind: "spot_the_bug", selectedLines: [4] },
          {
            questionId: "post-q2-slowloris-defense",
            kind: "parsons_order",
            orderedIds: ["p1", "p2", "p3", "p4"],
          },
          { questionId: "post-q3-status-413", kind: "config_fix", value: "413" },
          {
            questionId: "post-q4-colon-in-header",
            kind: "scenario_choice",
            selectedOptionId: "opt-b", // missed!
          },
        ],
      },
    });

    const warmupRes = await app.inject({
      method: "GET",
      url: "/api/warmup",
      headers: bearerHeaders,
    });
    expect(warmupRes.statusCode).toBe(200);
    const warmup = WarmupResponseSchema.parse(warmupRes.json());
    expect(warmup.items).toHaveLength(3);

    const mistakeItems = warmup.items.filter((i) => i.source === "mistake_log");
    const questionItems = warmup.items.filter(
      (i) => i.source === "posttest_question",
    );
    expect(mistakeItems).toHaveLength(2);
    expect(questionItems).toHaveLength(1);

    // Unreviewed mistake m2 must come before already-reviewed mistake m1
    expect(mistakeItems[0]?.mistake.id).toBe(m2.id);
    // Missed posttest question must be prioritized first
    expect(questionItems[0]?.question.id).toBe("post-q4-colon-in-header");

    // Submit warmup review + correct answer
    const submitRes = await app.inject({
      method: "POST",
      url: "/api/warmup/submit",
      headers: bearerHeaders,
      payload: {
        reviewedMistakeIds: [m2.id],
        answers: [
          {
            moduleId: "sample-http",
            answer: {
              questionId: "post-q4-colon-in-header",
              kind: "scenario_choice",
              selectedOptionId: "opt-a",
            },
          },
        ],
      },
    });
    expect(submitRes.statusCode).toBe(200);
    const submitted = SubmitWarmupResponseSchema.parse(submitRes.json());
    expect(submitted.reviewedCount).toBe(1);
    expect(submitted.score).toBe(100);
    expect(submitted.results[0]?.correct).toBe(true);

    // Verify m2 reviewCnt incremented and warmup_done logged
    const updatedM2 = MistakeLogItemSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: `/api/mistakes/${m2.id}`,
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(updatedM2.reviewCnt).toBe(1);
    expect(updatedM2.lastReview).not.toBeNull();

    const timeline = TimelineResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/progress/timeline",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(timeline.events.some((e) => e.eventType === "warmup_done")).toBe(true);
  });

  it("serves static SPA assets, falls back client routes to index.html, and preserves API 401/404 behavior", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-spa-"));
    const dbPath = path.join(tmpDir, "learnforge.db");
    const staticDir = path.join(tmpDir, "dist");
    fs.mkdirSync(path.join(staticDir, "assets"), { recursive: true });
    fs.writeFileSync(
      path.join(staticDir, "index.html"),
      "<!doctype html><html><body><div id=\"root\">LearnForge SPA</div></body></html>",
      "utf8",
    );
    fs.writeFileSync(
      path.join(staticDir, "assets", "app.js"),
      "console.log('learnforge');",
      "utf8",
    );

    const app = await buildApp({
      authToken: TEST_TOKEN,
      dbPath,
      curriculumDir: resolveDefaultCurriculumDir(),
      runGitPullOnSync: false,
      staticDir,
      serveStatic: true,
    });
    cleanups.push({ app, tmpDir });

    const rootRes = await app.inject({ method: "GET", url: "/" });
    expect(rootRes.statusCode).toBe(200);
    expect(rootRes.headers["content-type"]).toContain("text/html");
    expect(rootRes.body).toContain("LearnForge SPA");

    const assetRes = await app.inject({
      method: "GET",
      url: "/assets/app.js",
    });
    expect(assetRes.statusCode).toBe(200);
    expect(assetRes.body).toContain("learnforge");

    const deepLinkRes = await app.inject({
      method: "GET",
      url: "/modules/sample-http",
    });
    expect(deepLinkRes.statusCode).toBe(200);
    expect(deepLinkRes.headers["content-type"]).toContain("text/html");
    expect(deepLinkRes.body).toContain("LearnForge SPA");

    const missingAssetRes = await app.inject({
      method: "GET",
      url: "/assets/missing.js",
    });
    expect(missingAssetRes.statusCode).toBe(404);

    const unauthApi404 = await app.inject({
      method: "GET",
      url: "/api/nonexistent",
    });
    expect(unauthApi404.statusCode).toBe(401);

    const authApi404 = await app.inject({
      method: "GET",
      url: "/api/nonexistent",
      headers: bearerHeaders,
    });
    expect(authApi404.statusCode).toBe(404);
    expect(authApi404.json()).toEqual({ error: "Not Found" });
  });

  it("defaults to Bahasa Indonesia for curriculum content, switches dynamically with ?lang / Accept-Language, and keeps proper names in English", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-i18n-"));
    const currDir = path.join(tmpDir, "curriculum");
    const modDir = path.join(currDir, "modules", "bilingual-mod");
    fs.mkdirSync(path.join(currDir, "paths"), { recursive: true });
    fs.mkdirSync(path.join(modDir, "lessons"), { recursive: true });
    fs.mkdirSync(path.join(modDir, "capstone"), { recursive: true });

    fs.writeFileSync(
      path.join(currDir, "paths", "bilingual-path.yaml"),
      [
        "id: bilingual-path",
        'title: "English Path"',
        'title_id: "Jalur Indonesia"',
        'description: "English description"',
        'description_id: "Deskripsi Indonesia"',
        "milestones:",
        "  - id: m1",
        '    title: "Milestone EN"',
        '    title_id: "Tahap ID"',
        "    modules:",
        "      - bilingual-mod",
      ].join("\n"),
      "utf8",
    );

    fs.writeFileSync(
      path.join(modDir, "module.yaml"),
      [
        "id: bilingual-mod",
        'title: "Module EN"',
        'title_id: "Modul ID"',
        "domain: web",
        "difficulty: beginner",
        "estimated_hours: 2",
        "prerequisites: []",
        "pass_thresholds:",
        "  pretest_skip_score: 80",
        "  posttest_pass_score: 80",
        "units:",
        "  - id: lesson-1",
        "    type: feynman",
        '    title: "Lesson EN"',
        '    title_id: "Pelajaran ID"',
        "    file: lessons/01.md",
        "    file_id: lessons/01.id.md",
        '    feynman_prompt: "Prompt EN"',
        '    feynman_prompt_id: "Pertanyaan ID"',
        "  - id: lab-0",
        "    type: lab",
        "    level: under_the_hood",
        "    lab_runtime: web",
        '    title: "Lab Only EN"',
        "  - id: capstone-1",
        "    type: capstone",
        "    lab_runtime: web",
        '    title: "Capstone EN"',
        '    title_id: "Proyek Akhir ID"',
      ].join("\n"),
      "utf8",
    );

    fs.writeFileSync(path.join(modDir, "lessons", "01.md"), "# Lesson EN\nBody EN\n", "utf8");
    fs.writeFileSync(path.join(modDir, "lessons", "01.id.md"), "# Lesson EN\nIsi ID\n", "utf8");
    fs.writeFileSync(path.join(modDir, "capstone", "README.md"), "# Capstone EN\nBrief EN\n", "utf8");
    fs.writeFileSync(path.join(modDir, "capstone", "README.id.md"), "# Capstone EN\nRingkasan ID\n", "utf8");
    fs.writeFileSync(
      path.join(modDir, "capstone", "rubric.json"),
      JSON.stringify({
        module_id: "bilingual-mod",
        pass_criteria: ["Criteria EN"],
        pass_criteria_id: ["Kriteria ID"],
        grill_me_questions: ["Question EN"],
        grill_me_questions_id: ["Pertanyaan Grill ID"],
      }),
      "utf8",
    );

    const quiz = (testType: "pretest" | "posttest") =>
      JSON.stringify({
        module_id: "bilingual-mod",
        test_type: testType,
        questions: [
          {
            id: `${testType}-q1`,
            kind: "scenario_choice",
            prompt: "Prompt EN",
            prompt_id: "Soal ID",
            options: [
              { id: "a", text: "Choice A EN", text_id: "Opsi A ID" },
              { id: "b", text: "Choice B EN" },
            ],
            correct_option_id: "a",
            explanation: "Explanation EN",
            explanation_id: "Penjelasan ID",
          },
        ],
      });
    fs.writeFileSync(path.join(modDir, "pretest.json"), quiz("pretest"), "utf8");
    fs.writeFileSync(path.join(modDir, "posttest.json"), quiz("posttest"), "utf8");

    const dbPath = path.join(tmpDir, "learnforge.db");
    const app = await buildApp({
      authToken: TEST_TOKEN,
      dbPath,
      curriculumDir: currDir,
      runGitPullOnSync: false,
    });
    cleanups.push({ app, tmpDir });

    // 1. Default locale (no ?lang / Accept-Language) -> Bahasa Indonesia prose, English proper names
    const pathsDefault = PathListResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/paths",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(pathsDefault.paths[0]?.title).toBe("English Path");
    expect(pathsDefault.paths[0]?.description).toBe("Deskripsi Indonesia");
    expect(pathsDefault.paths[0]?.milestones[0]?.title).toBe("Milestone EN");

    const progId = PathProgressResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/paths/bilingual-path/progress",
          headers: { ...bearerHeaders, "accept-language": "id-ID,id;q=0.9" },
        })
      ).json(),
    );
    expect(progId.title).toBe("English Path");
    expect(progId.skillMap[0]?.title).toBe("Module EN");
    const msMod = progId.milestones[0]?.modules[0];
    expect(msMod?.moduleId).toBe("bilingual-mod");
    expect(msMod?.title).toBe("Module EN");
    expect(msMod?.children.map((c) => c.type)).toEqual([
      "pretest",
      "feynman",
      "lab",
      "posttest",
      "capstone",
    ]);

    const modId = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/bilingual-mod?lang=id",
          headers: bearerHeaders,
        })
      ).json(),
    );
    // Names stay in English while lessons, prompts, README, and rubric serve Indonesian
    expect(modId.module.title).toBe("Module EN");
    expect(modId.lessons[0]?.title).toBe("Lesson EN");
    expect(modId.lessons[0]?.feynmanPrompt).toBe("Pertanyaan ID");
    expect(modId.lessons[0]?.markdown).toContain("Isi ID");
    expect(modId.capstoneReadme).toContain("Ringkasan ID");
    expect(modId.capstoneRubric?.pass_criteria).toEqual(["Kriteria ID"]);
    expect(modId.capstoneRubric?.grill_me_questions).toEqual([
      "Pertanyaan Grill ID",
    ]);
    const labUnit = modId.module.units.find((u) => u.id === "lab-0");
    expect(labUnit?.type === "lab" ? labUnit.title : "").toBe("Lab Only EN");
    const capUnit = modId.module.units.find((u) => u.id === "capstone-1");
    expect(capUnit?.type === "capstone" ? capUnit.title : "").toBe(
      "Capstone EN",
    );

    const pretestId = PublicAssessmentResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/bilingual-mod/assessments/pretest?lang=id",
          headers: bearerHeaders,
        })
      ).json(),
    );
    const qId = pretestId.questions[0];
    expect(qId?.prompt).toBe("Soal ID");
    if (qId?.kind === "scenario_choice") {
      expect(qId.options[0]?.text).toBe("Opsi A ID");
      expect(qId.options[1]?.text).toBe("Choice B EN");
    }

    const submittedId = SubmitAssessmentResponseSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/api/assessments/submit",
          headers: bearerHeaders,
          payload: {
            moduleId: "bilingual-mod",
            testType: "posttest",
            locale: "id",
            answers: [
              {
                questionId: "posttest-q1",
                kind: "scenario_choice",
                selectedOptionId: "a",
              },
            ],
          },
        })
      ).json(),
    );
    expect(submittedId.results[0]?.explanation).toBe("Penjelasan ID");

    const warmupId = WarmupResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/warmup?lang=id",
          headers: bearerHeaders,
        })
      ).json(),
    );
    const warmupQId = warmupId.items.find(
      (i) => i.source === "posttest_question",
    );
    expect(
      warmupQId?.source === "posttest_question" ? warmupQId.question.prompt : "",
    ).toBe("Soal ID");

    // 2. Switching to ?lang=en or Accept-Language: en-US serves English content everywhere
    const pathsEn = PathListResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/paths",
          headers: { ...bearerHeaders, "accept-language": "en-US,en;q=0.9" },
        })
      ).json(),
    );
    expect(pathsEn.paths[0]?.description).toBe("English description");

    const modEn = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/bilingual-mod?lang=en",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(modEn.lessons[0]?.feynmanPrompt).toBe("Prompt EN");
    expect(modEn.lessons[0]?.markdown).toContain("Body EN");
    expect(modEn.capstoneReadme).toContain("Brief EN");
    expect(modEn.capstoneRubric?.pass_criteria).toEqual(["Criteria EN"]);

    const pretestEn = PublicAssessmentResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/bilingual-mod/assessments/pretest?lang=en",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(pretestEn.questions[0]?.prompt).toBe("Prompt EN");

    const submittedEn = SubmitAssessmentResponseSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: "/api/assessments/submit",
          headers: bearerHeaders,
          payload: {
            moduleId: "bilingual-mod",
            testType: "posttest",
            locale: "en",
            answers: [
              {
                questionId: "posttest-q1",
                kind: "scenario_choice",
                selectedOptionId: "a",
              },
            ],
          },
        })
      ).json(),
    );
    expect(submittedEn.results[0]?.explanation).toBe("Explanation EN");

    // 3. Mistake export localizes prose while keeping English technical & feature names
    await app.inject({
      method: "POST",
      url: "/api/mistakes",
      headers: bearerHeaders,
      payload: {
        moduleId: "bilingual-mod",
        domain: "web",
        topicTag: "framing",
        symptom: "Body terpotong",
        rootCause: "Pakai length",
        takeaway: "Pakai Buffer.byteLength",
      },
    });
    const exportId = await app.inject({
      method: "GET",
      url: "/api/mistakes/export.md?lang=id",
      headers: bearerHeaders,
    });
    expect(exportId.statusCode).toBe(200);
    expect(exportId.body).toContain("# LearnForge Mistake Log");
    expect(exportId.body).toContain("Web Development");
    expect(exportId.body).toContain("**Gejala:** Body terpotong");
    expect(exportId.body).toContain("**Root Cause:** Pakai length");
    expect(exportId.body).toContain("**Takeaway:** Pakai Buffer.byteLength");
  });
});
