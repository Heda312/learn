import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileJson,
  FlaskConical,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  KebabIdSchema,
  type CapstoneRubric,
  type Difficulty,
  type Domain,
  type EditableModuleListItem,
  type EditablePathOption,
  type HiddenGitModuleItem,
  type LabLevel,
  type Locale,
  type ModuleBundlePayload,
  type ModuleOverlaySource,
  type ModulePlacement,
  type ModuleUnit,
} from "@learnforge/shared";
import { apiClient } from "../../api/client";
import { useI18n } from "../../context/I18nContext";
import { LessonMarkdown } from "../LessonMarkdown";

interface ModuleEditorTabProps {
  selectedModuleId: string;
  onSelectModule: (moduleId: string) => void;
  onSwitchToQuestions: (moduleId: string) => void;
  onCurriculumMutated: () => void;
}

interface PlacementDraft {
  pathId: string;
  milestoneId: string;
  milestoneTitle: string;
  createNewMilestone: boolean;
}

interface EditorDraft {
  mode: "existing" | "upload_confirm" | "new_confirm";
  uploadFilename?: string;
  warnings: string[];
  source: ModuleOverlaySource;
  hasGitBase: boolean;
  bundle: ModuleBundlePayload;
  starterFileCounts: Record<string, number>;
  placements: PlacementDraft[];
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return window.btoa(binary);
}

function makeUniqueUnitId(
  existing: ReadonlyArray<ModuleUnit>,
  prefix: string,
): string {
  const used = new Set(existing.map((u) => u.id));
  let idx = existing.length + 1;
  while (used.has(`${prefix}-${idx}`)) {
    idx += 1;
  }
  return `${prefix}-${idx}`;
}

function makeUniqueCopyId(
  baseId: string,
  usedIds: ReadonlySet<string>,
): string {
  const cleanBase = baseId.replace(/-copy(?:-\d+)?$/, "");
  let candidate = `${cleanBase}-copy`;
  let idx = 2;
  while (usedIds.has(candidate)) {
    candidate = `${cleanBase}-copy-${idx}`;
    idx += 1;
  }
  return candidate;
}

function makeDefaultPlacement(
  paths: ReadonlyArray<EditablePathOption>,
): PlacementDraft[] {
  const firstPath = paths[0];
  if (!firstPath) return [];
  const firstMilestone = firstPath.milestones[0];
  return [
    {
      pathId: firstPath.id,
      milestoneId: firstMilestone?.id ?? "m1-custom-modules",
      milestoneTitle: firstMilestone?.title ?? "Milestone 1: Custom Modules",
      createNewMilestone: !firstMilestone,
    },
  ];
}

function toPlacementDrafts(
  placements: ReadonlyArray<ModulePlacement>,
  paths: ReadonlyArray<EditablePathOption>,
): PlacementDraft[] {
  if (placements.length === 0) {
    return makeDefaultPlacement(paths);
  }
  return placements.map((p) => {
    const pathOption = paths.find((opt) => opt.id === p.pathId);
    const existingMs = pathOption?.milestones.find((m) => m.id === p.milestoneId);
    return {
      pathId: p.pathId,
      milestoneId: p.milestoneId,
      milestoneTitle: p.milestoneTitle ?? existingMs?.title ?? p.milestoneId,
      createNewMilestone: !existingMs,
    };
  });
}

function buildBlankModuleDraft(
  paths: ReadonlyArray<EditablePathOption>,
): EditorDraft {
  const ts = Math.floor(Date.now() / 1000)
    .toString(36)
    .slice(-4);
  const modId = `custom-module-${ts}`;
  const lessonId = "lesson-1-foundations";
  const labId = "lab-0-starter";

  return {
    mode: "new_confirm",
    warnings: [],
    source: "custom",
    hasGitBase: false,
    starterFileCounts: {},
    placements: makeDefaultPlacement(paths),
    bundle: {
      config: {
        id: modId,
        title: "New Engineering Module",
        domain: "web",
        difficulty: "beginner",
        estimated_hours: 4,
        prerequisites: [],
        pass_thresholds: {
          pretest_skip_score: 80,
          posttest_pass_score: 80,
        },
        units: [
          {
            id: lessonId,
            type: "feynman",
            title: "Lesson 1: Core Mental Model",
            file: `lessons/${lessonId}.md`,
            feynman_prompt:
              "Explain the core mechanism of this module in 2-3 clear sentences.",
            feynman_prompt_id:
              "Jelaskan mekanisme inti modul ini dalam 2–3 kalimat yang jelas dengan kata-kata Anda sendiri.",
          },
          {
            id: labId,
            type: "lab",
            level: "under_the_hood",
            lab_runtime: "web",
            title: "Lab 0: First-Principles Exploration",
          },
        ],
      },
      lessons: [
        {
          unitId: lessonId,
          markdown:
            "# Lesson 1: Core Mental Model\n\n## 1. The Real-World Problem\nDescribe the engineering problem this lesson solves.\n\n## 2. How It Works Under the Hood\nExplain how the system works step by step.\n",
          markdown_id:
            "# Lesson 1: Core Mental Model\n\n## 1. Masalah di Dunia Nyata\nJelaskan masalah engineering nyata yang diselesaikan materi ini.\n\n## 2. Cara Kerja di Balik Layar\nJelaskan cara kerja mekanisme sistem ini langkah demi langkah (tetap pertahankan istilah teknis dalam bahasa Inggris).\n",
        },
      ],
      capstoneReadme: null,
      capstoneReadmeId: null,
      capstoneRubric: null,
      starterFiles: {},
      placements: [],
    },
  };
}

export function ModuleEditorTab({
  selectedModuleId,
  onSelectModule,
  onSwitchToQuestions,
  onCurriculumMutated,
}: ModuleEditorTabProps) {
  const { locale, t } = useI18n();
  const ce = t.curriculumEditor;

  const [modules, setModules] = useState<EditableModuleListItem[]>([]);
  const [hiddenModules, setHiddenModules] = useState<HiddenGitModuleItem[]>([]);
  const [paths, setPaths] = useState<EditablePathOption[]>([]);
  const [moduleSearch, setModuleSearch] = useState("");
  const [draft, setDraft] = useState<EditorDraft | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [mdTab, setMdTab] = useState<"write" | "preview">("write");
  const [contentLang, setContentLang] = useState<Locale>(locale);

  useEffect(() => {
    setContentLang(locale);
  }, [locale]);

  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingModule, setLoadingModule] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmResetBar, setConfirmResetBar] = useState(false);
  const [confirmDeleteBar, setConfirmDeleteBar] = useState(false);
  const [confirmRowDeleteId, setConfirmRowDeleteId] = useState<string | null>(
    null,
  );
  const [confirmDeleteUnitId, setConfirmDeleteUnitId] = useState<string | null>(
    null,
  );
  const [deletingUnitId, setDeletingUnitId] = useState<string | null>(null);
  const [restoringModuleId, setRestoringModuleId] = useState<string | null>(
    null,
  );

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastSavedModuleId, setLastSavedModuleId] = useState<string | null>(
    null,
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setError(null);
    try {
      const res = await apiClient.getCurriculumEditorOverview();
      setModules(res.modules);
      setHiddenModules(res.hiddenModules);
      setPaths(res.paths);
      if (
        res.modules.length > 0 &&
        !res.modules.some((m) => m.moduleId === selectedModuleId)
      ) {
        const firstId = res.modules[0]?.moduleId;
        if (firstId) {
          onSelectModule(firstId);
        }
      } else if (res.modules.length === 0 && selectedModuleId) {
        onSelectModule("");
      }
      return res;
    } catch (err) {
      setError(err instanceof Error ? err.message : t.modulePage.loadFailed);
      return null;
    } finally {
      setLoadingOverview(false);
    }
  }, [selectedModuleId, onSelectModule, t.modulePage.loadFailed]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const loadExistingModule = useCallback(
    async (moduleId: string, pathOptions: ReadonlyArray<EditablePathOption>) => {
      if (!moduleId) {
        setDraft(null);
        setIsDirty(false);
        return;
      }
      setLoadingModule(true);
      setError(null);
      setConfirmResetBar(false);
      setConfirmDeleteBar(false);
      setConfirmDeleteUnitId(null);
      try {
        const detail = await apiClient.getEditableModuleDetail(moduleId);
        setDraft({
          mode: "existing",
          warnings: [],
          source: detail.source,
          hasGitBase: detail.hasGitBase,
          bundle: detail.bundle,
          starterFileCounts: detail.starterFileCounts,
          placements: toPlacementDrafts(detail.bundle.placements, pathOptions),
        });
        setIsDirty(false);
        setSelectedUnitId(detail.bundle.config.units[0]?.id ?? null);
        setMdTab("write");
      } catch (err) {
        setError(err instanceof Error ? err.message : t.modulePage.loadFailed);
      } finally {
        setLoadingModule(false);
      }
    },
    [t.modulePage.loadFailed],
  );

  useEffect(() => {
    if (!selectedModuleId || paths.length === 0) return;
    if (draft && draft.mode !== "existing") return;
    void loadExistingModule(selectedModuleId, paths);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedModuleId, paths]);

  const handleUploadFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const format: "zip" | "json" | null = lowerName.endsWith(".zip")
      ? "zip"
      : lowerName.endsWith(".json")
        ? "json"
        : null;
    if (!format) {
      setError("Please upload a .zip module archive or a .json module bundle.");
      return;
    }

    setUploading(true);
    setError(null);
    setNotice(null);
    setLastSavedModuleId(null);
    setConfirmResetBar(false);
    setConfirmDeleteBar(false);
    setConfirmRowDeleteId(null);
    setConfirmDeleteUnitId(null);

    try {
      const arrayBuf = await file.arrayBuffer();
      const contentBase64 = arrayBufferToBase64(arrayBuf);
      const parsed = await apiClient.parseModuleUpload({
        format,
        filename: file.name,
        contentBase64,
      });

      setDraft({
        mode: "upload_confirm",
        uploadFilename: file.name,
        warnings: parsed.warnings,
        source: parsed.moduleExistsInGit ? "git_override" : "custom",
        hasGitBase: parsed.moduleExistsInGit,
        bundle: parsed.bundle,
        starterFileCounts: parsed.starterFileCounts,
        placements: toPlacementDrafts(parsed.bundle.placements, paths),
      });
      setIsDirty(true);
      setSelectedUnitId(parsed.bundle.config.units[0]?.id ?? null);
      setMdTab("write");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse uploaded module.");
    } finally {
      setUploading(false);
    }
  };

  const handleStartNewModule = () => {
    setError(null);
    setNotice(null);
    setLastSavedModuleId(null);
    setConfirmResetBar(false);
    setConfirmDeleteBar(false);
    setConfirmRowDeleteId(null);
    setConfirmDeleteUnitId(null);
    const blank = buildBlankModuleDraft(paths);
    setDraft(blank);
    setIsDirty(true);
    setSelectedUnitId(blank.bundle.config.units[0]?.id ?? null);
    setMdTab("write");
  };

  const handleDuplicateModule = async (sourceModuleId: string) => {
    if (!sourceModuleId) return;
    setError(null);
    setNotice(null);
    setLastSavedModuleId(null);
    setConfirmResetBar(false);
    setConfirmDeleteBar(false);
    setConfirmRowDeleteId(null);
    setConfirmDeleteUnitId(null);
    setLoadingModule(true);
    try {
      const detail = await apiClient.getEditableModuleDetail(sourceModuleId);
      const usedIds = new Set<string>([
        ...modules.map((m) => m.moduleId),
        ...hiddenModules.map((m) => m.moduleId),
      ]);
      const copyId = makeUniqueCopyId(detail.bundle.config.id, usedIds);
      const clonedBundle: ModuleBundlePayload = {
        ...detail.bundle,
        config: {
          ...detail.bundle.config,
          id: copyId,
          title: `${detail.bundle.config.title} (Copy)`,
        },
        capstoneRubric: detail.bundle.capstoneRubric
          ? {
              ...detail.bundle.capstoneRubric,
              module_id: copyId,
            }
          : null,
        starterFiles: {},
      };
      setDraft({
        mode: "new_confirm",
        warnings: [],
        source: "custom",
        hasGitBase: false,
        bundle: clonedBundle,
        starterFileCounts: {},
        placements: toPlacementDrafts(detail.bundle.placements, paths),
      });
      setIsDirty(true);
      setSelectedUnitId(clonedBundle.config.units[0]?.id ?? null);
      setMdTab("write");
    } catch (err) {
      setError(err instanceof Error ? err.message : t.modulePage.loadFailed);
    } finally {
      setLoadingModule(false);
    }
  };

  const handleCancelDraft = () => {
    setError(null);
    setNotice(null);
    setConfirmDeleteUnitId(null);
    if (selectedModuleId) {
      void loadExistingModule(selectedModuleId, paths);
    } else {
      setDraft(null);
      setIsDirty(false);
    }
  };

  const updateConfig = (
    updater: (prev: ModuleBundlePayload["config"]) => ModuleBundlePayload["config"],
  ) => {
    setIsDirty(true);
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            bundle: {
              ...prev.bundle,
              config: updater(prev.bundle.config),
            },
          }
        : prev,
    );
  };

  const updateLessonMarkdown = (
    unitId: string,
    markdownValue: string,
    lang: Locale,
  ) => {
    setIsDirty(true);
    setDraft((prev) => {
      if (!prev) return prev;
      const exists = prev.bundle.lessons.some((l) => l.unitId === unitId);
      const nextLessons = exists
        ? prev.bundle.lessons.map((l) =>
            l.unitId === unitId
              ? lang === "id"
                ? { ...l, markdown_id: markdownValue }
                : { ...l, markdown: markdownValue }
              : l,
          )
        : [
            ...prev.bundle.lessons,
            lang === "id"
              ? {
                  unitId,
                  markdown: markdownValue,
                  markdown_id: markdownValue,
                }
              : { unitId, markdown: markdownValue },
          ];
      return {
        ...prev,
        bundle: {
          ...prev.bundle,
          lessons: nextLessons,
        },
      };
    });
  };

  const updateCapstoneRubric = (
    updater: (prev: CapstoneRubric) => CapstoneRubric,
  ) => {
    setIsDirty(true);
    setDraft((prev) => {
      if (!prev) return prev;
      const base: CapstoneRubric = prev.bundle.capstoneRubric ?? {
        module_id: prev.bundle.config.id,
        pass_criteria: [
          "Implements all core module requirements cleanly with passing tests.",
        ],
        pass_criteria_id: [
          "Mengimplementasikan seluruh kebutuhan inti modul secara bersih dengan verification tests yang lulus.",
        ],
        grill_me_questions: [
          "Walk through your architecture decisions and edge-case handling.",
        ],
        grill_me_questions_id: [
          "Jelaskan keputusan arsitektur serta penanganan edge-case pada implementasi Anda.",
        ],
      };
      return {
        ...prev,
        bundle: {
          ...prev.bundle,
          capstoneRubric: updater(base),
        },
      };
    });
  };

  const handleAddUnit = (type: "feynman" | "lab" | "capstone") => {
    if (!draft) return;
    setIsDirty(true);
    setConfirmDeleteUnitId(null);
    const units = draft.bundle.config.units;
    let newUnit: ModuleUnit;

    if (type === "feynman") {
      const id = makeUniqueUnitId(units, "lesson");
      const lessonTitle = `New Lesson (${id})`;
      newUnit = {
        id,
        type: "feynman",
        title: lessonTitle,
        file: `lessons/${id}.md`,
        feynman_prompt: "Explain this concept clearly in 2-3 sentences.",
        feynman_prompt_id:
          "Jelaskan konsep dan mekanisme sebab-akibat materi ini dalam 2–3 kalimat.",
      };
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              bundle: {
                ...prev.bundle,
                config: {
                  ...prev.bundle.config,
                  units: [...prev.bundle.config.units, newUnit],
                },
                lessons: [
                  ...prev.bundle.lessons,
                  {
                    unitId: id,
                    markdown: `# ${lessonTitle}\n\nWrite lesson theory here.\n`,
                    markdown_id: `# ${lessonTitle}\n\nTulis materi teori di sini (istilah teknis tetap berbahasa Inggris).\n`,
                  },
                ],
              },
            }
          : prev,
      );
    } else if (type === "lab") {
      const id = makeUniqueUnitId(units, "lab");
      newUnit = {
        id,
        type: "lab",
        level: "clean_build",
        lab_runtime: draft.bundle.config.domain,
        title: `New Lab (${id})`,
      };
      updateConfig((cfg) => ({ ...cfg, units: [...cfg.units, newUnit] }));
    } else {
      const id = makeUniqueUnitId(units, "capstone");
      newUnit = {
        id,
        type: "capstone",
        lab_runtime: draft.bundle.config.domain,
        title: "Mini Capstone Project",
      };
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              bundle: {
                ...prev.bundle,
                config: {
                  ...prev.bundle.config,
                  units: [...prev.bundle.config.units, newUnit],
                },
                capstoneReadme:
                  prev.bundle.capstoneReadme ??
                  "# Mini Capstone Project\n\nDescribe the end-to-end deliverable.\n",
                capstoneReadmeId:
                  prev.bundle.capstoneReadmeId ??
                  "# Mini Capstone Project\n\nJelaskan deliverable proyek akhir end-to-end dan acceptance criteria di sini.\n",
                capstoneRubric: prev.bundle.capstoneRubric ?? {
                  module_id: prev.bundle.config.id,
                  pass_criteria: [
                    "Satisfies all functional and reliability acceptance tests.",
                  ],
                  pass_criteria_id: [
                    "Memenuhi seluruh functional dan reliability acceptance tests.",
                  ],
                  grill_me_questions: [
                    "Explain the key failure modes and how your solution handles them.",
                  ],
                  grill_me_questions_id: [
                    "Jelaskan failure modes utama dan bagaimana solusi Anda menanganinya.",
                  ],
                },
              },
            }
          : prev,
      );
    }

    setSelectedUnitId(newUnit.id);
    setMdTab("write");
  };

  const handleMoveUnit = (index: number, delta: -1 | 1) => {
    if (!draft) return;
    const target = index + delta;
    if (target < 0 || target >= draft.bundle.config.units.length) return;
    setConfirmDeleteUnitId(null);
    updateConfig((cfg) => {
      const copy = [...cfg.units];
      const current = copy[index];
      const swap = copy[target];
      if (!current || !swap) return cfg;
      copy[index] = swap;
      copy[target] = current;
      return { ...cfg, units: copy };
    });
  };

  const handleDuplicateUnit = (unit: ModuleUnit) => {
    if (!draft) return;
    setIsDirty(true);
    setConfirmDeleteUnitId(null);
    const usedIds = new Set(draft.bundle.config.units.map((u) => u.id));
    const newId = makeUniqueCopyId(unit.id, usedIds);
    const sourceIndex = draft.bundle.config.units.findIndex(
      (u) => u.id === unit.id,
    );
    const insertAt =
      sourceIndex >= 0 ? sourceIndex + 1 : draft.bundle.config.units.length;

    let clonedUnit: ModuleUnit;
    if (unit.type === "feynman") {
      clonedUnit = {
        ...unit,
        id: newId,
        title: `${unit.title ?? unit.id} (Copy)`,
        file: `lessons/${newId}.md`,
      };
      const srcLesson = draft.bundle.lessons.find((l) => l.unitId === unit.id);
      setDraft((prev) => {
        if (!prev) return prev;
        const nextUnits = [...prev.bundle.config.units];
        nextUnits.splice(insertAt, 0, clonedUnit);
        return {
          ...prev,
          bundle: {
            ...prev.bundle,
            config: {
              ...prev.bundle.config,
              units: nextUnits,
            },
            lessons: [
              ...prev.bundle.lessons,
              {
                unitId: newId,
                markdown:
                  srcLesson?.markdown ??
                  `# ${unit.title ?? unit.id} (Copy)\n\nWrite lesson theory here.\n`,
                ...(srcLesson?.markdown_id
                  ? { markdown_id: srcLesson.markdown_id }
                  : {}),
              },
            ],
          },
        };
      });
    } else if (unit.type === "lab") {
      clonedUnit = {
        ...unit,
        id: newId,
        title: `${unit.title} (Copy)`,
      };
      setDraft((prev) => {
        if (!prev) return prev;
        const nextUnits = [...prev.bundle.config.units];
        nextUnits.splice(insertAt, 0, clonedUnit);
        return {
          ...prev,
          bundle: {
            ...prev.bundle,
            config: {
              ...prev.bundle.config,
              units: nextUnits,
            },
          },
        };
      });
    } else {
      clonedUnit = {
        ...unit,
        id: newId,
        title: `${unit.title} (Copy)`,
      };
      setDraft((prev) => {
        if (!prev) return prev;
        const nextUnits = [...prev.bundle.config.units];
        nextUnits.splice(insertAt, 0, clonedUnit);
        return {
          ...prev,
          bundle: {
            ...prev.bundle,
            config: {
              ...prev.bundle.config,
              units: nextUnits,
            },
          },
        };
      });
    }

    setSelectedUnitId(newId);
    setMdTab("write");
  };

  const handleDeleteUnit = async (unitId: string) => {
    if (!draft || draft.bundle.config.units.length <= 1) return;

    if (confirmDeleteUnitId !== unitId) {
      setConfirmDeleteUnitId(unitId);
      return;
    }

    setConfirmDeleteUnitId(null);
    setError(null);
    setNotice(null);

    // If editing a saved module with no unsaved edits, persist unit deletion immediately!
    if (draft.mode === "existing" && !isDirty) {
      const targetModId = draft.bundle.config.id;
      setDeletingUnitId(unitId);
      try {
        await apiClient.deleteModuleUnit(targetModId, unitId);
        setNotice(ce.deletedUnitSuccess(unitId));
        onCurriculumMutated();
        const freshOverview = await loadOverview();
        await loadExistingModule(targetModId, freshOverview?.paths ?? paths);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete unit.");
      } finally {
        setDeletingUnitId(null);
      }
      return;
    }

    // Otherwise remove cleanly from current draft (and clean capstone fields if no capstone left)
    const nextUnits = draft.bundle.config.units.filter((u) => u.id !== unitId);
    const hasRemainingCapstone = nextUnits.some((u) => u.type === "capstone");
    setIsDirty(true);
    setDraft((prev) => {
      if (!prev) return prev;
      const nextStarterCounts = { ...prev.starterFileCounts };
      delete nextStarterCounts[unitId];
      const nextStarterFiles = { ...prev.bundle.starterFiles };
      delete nextStarterFiles[unitId];
      return {
        ...prev,
        starterFileCounts: nextStarterCounts,
        bundle: {
          ...prev.bundle,
          config: {
            ...prev.bundle.config,
            units: nextUnits,
          },
          lessons: prev.bundle.lessons.filter((l) => l.unitId !== unitId),
          capstoneReadme: hasRemainingCapstone
            ? prev.bundle.capstoneReadme
            : null,
          capstoneReadmeId: hasRemainingCapstone
            ? (prev.bundle.capstoneReadmeId ?? null)
            : null,
          capstoneRubric: hasRemainingCapstone
            ? prev.bundle.capstoneRubric
            : null,
          starterFiles: nextStarterFiles,
        },
      };
    });
    if (selectedUnitId === unitId) {
      setSelectedUnitId(nextUnits[0]?.id ?? null);
    }
  };

  const handleSave = async () => {
    if (!draft) return;
    setError(null);
    setNotice(null);

    const parsedId = KebabIdSchema.safeParse(draft.bundle.config.id.trim());
    if (!parsedId.success) {
      setError("Module ID must be valid kebab-case (e.g. my-custom-module).");
      return;
    }

    if (draft.placements.length === 0) {
      setError("Select at least one Learning Path & Milestone placement.");
      return;
    }

    const cleanedPlacements: ModulePlacement[] = [];
    for (const p of draft.placements) {
      const msId = p.milestoneId.trim();
      if (!KebabIdSchema.safeParse(msId).success) {
        setError(
          `Milestone ID "${msId}" must be valid kebab-case (e.g. m3-custom-topic).`,
        );
        return;
      }
      cleanedPlacements.push({
        pathId: p.pathId,
        milestoneId: msId,
        ...(p.milestoneTitle.trim().length > 0
          ? { milestoneTitle: p.milestoneTitle.trim() }
          : {}),
      });
    }

    const normalizedUnits = draft.bundle.config.units.map((u) => {
      if (u.type !== "feynman") return u;
      const enPrompt = u.feynman_prompt.trim();
      const idPrompt = u.feynman_prompt_id?.trim() ?? "";
      return {
        ...u,
        feynman_prompt: enPrompt || idPrompt,
        ...(idPrompt.length > 0 ? { feynman_prompt_id: idPrompt } : {}),
      };
    });

    const normalizedLessons = draft.bundle.lessons.map((l) => {
      const enMd = l.markdown.trim();
      const idMd = l.markdown_id?.trim() ?? "";
      return {
        unitId: l.unitId,
        markdown: enMd.length > 0 ? l.markdown : l.markdown_id ?? "",
        ...(idMd.length > 0 ? { markdown_id: l.markdown_id } : {}),
      };
    });

    const rawRubric = draft.bundle.capstoneRubric;
    const cleanedCriteriaEn =
      rawRubric?.pass_criteria.map((s) => s.trim()).filter((s) => s.length > 0) ??
      [];
    const cleanedCriteriaId =
      rawRubric?.pass_criteria_id
        ?.map((s) => s.trim())
        .filter((s) => s.length > 0) ?? [];
    const cleanedGrillEn =
      rawRubric?.grill_me_questions
        .map((s) => s.trim())
        .filter((s) => s.length > 0) ?? [];
    const cleanedGrillId =
      rawRubric?.grill_me_questions_id
        ?.map((s) => s.trim())
        .filter((s) => s.length > 0) ?? [];

    const payloadBundle: ModuleBundlePayload = {
      ...draft.bundle,
      config: {
        ...draft.bundle.config,
        id: parsedId.data,
        title: draft.bundle.config.title.trim(),
        units: normalizedUnits,
      },
      lessons: normalizedLessons,
      capstoneReadme:
        draft.bundle.capstoneReadme ?? draft.bundle.capstoneReadmeId ?? null,
      capstoneReadmeId: draft.bundle.capstoneReadmeId ?? null,
      capstoneRubric: rawRubric
        ? {
            module_id: parsedId.data,
            pass_criteria:
              cleanedCriteriaEn.length > 0
                ? cleanedCriteriaEn
                : cleanedCriteriaId,
            ...(cleanedCriteriaId.length > 0
              ? { pass_criteria_id: cleanedCriteriaId }
              : {}),
            grill_me_questions:
              cleanedGrillEn.length > 0 ? cleanedGrillEn : cleanedGrillId,
            ...(cleanedGrillId.length > 0
              ? { grill_me_questions_id: cleanedGrillId }
              : {}),
          }
        : null,
      placements: cleanedPlacements,
    };

    setSaving(true);
    try {
      const res = await apiClient.saveModuleOverlay({ bundle: payloadBundle });
      const wasConfirm = draft.mode !== "existing";
      setNotice(ce.savedSuccess(res.moduleId, wasConfirm));
      setLastSavedModuleId(res.moduleId);
      onCurriculumMutated();

      const freshOverview = await loadOverview();
      onSelectModule(res.moduleId);
      await loadExistingModule(res.moduleId, freshOverview?.paths ?? paths);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save module overlay.");
    } finally {
      setSaving(false);
    }
  };

  const handleResetModule = async (
    targetId: string,
    skipConfirm = false,
  ) => {
    if (!skipConfirm && !confirmResetBar) {
      setConfirmResetBar(true);
      setConfirmDeleteBar(false);
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.deleteOrResetModuleOverlay(targetId, "reset");
      setConfirmResetBar(false);
      setConfirmDeleteBar(false);
      setConfirmRowDeleteId(null);
      onCurriculumMutated();

      const freshOverview = await loadOverview();
      const nextPaths = freshOverview?.paths ?? paths;
      setNotice(ce.resetSuccess(targetId));
      onSelectModule(targetId);
      await loadExistingModule(targetId, nextPaths);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteModule = async (
    targetId: string,
    skipConfirm = false,
  ) => {
    if (!skipConfirm && !confirmDeleteBar) {
      setConfirmDeleteBar(true);
      setConfirmResetBar(false);
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.deleteOrResetModuleOverlay(
        targetId,
        "delete",
      );
      setConfirmResetBar(false);
      setConfirmDeleteBar(false);
      setConfirmRowDeleteId(null);
      onCurriculumMutated();

      const freshOverview = await loadOverview();
      const nextPaths = freshOverview?.paths ?? paths;

      setNotice(
        res.action === "hidden_git"
          ? ce.hiddenGitSuccess(targetId)
          : ce.deletedSuccess(targetId),
      );
      setLastSavedModuleId(null);

      if (draft?.bundle.config.id === targetId || selectedModuleId === targetId) {
        const fallbackId = freshOverview?.modules[0]?.moduleId ?? "";
        onSelectModule(fallbackId);
        if (fallbackId) {
          await loadExistingModule(fallbackId, nextPaths);
        } else {
          setDraft(null);
          setIsDirty(false);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreHiddenModule = async (moduleId: string) => {
    setRestoringModuleId(moduleId);
    setError(null);
    setNotice(null);
    try {
      await apiClient.restoreHiddenModule(moduleId);
      onCurriculumMutated();
      const freshOverview = await loadOverview();
      const nextPaths = freshOverview?.paths ?? paths;
      setNotice(ce.restoredGitSuccess(moduleId));
      onSelectModule(moduleId);
      await loadExistingModule(moduleId, nextPaths);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to restore module.");
    } finally {
      setRestoringModuleId(null);
    }
  };

  const filteredModules = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    if (!q) return modules;
    return modules.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.moduleId.toLowerCase().includes(q) ||
        m.domain.toLowerCase().includes(q) ||
        m.difficulty.toLowerCase().includes(q),
    );
  }, [modules, moduleSearch]);

  const selectedUnit = useMemo(() => {
    if (!draft || !selectedUnitId) return null;
    return (
      draft.bundle.config.units.find((u) => u.id === selectedUnitId) ?? null
    );
  }, [draft, selectedUnitId]);

  const selectedLessonMarkdown = useMemo(() => {
    if (!draft || !selectedUnitId) return "";
    const lesson = draft.bundle.lessons.find((l) => l.unitId === selectedUnitId);
    if (!lesson) return "";
    return contentLang === "id"
      ? (lesson.markdown_id ?? lesson.markdown)
      : lesson.markdown;
  }, [draft, selectedUnitId, contentLang]);

  if (loadingOverview && modules.length === 0) {
    return (
      <div className="voxel-card p-10 flex items-center justify-center gap-2 text-sm text-ink-secondary">
        <Loader2 className="h-4 w-4 animate-spin text-voxel-green" />
        {t.modulePage.loading}
      </div>
    );
  }

  const isConfirmMode = draft !== null && draft.mode !== "existing";
  const currentModId = draft?.bundle.config.id ?? selectedModuleId;
  const exportZipUrl = currentModId
    ? `/api/curriculum-editor/modules/${encodeURIComponent(currentModId)}/export?format=zip`
    : "#";
  const exportJsonUrl = currentModId
    ? `/api/curriculum-editor/modules/${encodeURIComponent(currentModId)}/export?format=json`
    : "#";

  const otherModules = modules.filter((m) => m.moduleId !== currentModId);
  const totalStarterFiles = draft
    ? Object.values(draft.starterFileCounts).reduce((a, b) => a + b, 0)
    : 0;

  return (
    <div className="space-y-5">
      {/* Top Toolbar: Module Picker + Upload + New + Export */}
      <section className="voxel-card p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-5">
            <label
              htmlFor="me-module-select"
              className="block text-xs font-bold text-ink-primary mb-1.5"
            >
              {ce.selectModuleLabel}
            </label>
            <select
              id="me-module-select"
              value={isConfirmMode ? "" : selectedModuleId}
              disabled={uploading || saving}
              onChange={(e) => {
                const nextId = e.target.value;
                if (!nextId) return;
                setNotice(null);
                setLastSavedModuleId(null);
                onSelectModule(nextId);
                void loadExistingModule(nextId, paths);
              }}
              className="voxel-input text-xs font-semibold"
            >
              {isConfirmMode && (
                <option value="">
                  — {ce.confirmBannerTitle} ({draft.bundle.config.id}) —
                </option>
              )}
              {modules.map((mod) => (
                <option key={mod.moduleId} value={mod.moduleId}>
                  [{t.domains.short[mod.domain]}] {mod.title} ({mod.moduleId})
                  {mod.source === "custom"
                    ? " [Custom]"
                    : mod.source === "git_override"
                      ? " [Edited]"
                      : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-7 flex flex-wrap items-center gap-2 lg:justify-end">
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,.json,application/zip,application/json"
              onChange={(e) => void handleUploadFile(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading || saving}
              onClick={() => fileInputRef.current?.click()}
              className="voxel-btn-primary px-3.5 py-2 text-xs"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {ce.uploadModuleButton}
            </button>

            <button
              type="button"
              disabled={uploading || saving}
              onClick={handleStartNewModule}
              className="voxel-btn-secondary px-3 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5 text-voxel-green" />
              {ce.newModuleButton}
            </button>

            {!isConfirmMode && currentModId && (
              <>
                <button
                  type="button"
                  disabled={uploading || saving || loadingModule}
                  onClick={() => void handleDuplicateModule(currentModId)}
                  className="voxel-btn-secondary px-3 py-2 text-xs"
                >
                  <Copy className="h-3.5 w-3.5 text-voxel-violet" />
                  {ce.duplicateModuleButton}
                </button>
                <a
                  href={exportZipUrl}
                  download={`${currentModId}.zip`}
                  className="voxel-btn-secondary px-3 py-2 text-xs"
                >
                  <FileArchive className="h-3.5 w-3.5 text-cube-blue" />
                  {ce.exportZipButton}
                </a>
                <a
                  href={exportJsonUrl}
                  download={`${currentModId}-bundle.json`}
                  className="voxel-btn-secondary px-3 py-2 text-xs"
                >
                  <Download className="h-3.5 w-3.5 text-ink-secondary" />
                  {ce.exportJsonButton}
                </a>
                <Link
                  to={`/modules/${encodeURIComponent(currentModId)}`}
                  className="voxel-btn-secondary px-3 py-2 text-xs"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-voxel-green" />
                  {ce.openModuleButton}
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Active Modules CRUD Catalog */}
        <div className="pt-3 border-t border-border-voxel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-heading font-extrabold text-ink-primary">
              {ce.modulesCatalogHeading(modules.length)}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={moduleSearch}
                onChange={(e) => setModuleSearch(e.target.value)}
                placeholder={ce.searchModulesPlaceholder}
                className="voxel-input pl-8 py-1.5 text-xs"
              />
            </div>
          </div>

          {filteredModules.length === 0 ? (
            <div className="rounded-control border border-border-voxel bg-surface-subtle px-3.5 py-4 text-center text-xs text-ink-muted">
              {ce.noModulesMatchFilter}
            </div>
          ) : (
            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
              {filteredModules.map((mod) => {
                const isSelected =
                  !isConfirmMode && mod.moduleId === selectedModuleId;
                const isConfirmingRowDelete =
                  confirmRowDeleteId === mod.moduleId;
                const sourceBadge =
                  mod.source === "custom"
                    ? {
                        label: ce.sourceCustom,
                        cls: "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text",
                      }
                    : mod.source === "git_override"
                      ? {
                          label: ce.sourceEdited,
                          cls: "border-sunny-amber-border bg-sunny-amber-tint text-sunny-amber-text",
                        }
                      : {
                          label: ce.sourceGit,
                          cls: "border-border-voxel bg-surface text-ink-secondary",
                        };

                return (
                  <div
                    key={mod.moduleId}
                    className={`rounded-control border-[1.5px] px-3 py-2 flex flex-wrap items-center justify-between gap-2 transition-all ${
                      isSelected
                        ? "border-voxel-green-deep bg-voxel-green-tint/60 shadow-[0_2px_0_var(--green-border)]"
                        : "border-border-voxel bg-surface-subtle hover:bg-surface-muted/60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setNotice(null);
                        setLastSavedModuleId(null);
                        setConfirmRowDeleteId(null);
                        onSelectModule(mod.moduleId);
                        void loadExistingModule(mod.moduleId, paths);
                      }}
                      className="flex flex-wrap items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      <span className="rounded-badge border border-cube-blue-border bg-cube-blue-tint px-1.5 py-0.5 text-[10px] font-metric font-bold text-cube-blue-text uppercase">
                        {t.domains.short[mod.domain]}
                      </span>
                      <span className="text-xs font-bold text-ink-primary truncate">
                        {mod.title}
                      </span>
                      <code className="text-[10px] font-mono text-ink-muted hidden sm:inline">
                        {mod.moduleId}
                      </code>
                      <span
                        className={`rounded-badge border px-1.5 py-0.5 text-[10px] font-metric font-bold ${sourceBadge.cls}`}
                      >
                        {sourceBadge.label}
                      </span>
                      <span className="text-[10px] font-metric text-ink-muted">
                        {ce.unitsCountLabel(mod.unitCount)} • Pre {mod.pretestCount} / Post {mod.posttestCount}
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={saving || uploading}
                        onClick={() => {
                          setNotice(null);
                          setLastSavedModuleId(null);
                          setConfirmRowDeleteId(null);
                          onSelectModule(mod.moduleId);
                          void loadExistingModule(mod.moduleId, paths);
                        }}
                        className="voxel-btn-secondary px-2 py-1 text-[11px]"
                      >
                        <Pencil className="h-3 w-3" />
                        {ce.editModuleRowButton}
                      </button>

                      <button
                        type="button"
                        disabled={saving || uploading || loadingModule}
                        onClick={() => void handleDuplicateModule(mod.moduleId)}
                        className="voxel-btn-secondary p-1.5"
                        title={ce.duplicateModuleButton}
                        aria-label={`${ce.duplicateModuleButton} ${mod.title}`}
                      >
                        <Copy className="h-3 w-3 text-voxel-violet" />
                      </button>

                      {mod.source === "git_override" && (
                        <button
                          type="button"
                          disabled={saving || uploading}
                          onClick={() =>
                            void handleResetModule(mod.moduleId, true)
                          }
                          className="voxel-btn-secondary p-1.5 hover:text-sunny-amber-text"
                          title={ce.resetGitButton}
                          aria-label={`${ce.resetGitButton} ${mod.title}`}
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={saving || uploading}
                        onClick={() => {
                          if (!isConfirmingRowDelete) {
                            setConfirmRowDeleteId(mod.moduleId);
                            return;
                          }
                          void handleDeleteModule(mod.moduleId, true);
                        }}
                        className={
                          isConfirmingRowDelete
                            ? "voxel-btn-danger px-2 py-1 text-[11px]"
                            : "voxel-btn-secondary px-2 py-1 text-[11px] hover:border-lava-coral-border hover:bg-lava-coral-tint hover:text-lava-coral-text"
                        }
                        aria-label={`${ce.deleteModuleButton} ${mod.title}`}
                      >
                        <Trash2 className="h-3 w-3" />
                        {isConfirmingRowDelete
                          ? ce.confirmShort
                          : ce.hideGitButton}
                      </button>

                      {isConfirmingRowDelete && (
                        <button
                          type="button"
                          onClick={() => setConfirmRowDeleteId(null)}
                          className="voxel-btn-secondary p-1"
                          aria-label={ce.cancelDraftButton}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Deleted / Hidden Git Modules Restore List */}
        {hiddenModules.length > 0 && (
          <div className="rounded-control border-[1.5px] border-sunny-amber-border bg-sunny-amber-tint/40 p-3.5 space-y-2.5">
            <div className="space-y-0.5">
              <div className="text-xs font-heading font-extrabold text-sunny-amber-text flex items-center gap-1.5">
                <RotateCcw className="h-3.5 w-3.5" />
                {ce.hiddenGitModulesHeading(hiddenModules.length)}
              </div>
              <p className="text-[11px] text-ink-secondary">
                {ce.hiddenGitModulesDesc}
              </p>
            </div>
            <div className="space-y-1.5">
              {hiddenModules.map((mod) => (
                <div
                  key={mod.moduleId}
                  className="rounded-control border border-sunny-amber-border/70 bg-surface px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="rounded-badge border border-border-voxel bg-surface-subtle px-1.5 py-0.5 text-[10px] font-metric font-bold text-ink-secondary uppercase">
                      {t.domains.short[mod.domain]}
                    </span>
                    <span className="text-xs font-bold text-ink-primary truncate">
                      {mod.title}
                    </span>
                    <code className="text-[10px] font-mono text-ink-muted">
                      {mod.moduleId}
                    </code>
                  </div>
                  <button
                    type="button"
                    disabled={restoringModuleId === mod.moduleId || saving}
                    onClick={() => void handleRestoreHiddenModule(mod.moduleId)}
                    className="voxel-btn-secondary px-2.5 py-1 text-[11px] hover:border-voxel-green-border hover:text-voxel-green-text"
                  >
                    {restoringModuleId === mod.moduleId ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3 w-3" />
                    )}
                    {ce.restoreGitModuleButton}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-control border-[1.5px] border-lava-coral-border bg-lava-coral-tint px-4 py-3 text-xs font-medium text-lava-coral-text"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-control border-[1.5px] border-voxel-green-border bg-voxel-green-tint px-4 py-3 text-xs font-semibold text-voxel-green-text flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          {lastSavedModuleId && (
            <div className="flex items-center gap-2">
              <Link
                to={`/modules/${encodeURIComponent(lastSavedModuleId)}`}
                className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
              >
                <ExternalLink className="h-3 w-3" />
                {ce.openModuleButton}
              </Link>
              <button
                type="button"
                onClick={() => onSwitchToQuestions(lastSavedModuleId)}
                className="voxel-btn-blue px-2.5 py-1 text-[11px]"
              >
                {ce.editQuestionsShortcut}
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Post-Upload / New Module Confirmation Banner */}
      {isConfirmMode && draft && (
        <section className="voxel-card border-sunny-amber-border bg-sunny-amber-tint/55 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="font-heading text-base font-extrabold text-ink-primary flex items-center gap-2">
                <FileJson className="h-4 w-4 text-sunny-amber-text" />
                {ce.confirmBannerTitle}
              </div>
              <p className="text-xs text-ink-secondary">
                {draft.mode === "upload_confirm" && draft.uploadFilename
                  ? ce.confirmBannerUploadDesc(draft.uploadFilename)
                  : ce.confirmBannerNewDesc}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-metric text-ink-primary">
                <span className="rounded-badge border border-border-voxel bg-surface px-2 py-0.5">
                  Units: {draft.bundle.config.units.length}
                </span>
                {draft.bundle.pretest && (
                  <span className="rounded-badge border border-cube-blue-border bg-cube-blue-tint px-2 py-0.5 text-cube-blue-text">
                    Pre-test: {draft.bundle.pretest.length} Qs
                  </span>
                )}
                {draft.bundle.posttest && (
                  <span className="rounded-badge border border-voxel-green-border bg-voxel-green-tint px-2 py-0.5 text-voxel-green-text">
                    Post-test: {draft.bundle.posttest.length} Qs
                  </span>
                )}
                {totalStarterFiles > 0 && (
                  <span className="rounded-badge border border-border-voxel bg-surface px-2 py-0.5">
                    {ce.starterFilesBadge(totalStarterFiles)}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCancelDraft}
                className="voxel-btn-secondary px-3 py-2 text-xs"
              >
                <X className="h-3.5 w-3.5" />
                {ce.cancelDraftButton}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="voxel-btn-primary px-4 py-2 text-xs"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? ce.savingButton : ce.confirmAndSaveButton}
              </button>
            </div>
          </div>

          {draft.warnings.length > 0 && (
            <div className="rounded-control border border-sunny-amber-border bg-surface/90 p-3 space-y-1 text-xs text-sunny-amber-text">
              {draft.warnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {loadingModule && !draft && (
        <div className="voxel-card p-10 flex items-center justify-center gap-2 text-xs text-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin text-voxel-green" />
          {t.modulePage.loading}
        </div>
      )}

      {draft && (
        <>
          {/* Card 1: Metadata & Path/Milestone Placement */}
          <section className="voxel-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-voxel pb-3">
              <h2 className="font-heading text-lg font-extrabold text-ink-primary">
                {ce.metadataHeading}
              </h2>
              <span className="text-[11px] font-metric text-ink-muted">
                {ce.englishOnlyHint}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
              <div className="md:col-span-4">
                <label className="block text-xs font-bold text-ink-primary mb-1">
                  {ce.moduleIdLabel}
                </label>
                <input
                  type="text"
                  value={draft.bundle.config.id}
                  disabled={!isConfirmMode}
                  onChange={(e) =>
                    updateConfig((cfg) => ({ ...cfg, id: e.target.value }))
                  }
                  className="voxel-input font-mono text-xs disabled:opacity-65"
                />
              </div>

              <div className="md:col-span-8">
                <label className="block text-xs font-bold text-ink-primary mb-1">
                  {ce.moduleTitleLabel}
                </label>
                <input
                  type="text"
                  value={draft.bundle.config.title}
                  onChange={(e) =>
                    updateConfig((cfg) => ({ ...cfg, title: e.target.value }))
                  }
                  className="voxel-input text-xs font-semibold"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-bold text-ink-primary mb-1">
                  {ce.domainLabel}
                </label>
                <select
                  value={draft.bundle.config.domain}
                  onChange={(e) =>
                    updateConfig((cfg) => ({
                      ...cfg,
                      domain: e.target.value as Domain,
                    }))
                  }
                  className="voxel-input text-xs"
                >
                  <option value="web">Web</option>
                  <option value="network">Network</option>
                  <option value="ml">AI / ML</option>
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-bold text-ink-primary mb-1">
                  {ce.difficultyLabel}
                </label>
                <select
                  value={draft.bundle.config.difficulty}
                  onChange={(e) =>
                    updateConfig((cfg) => ({
                      ...cfg,
                      difficulty: e.target.value as Difficulty,
                    }))
                  }
                  className="voxel-input text-xs"
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-ink-primary mb-1">
                  {ce.estimatedHoursLabel}
                </label>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={draft.bundle.config.estimated_hours}
                  onChange={(e) =>
                    updateConfig((cfg) => ({
                      ...cfg,
                      estimated_hours: Math.max(0.5, Number(e.target.value) || 1),
                    }))
                  }
                  className="voxel-input font-metric text-xs"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-ink-primary mb-1">
                  {ce.pretestThresholdLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={draft.bundle.config.pass_thresholds.pretest_skip_score}
                  onChange={(e) =>
                    updateConfig((cfg) => ({
                      ...cfg,
                      pass_thresholds: {
                        ...cfg.pass_thresholds,
                        pretest_skip_score: Math.min(
                          100,
                          Math.max(0, Number(e.target.value) || 0),
                        ),
                      },
                    }))
                  }
                  className="voxel-input font-metric text-xs"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-ink-primary mb-1">
                  {ce.posttestThresholdLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={draft.bundle.config.pass_thresholds.posttest_pass_score}
                  onChange={(e) =>
                    updateConfig((cfg) => ({
                      ...cfg,
                      pass_thresholds: {
                        ...cfg.pass_thresholds,
                        posttest_pass_score: Math.min(
                          100,
                          Math.max(0, Number(e.target.value) || 0),
                        ),
                      },
                    }))
                  }
                  className="voxel-input font-metric text-xs"
                />
              </div>
            </div>

            {/* Prerequisites */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-ink-primary">
                {ce.prerequisitesLabel}
              </div>
              {otherModules.length === 0 ? (
                <div className="text-xs text-ink-muted">{ce.noPrerequisites}</div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {otherModules.map((mod) => {
                    const selected = draft.bundle.config.prerequisites.includes(
                      mod.moduleId,
                    );
                    return (
                      <button
                        key={mod.moduleId}
                        type="button"
                        onClick={() =>
                          updateConfig((cfg) => ({
                            ...cfg,
                            prerequisites: selected
                              ? cfg.prerequisites.filter(
                                  (id) => id !== mod.moduleId,
                                )
                              : [...cfg.prerequisites, mod.moduleId],
                          }))
                        }
                        className={`rounded-badge border-[1.5px] px-2.5 py-1 text-[11px] font-metric font-semibold transition-all ${
                          selected
                            ? "border-cube-blue-border bg-cube-blue-tint text-cube-blue-text"
                            : "border-border-voxel bg-surface-subtle text-ink-secondary hover:bg-surface-muted"
                        }`}
                      >
                        {mod.moduleId}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Learning Path & Milestone Placement */}
            <div className="pt-3 border-t border-border-voxel space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-ink-primary">
                    {ce.placementHeading}
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    {ce.placementHint}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsDirty(true);
                    setDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            placements: [
                              ...prev.placements,
                              ...makeDefaultPlacement(paths),
                            ],
                          }
                        : prev,
                    );
                  }}
                  className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
                >
                  <Plus className="h-3 w-3" />
                  {ce.addPlacementButton}
                </button>
              </div>

              <div className="space-y-2.5">
                {draft.placements.map((placement, idx) => {
                  const pathObj = paths.find((p) => p.id === placement.pathId);
                  const milestones = pathObj?.milestones ?? [];
                  return (
                    <div
                      key={`${placement.pathId}-${idx}`}
                      className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-3 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
                    >
                      <div className="md:col-span-4">
                        <select
                          value={placement.pathId}
                          onChange={(e) => {
                            const nextPathId = e.target.value;
                            const nextPath = paths.find(
                              (p) => p.id === nextPathId,
                            );
                            const firstMs = nextPath?.milestones[0];
                            setIsDirty(true);
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    placements: prev.placements.map((row, i) =>
                                      i === idx
                                        ? {
                                            pathId: nextPathId,
                                            milestoneId:
                                              firstMs?.id ?? "m1-custom",
                                            milestoneTitle:
                                              firstMs?.title ??
                                              "Milestone 1: Custom",
                                            createNewMilestone: !firstMs,
                                          }
                                        : row,
                                    ),
                                  }
                                : prev,
                            );
                          }}
                          className="voxel-input text-xs font-semibold"
                        >
                          {paths.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-5">
                        {placement.createNewMilestone ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={placement.milestoneId}
                              onChange={(e) => {
                                setIsDirty(true);
                                setDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        placements: prev.placements.map(
                                          (row, i) =>
                                            i === idx
                                              ? {
                                                  ...row,
                                                  milestoneId: e.target.value,
                                                }
                                              : row,
                                        ),
                                      }
                                    : prev,
                                );
                              }}
                              placeholder={ce.newMilestoneIdPlaceholder}
                              className="voxel-input font-mono text-xs"
                            />
                            <input
                              type="text"
                              value={placement.milestoneTitle}
                              onChange={(e) => {
                                setIsDirty(true);
                                setDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        placements: prev.placements.map(
                                          (row, i) =>
                                            i === idx
                                              ? {
                                                  ...row,
                                                  milestoneTitle: e.target.value,
                                                }
                                              : row,
                                        ),
                                      }
                                    : prev,
                                );
                              }}
                              placeholder={ce.newMilestoneTitlePlaceholder}
                              className="voxel-input text-xs"
                            />
                          </div>
                        ) : (
                          <select
                            value={placement.milestoneId}
                            onChange={(e) => {
                              const nextMsId = e.target.value;
                              const msObj = milestones.find(
                                (m) => m.id === nextMsId,
                              );
                              setIsDirty(true);
                              setDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      placements: prev.placements.map(
                                        (row, i) =>
                                          i === idx
                                            ? {
                                                ...row,
                                                milestoneId: nextMsId,
                                                milestoneTitle:
                                                  msObj?.title ?? nextMsId,
                                              }
                                            : row,
                                      ),
                                    }
                                  : prev,
                              );
                            }}
                            className="voxel-input text-xs"
                          >
                            {milestones.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.title}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div className="md:col-span-3 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setIsDirty(true);
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    placements: prev.placements.map((row, i) => {
                                      if (i !== idx) return row;
                                      const nextNew = !row.createNewMilestone;
                                      const fallbackMs = milestones[0];
                                      return nextNew
                                        ? {
                                            ...row,
                                            createNewMilestone: true,
                                            milestoneId: `m${milestones.length + 1}-custom`,
                                            milestoneTitle: `Milestone ${milestones.length + 1}: Custom Track`,
                                          }
                                        : {
                                            ...row,
                                            createNewMilestone: false,
                                            milestoneId:
                                              fallbackMs?.id ?? row.milestoneId,
                                            milestoneTitle:
                                              fallbackMs?.title ??
                                              row.milestoneTitle,
                                          };
                                    }),
                                  }
                                : prev,
                            );
                          }}
                          className="voxel-btn-secondary px-2 py-1 text-[11px]"
                        >
                          {placement.createNewMilestone
                            ? ce.existingMilestoneToggle
                            : ce.newMilestoneToggle}
                        </button>
                        <button
                          type="button"
                          disabled={draft.placements.length <= 1}
                          onClick={() => {
                            setIsDirty(true);
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    placements: prev.placements.filter(
                                      (_, i) => i !== idx,
                                    ),
                                  }
                                : prev,
                            );
                          }}
                          className="voxel-btn-secondary p-1.5 hover:text-lava-coral-text"
                          aria-label="Remove placement"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Card 2: Unit Structure & Simple Content Editor */}
          <section className="voxel-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-voxel pb-3">
              <h2 className="font-heading text-lg font-extrabold text-ink-primary">
                {ce.structureHeading}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddUnit("feynman")}
                  className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
                >
                  <BookOpen className="h-3 w-3 text-sunny-amber" />
                  {ce.addLessonButton}
                </button>
                <button
                  type="button"
                  onClick={() => handleAddUnit("lab")}
                  className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
                >
                  <FlaskConical className="h-3 w-3 text-voxel-green" />
                  {ce.addLabButton}
                </button>
                <button
                  type="button"
                  onClick={() => handleAddUnit("capstone")}
                  className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
                >
                  <ShieldCheck className="h-3 w-3 text-voxel-violet" />
                  {ce.addCapstoneButton}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left: Ordered Unit Outline */}
              <div className="lg:col-span-5 space-y-2">
                {draft.bundle.config.units.map((unit, idx) => {
                  const active = unit.id === selectedUnitId;
                  const Icon =
                    unit.type === "feynman"
                      ? BookOpen
                      : unit.type === "lab"
                        ? FlaskConical
                        : ShieldCheck;
                  const typeTone =
                    unit.type === "feynman"
                      ? "text-sunny-amber"
                      : unit.type === "lab"
                        ? "text-voxel-green"
                        : "text-voxel-violet";

                  return (
                    <div
                      key={unit.id}
                      className={`rounded-control border-[1.5px] p-2.5 flex items-center justify-between gap-2 transition-all ${
                        active
                          ? "border-voxel-green-deep bg-voxel-green-tint/70 shadow-[0_2px_0_var(--green-border)]"
                          : "border-border-voxel bg-surface-subtle hover:bg-surface-muted/60"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUnitId(unit.id);
                          setMdTab("write");
                        }}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left"
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${typeTone}`} />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-ink-primary truncate">
                            {unit.type === "feynman"
                              ? (unit.title ?? unit.id)
                              : unit.title}
                          </div>
                          <div className="text-[10px] font-metric text-ink-muted truncate">
                            {unit.type.toUpperCase()} • {unit.id}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0 || deletingUnitId !== null}
                          onClick={() => handleMoveUnit(idx, -1)}
                          className="voxel-btn-secondary p-1"
                          aria-label={ce.moveUpAria}
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={
                            idx === draft.bundle.config.units.length - 1 ||
                            deletingUnitId !== null
                          }
                          onClick={() => handleMoveUnit(idx, 1)}
                          className="voxel-btn-secondary p-1"
                          aria-label={ce.moveDownAria}
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingUnitId !== null}
                          onClick={() => handleDuplicateUnit(unit)}
                          className="voxel-btn-secondary p-1 hover:text-voxel-violet"
                          title={ce.duplicateUnitAria}
                          aria-label={ce.duplicateUnitAria}
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={
                            draft.bundle.config.units.length <= 1 ||
                            deletingUnitId !== null
                          }
                          onClick={() => void handleDeleteUnit(unit.id)}
                          title={
                            draft.bundle.config.units.length <= 1
                              ? ce.cannotDeleteLastUnitTitle
                              : confirmDeleteUnitId === unit.id
                                ? ce.confirmDeleteUnitAria
                                : ce.deleteUnitAria
                          }
                          className={
                            confirmDeleteUnitId === unit.id
                              ? "voxel-btn-danger px-2 py-1 text-[10px]"
                              : "voxel-btn-secondary p-1 hover:border-lava-coral-border hover:bg-lava-coral-tint hover:text-lava-coral-text"
                          }
                          aria-label={
                            confirmDeleteUnitId === unit.id
                              ? ce.confirmDeleteUnitAria
                              : ce.deleteUnitAria
                          }
                        >
                          {deletingUnitId === unit.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                          {confirmDeleteUnitId === unit.id && (
                            <span>{ce.confirmShort}</span>
                          )}
                        </button>
                        {confirmDeleteUnitId === unit.id && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUnitId(null)}
                            className="voxel-btn-secondary p-1"
                            aria-label={ce.cancelDraftButton}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Right: Selected Unit Content Editor */}
              <div className="lg:col-span-7 rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-4 space-y-4">
                {!selectedUnit ? (
                  <p className="text-xs text-ink-muted py-6 text-center">
                    {ce.selectUnitPrompt}
                  </p>
                ) : selectedUnit.type === "feynman" ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-ink-primary">
                        {ce.unitTitleLabel}
                      </label>
                      <div className="inline-flex items-center gap-1.5">
                        <span className="text-[10px] font-metric font-bold uppercase text-ink-muted">
                          {ce.contentLanguageLabel}:
                        </span>
                        <div className="voxel-pill-group text-[11px] font-metric font-bold uppercase">
                          {(["id", "en"] as const).map((langOpt) => (
                            <button
                              key={langOpt}
                              type="button"
                              onClick={() => setContentLang(langOpt)}
                              className={`rounded-[5px] px-2 py-0.5 transition-colors ${
                                contentLang === langOpt
                                  ? "bg-voxel-green text-[#FFFDF9]"
                                  : "text-ink-secondary hover:text-ink-primary"
                              }`}
                            >
                              {langOpt.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={selectedUnit.title ?? ""}
                      onChange={(e) =>
                        updateConfig((cfg) => ({
                          ...cfg,
                          units: cfg.units.map((u) =>
                            u.id === selectedUnit.id && u.type === "feynman"
                              ? { ...u, title: e.target.value }
                              : u,
                          ),
                        }))
                      }
                      className="voxel-input text-xs font-semibold"
                    />

                    <div>
                      <label className="block text-xs font-bold text-ink-primary mb-1">
                        {ce.feynmanPromptLabel} ({contentLang.toUpperCase()})
                      </label>
                      <textarea
                        rows={2}
                        value={
                          contentLang === "id"
                            ? (selectedUnit.feynman_prompt_id ??
                              selectedUnit.feynman_prompt)
                            : selectedUnit.feynman_prompt
                        }
                        onChange={(e) =>
                          updateConfig((cfg) => ({
                            ...cfg,
                            units: cfg.units.map((u) =>
                              u.id === selectedUnit.id && u.type === "feynman"
                                ? contentLang === "id"
                                  ? { ...u, feynman_prompt_id: e.target.value }
                                  : { ...u, feynman_prompt: e.target.value }
                                : u,
                            ),
                          }))
                        }
                        className="voxel-input text-xs"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-ink-primary">
                          {ce.lessonMarkdownLabel} ({contentLang.toUpperCase()})
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setMdTab("write")}
                            className={`rounded-badge border px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1 ${
                              mdTab === "write"
                                ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text"
                                : "border-border-voxel bg-surface text-ink-secondary"
                            }`}
                          >
                            <Pencil className="h-3 w-3" />
                            {ce.markdownWriteTab}
                          </button>
                          <button
                            type="button"
                            onClick={() => setMdTab("preview")}
                            className={`rounded-badge border px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1 ${
                              mdTab === "preview"
                                ? "border-cube-blue-border bg-cube-blue-tint text-cube-blue-text"
                                : "border-border-voxel bg-surface text-ink-secondary"
                            }`}
                          >
                            <Eye className="h-3 w-3" />
                            {ce.markdownPreviewTab}
                          </button>
                        </div>
                      </div>

                      {mdTab === "write" ? (
                        <textarea
                          rows={12}
                          value={selectedLessonMarkdown}
                          onChange={(e) =>
                            updateLessonMarkdown(
                              selectedUnit.id,
                              e.target.value,
                              contentLang,
                            )
                          }
                          className="voxel-input font-mono text-xs leading-relaxed"
                        />
                      ) : (
                        <div className="rounded-control border-[1.5px] border-border-voxel bg-surface p-4 max-h-[420px] overflow-y-auto">
                          <LessonMarkdown markdown={selectedLessonMarkdown} />
                        </div>
                      )}
                    </div>
                  </>
                ) : selectedUnit.type === "lab" ? (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-ink-primary mb-1">
                        {ce.unitTitleLabel}
                      </label>
                      <input
                        type="text"
                        value={selectedUnit.title}
                        onChange={(e) =>
                          updateConfig((cfg) => ({
                            ...cfg,
                            units: cfg.units.map((u) =>
                              u.id === selectedUnit.id && u.type === "lab"
                                ? { ...u, title: e.target.value }
                                : u,
                            ),
                          }))
                        }
                        className="voxel-input text-xs font-semibold"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-ink-primary mb-1">
                          {ce.labLevelLabel}
                        </label>
                        <select
                          value={selectedUnit.level}
                          onChange={(e) =>
                            updateConfig((cfg) => ({
                              ...cfg,
                              units: cfg.units.map((u) =>
                                u.id === selectedUnit.id && u.type === "lab"
                                  ? { ...u, level: e.target.value as LabLevel }
                                  : u,
                              ),
                            }))
                          }
                          className="voxel-input text-xs"
                        >
                          <option value="under_the_hood">
                            Lab 0: Under the Hood
                          </option>
                          <option value="clean_build">
                            Case 1: Clean Build
                          </option>
                          <option value="messy_reality">
                            Case 2: Messy Reality
                          </option>
                          <option value="production_fire">
                            Case 3: Production Fire
                          </option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-ink-primary mb-1">
                          {ce.labRuntimeLabel}
                        </label>
                        <select
                          value={selectedUnit.lab_runtime}
                          onChange={(e) =>
                            updateConfig((cfg) => ({
                              ...cfg,
                              units: cfg.units.map((u) =>
                                u.id === selectedUnit.id && u.type === "lab"
                                  ? {
                                      ...u,
                                      lab_runtime: e.target.value as Domain,
                                    }
                                  : u,
                              ),
                            }))
                          }
                          className="voxel-input text-xs"
                        >
                          <option value="web">web</option>
                          <option value="network">network</option>
                          <option value="ml">ml</option>
                        </select>
                      </div>
                    </div>

                    <div className="rounded-control border border-border-voxel bg-surface px-3 py-2 text-xs font-metric text-ink-secondary">
                      {ce.starterFilesBadge(
                        draft.starterFileCounts[selectedUnit.id] ?? 0,
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-ink-primary mb-1">
                          {ce.unitTitleLabel}
                        </label>
                        <input
                          type="text"
                          value={selectedUnit.title}
                          onChange={(e) =>
                            updateConfig((cfg) => ({
                              ...cfg,
                              units: cfg.units.map((u) =>
                                u.id === selectedUnit.id && u.type === "capstone"
                                  ? { ...u, title: e.target.value }
                                  : u,
                              ),
                            }))
                          }
                          className="voxel-input text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-ink-primary mb-1">
                          {ce.labRuntimeLabel}
                        </label>
                        <select
                          value={selectedUnit.lab_runtime}
                          onChange={(e) =>
                            updateConfig((cfg) => ({
                              ...cfg,
                              units: cfg.units.map((u) =>
                                u.id === selectedUnit.id && u.type === "capstone"
                                  ? {
                                      ...u,
                                      lab_runtime: e.target.value as Domain,
                                    }
                                  : u,
                              ),
                            }))
                          }
                          className="voxel-input text-xs"
                        >
                          <option value="web">web</option>
                          <option value="network">network</option>
                          <option value="ml">ml</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="text-[10px] font-metric font-bold uppercase text-ink-muted">
                          {ce.contentLanguageLabel}:
                        </span>
                        <div className="voxel-pill-group text-[11px] font-metric font-bold uppercase">
                          {(["id", "en"] as const).map((langOpt) => (
                            <button
                              key={langOpt}
                              type="button"
                              onClick={() => setContentLang(langOpt)}
                              className={`rounded-[5px] px-2 py-0.5 transition-colors ${
                                contentLang === langOpt
                                  ? "bg-voxel-green text-[#FFFDF9]"
                                  : "text-ink-secondary hover:text-ink-primary"
                              }`}
                            >
                              {langOpt.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Capstone README */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-ink-primary">
                          {ce.capstoneReadmeLabel} ({contentLang.toUpperCase()})
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setMdTab("write")}
                            className={`rounded-badge border px-2.5 py-1 text-[11px] font-semibold ${
                              mdTab === "write"
                                ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text"
                                : "border-border-voxel bg-surface text-ink-secondary"
                            }`}
                          >
                            {ce.markdownWriteTab}
                          </button>
                          <button
                            type="button"
                            onClick={() => setMdTab("preview")}
                            className={`rounded-badge border px-2.5 py-1 text-[11px] font-semibold ${
                              mdTab === "preview"
                                ? "border-cube-blue-border bg-cube-blue-tint text-cube-blue-text"
                                : "border-border-voxel bg-surface text-ink-secondary"
                            }`}
                          >
                            {ce.markdownPreviewTab}
                          </button>
                        </div>
                      </div>
                      {mdTab === "write" ? (
                        <textarea
                          rows={7}
                          value={
                            contentLang === "id"
                              ? (draft.bundle.capstoneReadmeId ??
                                draft.bundle.capstoneReadme ??
                                "")
                              : (draft.bundle.capstoneReadme ?? "")
                          }
                          onChange={(e) => {
                            setIsDirty(true);
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    bundle: {
                                      ...prev.bundle,
                                      ...(contentLang === "id"
                                        ? { capstoneReadmeId: e.target.value }
                                        : { capstoneReadme: e.target.value }),
                                    },
                                  }
                                : prev,
                            );
                          }}
                          className="voxel-input font-mono text-xs"
                        />
                      ) : (
                        <div className="rounded-control border-[1.5px] border-border-voxel bg-surface p-4 max-h-[300px] overflow-y-auto">
                          <LessonMarkdown
                            markdown={
                              contentLang === "id"
                                ? (draft.bundle.capstoneReadmeId ??
                                  draft.bundle.capstoneReadme ??
                                  "")
                                : (draft.bundle.capstoneReadme ?? "")
                            }
                          />
                        </div>
                      )}
                    </div>

                    {/* Capstone Rubric Criteria */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-ink-primary">
                          {ce.capstoneCriteriaLabel} ({contentLang.toUpperCase()})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateCapstoneRubric((r) =>
                              contentLang === "id"
                                ? {
                                    ...r,
                                    pass_criteria_id: [
                                      ...(r.pass_criteria_id ?? r.pass_criteria),
                                      "",
                                    ],
                                  }
                                : {
                                    ...r,
                                    pass_criteria: [...r.pass_criteria, ""],
                                  },
                            )
                          }
                          className="voxel-btn-secondary px-2 py-1 text-[11px]"
                        >
                          <Plus className="h-3 w-3" />
                          {ce.addItemButton}
                        </button>
                      </div>
                      {(contentLang === "id"
                        ? (draft.bundle.capstoneRubric?.pass_criteria_id ??
                          draft.bundle.capstoneRubric?.pass_criteria ??
                          [])
                        : (draft.bundle.capstoneRubric?.pass_criteria ?? [])
                      ).map((criterion, idx, arr) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={criterion}
                            onChange={(e) =>
                              updateCapstoneRubric((r) => {
                                if (contentLang === "id") {
                                  const base = [
                                    ...(r.pass_criteria_id ?? r.pass_criteria),
                                  ];
                                  base[idx] = e.target.value;
                                  return { ...r, pass_criteria_id: base };
                                }
                                return {
                                  ...r,
                                  pass_criteria: r.pass_criteria.map((c, i) =>
                                    i === idx ? e.target.value : c,
                                  ),
                                };
                              })
                            }
                            className="voxel-input text-xs flex-1"
                          />
                          <button
                            type="button"
                            disabled={arr.length <= 1}
                            onClick={() =>
                              updateCapstoneRubric((r) => {
                                if (contentLang === "id") {
                                  const base = (
                                    r.pass_criteria_id ?? r.pass_criteria
                                  ).filter((_, i) => i !== idx);
                                  return { ...r, pass_criteria_id: base };
                                }
                                return {
                                  ...r,
                                  pass_criteria: r.pass_criteria.filter(
                                    (_, i) => i !== idx,
                                  ),
                                };
                              })
                            }
                            className="voxel-btn-secondary p-1.5 hover:text-lava-coral-text"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Capstone Grill Me Questions */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-ink-primary">
                          {ce.capstoneGrillLabel} ({contentLang.toUpperCase()})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateCapstoneRubric((r) =>
                              contentLang === "id"
                                ? {
                                    ...r,
                                    grill_me_questions_id: [
                                      ...(r.grill_me_questions_id ??
                                        r.grill_me_questions),
                                      "",
                                    ],
                                  }
                                : {
                                    ...r,
                                    grill_me_questions: [
                                      ...r.grill_me_questions,
                                      "",
                                    ],
                                  },
                            )
                          }
                          className="voxel-btn-secondary px-2 py-1 text-[11px]"
                        >
                          <Plus className="h-3 w-3" />
                          {ce.addItemButton}
                        </button>
                      </div>
                      {(contentLang === "id"
                        ? (draft.bundle.capstoneRubric?.grill_me_questions_id ??
                          draft.bundle.capstoneRubric?.grill_me_questions ??
                          [])
                        : (draft.bundle.capstoneRubric?.grill_me_questions ?? [])
                      ).map((q, idx, arr) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={q}
                            onChange={(e) =>
                              updateCapstoneRubric((r) => {
                                if (contentLang === "id") {
                                  const base = [
                                    ...(r.grill_me_questions_id ??
                                      r.grill_me_questions),
                                  ];
                                  base[idx] = e.target.value;
                                  return { ...r, grill_me_questions_id: base };
                                }
                                return {
                                  ...r,
                                  grill_me_questions: r.grill_me_questions.map(
                                    (item, i) =>
                                      i === idx ? e.target.value : item,
                                  ),
                                };
                              })
                            }
                            className="voxel-input text-xs flex-1"
                          />
                          <button
                            type="button"
                            disabled={arr.length <= 1}
                            onClick={() =>
                              updateCapstoneRubric((r) => {
                                if (contentLang === "id") {
                                  const base = (
                                    r.grill_me_questions_id ??
                                    r.grill_me_questions
                                  ).filter((_, i) => i !== idx);
                                  return { ...r, grill_me_questions_id: base };
                                }
                                return {
                                  ...r,
                                  grill_me_questions:
                                    r.grill_me_questions.filter(
                                      (_, i) => i !== idx,
                                    ),
                                };
                              })
                            }
                            className="voxel-btn-secondary p-1.5 hover:text-lava-coral-text"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* Unsaved Changes Banner */}
          {!isConfirmMode && isDirty && (
            <div className="rounded-control border-[1.5px] border-sunny-amber-border bg-sunny-amber-tint/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-sunny-amber-text">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{ce.unsavedChangesNotice}</span>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="voxel-btn-primary px-3 py-1.5 text-xs"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? ce.savingButton : ce.saveOverlayButton}
              </button>
            </div>
          )}

          {/* Bottom Save & Reset / Delete Bar */}
          <div className="voxel-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {!isConfirmMode && draft.source === "git_override" && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleResetModule(draft.bundle.config.id)}
                  className={
                    confirmResetBar
                      ? "voxel-btn-danger px-3.5 py-2 text-xs"
                      : "voxel-btn-secondary px-3.5 py-2 text-xs hover:border-sunny-amber-border hover:text-sunny-amber-text"
                  }
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {confirmResetBar ? ce.confirmResetGit : ce.resetGitButton}
                </button>
              )}

              {!isConfirmMode && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void handleDeleteModule(draft.bundle.config.id)
                  }
                  className={
                    confirmDeleteBar
                      ? "voxel-btn-danger px-3.5 py-2 text-xs"
                      : "voxel-btn-secondary px-3.5 py-2 text-xs hover:border-lava-coral-border hover:bg-lava-coral-tint hover:text-lava-coral-text"
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {confirmDeleteBar
                    ? ce.confirmDeleteModule
                    : ce.deleteModuleButton}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {isConfirmMode && (
                <button
                  type="button"
                  onClick={handleCancelDraft}
                  className="voxel-btn-secondary px-3.5 py-2 text-xs"
                >
                  {ce.cancelDraftButton}
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="voxel-btn-primary px-5 py-2 text-xs"
              >
                <Save className="h-3.5 w-3.5" />
                {saving
                  ? ce.savingButton
                  : isConfirmMode
                    ? ce.confirmAndSaveButton
                    : ce.saveOverlayButton}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
