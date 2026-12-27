import {
  AssessmentFileSchema,
  AssessmentQuestionSchema,
  AssessmentTestTypeSchema,
  type AssessmentQuestion,
  type AssessmentTestType,
} from "@learnforge/shared";

export type ParsedQuestionsUpload =
  | {
      ok: true;
      questions: AssessmentQuestion[];
      detectedModuleId?: string;
      detectedTestType?: AssessmentTestType;
    }
  | {
      ok: false;
      errors: string[];
    };

function formatZodIssues(
  issues: ReadonlyArray<{ path: Array<string | number>; message: string }>,
  prefix = "",
): string[] {
  return issues.map((issue) => {
    const joined = issue.path.join(".");
    const loc = prefix
      ? joined
        ? `${prefix}.${joined}`
        : prefix
      : joined;
    return loc ? `${loc}: ${issue.message}` : issue.message;
  });
}

export function parseLineNumbersInput(raw: string): number[] {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  const numbers = new Set<number>();
  for (const token of tokens) {
    if (!/^\d+$/.test(token)) {
      continue;
    }
    const parsed = Number.parseInt(token, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      numbers.add(parsed);
    }
  }
  return Array.from(numbers).sort((a, b) => a - b);
}

/**
 * Parses uploaded/pasted JSON in any of 4 ergonomic formats:
 * 1. Full AssessmentFile (`{ module_id, test_type, questions: [...] }`)
 * 2. Wrapper object (`{ questions: [...] }`)
 * 3. Array of AssessmentQuestion (`[ {...}, ... ]`)
 * 4. Single AssessmentQuestion object (`{ id, kind, ... }`)
 */
export function parseUploadedQuestionsJson(
  rawText: string,
): ParsedQuestionsUpload {
  const trimmed = rawText.trim();
  if (trimmed.length === 0) {
    return { ok: false, errors: ["JSON input is empty."] };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(trimmed) as unknown;
  } catch (err) {
    return {
      ok: false,
      errors: [
        `Invalid JSON syntax: ${
          err instanceof Error ? err.message : String(err)
        }`,
      ],
    };
  }

  let rawQuestions: unknown[] = [];
  let detectedModuleId: string | undefined;
  let detectedTestType: AssessmentTestType | undefined;

  if (Array.isArray(parsedJson)) {
    rawQuestions = parsedJson;
  } else if (parsedJson !== null && typeof parsedJson === "object") {
    const record = parsedJson as Record<string, unknown>;
    if ("questions" in record) {
      if (!Array.isArray(record["questions"])) {
        return {
          ok: false,
          errors: ['"questions" must be an array of question objects.'],
        };
      }
      rawQuestions = record["questions"];
      if (
        typeof record["module_id"] === "string" &&
        record["module_id"].trim().length > 0
      ) {
        detectedModuleId = record["module_id"].trim();
      }
      const maybeTestType = AssessmentTestTypeSchema.safeParse(
        record["test_type"],
      );
      if (maybeTestType.success) {
        detectedTestType = maybeTestType.data;
      }
    } else if ("kind" in record) {
      rawQuestions = [record];
    } else {
      return {
        ok: false,
        errors: [
          'JSON object must contain either a "questions" array or a single question with "kind".',
        ],
      };
    }
  } else {
    return {
      ok: false,
      errors: ["JSON root must be an object or an array of questions."],
    };
  }

  if (rawQuestions.length === 0) {
    return {
      ok: false,
      errors: ["At least 1 question is required."],
    };
  }

  if (rawQuestions.length > 200) {
    return {
      ok: false,
      errors: ["Maximum 200 questions per upload batch."],
    };
  }

  const validatedQuestions: AssessmentQuestion[] = [];
  const errors: string[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawQuestions.length; i += 1) {
    const parsedQ = AssessmentQuestionSchema.safeParse(rawQuestions[i]);
    if (!parsedQ.success) {
      errors.push(...formatZodIssues(parsedQ.error.issues, `questions[${i}]`));
      continue;
    }

    if (seenIds.has(parsedQ.data.id)) {
      errors.push(
        `questions[${i}].id: Duplicate question id "${parsedQ.data.id}" in upload batch`,
      );
      continue;
    }
    seenIds.add(parsedQ.data.id);
    validatedQuestions.push(parsedQ.data);
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    questions: validatedQuestions,
    ...(detectedModuleId ? { detectedModuleId } : {}),
    ...(detectedTestType ? { detectedTestType } : {}),
  };
}

export function buildExampleQuestionsTemplate(
  moduleId: string,
  testType: AssessmentTestType,
): string {
  const sample = AssessmentFileSchema.parse({
    module_id: moduleId,
    test_type: testType,
    questions: [
      {
        id: `custom-${testType}-q1-bug`,
        kind: "spot_the_bug",
        prompt:
          "This cache lookup leaks memory because keys never expire. Click the buggy line.",
        prompt_id:
          "Fungsi cache ini menyebabkan memory leak karena key tidak pernah expire. Klik baris yang mengandung bug.",
        language: "javascript",
        code: "const cache = new Map();\nexport function setCache(key, value) {\n  cache.set(key, value);\n}",
        correct_lines: [3],
        explanation:
          "Storing values indefinitely without TTL or LRU eviction causes unbounded heap growth.",
        explanation_id:
          "Menyimpan data tanpa TTL atau LRU eviction membuat ukuran heap memory terus membesar tanpa batas.",
      },
      {
        id: `custom-${testType}-q2-order`,
        kind: "parsons_order",
        prompt: "Arrange the safe graceful-shutdown sequence in order.",
        prompt_id: "Urutkan langkah graceful shutdown server secara aman.",
        items: [
          {
            id: "step-1",
            text: "Stop accepting new incoming TCP connections",
            text_id: "Hentikan penerimaan koneksi TCP baru yang masuk",
          },
          {
            id: "step-2",
            text: "Wait for in-flight HTTP requests to finish",
            text_id: "Tunggu seluruh in-flight HTTP request selesai diproses",
          },
          {
            id: "step-3",
            text: "Flush database handles and exit process",
            text_id: "Flush koneksi database lalu akhiri proses server",
          },
        ],
        correct_order: ["step-1", "step-2", "step-3"],
        explanation:
          "Closing the listener first prevents new work while draining active requests before releasing DB handles.",
        explanation_id:
          "Menutup listener terlebih dahulu mencegah request baru masuk sembari menyelesaikan request aktif sebelum menutup handle database.",
      },
      {
        id: `custom-${testType}-q3-config`,
        kind: "config_fix",
        prompt:
          "Fill in the SQLite pragma value required to enable Write-Ahead Logging.",
        prompt_id:
          "Isi nilai PRAGMA SQLite yang diperlukan untuk mengaktifkan Write-Ahead Logging.",
        template_with_blank: "PRAGMA journal_mode = ____;",
        accepted_patterns: ["^WAL$", "^wal$", "^['\"]WAL['\"]$"],
        explanation:
          "WAL mode allows concurrent readers alongside a writer without blocking reads.",
        explanation_id:
          "Mode WAL memungkinkan reader konkuren berjalan bersamaan dengan writer tanpa saling memblokir.",
      },
      {
        id: `custom-${testType}-q4-scenario`,
        kind: "scenario_choice",
        prompt:
          "Why does LearnForge store uploaded custom questions in SQLite instead of mutating CURRICULUM_DIR directly?",
        prompt_id:
          "Mengapa LearnForge menyimpan custom questions di SQLite overlay alih-alih mengubah file di CURRICULUM_DIR secara langsung?",
        options: [
          {
            id: "opt-a",
            text: "So git pull --ff-only during Curriculum Sync never hits merge conflicts",
            text_id:
              "Agar git pull --ff-only saat Curriculum Sync tidak pernah terkena merge conflict",
          },
          {
            id: "opt-b",
            text: "Because Node.js cannot write JSON files to disk",
            text_id: "Karena Node.js tidak dapat menulis file JSON ke disk",
          },
        ],
        correct_option_id: "opt-a",
        explanation:
          "Keeping CURRICULUM_DIR read-only guarantees clean fast-forward Git syncs while SQLite overlays remain persistent in /data/db.",
        explanation_id:
          "Menjaga CURRICULUM_DIR tetap read-only menjamin proses Git sync fast-forward tetap bersih sementara SQLite overlay tersimpan permanen di /data/db.",
      },
    ],
  });

  return JSON.stringify(sample, null, 2);
}
