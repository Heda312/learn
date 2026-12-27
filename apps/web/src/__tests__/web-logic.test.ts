import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AssessmentFileSchema,
  DEFAULT_LOCALE,
  type LearningEventItem,
  type PublicAssessmentQuestion,
  type SkillMapEdge,
  type SkillMapNode,
} from "@learnforge/shared";
import {
  buildInitialAnswerMap,
  collectCompleteAnswers,
  createShuffledParsonsOrder,
  isQuestionAnswered,
  moveOrderedItem,
  toggleSelectedLine,
} from "../lib/assessmentState.js";
import {
  buildExampleQuestionsTemplate,
  parseLineNumbersInput,
  parseUploadedQuestionsJson,
} from "../lib/customQuestions.js";
import {
  buildActivityHeatmap,
  countToIntensity,
  formatLocalDateKey,
} from "../lib/heatmap.js";
import {
  buildSkillMapLayout,
  countSkillMapDifficulties,
} from "../lib/skillMapLayout.js";
import { normalizeMarkdownMath } from "../lib/markdownMath.js";
import { parseStepThroughBlock } from "../lib/stepThrough.js";
import {
  getMermaidThemeVariables,
  getSkillMapThemePalette,
  resolveInitialTheme,
} from "../lib/theme.js";
import { I18nProvider } from "../context/I18nContext.js";
import { InlineMarkdown, LessonMarkdown } from "../components/LessonMarkdown.js";
import { translations } from "../i18n/translations.js";

describe("apps/web pure logic modules", () => {
  it("computes topological Skill Map DAG columns and edge styling", () => {
    const skillNodes: SkillMapNode[] = [
      {
        moduleId: "core-tcp",
        title: "TCP Foundations",
        domain: "network",
        difficulty: "beginner",
        state: "mastered",
        percentDone: 100,
        prerequisites: [],
      },
      {
        moduleId: "sample-http",
        title: "HTTP Framing",
        domain: "web",
        difficulty: "intermediate",
        state: "in_progress",
        percentDone: 50,
        prerequisites: ["core-tcp"],
      },
      {
        moduleId: "net-proxy",
        title: "Reverse Proxy",
        domain: "network",
        difficulty: "advanced",
        state: "locked",
        percentDone: 0,
        prerequisites: ["sample-http"],
      },
    ];
    const skillEdges: SkillMapEdge[] = [
      { id: "core-tcp->sample-http", source: "core-tcp", target: "sample-http" },
      { id: "sample-http->net-proxy", source: "sample-http", target: "net-proxy" },
    ];

    const layout = buildSkillMapLayout(skillNodes, skillEdges);
    expect(layout.nodes).toHaveLength(3);
    expect(layout.edges).toHaveLength(2);

    const tcp = layout.nodes.find((n) => n.id === "core-tcp");
    const http = layout.nodes.find((n) => n.id === "sample-http");
    const proxy = layout.nodes.find((n) => n.id === "net-proxy");

    expect(tcp).toBeDefined();
    expect(http).toBeDefined();
    expect(proxy).toBeDefined();
    expect(tcp?.data.difficulty).toBe("beginner");
    expect(http?.data.difficulty).toBe("intermediate");
    expect(proxy?.data.difficulty).toBe("advanced");
    expect(tcp?.data.dimmed).toBe(false);
    expect(tcp?.data.highlighted).toBe(false);
    expect((tcp?.position.x ?? 0) < (http?.position.x ?? 0)).toBe(true);
    expect((http?.position.x ?? 0) < (proxy?.position.x ?? 0)).toBe(true);

    const completedEdge = layout.edges.find(
      (e) => e.id === "core-tcp->sample-http",
    );
    expect(completedEdge?.style?.stroke).toBe("#10b981");
    expect(completedEdge?.style?.opacity).toBe(1);

    expect(countSkillMapDifficulties(skillNodes)).toEqual({
      beginner: 1,
      intermediate: 1,
      advanced: 1,
    });

    const filteredLayout = buildSkillMapLayout(skillNodes, skillEdges, {
      difficultyFilter: "intermediate",
    });
    const fTcp = filteredLayout.nodes.find((n) => n.id === "core-tcp");
    const fHttp = filteredLayout.nodes.find((n) => n.id === "sample-http");
    const fProxy = filteredLayout.nodes.find((n) => n.id === "net-proxy");

    expect(fTcp?.data.dimmed).toBe(true);
    expect(fTcp?.data.highlighted).toBe(false);
    expect(fHttp?.data.dimmed).toBe(false);
    expect(fHttp?.data.highlighted).toBe(true);
    expect(fProxy?.data.dimmed).toBe(true);
    expect(fProxy?.data.highlighted).toBe(false);
    expect(filteredLayout.edges.every((e) => e.style?.opacity === 0.25)).toBe(
      true,
    );
    expect(filteredLayout.edges.every((e) => e.animated === false)).toBe(true);

    expect(translations.id.difficulties).toEqual({
      beginner: "Pemula",
      intermediate: "Menengah",
      advanced: "Lanjutan",
    });
    expect(translations.en.difficulties).toEqual({
      beginner: "Beginner",
      intermediate: "Intermediate",
      advanced: "Advanced",
    });
  });

  it("aggregates learning_events into a factual daily activity heatmap", () => {
    const now = new Date(2026, 11, 26, 12, 0, 0);
    const yesterday = new Date(2026, 11, 25, 15, 30, 0);
    const events: LearningEventItem[] = [
      {
        id: 1,
        moduleId: "sample-http",
        unitId: "posttest",
        eventType: "posttest_passed",
        meta: { score: 100 },
        createdAt: now.getTime(),
      },
      {
        id: 2,
        moduleId: "sample-http",
        unitId: "warmup",
        eventType: "warmup_done",
        meta: null,
        createdAt: now.getTime() - 1000,
      },
      {
        id: 3,
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        eventType: "lab_passed",
        meta: null,
        createdAt: yesterday.getTime(),
      },
    ];

    const grid = buildActivityHeatmap(events, { weeks: 4, now });
    expect(grid.weeks).toHaveLength(4);
    expect(grid.totalEventsInRange).toBe(3);
    expect(grid.activeDays).toBe(2);

    const todayKey = formatLocalDateKey(now);
    const allCells = grid.weeks.flatMap((w) => w.days);
    const todayCell = allCells.find((c) => c.dateKey === todayKey);
    expect(todayCell?.count).toBe(2);
    expect(todayCell?.intensity).toBe(2);
    expect(countToIntensity(0)).toBe(0);
    expect(countToIntensity(5)).toBe(4);
  });

  it("validates step-through fenced JSON via @learnforge/shared schema", () => {
    const validJson = JSON.stringify({
      title: "HTTP Framing",
      steps: [
        { label: "1. Buffer", state: "len=12", note: "Wait for CRLFCRLF" },
      ],
    });
    const okResult = parseStepThroughBlock(validJson);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.block.title).toBe("HTTP Framing");
      expect(okResult.block.steps).toHaveLength(1);
    }

    const badJson = parseStepThroughBlock("{ invalid json");
    expect(badJson.ok).toBe(false);

    const badSchema = parseStepThroughBlock(
      JSON.stringify({ title: "Empty", steps: [] }),
    );
    expect(badSchema.ok).toBe(false);
  });

  it("manages all 4 interactive assessment kinds and deterministic Parsons shuffle", () => {
    const questions: PublicAssessmentQuestion[] = [
      {
        id: "q1",
        kind: "spot_the_bug",
        prompt: "Pick buggy line",
        language: "javascript",
        code: "const a = 1;\nconst b = body.length;",
      },
      {
        id: "q2",
        kind: "parsons_order",
        prompt: "Order steps",
        items: [
          { id: "s1", text: "Step 1" },
          { id: "s2", text: "Step 2" },
          { id: "s3", text: "Step 3" },
        ],
      },
      {
        id: "q3",
        kind: "config_fix",
        prompt: "Fill delimiter",
        template_with_blank: "buf.indexOf(____)",
      },
      {
        id: "q4",
        kind: "scenario_choice",
        prompt: "Choose failure mode",
        options: [
          { id: "opt-a", text: "Buffer dropped" },
          { id: "opt-b", text: "TCP retries" },
        ],
      },
    ];

    const parsonsQuestion = questions[1];
    expect(parsonsQuestion?.kind).toBe("parsons_order");
    if (parsonsQuestion && parsonsQuestion.kind === "parsons_order") {
      const shuffled1 = createShuffledParsonsOrder(parsonsQuestion);
      const shuffled2 = createShuffledParsonsOrder(parsonsQuestion);
      expect(shuffled1).toEqual(shuffled2);
      expect(shuffled1).not.toEqual(["s1", "s2", "s3"]);
      expect([...shuffled1].sort()).toEqual(["s1", "s2", "s3"]);
    }

    const answers = buildInitialAnswerMap(questions);
    expect(isQuestionAnswered(questions[0]!, answers["q1"])).toBe(false);
    expect(isQuestionAnswered(questions[1]!, answers["q2"])).toBe(true);
    expect(isQuestionAnswered(questions[2]!, answers["q3"])).toBe(false);
    expect(isQuestionAnswered(questions[3]!, answers["q4"])).toBe(false);
    expect(collectCompleteAnswers(questions, answers)).toBeNull();

    answers["q1"] = {
      questionId: "q1",
      kind: "spot_the_bug",
      selectedLines: toggleSelectedLine([], 2),
    };
    answers["q2"] = {
      questionId: "q2",
      kind: "parsons_order",
      orderedIds: moveOrderedItem(["s2", "s1", "s3"], 1, 0),
    };
    answers["q3"] = {
      questionId: "q3",
      kind: "config_fix",
      value: "'\\r\\n\\r\\n'",
    };
    answers["q4"] = {
      questionId: "q4",
      kind: "scenario_choice",
      selectedOptionId: "opt-a",
    };

    const collected = collectCompleteAnswers(questions, answers);
    expect(collected).toHaveLength(4);
    expect(collected?.[0]).toEqual({
      questionId: "q1",
      kind: "spot_the_bug",
      selectedLines: [2],
    });
    expect(collected?.[1]).toEqual({
      questionId: "q2",
      kind: "parsons_order",
      orderedIds: ["s1", "s2", "s3"],
    });
  });

  it("supports localized Indonesian heatmap month labels and full EN/ID translation parity", () => {
    const decDate = new Date(2026, 11, 26, 12, 0, 0);
    const idGrid = buildActivityHeatmap([], {
      weeks: 20,
      now: decDate,
      locale: "id",
    });
    const enGrid = buildActivityHeatmap([], {
      weeks: 20,
      now: decDate,
      locale: "en",
    });

    const idMonths = idGrid.weeks
      .map((w) => w.monthLabel)
      .filter((m): m is string => m !== null);
    const enMonths = enGrid.weeks
      .map((w) => w.monthLabel)
      .filter((m): m is string => m !== null);

    expect(idMonths).toContain("Okt");
    expect(idMonths).toContain("Des");
    expect(enMonths).toContain("Oct");
    expect(enMonths).toContain("Dec");

    // Verify top-level translation namespaces match identically between id and en
    expect(DEFAULT_LOCALE).toBe("id");
    expect(Object.keys(translations.id).sort()).toEqual(
      Object.keys(translations.en).sort(),
    );
    expect(translations.id.common.pageTitle).toContain("Engineering Workbench");
    expect(translations.en.common.pageTitle).toContain("Workbench");
  });

  it("resolves Light/Dark theme modes and exposes matching Warm Tactile Voxel palettes", () => {
    expect(resolveInitialTheme("dark", false)).toBe("dark");
    expect(resolveInitialTheme("light", true)).toBe("light");
    expect(resolveInitialTheme(null, true)).toBe("dark");
    expect(resolveInitialTheme(undefined, false)).toBe("light");
    expect(resolveInitialTheme("invalid", true)).toBe("dark");

    const lightMermaid = getMermaidThemeVariables("light");
    const darkMermaid = getMermaidThemeVariables("dark");
    expect(lightMermaid.background).toBe("#FFFDF9");
    expect(lightMermaid.primaryTextColor).toBe("#4A3728");
    expect(darkMermaid.background).toBe("#1B140F");
    expect(darkMermaid.primaryTextColor).toBe("#F4EFE6");

    const lightMap = getSkillMapThemePalette("light");
    const darkMap = getSkillMapThemePalette("dark");
    expect(lightMap.completedEdgeStroke).toBe("#43B869");
    expect(darkMap.completedEdgeStroke).toBe("#69E0A3");

    const customLayout = buildSkillMapLayout(
      [
        {
          moduleId: "a",
          title: "A",
          domain: "web",
          difficulty: "beginner",
          state: "passed",
          percentDone: 100,
          prerequisites: [],
        },
        {
          moduleId: "b",
          title: "B",
          domain: "web",
          difficulty: "intermediate",
          state: "in_progress",
          percentDone: 20,
          prerequisites: ["a"],
        },
      ],
      [{ id: "a->b", source: "a", target: "b" }],
      { completedStroke: lightMap.completedEdgeStroke },
    );
    expect(customLayout.edges[0]?.style?.stroke).toBe("#43B869");
  });

  it("parses uploaded custom questions in all 4 JSON shapes and generates a valid 4-kind template", () => {
    const templateText = buildExampleQuestionsTemplate(
      "sample-http",
      "pretest",
    );
    const parsedFile = AssessmentFileSchema.safeParse(JSON.parse(templateText));
    expect(parsedFile.success).toBe(true);

    // 1. Full AssessmentFile JSON
    const fromFullFile = parseUploadedQuestionsJson(templateText);
    expect(fromFullFile.ok).toBe(true);
    if (fromFullFile.ok) {
      expect(fromFullFile.questions).toHaveLength(4);
      expect(fromFullFile.detectedModuleId).toBe("sample-http");
      expect(fromFullFile.detectedTestType).toBe("pretest");
    }

    // 2. Raw array of questions
    const rawArray = JSON.parse(templateText).questions;
    const fromArray = parseUploadedQuestionsJson(JSON.stringify(rawArray));
    expect(fromArray.ok).toBe(true);
    if (fromArray.ok) {
      expect(fromArray.questions).toHaveLength(4);
    }

    // 3. Wrapper `{ questions: [...] }`
    const fromWrapper = parseUploadedQuestionsJson(
      JSON.stringify({ questions: [rawArray[0]] }),
    );
    expect(fromWrapper.ok).toBe(true);
    if (fromWrapper.ok) {
      expect(fromWrapper.questions).toHaveLength(1);
    }

    // 4. Single question object
    const fromSingle = parseUploadedQuestionsJson(JSON.stringify(rawArray[2]));
    expect(fromSingle.ok).toBe(true);
    if (fromSingle.ok) {
      expect(fromSingle.questions).toHaveLength(1);
      expect(fromSingle.questions[0]?.kind).toBe("config_fix");
    }

    // Rejects invalid JSON, empty arrays, and duplicate IDs
    expect(parseUploadedQuestionsJson("{ bad json").ok).toBe(false);
    expect(parseUploadedQuestionsJson("[]").ok).toBe(false);
    const dupResult = parseUploadedQuestionsJson(
      JSON.stringify([rawArray[0], rawArray[0]]),
    );
    expect(dupResult.ok).toBe(false);
    if (!dupResult.ok) {
      expect(dupResult.errors.some((e) => e.includes("Duplicate"))).toBe(true);
    }

    expect(parseLineNumbersInput("5, 2, 5, abc, 0, 1")).toEqual([1, 2, 5]);
  });

  it("normalizes and renders LaTeX math with KaTeX while protecting currency, shell vars, and code blocks", () => {
    const mlSnippet = [
      "- **Gradien analitik:** Gradien dari BCE + $\\frac{\\lambda}{2n}\\|w\\|^2$ terhadap $w$ dan $b$ adalah:",
      "  - $\\nabla_w L = \\frac{1}{n} X^T (\\hat{p} - y) + \\frac{\\lambda}{n} w$",
      "  - $\\nabla_b L = \\frac{1}{n} \\sum_i (\\hat{p}_i - y_i)$",
    ].join("\n");

    expect(normalizeMarkdownMath(mlSnippet)).toBe(mlSnippet);

    // LLM-style \(...\) and \[...\] delimiters normalize cleanly
    const llmReply =
      "Rumus sigmoid \\(\\sigma(z) = \\frac{1}{1 + e^{-z}}\\) dan:\n\\[\\nabla_w L = \\frac{1}{n} X^T (\\hat{p} - y)\\]";
    const normalizedLlm = normalizeMarkdownMath(llmReply);
    expect(normalizedLlm).toContain("$\\sigma(z) = \\frac{1}{1 + e^{-z}}$");
    expect(normalizedLlm).toContain(
      "$$\n\\nabla_w L = \\frac{1}{n} X^T (\\hat{p} - y)\n$$",
    );

    // Standalone single-line $$...$$ expands for remark-math display mode
    expect(normalizeMarkdownMath("$$E = mc^2$$")).toBe("$$\nE = mc^2\n$$");

    // Currency & shell/Nginx variables outside backticks are safely escaped
    const nginxRubric =
      "Why did you key limit_req_zone on $binary_remote_addr instead of $http_x_real_ip?";
    expect(normalizeMarkdownMath(nginxRubric)).toBe(
      "Why did you key limit_req_zone on \\$binary_remote_addr instead of \\$http_x_real_ip?",
    );
    expect(normalizeMarkdownMath("Send $8 from $10 (range $5-$10)")).toBe(
      "Send \\$8 from \\$10 (range \\$5-\\$10)",
    );

    // Fenced code blocks & inline code are untouched
    const withCode = [
      "Use `$remote_addr` and `${body.length}` with $O(\\log N + K)$.",
      "```mermaid",
      "participant R1 as Request A (transfer $8)",
      "Note over DB: Wallet w1 ($10)",
      "```",
    ].join("\n");
    expect(normalizeMarkdownMath(withCode)).toBe(withCode);

    // Full React + remark-math + rehype-katex render check on LessonMarkdown
    const renderedLesson = renderToStaticMarkup(
      createElement(
        I18nProvider,
        null,
        createElement(LessonMarkdown, { markdown: mlSnippet }),
      ),
    );
    expect(renderedLesson).toContain('class="katex"');
    expect(renderedLesson).toContain("mfrac");
    expect(renderedLesson).not.toContain("$\\nabla_w");
    expect(renderedLesson).not.toContain("$\\frac");

    // InlineMarkdown renders math AND preserves bare Nginx variables literally
    const renderedInlineMath = renderToStaticMarkup(
      createElement(InlineMarkdown, {
        text: "Kompleksitas seek adalah $O(\\log N + K)$ dibanding $O(N)$.",
      }),
    );
    expect(renderedInlineMath).toContain('class="katex"');
    expect(renderedInlineMath).not.toContain("$O(");

    const renderedNginx = renderToStaticMarkup(
      createElement(InlineMarkdown, { text: nginxRubric }),
    );
    expect(renderedNginx).not.toContain('class="katex"');
    expect(renderedNginx).toContain("$binary_remote_addr");
    expect(renderedNginx).toContain("$http_x_real_ip");

    // Display math renders with katex-display wrapper
    const renderedDisplay = renderToStaticMarkup(
      createElement(
        I18nProvider,
        null,
        createElement(LessonMarkdown, {
          markdown: llmReply,
          variant: "compact",
        }),
      ),
    );
    expect(renderedDisplay).toContain("katex-display");
    expect(renderedDisplay).toContain("katex-compact");
  });
});
