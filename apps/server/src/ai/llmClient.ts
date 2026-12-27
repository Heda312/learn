import OpenAI from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";

export interface LlmToolCall {
  id: string;
  name: string;
  argumentsJson: string;
}

export type LlmChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; toolCalls?: LlmToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export interface LlmToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmCompletionRequest {
  messages: LlmChatMessage[];
  tools?: LlmToolDefinition[];
  temperature?: number;
  maxTokens?: number;
}

export interface LlmTokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface LlmCompletionResponse {
  content: string;
  toolCalls: LlmToolCall[];
  usage?: LlmTokenUsage;
}

export interface LlmClient {
  isConfigured(): boolean;
  complete(request: LlmCompletionRequest): Promise<LlmCompletionResponse>;
}

export class LlmConfigurationError extends Error {
  public readonly statusCode = 503;

  constructor(message: string) {
    super(message);
    this.name = "LlmConfigurationError";
  }
}

export class LlmUpstreamError extends Error {
  public readonly statusCode = 502;

  constructor(message: string) {
    super(message);
    this.name = "LlmUpstreamError";
  }
}

export interface OpenAiClientConfig {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
}

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-4o-mini";
const DEFAULT_TIMEOUT_MS = 45_000;

function toOpenAiMessages(
  messages: ReadonlyArray<LlmChatMessage>,
): ChatCompletionMessageParam[] {
  return messages.map((msg): ChatCompletionMessageParam => {
    switch (msg.role) {
      case "system":
        return { role: "system", content: msg.content };
      case "user":
        return { role: "user", content: msg.content };
      case "assistant": {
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
        return { role: "assistant", content: msg.content ?? "" };
      }
      case "tool":
        return {
          role: "tool",
          tool_call_id: msg.toolCallId,
          content: msg.content,
        };
    }
  });
}

function toOpenAiTools(
  tools: ReadonlyArray<LlmToolDefinition>,
): ChatCompletionTool[] {
  return tools.map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
}

export class OpenAiCompatibleLlmClient implements LlmClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private sdkClient: OpenAI | null = null;

  constructor(config: OpenAiClientConfig) {
    this.baseUrl = config.baseUrl?.trim() || DEFAULT_BASE_URL;
    this.apiKey = config.apiKey?.trim() || "";
    this.model = config.model?.trim() || DEFAULT_MODEL;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  public isConfigured(): boolean {
    return this.apiKey.length > 0 && this.model.length > 0;
  }

  private getSdkClient(): OpenAI {
    if (!this.isConfigured()) {
      throw new LlmConfigurationError(
        "AI Tutor LLM is not configured. Set LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL in your environment.",
      );
    }
    if (!this.sdkClient) {
      this.sdkClient = new OpenAI({
        apiKey: this.apiKey,
        baseURL: this.baseUrl,
        timeout: this.timeoutMs,
      });
    }
    return this.sdkClient;
  }

  public async complete(
    request: LlmCompletionRequest,
  ): Promise<LlmCompletionResponse> {
    const client = this.getSdkClient();
    const openAiMessages = toOpenAiMessages(request.messages);
    const hasTools = Boolean(request.tools && request.tools.length > 0);

    try {
      const response = await client.chat.completions.create({
        model: this.model,
        messages: openAiMessages,
        temperature: request.temperature ?? 0.2,
        ...(request.maxTokens !== undefined
          ? { max_tokens: request.maxTokens }
          : {}),
        ...(hasTools && request.tools
          ? {
              tools: toOpenAiTools(request.tools),
              tool_choice: "auto" as const,
            }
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
              argumentsJson: tc.function.arguments ?? "{}",
            });
          }
        }
      }

      const usage: LlmTokenUsage | undefined = response.usage
        ? {
            promptTokens: response.usage.prompt_tokens ?? 0,
            completionTokens: response.usage.completion_tokens ?? 0,
            totalTokens:
              response.usage.total_tokens ??
              (response.usage.prompt_tokens ?? 0) +
                (response.usage.completion_tokens ?? 0),
          }
        : undefined;

      return usage ? { content, toolCalls, usage } : { content, toolCalls };
    } catch (err) {
      if (err instanceof LlmConfigurationError) {
        throw err;
      }
      // Never include apiKey or raw auth headers in surfaced errors
      const safeMessage =
        err instanceof Error ? err.message : "Unknown upstream LLM error";
      throw new LlmUpstreamError(`LLM request failed: ${safeMessage}`);
    }
  }
}
