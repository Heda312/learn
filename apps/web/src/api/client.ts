import { type ZodType, type ZodTypeDef } from "zod";
import {
  AuthLoginRequestSchema,
  AuthStatusResponseSchema,
  BridgeSnapshotResponseSchema,
  ChangePasswordRequestSchema,
  ChangePasswordResponseSchema,
  ChatMessageRequestSchema,
  ChatMessageResponseSchema,
  ChatSessionDetailResponseSchema,
  CreateMistakeLogRequestSchema,
  CurriculumEditorOverviewResponseSchema,
  CurriculumSyncResponseSchema,
  CustomQuestionsOverviewResponseSchema,
  DEFAULT_LOCALE,
  DeleteCustomQuestionResponseSchema,
  DeleteMistakeLogResponseSchema,
  DeleteModuleOverlayResponseSchema,
  DeleteModuleUnitResponseSchema,
  EditableModuleDetailResponseSchema,
  HealthResponseSchema,
  ImportCustomQuestionsRequestSchema,
  ImportCustomQuestionsResponseSchema,
  LaunchLabRequestSchema,
  LaunchLabResponseSchema,
  MistakeLogItemSchema,
  MistakeLogListResponseSchema,
  ModuleCustomQuestionsResponseSchema,
  ModuleDetailResponseSchema,
  ParseModuleUploadRequestSchema,
  ParseModuleUploadResponseSchema,
  PathListResponseSchema,
  PathProgressResponseSchema,
  PublicAssessmentResponseSchema,
  ReorderCustomQuestionsRequestSchema,
  ReorderCustomQuestionsResponseSchema,
  RestoreHiddenModuleResponseSchema,
  SaveModuleOverlayRequestSchema,
  SaveModuleOverlayResponseSchema,
  SubmitAssessmentRequestSchema,
  SubmitAssessmentResponseSchema,
  SubmitWarmupRequestSchema,
  SubmitWarmupResponseSchema,
  TimelineResponseSchema,
  UpdateMistakeLogRequestSchema,
  WarmupResponseSchema,
  WsBridgeStatusResponseSchema,
  type AssessmentTestType,
  type AuthLoginRequest,
  type AuthStatusResponse,
  type BridgeSnapshotResponse,
  type ChangePasswordRequest,
  type ChangePasswordResponse,
  type ChatMessageRequest,
  type ChatMessageResponse,
  type ChatSessionDetailResponse,
  type CreateMistakeLogRequest,
  type CurriculumEditorOverviewResponse,
  type CurriculumSyncResponse,
  type CustomQuestionsOverviewResponse,
  type DeleteCustomQuestionResponse,
  type DeleteMistakeLogResponse,
  type DeleteModuleOverlayResponse,
  type DeleteModuleUnitResponse,
  type Domain,
  type EditableModuleDetailResponse,
  type HealthResponse,
  type ImportCustomQuestionsRequest,
  type ImportCustomQuestionsResponse,
  type LaunchLabRequest,
  type LaunchLabResponse,
  type Locale,
  type MistakeLogItem,
  type MistakeLogListResponse,
  type ModuleCustomQuestionsResponse,
  type ModuleDetailResponse,
  type ParseModuleUploadRequest,
  type ParseModuleUploadResponse,
  type PathListResponse,
  type PathProgressResponse,
  type PublicAssessmentResponse,
  type ReorderCustomQuestionsRequest,
  type ReorderCustomQuestionsResponse,
  type RestoreHiddenModuleResponse,
  type SaveModuleOverlayRequest,
  type SaveModuleOverlayResponse,
  type SubmitAssessmentRequest,
  type SubmitAssessmentResponse,
  type SubmitWarmupRequest,
  type SubmitWarmupResponse,
  type TimelineResponse,
  type UpdateMistakeLogRequest,
  type WarmupResponse,
  type WsBridgeStatusResponse,
} from "@learnforge/shared";

export class ApiError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
  }
}

let unauthorizedHandler: (() => void) | null = null;
let currentLocale: Locale = DEFAULT_LOCALE;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function setApiLocale(locale: Locale): void {
  currentLocale = locale;
}

export function getApiLocale(): Locale {
  return currentLocale;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  notifyOnUnauthorized?: boolean;
}

async function requestJson<T>(
  url: string,
  schema: ZodType<T, ZodTypeDef, unknown>,
  options: RequestOptions = {},
): Promise<T> {
  const { method = "GET", body, notifyOnUnauthorized = true } = options;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Language": currentLocale,
  };
  const init: RequestInit = {
    method,
    credentials: "include",
    headers,
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  const response = await fetch(url, init);

  if (response.status === 401 && notifyOnUnauthorized && unauthorizedHandler) {
    unauthorizedHandler();
  }

  let rawData: unknown = null;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    rawData = (await response.json()) as unknown;
  } else {
    const text = await response.text();
    rawData = text.length > 0 ? { error: text } : null;
  }

  if (!response.ok) {
    const errorMessage =
      rawData !== null &&
      typeof rawData === "object" &&
      "error" in rawData &&
      typeof (rawData as { error?: unknown }).error === "string"
        ? (rawData as { error: string }).error
        : `Request failed with status ${response.status}`;
    throw new ApiError(errorMessage, response.status);
  }

  return schema.parse(rawData);
}

export const apiClient = {
  getHealth(): Promise<HealthResponse> {
    return requestJson("/api/health", HealthResponseSchema, {
      notifyOnUnauthorized: false,
    });
  },

  getWsStatus(): Promise<WsBridgeStatusResponse> {
    return requestJson("/api/ws/status", WsBridgeStatusResponseSchema);
  },

  launchLab(payload: LaunchLabRequest): Promise<LaunchLabResponse> {
    const validated = LaunchLabRequestSchema.parse(payload);
    return requestJson("/api/labs/launch", LaunchLabResponseSchema, {
      method: "POST",
      body: validated,
    });
  },

  requestSnapshot(): Promise<BridgeSnapshotResponse> {
    return requestJson("/api/ws/snapshot", BridgeSnapshotResponseSchema, {
      method: "POST",
    });
  },

  sendChatMessage(payload: ChatMessageRequest): Promise<ChatMessageResponse> {
    const validated = ChatMessageRequestSchema.parse({
      ...payload,
      locale: payload.locale ?? currentLocale,
    });
    return requestJson("/api/chat", ChatMessageResponseSchema, {
      method: "POST",
      body: validated,
    });
  },

  getChatSession(sessionId: string): Promise<ChatSessionDetailResponse> {
    return requestJson(
      `/api/chat/sessions/${encodeURIComponent(sessionId)}`,
      ChatSessionDetailResponseSchema,
    );
  },

  getAuthStatus(): Promise<AuthStatusResponse> {
    return requestJson("/api/auth/status", AuthStatusResponseSchema, {
      notifyOnUnauthorized: false,
    });
  },

  login(payload: AuthLoginRequest): Promise<AuthStatusResponse> {
    const validated = AuthLoginRequestSchema.parse(payload);
    return requestJson("/api/auth/login", AuthStatusResponseSchema, {
      method: "POST",
      body: validated,
      notifyOnUnauthorized: false,
    });
  },

  logout(): Promise<AuthStatusResponse> {
    return requestJson("/api/auth/logout", AuthStatusResponseSchema, {
      method: "POST",
      notifyOnUnauthorized: false,
    });
  },

  changePassword(
    payload: ChangePasswordRequest,
  ): Promise<ChangePasswordResponse> {
    const validated = ChangePasswordRequestSchema.parse(payload);
    return requestJson("/api/auth/change-password", ChangePasswordResponseSchema, {
      method: "POST",
      body: validated,
      notifyOnUnauthorized: false,
    });
  },

  syncCurriculum(): Promise<CurriculumSyncResponse> {
    return requestJson("/api/curriculum/sync", CurriculumSyncResponseSchema, {
      method: "POST",
    });
  },

  getPaths(locale: Locale = currentLocale): Promise<PathListResponse> {
    return requestJson(
      `/api/paths?lang=${encodeURIComponent(locale)}`,
      PathListResponseSchema,
    );
  },

  getPathProgress(
    pathId: string,
    locale: Locale = currentLocale,
  ): Promise<PathProgressResponse> {
    return requestJson(
      `/api/paths/${encodeURIComponent(pathId)}/progress?lang=${encodeURIComponent(locale)}`,
      PathProgressResponseSchema,
    );
  },

  getTimeline(params?: {
    moduleId?: string;
    limit?: number;
  }): Promise<TimelineResponse> {
    const search = new URLSearchParams();
    if (params?.moduleId) {
      search.set("moduleId", params.moduleId);
    }
    if (params?.limit !== undefined) {
      search.set("limit", String(params.limit));
    }
    const qs = search.toString();
    return requestJson(
      qs ? `/api/progress/timeline?${qs}` : "/api/progress/timeline",
      TimelineResponseSchema,
    );
  },

  getModuleDetail(
    moduleId: string,
    locale: Locale = currentLocale,
  ): Promise<ModuleDetailResponse> {
    return requestJson(
      `/api/modules/${encodeURIComponent(moduleId)}?lang=${encodeURIComponent(locale)}`,
      ModuleDetailResponseSchema,
    );
  },

  getAssessment(
    moduleId: string,
    testType: "pretest" | "posttest",
    locale: Locale = currentLocale,
  ): Promise<PublicAssessmentResponse> {
    return requestJson(
      `/api/modules/${encodeURIComponent(moduleId)}/assessments/${testType}?lang=${encodeURIComponent(locale)}`,
      PublicAssessmentResponseSchema,
    );
  },

  submitAssessment(
    payload: SubmitAssessmentRequest,
  ): Promise<SubmitAssessmentResponse> {
    const validated = SubmitAssessmentRequestSchema.parse({
      ...payload,
      locale: payload.locale ?? currentLocale,
    });
    return requestJson(
      "/api/assessments/submit",
      SubmitAssessmentResponseSchema,
      {
        method: "POST",
        body: validated,
      },
    );
  },

  getWarmup(
    limit = 3,
    locale: Locale = currentLocale,
  ): Promise<WarmupResponse> {
    return requestJson(
      `/api/warmup?limit=${encodeURIComponent(String(limit))}&lang=${encodeURIComponent(locale)}`,
      WarmupResponseSchema,
    );
  },

  submitWarmup(payload: SubmitWarmupRequest): Promise<SubmitWarmupResponse> {
    const validated = SubmitWarmupRequestSchema.parse({
      ...payload,
      locale: payload.locale ?? currentLocale,
    });
    return requestJson("/api/warmup/submit", SubmitWarmupResponseSchema, {
      method: "POST",
      body: validated,
    });
  },

  listMistakes(filters?: {
    domain?: Domain;
    moduleId?: string;
    topicTag?: string;
  }): Promise<MistakeLogListResponse> {
    const search = new URLSearchParams();
    if (filters?.domain) search.set("domain", filters.domain);
    if (filters?.moduleId) search.set("moduleId", filters.moduleId);
    if (filters?.topicTag) search.set("topicTag", filters.topicTag);
    const qs = search.toString();
    return requestJson(
      qs ? `/api/mistakes?${qs}` : "/api/mistakes",
      MistakeLogListResponseSchema,
    );
  },

  createMistake(payload: CreateMistakeLogRequest): Promise<MistakeLogItem> {
    const validated = CreateMistakeLogRequestSchema.parse(payload);
    return requestJson("/api/mistakes", MistakeLogItemSchema, {
      method: "POST",
      body: validated,
    });
  },

  updateMistake(
    id: number,
    payload: UpdateMistakeLogRequest,
  ): Promise<MistakeLogItem> {
    const validated = UpdateMistakeLogRequestSchema.parse(payload);
    return requestJson(`/api/mistakes/${id}`, MistakeLogItemSchema, {
      method: "PATCH",
      body: validated,
    });
  },

  deleteMistake(id: number): Promise<DeleteMistakeLogResponse> {
    return requestJson(`/api/mistakes/${id}`, DeleteMistakeLogResponseSchema, {
      method: "DELETE",
    });
  },

  getCustomQuestionsOverview(
    locale: Locale = currentLocale,
  ): Promise<CustomQuestionsOverviewResponse> {
    return requestJson(
      `/api/custom-questions/overview?lang=${encodeURIComponent(locale)}`,
      CustomQuestionsOverviewResponseSchema,
    );
  },

  getModuleCustomQuestions(
    moduleId: string,
    testType: AssessmentTestType,
  ): Promise<ModuleCustomQuestionsResponse> {
    return requestJson(
      `/api/modules/${encodeURIComponent(moduleId)}/custom-questions?testType=${encodeURIComponent(testType)}`,
      ModuleCustomQuestionsResponseSchema,
    );
  },

  importCustomQuestions(
    moduleId: string,
    payload: ImportCustomQuestionsRequest,
  ): Promise<ImportCustomQuestionsResponse> {
    const validated = ImportCustomQuestionsRequestSchema.parse(payload);
    return requestJson(
      `/api/modules/${encodeURIComponent(moduleId)}/custom-questions/import`,
      ImportCustomQuestionsResponseSchema,
      {
        method: "POST",
        body: validated,
      },
    );
  },

  deleteCustomQuestion(
    moduleId: string,
    testType: AssessmentTestType,
    questionId: string,
    options?: { hideBase?: boolean },
  ): Promise<DeleteCustomQuestionResponse> {
    const hideParam = options?.hideBase ? "&hideBase=true" : "";
    return requestJson(
      `/api/modules/${encodeURIComponent(moduleId)}/custom-questions/${encodeURIComponent(questionId)}?testType=${encodeURIComponent(testType)}${hideParam}`,
      DeleteCustomQuestionResponseSchema,
      {
        method: "DELETE",
      },
    );
  },

  reorderCustomQuestions(
    moduleId: string,
    payload: ReorderCustomQuestionsRequest,
  ): Promise<ReorderCustomQuestionsResponse> {
    const validated = ReorderCustomQuestionsRequestSchema.parse(payload);
    return requestJson(
      `/api/modules/${encodeURIComponent(moduleId)}/custom-questions/reorder`,
      ReorderCustomQuestionsResponseSchema,
      {
        method: "POST",
        body: validated,
      },
    );
  },

  clearCustomQuestions(
    moduleId: string,
    testType: AssessmentTestType,
  ): Promise<DeleteCustomQuestionResponse> {
    return requestJson(
      `/api/modules/${encodeURIComponent(moduleId)}/custom-questions?testType=${encodeURIComponent(testType)}`,
      DeleteCustomQuestionResponseSchema,
      {
        method: "DELETE",
      },
    );
  },

  getCurriculumEditorOverview(): Promise<CurriculumEditorOverviewResponse> {
    return requestJson(
      "/api/curriculum-editor/overview",
      CurriculumEditorOverviewResponseSchema,
    );
  },

  getEditableModuleDetail(
    moduleId: string,
  ): Promise<EditableModuleDetailResponse> {
    return requestJson(
      `/api/curriculum-editor/modules/${encodeURIComponent(moduleId)}`,
      EditableModuleDetailResponseSchema,
    );
  },

  parseModuleUpload(
    payload: ParseModuleUploadRequest,
  ): Promise<ParseModuleUploadResponse> {
    const validated = ParseModuleUploadRequestSchema.parse(payload);
    return requestJson(
      "/api/curriculum-editor/modules/parse-upload",
      ParseModuleUploadResponseSchema,
      {
        method: "POST",
        body: validated,
      },
    );
  },

  saveModuleOverlay(
    payload: SaveModuleOverlayRequest,
  ): Promise<SaveModuleOverlayResponse> {
    const validated = SaveModuleOverlayRequestSchema.parse(payload);
    return requestJson(
      "/api/curriculum-editor/modules",
      SaveModuleOverlayResponseSchema,
      {
        method: "POST",
        body: validated,
      },
    );
  },

  deleteOrResetModuleOverlay(
    moduleId: string,
    mode: "auto" | "reset" | "delete" = "auto",
  ): Promise<DeleteModuleOverlayResponse> {
    const query = mode !== "auto" ? `?mode=${encodeURIComponent(mode)}` : "";
    return requestJson(
      `/api/curriculum-editor/modules/${encodeURIComponent(moduleId)}${query}`,
      DeleteModuleOverlayResponseSchema,
      {
        method: "DELETE",
      },
    );
  },

  restoreHiddenModule(
    moduleId: string,
  ): Promise<RestoreHiddenModuleResponse> {
    return requestJson(
      `/api/curriculum-editor/modules/${encodeURIComponent(moduleId)}/restore`,
      RestoreHiddenModuleResponseSchema,
      {
        method: "POST",
      },
    );
  },

  deleteModuleUnit(
    moduleId: string,
    unitId: string,
  ): Promise<DeleteModuleUnitResponse> {
    return requestJson(
      `/api/curriculum-editor/modules/${encodeURIComponent(moduleId)}/units/${encodeURIComponent(unitId)}`,
      DeleteModuleUnitResponseSchema,
      {
        method: "DELETE",
      },
    );
  },
};
