import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, sseResponse } from "@/lib/api";
import {
  describeSlots,
  extractSlots,
  fillDefaults,
  nextQuestion,
  readyLine,
  slotsReady,
  type Slots,
} from "@/lib/rules/slots";
import { computeAndSavePlan } from "@/lib/plan-service";
import { TIER_LABEL } from "@/lib/rules/plan";
import type { PlanResult, Tier } from "@/lib/rules/types";
import { chat, llmEnabled } from "@/lib/llm";

export const dynamic = "force-dynamic";

const MAX_ROUNDS = 6;

function names(list: { schoolName: string }[]) {
  return list.map((p) => p.schoolName).join("、");
}

/** 规则版摘要：数值全部来自 plan，模型只可能改写句子 */
function ruleSummary(plan: PlanResult, slots: Slots) {
  const lines: string[] = [];
  const est = plan.estScoreEstimated ? `${plan.estScore}（估）` : String(plan.estScore);
  lines.push(
    `按 ${est} 分、${slots.regions?.join("、") ?? "不限地区"} 这个范围，我在库里找到 ${plan.coverage.found} 所可比院校，挑了 9 所分三档：`,
  );

  (["REACH", "MATCH", "SAFE"] as Tier[]).forEach((t) => {
    const list = plan.tiers[t];
    if (list.length === 0) return;
    lines.push(`· ${TIER_LABEL[t]}（${list.length} 所）：${names(list)}`);
  });

  const all = [...plan.tiers.REACH, ...plan.tiers.MATCH, ...plan.tiers.SAFE];
  const easiest = [...all].sort((a, b) => b.gapScore - a.gapScore)[0];
  const hardest = [...all].sort((a, b) => a.gapScore - b.gapScore)[0];

  if (hardest && hardest.gapScore < 0) {
    lines.push(
      `\n差距最大的是 ${hardest.schoolName}，比你估分高 ${Math.abs(hardest.gapScore)} 分。要冲它，先补数学和专业课，别先买一堆资料。`,
    );
  }
  if (easiest) {
    lines.push(
      `\n${easiest.schoolName} 高出你 ${Math.max(0, easiest.gapScore)} 分，适合当主攻或保底。右边每一条都能点开看复试线和来源。`,
    );
  }
  if (plan.coverage.missingRegions.length) {
    lines.push(
      `\n注意：${plan.coverage.missingRegions.join("、")} 在库里还没有对应院校，这几所是按其他地区的院校补的。`,
    );
  }
  lines.push(`\n下一步：点「把梯度表拆成任务」，我把这 9 所变成 12 周能做完的事。`);
  return lines.join("\n");
}

async function phrase(plan: PlanResult, slots: Slots, base: string) {
  if (!llmEnabled()) return { text: base, modelUsed: null as string | null };
  const payload = {
    学生: describeSlots(slots),
    冲: plan.tiers.REACH.map((p) => `${p.schoolName}(差${Math.abs(p.gapScore)}分)`),
    稳: plan.tiers.MATCH.map((p) => `${p.schoolName}(差${p.gapScore}分)`),
    保: plan.tiers.SAFE.map((p) => `${p.schoolName}(高${p.gapScore}分)`),
  };
  const text = await chat(
    [
      {
        role: "system",
        content:
          "你是考研规划学长。只能复述给定的分档结果，不许新增或修改任何学校、分数、排名。用中文口语，4 句话以内，不要分点，不要客套。",
      },
      { role: "user", content: `分档结果：${JSON.stringify(payload)}\n请用一段话讲给学生听。` },
    ],
    { timeoutMs: 8000, maxTokens: 300 },
  );
  if (!text) return { text: base, modelUsed: null as string | null };
  return { text: `${text}\n\n${base.split("\n").slice(-1)[0]}`, modelUsed: "llm" };
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  const body = (await req.json().catch(() => null)) as { content?: string } | null;
  const content = body?.content?.trim();
  if (!content) return fail("INVALID_ARGUMENT", "写一句话再发");

  const session = await prisma.agentSession.findFirst({
    where: { id, studentId: auth.student.id },
    include: { messages: true },
  });
  if (!session) return fail("NOT_FOUND", "会话不存在，刷新页面重开一个");

  const prev = (session.slots ?? {}) as Slots;
  const slots = extractSlots(content, prev);
  const rounds = session.messages.filter((m) => m.role === "user").length + 1;

  await prisma.agentMessage.create({
    data: { sessionId: session.id, role: "user", content },
  });

  const shouldFinish = slotsReady(slots) || rounds >= MAX_ROUNDS;

  if (!shouldFinish) {
    const q = nextQuestion(slots);
    const text = q?.text ?? "再说具体一点？比如你现在的年级和目标城市。";
    const saved = await prisma.agentMessage.create({
      data: { sessionId: session.id, role: "assistant", content: text, degraded: true },
    });
    await prisma.agentSession.update({
      where: { id: session.id },
      data: { slots: slots as object },
    });
    return sseResponse(text, {
      degraded: true,
      source: "rule",
      messageId: saved.id,
      extra: { quickReplies: q?.quickReplies ?? [], planReady: false },
    });
  }

  const filled = fillDefaults(slots);
  const examYear = new Date().getFullYear() + 2;

  const existing = await prisma.goal.findFirst({
    where: { studentId: auth.student.id, status: { in: ["DRAFT", "CONFIRMED"] } },
    orderBy: { createdAt: "desc" },
  });

  const goalData = {
    majorCode: filled.majorCode ?? "0812",
    majorName: filled.majorName ?? "计算机科学与技术",
    examYear,
    regions: filled.regions ?? ["全国"],
    estScore: filled.estScore ?? null,
    status: "CONFIRMED" as const,
  };

  const goal = existing
    ? await prisma.goal.update({ where: { id: existing.id }, data: goalData })
    : await prisma.goal.create({ data: { studentId: auth.student.id, ...goalData } });

  const computed = await computeAndSavePlan({
    goalId: goal.id,
    majorCode: goal.majorCode,
    regions: goal.regions,
    estScore: goal.estScore ?? 300,
    estScoreEstimated: filled.estScoreEstimated,
  });

  if (!computed.ok) {
    const text = `库里还没有「${goal.majorName}」这个专业的院校数据，目前覆盖的是 ${computed.covered.join(" / ")}。\n\n你可以换一个专业再试，或者告诉我具体学校，我按已有数据给你估。我不会编一个看起来合理的分数线——那种数据上了考场会害人。`;
    const saved = await prisma.agentMessage.create({
      data: { sessionId: session.id, role: "assistant", content: text, degraded: true },
    });
    await prisma.agentSession.update({
      where: { id: session.id },
      data: { slots: filled as object, goalId: goal.id },
    });
    return sseResponse(text, {
      degraded: true,
      source: "rule",
      messageId: saved.id,
      extra: { quickReplies: [], planReady: false },
    });
  }

  const base = `${readyLine(filled, computed.count)}\n\n${ruleSummary(computed.plan, filled)}`;
  const phrased = await phrase(computed.plan, filled, base);

  const saved = await prisma.agentMessage.create({
    data: {
      sessionId: session.id,
      role: "assistant",
      content: phrased.text,
      degraded: phrased.modelUsed === null,
      modelUsed: phrased.modelUsed,
    },
  });

  await prisma.agentSession.update({
    where: { id: session.id },
    data: { slots: filled as object, goalId: goal.id, stage: "PLANNING" },
  });

  return sseResponse(phrased.text, {
    degraded: phrased.modelUsed === null,
    source: phrased.modelUsed ? "mixed" : "rule",
    messageId: saved.id,
    modelUsed: phrased.modelUsed,
    extra: { quickReplies: [], planReady: true, goalId: goal.id },
  });
}
