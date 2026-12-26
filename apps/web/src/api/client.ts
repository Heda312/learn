import { type ZodType, type ZodTypeDef } from "zod";
import {
  AuthLoginRequestSchema,
  AuthStatusResponseSchema,
  BridgeSnapshotResponseSchema,
  ChatMessageRequestSchema,
  ChatMessageResponseSchema,
  CreateMistakeLogRequestSchema,
  CurriculumSyncResponseSchema,
  DeleteMistakeLogResponseSchema,
  HealthResponseSchema,
  LaunchLabRequestSchema,
  LaunchLabResponseSchema,
  MistakeLogItemSchema,
  MistakeLogListResponseSchema,
  ModuleDetailResponseSchema,
  PathListResponseSchema,
  PathProgressResponseSchema,
  PublicAssessmentResponseSchema,
  SubmitAssessmentRequestSchema,
  SubmitAssessmentResponseSchema,
  SubmitWarmupRequestSchema,
  SubmitWarmupResponseSchema,
  TimelineResponseSchema,
  UpdateMistakeLogRequestSchema,
  WarmupResponseSchema,
  WsBridgeStatusResponseSchema,
  type AuthLoginRequest,
  type AuthStatusResponse,
  type BridgeSnapshotResponse,
  type ChatMessageRequest,
  type ChatMessageResponse,
  type CreateMistakeLogRequest,
  type CurriculumSyncResponse,
  type DeleteMistakeLogResponse,
  type Domain,
  type HealthResponse,
  type LaunchLabRequest,
  type LaunchLabResponse,
  type MistakeLogItem,
  type MistakeLogListResponse,
  type ModuleDetailResponse,
  type PathListResponse,
  type PathProgressResponse,
  type PublicAssessmentResponse,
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

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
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
    const validated = ChatMessageRequestSchema.parse(payload);
    return requestJson("/api/chat", ChatMessageResponseSchema, {
      method: "POST",
      body: validated,
    });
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

  syncCurriculum(): Promise<CurriculumSyncResponse> {
    return requestJson("/api/curriculum/sync", CurriculumSyncResponseSchema, {
      method: "POST",
    });
  },

  getPaths(): Promise<PathListResponse> {
    return requestJson("/api/paths", PathListResponseSchema);
  },

  getPathProgress(pathId: string): Promise<PathProgressResponse> {
    return requestJson(
      `/api/paths/${encodeURIComponent(pathId)}/progress`,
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

  getModuleDetail(moduleId: string): Promise<ModuleDetailResponse> {
    return requestJson(
      `/api/modules/${encodeURIComponent(moduleId)}`,
      ModuleDetailResponseSchema,
    );
  },

  getAssessment(
    moduleId: string,
    testType: "pretest" | "posttest",
  ): Promise<PublicAssessmentResponse> {
    return requestJson(
      `/api/modules/${encodeURIComponent(moduleId)}/assessments/${testType}`,
      PublicAssessmentResponseSchema,
    );
  },

  submitAssessment(
    payload: SubmitAssessmentRequest,
  ): Promise<SubmitAssessmentResponse> {
    const validated = SubmitAssessmentRequestSchema.parse(payload);
    return requestJson(
      "/api/assessments/submit",
      SubmitAssessmentResponseSchema,
      {
        method: "POST",
        body: validated,
      },
    );
  },

  getWarmup(limit = 3): Promise<WarmupResponse> {
    return requestJson(
      `/api/warmup?limit=${encodeURIComponent(String(limit))}`,
      WarmupResponseSchema,
    );
  },

  submitWarmup(payload: SubmitWarmupRequest): Promise<SubmitWarmupResponse> {
    const validated = SubmitWarmupRequestSchema.parse(payload);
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
};
