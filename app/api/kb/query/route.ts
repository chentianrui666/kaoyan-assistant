import { z } from "zod";
import { requireStudent } from "@/lib/auth";
import { fail, sseResponse } from "@/lib/api";
import { composeAnswer, retrieve } from "@/lib/retrieval";
import { chat, llmEnabled } from "@/lib/llm";

export const dynamic = "force-dynamic";

const schema = z.object({
  question: z.string().trim().min(2, "把问题写完整一点").max(200),
  subject: z.enum(["MATH", "ENGLISH", "POLITICS", "DS"]).optional(),
  majorCode: z.string().optional(),
  topK: z.number().int().min(1).max(8).default(5),
});

export async function POST(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail("INVALID_ARGUMENT", parsed.error.issues[0]?.message ?? "参数不合法");
  }

  const { question, subject, topK } = parsed.data;
  const result = await retrieve(question, { subject, topK });

  const citations = result.hits.map((h) => ({
    docId: h.docId,
    chunkId: h.chunkId,
    title: h.title,
    snippet: h.content.slice(0, 120),
  }));

  let answer = composeAnswer(question, result.hits);
  let modelUsed: string | null = null;

  // 有模型时只做一件事：把片段改写得更像人话，不许添资料里没有的内容
  if (llmEnabled() && result.hits.length > 0) {
    const context = result.hits
      .slice(0, 4)
      .map((h, i) => `[${i + 1}] ${h.title}：${h.content}`)
      .join("\n\n");
    const text = await chat(
      [
        {
          role: "system",
          content:
            "你是考研资料助教。只能用给定资料回答，不许编造资料外的数字、院校分数、年份。中文口语，200 字以内，结尾提一句可以看右侧原文。",
        },
        { role: "user", content: `资料：\n${context}\n\n学生问：${question}` },
      ],
      { timeoutMs: 8000, maxTokens: 400 },
    );
    if (text) {
      answer = text;
      modelUsed = "llm";
    }
  }

  return sseResponse(answer, {
    citations,
    degraded: modelUsed === null,
    source: modelUsed ? "mixed" : "rule",
    modelUsed,
    extra: { mode: result.mode, hitCount: result.hits.length },
  });
}
