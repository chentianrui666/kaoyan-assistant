/**
 * 假模型：只在 LLM_MOCK=1 时启用，用来在没有 Key 的环境里验证「工具循环」本身。
 *
 * 它不生产任何业务数据 —— 只按学生原话挑一个工具调用，拿到结果后的措辞也全部是从
 * 工具返回里摘出来的字段。这样测试断言才有意义：如果循环没跑通，回答里就没有这些字段。
 */

import type { ChatTurn, ToolCall, ToolDef } from "../llm";

/** 从原话里挑学校名（只带「大学 / 学院」后缀的词，够测试用） */
function schoolsFrom(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/([\u4e00-\u9fa5]{2,10}?(?:大学|学院))/g)) {
    if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

function pickSchool(text: string): string | null {
  const list = schoolsFrom(text);
  if (list.length) return list[0];
  const alias = ["南理工", "南邮", "南航", "南师", "南信大", "河海", "上大", "上理工"].find((a) =>
    text.includes(a),
  );
  return alias ?? null;
}

function toolPayloads(messages: ChatTurn[]): string[] {
  return messages.filter((m) => m.role === "tool").map((m) => (m as { content: string }).content);
}

type Pair = { school: string; line: number; target: number | null };

/** 每个工具返回里「学校 × 复试线」成对取，避免多轮结果拼在一起时错位 */
function pairsFrom(messages: ChatTurn[]): Pair[] {
  const out: Pair[] = [];
  const seen = new Set<string>();
  for (const payload of toolPayloads(messages)) {
    const schools = Array.from(payload.matchAll(/"学校":"([^"]+)"/g)).map((m) => m[1]);
    const lines = Array.from(payload.matchAll(/"复试线":(\d+)/g)).map((m) => Number(m[1]));
    const targets = Array.from(payload.matchAll(/"建议目标分":(\d+)/g)).map((m) => Number(m[1]));
    if (schools.length === 0 || lines.length !== schools.length) continue;
    schools.forEach((school, i) => {
      if (seen.has(school)) return;
      seen.add(school);
      out.push({ school, line: lines[i], target: targets[i] ?? null });
    });
  }
  return out;
}

export function mockStep(
  messages: ChatTurn[],
  _tools: ToolDef[],
): { content: string | null; toolCalls: ToolCall[] } {
  const userText =
    [...messages].reverse().find((m) => m.role === "user")?.content?.toString() ?? "";
  const toolRounds = messages.filter((m) => m.role === "tool").length;

  if (toolRounds === 0) {
    const schools = schoolsFrom(userText);
    if (schools.length >= 2) {
      return {
        content: null,
        toolCalls: [
          {
            id: "call_mock_compare",
            name: "compare_schools",
            arguments: JSON.stringify({ schools, family: "0812" }),
          },
        ],
      };
    }
    if (/多少分|要求|分数线|门槛/.test(userText)) {
      const school = pickSchool(userText);
      if (school) {
        return {
          content: null,
          toolCalls: [
            {
              id: "call_mock_req",
              name: "explain_requirements",
              arguments: JSON.stringify({ school, family: "0812" }),
            },
          ],
        };
      }
    }
    return {
      content: null,
      toolCalls: [
        { id: "call_mock_query", name: "query_benchmarks", arguments: JSON.stringify({ family: "0812" }) },
      ],
    };
  }

  // 第一轮拿到两所学校后，再查一次其中一所的要求 —— 用来验证「循环能连续查多轮」
  const firstPairs = pairsFrom(messages);
  if (toolRounds === 1 && firstPairs.length >= 2) {
    return {
      content: null,
      toolCalls: [
        {
          id: "call_mock_req2",
          name: "explain_requirements",
          arguments: JSON.stringify({ school: firstPairs[0].school, family: "0812" }),
        },
      ],
    };
  }

  // 最终回答：把每轮工具返回的学校与分数拼在一起，一个数字都不自己造
  const pairs = pairsFrom(messages);

  if (pairs.length) {
    const lines = pairs
      .slice(0, 3)
      .map((p) => `${p.school} 复试线 ${p.line}、按 ${p.target ?? "—"} 分准备`);
    return {
      content: `按库里 2026 年的公示数据：${lines.join("；")}。这是假模型，只看工具返回的数字，没有额外加工。`,
      toolCalls: [],
    };
  }

  if (toolPayloads(messages).join("\n").includes("条数")) {
    return {
      content: `查到了，院校库里有匹配记录。回给你的数字都来自这次查询返回的公示数据。`,
      toolCalls: [],
    };
  }

  return { content: "工具都跑完了，但返回为空。这条我会直说没查到，不编数字。", toolCalls: [] };
}
