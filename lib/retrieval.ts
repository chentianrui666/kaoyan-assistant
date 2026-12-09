import { prisma } from "./db";
import { embed, embedEnabled } from "./llm";

/**
 * 资料检索：向量优先，关键词兜底。
 * 没配模型时走关键词——这不是「凑合」，而是这个产品的默认演示形态：
 * 答辩现场断网、没 Key，问答照样能用，只是句子朴素一点。
 */

export type Hit = {
  chunkId: string;
  docId: string;
  title: string;
  subject: string;
  content: string;
  score: number;
};

export type RetrieveResult = {
  hits: Hit[];
  mode: "vector" | "keyword" | "none";
  degraded: boolean;
};

const STOP = new Set([
  "怎么", "什么", "哪些", "哪个", "如何", "为什么", "可以", "需要", "应该", "是否",
  "多少", "几月", "时候", "开始", "复习", "考研", "一下", "帮我", "请问", "告诉",
  "这个", "那个", "我们", "你们", "他们", "以及", "还有", "但是", "如果", "因为",
]);

function segments(text: string): string[] {
  const cleaned = text.replace(/[，。？！、；：""''（）()《》\s,.?!;:]+/g, " ");
  const raw = cleaned.split(" ").filter(Boolean);
  const out = new Set<string>();

  for (const word of raw) {
    const lower = word.toLowerCase();
    if (/^[a-z0-9+#.]{2,}$/.test(lower)) {
      out.add(lower);
      continue;
    }
    // 中文按 2 字滑窗切，粗但稳：不用分词器，也不依赖外部服务
    if (word.length <= 3) {
      if (!STOP.has(word)) out.add(word);
    }
    for (let i = 0; i < word.length - 1; i++) {
      const gram = word.slice(i, i + 2);
      if (!STOP.has(gram)) out.add(gram);
    }
  }
  return Array.from(out).slice(0, 24);
}

function scoreChunk(content: string, title: string, grams: string[]): number {
  const body = content.toLowerCase();
  const head = title.toLowerCase();
  let score = 0;
  for (const g of grams) {
    const inBody = body.split(g).length - 1;
    const inHead = head.split(g).length - 1;
    score += inBody * 1 + inHead * 3;
  }
  // 长文档不该因为字多就占便宜
  return score / Math.sqrt(Math.max(20, content.length) / 100);
}

export async function retrieve(
  question: string,
  opts: { subject?: string; majorCode?: string; topK?: number } = {},
): Promise<RetrieveResult> {
  const topK = opts.topK ?? 5;
  const grams = segments(question);
  if (grams.length === 0) return { hits: [], mode: "none", degraded: true };

  // 1) 向量通道：只有配了模型才走，失败不报错
  if (embedEnabled()) {
    const [vec] = (await embed([question])) ?? [];
    if (vec) {
      try {
        const literal = `[${vec.join(",")}]`;
        type Row = { id: string; doc_id: string; content: string; title: string; subject: string; score: number };
        const rows = opts.subject
          ? await prisma.$queryRaw<Row[]>`
              SELECT c.id, c."doc_id", c.content, d.title, d.subject,
                     1 - (c.embedding <=> ${literal}::vector) AS score
              FROM "kb_chunks" c
              JOIN "kb_docs" d ON d.id = c."doc_id"
              WHERE c.embedding IS NOT NULL AND d.subject = ${opts.subject}
              ORDER BY c.embedding <=> ${literal}::vector
              LIMIT ${topK}
            `
          : await prisma.$queryRaw<Row[]>`
              SELECT c.id, c."doc_id", c.content, d.title, d.subject,
                     1 - (c.embedding <=> ${literal}::vector) AS score
              FROM "kb_chunks" c
              JOIN "kb_docs" d ON d.id = c."doc_id"
              WHERE c.embedding IS NOT NULL
              ORDER BY c.embedding <=> ${literal}::vector
              LIMIT ${topK}
            `;
        const hits = rows
          .filter((r) => Number(r.score) > 0.35)
          .map((r) => ({
            chunkId: r.id,
            docId: r.doc_id,
            title: r.title,
            subject: r.subject,
            content: r.content,
            score: Number(r.score),
          }));
        if (hits.length) return { hits, mode: "vector", degraded: false };
      } catch {
        // 落到关键词，不打断请求
      }
    }
  }

  // 2) 关键词通道
  const chunks = await prisma.kbChunk.findMany({
    take: 400,
    select: {
      id: true,
      docId: true,
      content: true,
      doc: { select: { title: true, subject: true } },
    },
    ...(opts.subject ? { where: { doc: { subject: opts.subject } } } : {}),
  });

  if (chunks.length === 0) return { hits: [], mode: "none", degraded: true };

  const scored = chunks
    .map((c) => ({
      chunkId: c.id,
      docId: c.docId,
      title: c.doc.title,
      subject: c.doc.subject,
      content: c.content,
      score: scoreChunk(c.content, c.doc.title, grams),
    }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  if (scored.length === 0) return { hits: [], mode: "none", degraded: true };
  return { hits: scored, mode: "keyword", degraded: true };
}

/** 把命中的片段拼成一段可读的答案，句句有出处 */
export function composeAnswer(question: string, hits: Hit[]): string {
  if (hits.length === 0) {
    return `资料库里没有覆盖「${question}」这一块。\n\n建议换个问法，或者去「信息广场」看看有没有相关的科研 / 竞赛项目。院校分数线这类数据不在资料库里，去首页的梯度表看，那里每条都能点开来源。`;
  }

  const lead = `我从资料库里找到 ${hits.length} 段相关的内容，按相关度排：`;
  const body = hits
    .slice(0, 3)
    .map((h, i) => `${i + 1}. ${h.content.replace(/\s+/g, " ").trim()}`)
    .join("\n\n");
  const tail = `\n\n以上来自《${hits[0].title}》${hits.length > 1 ? "等资料" : ""}，右侧可以对照原文。要更具体的计划，告诉我你的目标院校和现在的进度。`;
  return `${lead}\n\n${body}${tail}`;
}
