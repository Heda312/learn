import { describe, expect, it } from "vitest";
import {
  AssessmentFileSchema,
  AssessmentQuestionSchema,
  AuthLoginRequestSchema,
  AuthStatusResponseSchema,
  BridgeSnapshotResponseSchema,
  BridgeToolCallRequestSchema,
  BridgeToolCallResponseSchema,
  CapstoneRubricSchema,
  ChangePasswordRequestSchema,
  ChangePasswordResponseSchema,
  ChatMessageRequestSchema,
  ChatMessageResponseSchema,
  ChatSessionDetailResponseSchema,
  CreateMistakeLogRequestSchema,
  CustomQuestionsOverviewResponseSchema,
  DEFAULT_LOCALE,
  DeleteCustomQuestionResponseSchema,
  GitHubGradeWebhookPayloadSchema,
  GitHubGradeWebhookResponseSchema,
  ImportCustomQuestionsRequestSchema,
  ImportCustomQuestionsResponseSchema,
  LabStarterArchiveSchema,
  LearningPathSchema,
  LocaleSchema,
  MODULE_WEIGHTS,
  MlLabReportPayloadSchema,
  MlLabReportResponseSchema,
  MlMetricRuleSchema,
  ModuleCustomQuestionsResponseSchema,
  ModuleSchema,
  PathProgressResponseSchema,
  PublicAssessmentResponseSchema,
  StepThroughBlockSchema,
  SubmitAssessmentRequestSchema,
  SubmitWarmupRequestSchema,
  UiWsMessageSchema,
  WarmupResponseSchema,
  WsBridgeStatusResponseSchema,
  WsMessageSchema,
} from "../index.js";

describe("MODULE_WEIGHTS", () => {
  it("sums exactly to 1.0", () => {
    const sum =
      MODULE_WEIGHTS.feynman +
      MODULE_WEIGHTS.labs +
      MODULE_WEIGHTS.posttest +
      MODULE_WEIGHTS.capstone;
    expect(sum).toBeCloseTo(1.0, 10);
  });
});

describe("WsMessageSchema", () => {
  const sampleSnapshot = {
    file: "src/parser.mjs",
    languageId: "javascript",
    cursorLine: 12,
    selectedRange: [10, 15] as [number, number],
    codeSlice: {
      startLine: 1,
      endLine: 20,
      content: "1: export function parse() {}",
    },
    diagnostics: [
      {
        line: 12,
        severity: "error" as const,
        source: "ts",
        message: "Unexpected token",
      },
    ],
    lastTerminalLog: "AssertionError: expected 200",
  };

  it("validates all 8 WebSocket message types", () => {
    const messages = [
      {
        type: "HELLO",
        token: "secret-token",
        workspacePath: "/workspace/learnforge",
        activeModule: "sample-http",
      },
      {
        type: "LAUNCH_LAB",
        requestId: "req-1",
        moduleId: "sample-http",
        labId: "lab-0-raw-http-parser",
        labType: "web",
        starterArchiveUrl: "http://localhost:3000/api/labs/sample-http/lab-0/starter",
      },
      { type: "LAUNCH_ACK", requestId: "req-1", ok: true },
      { type: "REQUEST_SNAPSHOT", requestId: "req-2" },
      { type: "SNAPSHOT_RESPONSE", requestId: "req-2", payload: sampleSnapshot },
      {
        type: "TOOL_CALL",
        requestId: "req-3",
        tool: "read_lines",
        args: { path: "src/parser.mjs", startLine: 1, endLine: 40 },
      },
      { type: "TOOL_RESULT", requestId: "req-3", ok: true, data: "1: code" },
      { type: "ASK_FROM_EDITOR", prompt: "Why is this failing?", snapshot: sampleSnapshot },
    ];

    for (const msg of messages) {
      expect(WsMessageSchema.safeParse(msg).success).toBe(true);
    }
  });

  it("rejects invalid WS message types and invalid severity", () => {
    expect(WsMessageSchema.safeParse({ type: "UNKNOWN" }).success).toBe(false);
    expect(WsMessageSchema.safeParse({ type: "REQUEST_SNAPSHOT" }).success).toBe(false);
    expect(
      WsMessageSchema.safeParse({
        type: "SNAPSHOT_RESPONSE",
        requestId: "req-9",
        payload: {
          ...sampleSnapshot,
          diagnostics: [{ line: 1, severity: "info", source: "ts", message: "bad" }],
        },
      }).success,
    ).toBe(false);
  });
});

describe("Curriculum Schemas", () => {
  it("validates LearningPathSchema and rejects non-kebab IDs", () => {
    const valid = LearningPathSchema.safeParse({
      id: "sample",
      title: "Sample Path",
      description: "Minimal path",
      milestones: [
        {
          id: "m1-foundations",
          title: "Milestone 1",
          modules: ["sample-http"],
        },
      ],
    });
    expect(valid.success).toBe(true);

    const invalid = LearningPathSchema.safeParse({
      id: "Sample_Bad",
      title: "Bad Path",
      description: "Invalid id",
      milestones: [{ id: "m1", title: "M1", modules: ["sample-http"] }],
    });
    expect(invalid.success).toBe(false);
  });

  it("validates ModuleSchema with all 3 unit types", () => {
    const valid = ModuleSchema.safeParse({
      id: "sample-http",
      title: "HTTP Fundamentals",
      domain: "web",
      difficulty: "beginner",
      estimated_hours: 3,
      prerequisites: [],
      pass_thresholds: {
        pretest_skip_score: 80,
        posttest_pass_score: 80,
      },
      units: [
        {
          id: "lesson-1-http",
          type: "feynman",
          file: "lessons/01-http.md",
          feynman_prompt: "Explain TCP framing.",
        },
        {
          id: "lab-0-raw-http",
          type: "lab",
          level: "under_the_hood",
          lab_runtime: "web",
          title: "Raw HTTP Parser",
        },
        {
          id: "capstone-http",
          type: "capstone",
          lab_runtime: "web",
          title: "HTTP Echo Server",
          grill_me_focus: ["Why handle partial chunks?"],
        },
      ],
    });
    expect(valid.success).toBe(true);
  });

  it("rejects out-of-range pass thresholds", () => {
    const invalid = ModuleSchema.safeParse({
      id: "sample-http",
      title: "HTTP",
      domain: "web",
      difficulty: "beginner",
      estimated_hours: 2,
      pass_thresholds: { pretest_skip_score: 120, posttest_pass_score: 80 },
      units: [
        {
          id: "lesson-1",
          type: "feynman",
          file: "lessons/01.md",
          feynman_prompt: "Explain",
        },
      ],
    });
    expect(invalid.success).toBe(false);
  });

  it("validates CapstoneRubricSchema and StepThroughBlockSchema", () => {
    expect(
      CapstoneRubricSchema.safeParse({
        module_id: "sample-http",
        pass_criteria: ["Handles partial frames"],
        grill_me_questions: ["Why use Content-Length?"],
      }).success,
    ).toBe(true);

    expect(
      StepThroughBlockSchema.safeParse({
        title: "HTTP Request Framing",
        steps: [
          {
            label: "1. Buffer Chunk",
            state: "buf = 'GET / HTTP/1.1\\r\\n'",
            note: "Header terminator not received yet.",
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("validates custom question overlay contracts and rejects duplicate IDs in an import batch", () => {
    const validImport = ImportCustomQuestionsRequestSchema.safeParse({
      testType: "pretest",
      mode: "merge",
      questions: [
        {
          id: "custom-q1",
          kind: "config_fix",
          prompt: "Fill the WAL pragma.",
          template_with_blank: "PRAGMA journal_mode = ____;",
          accepted_patterns: ["^WAL$"],
          explanation: "WAL enables concurrent reads.",
        },
      ],
    });
    expect(validImport.success).toBe(true);

    const dupImport = ImportCustomQuestionsRequestSchema.safeParse({
      testType: "posttest",
      questions: [
        {
          id: "dup-id",
          kind: "config_fix",
          prompt: "Q1",
          template_with_blank: "a = ____",
          accepted_patterns: ["^1$"],
          explanation: "One",
        },
        {
          id: "dup-id",
          kind: "config_fix",
          prompt: "Q2",
          template_with_blank: "b = ____",
          accepted_patterns: ["^2$"],
          explanation: "Two",
        },
      ],
    });
    expect(dupImport.success).toBe(false);

    expect(
      ImportCustomQuestionsRequestSchema.safeParse({
        testType: "pretest",
        questions: [],
      }).success,
    ).toBe(false);

    expect(
      CustomQuestionsOverviewResponseSchema.safeParse({
        modules: [
          {
            moduleId: "sample-http",
            title: "Sample HTTP",
            domain: "web",
            basePretestCount: 4,
            customPretestCount: 2,
            basePosttestCount: 4,
            customPosttestCount: 1,
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      ModuleCustomQuestionsResponseSchema.safeParse({
        moduleId: "sample-http",
        testType: "pretest",
        baseCount: 4,
        customCount: 1,
        mergedCount: 5,
        baseQuestions: [],
        customQuestions: [
          {
            id: 1,
            moduleId: "sample-http",
            testType: "pretest",
            questionId: "custom-q1",
            question: {
              id: "custom-q1",
              kind: "config_fix",
              prompt: "Fill pragma",
              template_with_blank: "PRAGMA journal_mode = ____;",
              accepted_patterns: ["^WAL$"],
              explanation: "WAL mode",
            },
            overridesBase: false,
            createdAt: 1700000000000,
            updatedAt: 1700000000000,
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      ImportCustomQuestionsResponseSchema.safeParse({
        ok: true,
        moduleId: "sample-http",
        testType: "pretest",
        importedCount: 1,
        createdCount: 1,
        updatedCount: 0,
        replacedCount: 0,
        totalCustomCount: 1,
        totalMergedCount: 5,
      }).success,
    ).toBe(true);

    expect(
      DeleteCustomQuestionResponseSchema.safeParse({
        ok: true,
        deletedCount: 1,
        totalCustomCount: 0,
        totalMergedCount: 4,
      }).success,
    ).toBe(true);
  });
});

describe("Assessment Schemas", () => {
  it("validates all 4 interactive question kinds inside AssessmentFileSchema", () => {
    const result = AssessmentFileSchema.safeParse({
      module_id: "sample-http",
      test_type: "pretest",
      questions: [
        {
          id: "q1",
          kind: "spot_the_bug",
          prompt: "Find the framing bug",
          language: "javascript",
          code: "const parts = chunk.toString().split('\\n');\nconst [method, path] = parts[0].split(' ');",
          correct_lines: [1],
          explanation: "HTTP uses CRLF and a chunk may be incomplete.",
        },
        {
          id: "q2",
          kind: "parsons_order",
          prompt: "Order the HTTP parsing steps",
          items: [
            { id: "a", text: "Find CRLFCRLF terminator" },
            { id: "b", text: "Parse request line" },
            { id: "c", text: "Read Content-Length bytes" },
          ],
          correct_order: ["a", "b", "c"],
          explanation: "Headers must finish before body length is known.",
        },
        {
          id: "q3",
          kind: "config_fix",
          prompt: "Complete the HTTP/1.1 header terminator check",
          template_with_blank: "const idx = buffer.indexOf(____);",
          accepted_patterns: ["^['\"]\\\\r\\\\n\\\\r\\\\n['\"]$"],
          explanation: "HTTP headers end with double CRLF.",
        },
        {
          id: "q4",
          kind: "scenario_choice",
          prompt: "What happens if a POST omits Content-Length and Transfer-Encoding?",
          options: [
            { id: "opt-a", text: "Server assumes zero-length body or rejects with 411" },
            { id: "opt-b", text: "Server reads forever until process crashes" },
          ],
          correct_option_id: "opt-a",
          explanation: "RFC 9112 requires framing headers for request bodies.",
        },
      ],
    });
    expect(result.success).toBe(true);
  });

  it("rejects out-of-range spot_the_bug line numbers", () => {
    const res = AssessmentQuestionSchema.safeParse({
      id: "q1",
      kind: "spot_the_bug",
      prompt: "Find bug",
      language: "js",
      code: "line1\nline2",
      correct_lines: [3],
      explanation: "Invalid line 3",
    });
    expect(res.success).toBe(false);
  });

  it("rejects mismatched parsons_order IDs", () => {
    const res = AssessmentQuestionSchema.safeParse({
      id: "q2",
      kind: "parsons_order",
      prompt: "Order steps",
      items: [
        { id: "a", text: "A" },
        { id: "b", text: "B" },
      ],
      correct_order: ["a", "c"],
      explanation: "Bad ID",
    });
    expect(res.success).toBe(false);
  });

  it("rejects invalid regex in config_fix accepted_patterns", () => {
    const res = AssessmentQuestionSchema.safeParse({
      id: "q3",
      kind: "config_fix",
      prompt: "Fix regex",
      template_with_blank: "x = ____",
      accepted_patterns: ["[unclosed"],
      explanation: "Broken regex",
    });
    expect(res.success).toBe(false);
  });

  it("rejects unknown correct_option_id in scenario_choice", () => {
    const res = AssessmentQuestionSchema.safeParse({
      id: "q4",
      kind: "scenario_choice",
      prompt: "Pick",
      options: [
        { id: "a", text: "A" },
        { id: "b", text: "B" },
      ],
      correct_option_id: "z",
      explanation: "Missing option",
    });
    expect(res.success).toBe(false);
  });

  it("rejects duplicate question IDs in AssessmentFileSchema", () => {
    const res = AssessmentFileSchema.safeParse({
      module_id: "sample-http",
      test_type: "posttest",
      questions: [
        {
          id: "dup",
          kind: "scenario_choice",
          prompt: "Q1",
          options: [
            { id: "a", text: "A" },
            { id: "b", text: "B" },
          ],
          correct_option_id: "a",
          explanation: "Exp",
        },
        {
          id: "dup",
          kind: "scenario_choice",
          prompt: "Q2",
          options: [
            { id: "a", text: "A" },
            { id: "b", text: "B" },
          ],
          correct_option_id: "b",
          explanation: "Exp",
        },
      ],
    });
    expect(res.success).toBe(false);
  });
});

describe("API Payload Schemas", () => {
  it("validates PathProgressResponseSchema", () => {
    const res = PathProgressResponseSchema.safeParse({
      pathId: "sample",
      title: "Sample Path",
      percentDone: 30,
      percentRemaining: 70,
      milestones: [
        {
          milestoneId: "m1-http",
          title: "Milestone 1",
          percentDone: 30,
          completedModules: 0,
          totalModules: 1,
        },
      ],
      remaining: {
        modules: 1,
        feynmanGates: 0,
        labs: 1,
        posttests: 1,
        capstones: 1,
      },
      skillMap: [
        {
          moduleId: "sample-http",
          title: "HTTP",
          domain: "web",
          difficulty: "beginner",
          state: "in_progress",
          percentDone: 30,
          prerequisites: [],
        },
      ],
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.edges).toEqual([]);
      expect(res.data.timeline).toEqual([]);
    }

    const withTimelineAndEdges = PathProgressResponseSchema.safeParse({
      pathId: "sample",
      title: "Sample Path",
      percentDone: 50,
      percentRemaining: 50,
      milestones: [
        {
          milestoneId: "m1-http",
          title: "Milestone 1",
          percentDone: 50,
          completedModules: 0,
          totalModules: 1,
        },
      ],
      remaining: {
        modules: 1,
        feynmanGates: 0,
        labs: 0,
        posttests: 1,
        capstones: 1,
      },
      skillMap: [
        {
          moduleId: "sample-http",
          title: "HTTP",
          domain: "web",
          difficulty: "intermediate",
          state: "in_progress",
          percentDone: 50,
          prerequisites: [],
        },
      ],
      edges: [{ id: "core->sample-http", source: "core", target: "sample-http" }],
      timeline: [
        {
          id: 1,
          moduleId: "sample-http",
          unitId: "posttest",
          eventType: "posttest_passed",
          meta: { score: 100 },
          createdAt: 1700000000000,
        },
      ],
    });
    expect(withTimelineAndEdges.success).toBe(true);

    const invalidDifficultyNode = PathProgressResponseSchema.safeParse({
      pathId: "sample",
      title: "Sample Path",
      percentDone: 0,
      percentRemaining: 100,
      milestones: [],
      remaining: {
        modules: 1,
        feynmanGates: 1,
        labs: 1,
        posttests: 1,
        capstones: 1,
      },
      skillMap: [
        {
          moduleId: "sample-http",
          title: "HTTP",
          domain: "web",
          difficulty: "expert",
          state: "in_progress",
          percentDone: 0,
          prerequisites: [],
        },
      ],
    });
    expect(invalidDifficultyNode.success).toBe(false);
  });

  it("validates public assessment, mistake log CRUD, and warmup schemas", () => {
    expect(
      PublicAssessmentResponseSchema.safeParse({
        moduleId: "sample-http",
        testType: "pretest",
        questions: [
          {
            id: "q1",
            kind: "spot_the_bug",
            prompt: "Find bug",
            language: "js",
            code: "const a = 1;",
          },
          {
            id: "q2",
            kind: "config_fix",
            prompt: "Fix status",
            template_with_blank: "HTTP/1.1 ____",
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      CreateMistakeLogRequestSchema.safeParse({
        moduleId: "sample-http",
        domain: "web",
        topicTag: "tcp-framing",
        symptom: "Truncated payload",
        rootCause: "Used string length instead of byte length",
        takeaway: "Use Buffer.byteLength",
      }).success,
    ).toBe(true);

    expect(
      WarmupResponseSchema.safeParse({
        items: [
          {
            itemId: "mistake:1",
            source: "mistake_log",
            mistake: {
              id: 1,
              moduleId: "sample-http",
              domain: "web",
              topicTag: "tcp-framing",
              symptom: "Truncated payload",
              rootCause: "Used string length",
              takeaway: "Use Buffer.byteLength",
              reviewCnt: 0,
              lastReview: null,
              createdAt: 1700000000000,
            },
          },
        ],
        totalAvailable: 1,
      }).success,
    ).toBe(true);

    const parsedSubmit = SubmitWarmupRequestSchema.safeParse({
      reviewedMistakeIds: [1],
    });
    expect(parsedSubmit.success).toBe(true);
    if (parsedSubmit.success) {
      expect(parsedSubmit.data.answers).toEqual([]);
    }
  });

  it("validates SubmitAssessmentRequestSchema, ChatMessageRequestSchema, Webhook, and ML Report", () => {
    expect(
      SubmitAssessmentRequestSchema.safeParse({
        moduleId: "sample-http",
        testType: "pretest",
        answers: [
          { questionId: "q1", kind: "spot_the_bug", selectedLines: [1] },
          { questionId: "q2", kind: "parsons_order", orderedIds: ["a", "b"] },
          { questionId: "q3", kind: "config_fix", value: "'\\r\\n\\r\\n'" },
          { questionId: "q4", kind: "scenario_choice", selectedOptionId: "opt-a" },
        ],
      }).success,
    ).toBe(true);

    expect(
      ChatMessageRequestSchema.safeParse({
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Why does my header parser fail?",
        requestedHintLevel: 2,
      }).success,
    ).toBe(true);

    expect(
      GitHubGradeWebhookPayloadSchema.safeParse({
        module_id: "sample-http",
        unit_id: "lab-0-raw-http-parser",
        status: "passed",
        commit_sha: "abc1234",
        log_tail: "ALL TESTS PASSED",
      }).success,
    ).toBe(true);

    expect(
      GitHubGradeWebhookPayloadSchema.safeParse({
        module_id: "sample-http",
        unit_id: "lab-0-raw-http-parser",
        status: "passed",
        commit_sha: "not-a-sha!",
      }).success,
    ).toBe(false);

    expect(
      MlLabReportPayloadSchema.safeParse({
        module_id: "ml-gradient-descent",
        unit_id: "lab-1-gd",
        metrics: { f1: 0.86, rmse: 0.14 },
        split_meta: {
          train_rows: 800,
          val_rows: 200,
          scaler_fit_on_train_only: true,
          no_target_leakage: true,
        },
      }).success,
    ).toBe(true);
  });

  it("validates Phase 3 UI WS and REST/WS bridge schemas", () => {
    const editorAskEvent = {
      id: "ask-1",
      prompt: "Why does line 4 throw TypeError?",
      snapshot: {
        file: "modules/sample-http/lab-0-raw-http-parser/parser.mjs",
        languageId: "javascript",
        cursorLine: 4,
        selectedRange: null,
        codeSlice: { startLine: 1, endLine: 10, content: "1: export function parse() {}" },
        diagnostics: [
          { line: 4, severity: "error" as const, source: "ts", message: "Cannot find name" },
        ],
        lastTerminalLog: "TypeError: x is not a function",
      },
      receivedAt: 1700000001000,
    };

    expect(
      UiWsMessageSchema.safeParse({
        type: "WS_STATUS",
        connected: true,
        workspacePath: "/workspace/learnforge",
        activeModule: "sample-http",
        connectedAt: 1700000000000,
        lastAskFromEditor: editorAskEvent,
        timestamp: 1700000002000,
      }).success,
    ).toBe(true);

    expect(
      UiWsMessageSchema.safeParse({
        type: "EDITOR_ASK_RECEIVED",
        event: editorAskEvent,
      }).success,
    ).toBe(true);

    expect(
      WsBridgeStatusResponseSchema.safeParse({
        connected: false,
        workspacePath: null,
        activeModule: null,
        connectedAt: null,
        lastAskFromEditor: null,
      }).success,
    ).toBe(true);

    expect(
      LabStarterArchiveSchema.safeParse({
        moduleId: "sample-http",
        labId: "lab-0-raw-http-parser",
        labType: "web",
        mainFile: "parser.mjs",
        files: [{ path: "parser.mjs", contentBase64: "ZXhwb3J0IHt9" }],
      }).success,
    ).toBe(true);

    expect(
      BridgeSnapshotResponseSchema.safeParse({
        ok: true,
        requestId: "req-snap-1",
        connected: true,
        timedOut: false,
        snapshot: editorAskEvent.snapshot,
      }).success,
    ).toBe(true);

    const parsedToolReq = BridgeToolCallRequestSchema.parse({
      tool: "search_workspace",
      args: { query: "parseHttpRequest" },
    });
    expect(parsedToolReq.tool).toBe("search_workspace");

    expect(
      BridgeToolCallResponseSchema.safeParse({
        ok: false,
        requestId: null,
        connected: false,
        timedOut: false,
        data: null,
        error: "VS Code extension is offline",
      }).success,
    ).toBe(true);
  });

  it("validates LocaleSchema and bilingual optional *_id curriculum/assessment/API fields", () => {
    expect(DEFAULT_LOCALE).toBe("id");
    expect(LocaleSchema.safeParse("id").success).toBe(true);
    expect(LocaleSchema.safeParse("en").success).toBe(true);
    expect(LocaleSchema.safeParse("fr").success).toBe(false);

    const parsedPath = LearningPathSchema.parse({
      id: "sample",
      title: "Sample Path",
      title_id: "Jalur Contoh",
      description: "Desc",
      description_id: "Deskripsi",
      milestones: [
        {
          id: "m1",
          title: "Milestone 1",
          title_id: "Tahap 1",
          modules: ["sample-http"],
        },
      ],
    });
    expect(parsedPath.title_id).toBe("Jalur Contoh");
    expect(parsedPath.milestones[0]?.title_id).toBe("Tahap 1");

    const parsedMod = ModuleSchema.parse({
      id: "sample-http",
      title: "HTTP",
      title_id: "Dasar HTTP",
      domain: "web",
      difficulty: "beginner",
      estimated_hours: 3,
      pass_thresholds: { pretest_skip_score: 80, posttest_pass_score: 80 },
      units: [
        {
          id: "lesson-1",
          type: "feynman",
          title: "Lesson 1",
          title_id: "Pelajaran 1",
          file: "lessons/01.md",
          file_id: "lessons/01.id.md",
          feynman_prompt: "Explain",
          feynman_prompt_id: "Jelaskan",
        },
        {
          id: "lab-0",
          type: "lab",
          level: "under_the_hood",
          lab_runtime: "web",
          title: "Lab 0",
          title_id: "Lab 0 ID",
        },
        {
          id: "capstone-1",
          type: "capstone",
          lab_runtime: "web",
          title: "Capstone",
          title_id: "Proyek Akhir",
          grill_me_focus: ["Q1"],
          grill_me_focus_id: ["P1"],
        },
      ],
    });
    expect(parsedMod.title_id).toBe("Dasar HTTP");

    const parsedRubric = CapstoneRubricSchema.parse({
      module_id: "sample-http",
      pass_criteria: ["Pass"],
      pass_criteria_id: ["Lulus"],
      grill_me_questions: ["Why?"],
      grill_me_questions_id: ["Mengapa?"],
    });
    expect(parsedRubric.pass_criteria_id).toEqual(["Lulus"]);

    const parsedAssessment = AssessmentFileSchema.parse({
      module_id: "sample-http",
      test_type: "pretest",
      questions: [
        {
          id: "q1",
          kind: "scenario_choice",
          prompt: "Choose",
          prompt_id: "Pilih",
          options: [
            { id: "a", text: "A", text_id: "Pilihan A" },
            { id: "b", text: "B", text_id: "Pilihan B" },
          ],
          correct_option_id: "a",
          explanation: "Because A",
          explanation_id: "Karena A",
        },
      ],
    });
    expect(parsedAssessment.questions[0]?.prompt_id).toBe("Pilih");

    expect(
      SubmitAssessmentRequestSchema.safeParse({
        moduleId: "sample-http",
        testType: "pretest",
        locale: "id",
        answers: [
          { questionId: "q1", kind: "scenario_choice", selectedOptionId: "a" },
        ],
      }).success,
    ).toBe(true);

    expect(
      SubmitWarmupRequestSchema.safeParse({
        reviewedMistakeIds: [1],
        locale: "id",
      }).success,
    ).toBe(true);

    expect(
      ChatMessageRequestSchema.safeParse({
        moduleId: "sample-http",
        unitId: "lab-0",
        mode: "tutor",
        message: "Kenapa error?",
        locale: "id",
      }).success,
    ).toBe(true);

    expect(
      AuthLoginRequestSchema.safeParse({
        username: "admin",
        password: "secret-password",
      }).success,
    ).toBe(true);
    expect(
      AuthLoginRequestSchema.safeParse({
        username: "   ",
        password: "secret",
      }).success,
    ).toBe(false);
    expect(
      AuthStatusResponseSchema.safeParse({
        authenticated: true,
        username: "admin",
      }).success,
    ).toBe(true);
    expect(
      ChangePasswordRequestSchema.safeParse({
        currentPassword: "old-password",
        newPassword: "new-password-123",
      }).success,
    ).toBe(true);
    expect(
      ChangePasswordRequestSchema.safeParse({
        currentPassword: "old-password",
        newPassword: "short",
      }).success,
    ).toBe(false);
    expect(
      ChangePasswordResponseSchema.safeParse({
        ok: true,
        username: "admin",
      }).success,
    ).toBe(true);
  });

  it("validates Phase 4 ML thresholds, webhook/ML report responses, and extended chat payloads", () => {
    expect(MlMetricRuleSchema.safeParse({ min: 0.75, max: 0.95 }).success).toBe(true);
    expect(MlMetricRuleSchema.safeParse({ max: 0.4 }).success).toBe(true);
    expect(MlMetricRuleSchema.safeParse({}).success).toBe(false);
    expect(MlMetricRuleSchema.safeParse({ min: 0.9, max: 0.5 }).success).toBe(false);

    const parsedMlModule = ModuleSchema.parse({
      id: "ml-test",
      title: "ML Test",
      domain: "ml",
      difficulty: "intermediate",
      estimated_hours: 4,
      pass_thresholds: { pretest_skip_score: 80, posttest_pass_score: 80 },
      units: [
        {
          id: "lab-0-ml",
          type: "lab",
          level: "under_the_hood",
          lab_runtime: "ml",
          title: "ML Lab 0",
          ml_thresholds: {
            val_f1: { min: 0.78, max: 0.95 },
            val_loss: { max: 0.45 },
          },
        },
      ],
    });
    const firstUnit = parsedMlModule.units[0];
    expect(firstUnit?.type === "lab" ? firstUnit.ml_thresholds?.val_f1?.min : undefined).toBe(0.78);

    expect(
      GitHubGradeWebhookResponseSchema.safeParse({
        ok: true,
        moduleId: "sample-http",
        unitId: "capstone-http",
        unitType: "capstone",
        passed: true,
        status: "passed",
        commitSha: "abcdef1234567",
        grillMeUnlocked: true,
      }).success,
    ).toBe(true);

    expect(
      MlLabReportResponseSchema.safeParse({
        ok: true,
        moduleId: "ml-gradient-descent-eval",
        unitId: "lab-1-clean-split-and-eval",
        unitType: "lab",
        passed: false,
        status: "in_progress",
        failures: ["Metric val_f1=0.65 is below minimum 0.82"],
        metricsEvaluated: { val_f1: 0.65 },
        grillMeUnlocked: false,
      }).success,
    ).toBe(true);

    expect(
      ChatMessageResponseSchema.safeParse({
        sessionId: "sess-1",
        mode: "tutor",
        reply: "Check line 3.",
        hintLevel: 2,
        snapshotUsed: true,
        toolCallsUsed: ["read_lines"],
        mistakeLogged: true,
        unitStatus: "in_progress",
      }).success,
    ).toBe(true);

    expect(
      ChatSessionDetailResponseSchema.safeParse({
        sessionId: "sess-1",
        moduleId: "sample-http",
        unitId: "lab-0",
        mode: "tutor",
        hintLevel: 2,
        createdAt: 1700000000000,
        messages: [
          {
            id: 1,
            role: "user",
            content: "Why does it fail?",
            snapshotMeta: { file: "src/parser.mjs", cursorLine: 3 },
            createdAt: 1700000000001,
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("validates custom question overlay contracts and rejects duplicate IDs in an import batch", () => {
    const validImport = ImportCustomQuestionsRequestSchema.safeParse({
      testType: "pretest",
      mode: "merge",
      questions: [
        {
          id: "custom-q1",
          kind: "config_fix",
          prompt: "Fill the WAL pragma.",
          template_with_blank: "PRAGMA journal_mode = ____;",
          accepted_patterns: ["^WAL$"],
          explanation: "WAL enables concurrent reads.",
        },
      ],
    });
    expect(validImport.success).toBe(true);

    const dupImport = ImportCustomQuestionsRequestSchema.safeParse({
      testType: "posttest",
      questions: [
        {
          id: "dup-id",
          kind: "config_fix",
          prompt: "Q1",
          template_with_blank: "a = ____",
          accepted_patterns: ["^1$"],
          explanation: "One",
        },
        {
          id: "dup-id",
          kind: "config_fix",
          prompt: "Q2",
          template_with_blank: "b = ____",
          accepted_patterns: ["^2$"],
          explanation: "Two",
        },
      ],
    });
    expect(dupImport.success).toBe(false);

    expect(
      ImportCustomQuestionsRequestSchema.safeParse({
        testType: "pretest",
        questions: [],
      }).success,
    ).toBe(false);

    expect(
      CustomQuestionsOverviewResponseSchema.safeParse({
        modules: [
          {
            moduleId: "sample-http",
            title: "Sample HTTP",
            domain: "web",
            basePretestCount: 4,
            customPretestCount: 2,
            basePosttestCount: 4,
            customPosttestCount: 1,
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      ModuleCustomQuestionsResponseSchema.safeParse({
        moduleId: "sample-http",
        testType: "pretest",
        baseCount: 4,
        customCount: 1,
        mergedCount: 5,
        baseQuestions: [],
        customQuestions: [
          {
            id: 1,
            moduleId: "sample-http",
            testType: "pretest",
            questionId: "custom-q1",
            question: {
              id: "custom-q1",
              kind: "config_fix",
              prompt: "Fill pragma",
              template_with_blank: "PRAGMA journal_mode = ____;",
              accepted_patterns: ["^WAL$"],
              explanation: "WAL mode",
            },
            overridesBase: false,
            createdAt: 1700000000000,
            updatedAt: 1700000000000,
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      ImportCustomQuestionsResponseSchema.safeParse({
        ok: true,
        moduleId: "sample-http",
        testType: "pretest",
        importedCount: 1,
        createdCount: 1,
        updatedCount: 0,
        replacedCount: 0,
        totalCustomCount: 1,
        totalMergedCount: 5,
      }).success,
    ).toBe(true);

    expect(
      DeleteCustomQuestionResponseSchema.safeParse({
        ok: true,
        deletedCount: 1,
        totalCustomCount: 0,
        totalMergedCount: 4,
      }).success,
    ).toBe(true);
  });
});
