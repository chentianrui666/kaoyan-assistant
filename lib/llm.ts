/**
 * 可选模型封装。没有 Key、超时、报错一律返回 null，由调用方走规则引擎。
 * 这里不引任何 SDK：一个 fetch 就够，少一个依赖少一个坑。
 *
 * 两种调用：
 *   chat()          单轮补全，用于「润色一段话」
 *   chatWithTools() 带函数的循环，用于真正的助手（模型自己决定查什么、查几次）
 */

type Msg = { role: "system" | "user" | "assistant"; content: string };

export type ToolDef = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type ToolCall = { id: string; name: string; arguments: string };

/** 送进模型的完整对话轮次，含函数调用与函数结果 */
export type ChatTurn =
  | { role: "system" | "user"; content: string }
  | {
      role: "assistant";
      content?: string | null;
      tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
    }
  | { role: "tool"; content: string; tool_call_id: string };

const DEFAULT_TIMEOUT = 8000;

export function llmEnabled(): boolean {
  const key = process.env.LLM_API_KEY?.trim();
  // 占位值（空串、引号、x、your-key）一律当没配，避免把无意义的请求打到网关
  if (!key || key.length < 8) return false;
  if (/^(x+|your[-_ ]?key|test|demo|placeholder|none|null)$/i.test(key)) return false;
  return true;
}

/** 测试用的假模型：不联网，按脚本发工具调用。只在 LLM_MOCK=1 时生效 */
export function mockEnabled(): boolean {
  return process.env.LLM_MOCK === "1";
}

function baseUrl() {
  const raw = (process.env.LLM_BASE_URL || "https://api.deepseek.com/v1").trim();
  // 智谱的 base 末尾没有 /v1，DeepSeek 有；统一按「已含版本段」处理
  return raw.replace(/\/+$/, "");
}

export function modelName() {
  // 兜底名必须是当前有效的模型：DeepSeek 已于 2026-07-24 下线 deepseek-chat / deepseek-reasoner，
  // 现在叫 deepseek-flash。配了 Key 却漏配 LLM_MODEL 时，旧名会直接 400 再静默降级到规则模式。
  return (process.env.LLM_MODEL || "deepseek-flash").trim();
}

function timeoutOf(ms?: number) {
  return ms ?? DEFAULT_TIMEOUT;
}

function headers() {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.LLM_API_KEY}`,
  };
}

export async function chat(
  messages: Msg[],
  opts: { timeoutMs?: number; temperature?: number; maxTokens?: number } = {},
): Promise<string | null> {
  if (!llmEnabled()) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutOf(opts.timeoutMs));

  try {
    const res = await fetch(`${baseUrl()}/chat/completions`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        model: modelName(),
        messages,
        temperature: opts.temperature ?? 0.4,
        max_tokens: opts.maxTokens ?? 600,
        stream: false,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = json.choices?.[0]?.message?.content;
    return typeof content === "string" && content.trim() ? content.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 带函数的补全。模型可能直接回答，也可能要求调用若干个函数。
 * 返回 null 表示「这次没法用模型」（没 Key / 超时 / 网关报错），调用方必须降级而不是报错。
 */
export async function chatWithTools(
  messages: ChatTurn[],
  tools: ToolDef[],
  opts: { timeoutMs?: number; temperature?: number; maxTokens?: number } = {},
): Promise<{ content: string | null; toolCalls: ToolCall[] } | null> {
  if (mockEnabled()) {
    const { mockStep } = await import("./agent/mock-model");
    return mockStep(messages, tools);
  }
  if (!llmEnabled()) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutOf(opts.timeoutMs ?? 15000));

  try {
    const res = await fetch(`${baseUrl()}/chat/completions`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        model: modelName(),
        messages,
        tools,
        tool_choice: "auto",
        temperature: opts.temperature ?? 0.3,
        max_tokens: opts.maxTokens ?? 900,
        stream: false,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: {
        message?: {
          content?: string | null;
          tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[];
        };
      }[];
    };
    const message = json.choices?.[0]?.message;
    if (!message) return null;

    const toolCalls: ToolCall[] = (message.tool_calls ?? [])
      .map((c, i) => ({
        id: c.id ?? `call_${i}`,
        name: c.function?.name ?? "",
        arguments: c.function?.arguments ?? "{}",
      }))
      .filter((c) => c.name);

    const content = typeof message.content === "string" && message.content.trim() ? message.content.trim() : null;
    return { content, toolCalls };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function embedModel() {
  return (process.env.EMBEDDING_MODEL || "bge-m3").trim();
}

export function embedEnabled(): boolean {
  return llmEnabled();
}

/** 批量向量化。维度必须与 schema 里的 vector(1024) 一致，不一致直接放弃 */
export async function embed(texts: string[]): Promise<number[][] | null> {
  if (!embedEnabled() || texts.length === 0) return null;
  const dim = Number(process.env.EMBEDDING_DIM || 1024);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT);

  try {
    const res = await fetch(`${baseUrl()}/embeddings`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ model: embedModel(), input: texts }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: { embedding: number[] }[] };
    const vectors = json.data?.map((d) => d.embedding) ?? [];
    if (vectors.length !== texts.length) return null;
    if (vectors.some((v) => !Array.isArray(v) || v.length !== dim)) return null;
    return vectors;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
