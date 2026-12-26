import OpenAI from "openai";
import type { Layer2ToolName } from "@learnforge/shared";

export interface LlmConfig {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

export interface LlmToolDefinition {
  name: Layer2ToolName;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmToolCall {
  id: string;
  name: string;
  argumentsJson: string;
}

export type LlmChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; toolCalls?: LlmToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export interface LlmCompletionInput {
  messages: LlmChatMessage[];
  tools?: LlmToolDefinition[];
  temperature?: number;
  maxTokens?: number;
}

export interface LlmCompletionOutput {
  content: string;
  toolCalls: LlmToolCall[];
}

export interface LlmClient {
  isConfigured(): boolean;
  complete(input: LlmCompletionInput): Promise<LlmCompletionOutput>;
}

export class LlmNotConfiguredError extends Error {
  public readonly statusCode = 503;

  constructor(
    message = "LLM client is not configured. Set LLM_API_KEY and LLM_MODEL (and optional LLM_BASE_URL).",
  ) {
    super(message);
    this.name = "LlmNotConfiguredError";
  }
}

export class LlmUpstreamError extends Error {
  public readonly statusCode = 502;

  constructor(message: string) {
    super(message);
    this.name = "LlmUpstreamError";
  }
}

export function redactSecrets(
  text: string,
  secrets: ReadonlyArray<string | undefined>,
): string {
  let sanitized = text;
  for (const secret of secrets) {
    if (!secret || secret.length < 4) continue;
    sanitized = sanitized.split(secret).join("[REDACTED]");
  }
  return sanitized;
}

export function resolveLlmConfigFromEnv(
  overrides?: Partial<LlmConfig>,
): LlmConfig {
  const baseUrl =
    overrides?.baseUrl !== undefined
      ? overrides.baseUrl.trim() || undefined
      : process.env.LLM_BASE_URL?.trim() || undefined;
  const apiKey =
    overrides?.apiKey !== undefined
      ? overrides.apiKey.trim() || undefined
      : process.env.LLM_API_KEY?.trim() || undefined;
  const model =
    overrides?.model !== undefined
      ? overrides.model.trim() || undefined
      : process.env.LLM_MODEL?.trim() || undefined;

  return {
    ...(baseUrl ? { baseUrl } : {}),
    ...(apiKey ? { apiKey } : {}),
    ...(model ? { model } : {}),
  };
}

function toOpenAiMessage(
  msg: LlmChatMessage,
): OpenAI.Chat.Completions.ChatCompletionMessageParam {
  switch (msg.role) {
    case "system":
      return { role: "system", content: msg.content };
    case "user":
      return { role: "user", content: msg.content };
    case "tool":
      return {
        role: "tool",
        tool_call_id: msg.toolCallId,
        content: msg.content,
      };
    case "assistant":
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        return {
          role: "assistant",
          content: msg.content,
          tool_calls: msg.toolCalls.map((tc) => ({
            id: tc.id,
            type: "function" as const,
            function: {
              name: tc.name,
              arguments: tc.argumentsJson,
            },
          })),
        };
      }
      return {
        role: "assistant",
        content: msg.content ?? "",
      };
  }
}

function toOpenAiTool(
  tool: LlmToolDefinition,
): OpenAI.Chat.Completions.ChatCompletionTool {
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  };
}

export class OpenAiCompatibleLlmClient implements LlmClient {
  private readonly baseUrl?: string;
  private readonly apiKey?: string;
  private readonly model?: string;
  private client: OpenAI | null = null;

  constructor(config?: Partial<LlmConfig>) {
    const resolved = resolveLlmConfigFromEnv(config);
    this.baseUrl = resolved.baseUrl;
    this.apiKey = resolved.apiKey;
    this.model = resolved.model;
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey && this.model);
  }

  private getClient(): OpenAI {
    if (!this.apiKey || !this.model) {
      throw new LlmNotConfiguredError();
    }
    if (!this.client) {
      this.client = new OpenAI({
        apiKey: this.apiKey,
        ...(this.baseUrl ? { baseURL: this.baseUrl } : {}),
        maxRetries: 1,
      });
    }
    return this.client;
  }

  public async complete(
    input: LlmCompletionInput,
  ): Promise<LlmCompletionOutput> {
    if (!this.isConfigured() || !this.model) {
      throw new LlmNotConfiguredError();
    }

    const client = this.getClient();
    const openAiMessages = input.messages.map(toOpenAiMessage);
    const openAiTools =
      input.tools && input.tools.length > 0
        ? input.tools.map(toOpenAiTool)
        : undefined;

    try {
      const response = await client.chat.completions.create({
        model: this.model,
        messages: openAiMessages,
        ...(openAiTools
          ? { tools: openAiTools, tool_choice: "auto" as const }
          : {}),
        ...(input.temperature !== undefined
          ? { temperature: input.temperature }
          : {}),
        ...(input.maxTokens !== undefined
          ? { max_tokens: input.maxTokens }
          : {}),
      });

      const choice = response.choices[0];
      const message = choice?.message;
      const content =
        typeof message?.content === "string" ? message.content : "";

      const toolCalls: LlmToolCall[] = [];
      if (message?.tool_calls) {
        for (const tc of message.tool_calls) {
          if (tc.type === "function") {
            toolCalls.push({
              id: tc.id,
              name: tc.function.name,
              argumentsJson: tc.function.arguments,
            });
          }
        }
      }

      return { content, toolCalls };
    } catch (err) {
      if (err instanceof LlmNotConfiguredError) {
        throw err;
      }
      const rawMessage = err instanceof Error ? err.message : String(err);
      const safeMessage = redactSecrets(rawMessage, [this.apiKey]);
      throw new LlmUpstreamError(`LLM request failed: ${safeMessage}`);
    }
  }
}
