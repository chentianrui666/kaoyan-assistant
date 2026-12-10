/**
 * 真正的助手循环：模型 → 调工具 → 看结果 → 再决定要不要继续查 → 最后说话。
 *
 * 和之前那个「填槽 + 套模板」的区别就在这里：
 *   - 查什么、查几次，由模型根据学生这句话决定，不是代码写死的顺序；
 *   - 工具结果是它唯一的事实来源，回答后再做一次数字核验，数据外的分数会被标出来；
 *   - 模型不可用（没配 Key / 超时 / 网关 5xx）时，换规则引擎接着答，不报错、不空白。
 */

import { prisma } from "../db";
import {
  chatWithTools,
  llmEnabled,
  mockEnabled,
  modelName,
  type ChatTurn,
} from "../llm";
import { AGENT_TOOLS, FAMILY_NAME, runTool, schoolNames } from "./tools";
import { AGENT_SYSTEM, contextBlock, unverifiedNote } from "./prompt";
import { unverifiedClaims } from "./format";
import { describeSlots, nextQuestion } from "../rules/slots";
import { fallbackTurn } from "./fallback";
import type { AgentTurnInput, AgentTurnResult } from "./types";

/** 一轮里最多让它查 4 次，防止死循环烧 token */
const MAX_TOOL_ROUNDS = 4;

function numbersIn(payload: unknown): number[] {
  const s = JSON.stringify(payload ?? null);
  const out = new Set<number>();
  for (const m of s.matchAll(/(?<!\d)(\d{3})(?!\d)/g)) {
    const n = Number(m[1]);
    if (n >= 200 && n <= 500) out.add(n);
  }
  return Array.from(out);
}

/** 会话上下文：档案 + 上次目标 + 库覆盖范围，避免模型重复问已有信息 */
async function buildContext(studentId: string, slots: Parameters<typeof describeSlots>[0]) {
  const [student, goal, names] = await Promise.all([
    prisma.student.findUnique({ where: { id: studentId } }),
    prisma.goal.findFirst({
      where: { studentId, status: { in: ["DRAFT", "CONFIRMED"] } },
      orderBy: { createdAt: "desc" },
    }),
    schoolNames(),
  ]);
  const families = Object.keys(FAMILY_NAME);
  return contextBlock({
    studentLine: describeSlots(slots),
    profile: {
      年级: student?.gradeLabel ?? null,
      专业: student?.majorName ?? null,
      常驻地区: student?.region ?? null,
      目标专业: student?.targetMajor ?? null,
      上次目标: goal ? { 方向: goal.majorName, 地区: goal.regions, 估分: goal.estScore } : null,
    },
    coverage: { schools: names, families },
    today: new Date().toISOString().slice(0, 10),
  });
}

export async function runTurn(input: AgentTurnInput): Promise<AgentTurnResult> {
  // 没配模型也没开 mock：直接走规则引擎。它也用同一批工具，不是「查不到就摆烂」。
  if (!llmEnabled() && !mockEnabled()) return fallbackTurn(input);

  const context = await buildContext(input.studentId, input.slots);

  const messages: ChatTurn[] = [
    { role: "system", content: AGENT_SYSTEM },
    { role: "system", content: context },
  ];
  for (const h of input.history.slice(-6)) {
    if (!h.content?.trim()) continue;
    messages.push({
      role: h.role === "assistant" ? "assistant" : "user",
      content: h.content.slice(0, 800),
    });
  }
  messages.push({ role: "user", content: input.text });

  const trace: string[] = [];
  const allowed: number[] = numbersIn(input.text);
  let planReady = false;
  let goalId: string | null = null;
  let text: string | null = null;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const res = await chatWithTools(messages, AGENT_TOOLS, {
      timeoutMs: 20000,
      maxTokens: 900,
      temperature: 0.3,
    });

    // 模型不可用：把已经查到的丢给规则引擎，让它接着说
    if (!res) break;

    if (res.toolCalls.length > 0) {
      messages.push({
        role: "assistant",
        content: res.content,
        tool_calls: res.toolCalls.map((c) => ({
          id: c.id,
          type: "function" as const,
          function: { name: c.name, arguments: c.arguments },
        })),
      });

      for (const call of res.toolCalls) {
        const run = await runTool(call.name, call.arguments, { studentId: input.studentId });
        trace.push(run.label);
        allowed.push(...numbersIn(run.data));

        if (call.name === "build_plan" && run.ok) {
          planReady = true;
          const d = run.data as Record<string, unknown>;
          if (typeof d.goalId === "string") goalId = d.goalId;
        }

        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(run.data).slice(0, 4000),
        });
      }
      continue;
    }

    text = res.content;
    break;
  }

  if (!text) {
    const fb = await fallbackTurn(input);
    return { ...fb, trace: [...trace, ...fb.trace], modelUsed: null };
  }

  // 事后核验：回答里冒出来的分数，必须能在工具数据（或学生自己说的）里找到
  const claims = unverifiedClaims(text, allowed);
  let finalText = claims.length ? text + unverifiedNote(claims) : text;
  let planReadyOut = planReady;
  let goalIdOut = goalId;

  // 问到第 6 轮还没出表：不管模型刚才说了什么，都用缺省值补一版并标「估」
  if (input.forcePlan && !planReady) {
    const fb = await fallbackTurn(input);
    if (fb.planReady) {
      finalText = `${finalText}\n\n${fb.text}`;
      planReadyOut = true;
      goalIdOut = fb.goalId;
      trace.push(...fb.trace);
    }
  }

  const q = planReadyOut ? null : nextQuestion(input.slots);

  return {
    text: finalText,
    trace,
    modelUsed: mockEnabled() ? "mock" : modelName(),
    planReady: planReadyOut,
    goalId: goalIdOut,
    quickReplies: q?.quickReplies ?? [],
    unverified: claims,
  };
}
