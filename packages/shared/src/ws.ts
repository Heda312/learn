import { z } from "zod";
import { DomainSchema } from "./domain.js";

export const DiagnosticSeveritySchema = z.enum(["error", "warning"]);

export const SnapshotDiagnosticSchema = z.object({
  line: z.number().int().nonnegative(),
  severity: DiagnosticSeveritySchema,
  source: z.string(),
  message: z.string(),
});

export const CodeSliceSchema = z.object({
  startLine: z.number().int().nonnegative(),
  endLine: z.number().int().nonnegative(),
  content: z.string(),
});

export const SnapshotPayloadSchema = z.object({
  file: z.string().nullable(),
  languageId: z.string().nullable(),
  cursorLine: z.number().int().nonnegative().nullable(),
  selectedRange: z
    .tuple([z.number().int().nonnegative(), z.number().int().nonnegative()])
    .nullable(),
  codeSlice: CodeSliceSchema.nullable(),
  diagnostics: z.array(SnapshotDiagnosticSchema),
  lastTerminalLog: z.string(),
});

export const Layer2ToolNameSchema = z.enum([
  "get_file_outline",
  "read_lines",
  "search_workspace",
]);

export const Layer2ToolArgsSchema = z.object({
  path: z.string().optional(),
  startLine: z.number().int().nonnegative().optional(),
  endLine: z.number().int().nonnegative().optional(),
  query: z.string().optional(),
});

export const WsHelloMessageSchema = z.object({
  type: z.literal("HELLO"),
  token: z.string().min(1),
  workspacePath: z.string().min(1),
  activeModule: z.string().optional(),
});

export const WsLaunchLabMessageSchema = z.object({
  type: z.literal("LAUNCH_LAB"),
  requestId: z.string().min(1),
  moduleId: z.string().min(1),
  labId: z.string().min(1),
  labType: DomainSchema,
  starterArchiveUrl: z.string().min(1),
});

export const WsLaunchAckMessageSchema = z.object({
  type: z.literal("LAUNCH_ACK"),
  requestId: z.string().min(1),
  ok: z.boolean(),
  error: z.string().optional(),
});

export const WsRequestSnapshotMessageSchema = z.object({
  type: z.literal("REQUEST_SNAPSHOT"),
  requestId: z.string().min(1),
});

export const WsSnapshotResponseMessageSchema = z.object({
  type: z.literal("SNAPSHOT_RESPONSE"),
  requestId: z.string().min(1),
  payload: SnapshotPayloadSchema,
});

export const WsToolCallMessageSchema = z.object({
  type: z.literal("TOOL_CALL"),
  requestId: z.string().min(1),
  tool: Layer2ToolNameSchema,
  args: Layer2ToolArgsSchema,
});

export const WsToolResultMessageSchema = z.object({
  type: z.literal("TOOL_RESULT"),
  requestId: z.string().min(1),
  ok: z.boolean(),
  data: z.string(),
});

export const WsAskFromEditorMessageSchema = z.object({
  type: z.literal("ASK_FROM_EDITOR"),
  prompt: z.string().min(1),
  snapshot: SnapshotPayloadSchema,
});

export const WsMessageSchema = z.discriminatedUnion("type", [
  WsHelloMessageSchema,
  WsLaunchLabMessageSchema,
  WsLaunchAckMessageSchema,
  WsRequestSnapshotMessageSchema,
  WsSnapshotResponseMessageSchema,
  WsToolCallMessageSchema,
  WsToolResultMessageSchema,
  WsAskFromEditorMessageSchema,
]);

export const EditorAskEventSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(1),
  snapshot: SnapshotPayloadSchema,
  receivedAt: z.number().int(),
});

export const UiWsStatusMessageSchema = z.object({
  type: z.literal("WS_STATUS"),
  connected: z.boolean(),
  workspacePath: z.string().nullable(),
  activeModule: z.string().nullable(),
  connectedAt: z.number().int().nullable(),
  lastAskFromEditor: EditorAskEventSchema.nullable(),
  timestamp: z.number().int(),
});

export const UiWsEditorAskMessageSchema = z.object({
  type: z.literal("EDITOR_ASK_RECEIVED"),
  event: EditorAskEventSchema,
});

export const UiWsProgressUpdatedMessageSchema = z.object({
  type: z.literal("PROGRESS_UPDATED"),
  moduleId: z.string().min(1).optional(),
  unitId: z.string().min(1).optional(),
  timestamp: z.number().int(),
});

export const UiWsMessageSchema = z.discriminatedUnion("type", [
  UiWsStatusMessageSchema,
  UiWsEditorAskMessageSchema,
  UiWsProgressUpdatedMessageSchema,
]);

export type DiagnosticSeverity = z.infer<typeof DiagnosticSeveritySchema>;
export type SnapshotDiagnostic = z.infer<typeof SnapshotDiagnosticSchema>;
export type CodeSlice = z.infer<typeof CodeSliceSchema>;
export type SnapshotPayload = z.infer<typeof SnapshotPayloadSchema>;
export type Layer2ToolName = z.infer<typeof Layer2ToolNameSchema>;
export type Layer2ToolArgs = z.infer<typeof Layer2ToolArgsSchema>;
export type WsHelloMessage = z.infer<typeof WsHelloMessageSchema>;
export type WsLaunchLabMessage = z.infer<typeof WsLaunchLabMessageSchema>;
export type WsLaunchAckMessage = z.infer<typeof WsLaunchAckMessageSchema>;
export type WsRequestSnapshotMessage = z.infer<typeof WsRequestSnapshotMessageSchema>;
export type WsSnapshotResponseMessage = z.infer<typeof WsSnapshotResponseMessageSchema>;
export type WsToolCallMessage = z.infer<typeof WsToolCallMessageSchema>;
export type WsToolResultMessage = z.infer<typeof WsToolResultMessageSchema>;
export type WsAskFromEditorMessage = z.infer<typeof WsAskFromEditorMessageSchema>;
export type WsMessage = z.infer<typeof WsMessageSchema>;
export type EditorAskEvent = z.infer<typeof EditorAskEventSchema>;
export type UiWsStatusMessage = z.infer<typeof UiWsStatusMessageSchema>;
export type UiWsEditorAskMessage = z.infer<typeof UiWsEditorAskMessageSchema>;
export type UiWsProgressUpdatedMessage = z.infer<
  typeof UiWsProgressUpdatedMessageSchema
>;
export type UiWsMessage = z.infer<typeof UiWsMessageSchema>;
