/**
 * 可选模型封装。没有 Key、超时、报错一律返回 null，由调用方走规则模板。
 * 这里不引任何 SDK：一个 fetch 就够，少一个依赖少一个坑。
 */

type Msg = { role: "system" | "user" | "assistant"; content: string };

const DEFAULT_TIMEOUT = 8000;

export function llmEnabled(): boolean {
  const key = process.env.LLM_API_KEY?.trim();
  return Boolean(key && key.length >= 8);
}

function baseUrl() {
  const raw = (process.env.LLM_BASE_URL || "https://api.deepseek.com/v1").trim();
  return raw.replace(/\/+$/, "");
}

function model() {
  return (process.env.LLM_MODEL || "deepseek-chat").trim();
}

export async function chat(
  messages: Msg[],
  opts: { timeoutMs?: number; temperature?: number; maxTokens?: number } = {},
): Promise<string | null> {
  if (!llmEnabled()) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT);

  try {
    const res = await fetch(`${baseUrl()}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: model(),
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
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.LLM_API_KEY}`,
      },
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
