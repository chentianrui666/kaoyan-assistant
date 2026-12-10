/**
 * 没有模型时的回答引擎。
 *
 * 这不是「降级到不能用」：它照样会认意图、查数据、做对比、算梯度表，
 * 只是不会像模型那样组织语言。数字与判断口径和模型模式完全一致 ——
 * 因为两者用的是同一批工具，只有「谁来把结论说出口」不同。
 */

import { describeSlots, fillDefaults, missingSlot, nextQuestion, resolveFamily, type Slots } from "../rules/slots";
import type { PlanResult, Tier } from "../rules/types";
import { TIER_LABEL } from "../rules/plan";
import { intentOf, schoolsIn } from "./format";
import { buildGoalAndPlan, FAMILY_NAME, runTool, schoolNames } from "./tools";
import type { Family } from "./tools";
import type { AgentTurnInput, AgentTurnResult } from "./types";

type ToolData = Record<string, unknown>;

function asData(v: unknown): ToolData {
  return v && typeof v === "object" ? (v as ToolData) : {};
}

function pct(v: unknown) {
  return typeof v === "number" ? `${Math.round(v * 100)}%` : "未公示";
}

/** 三档梯度表的文字版。数字全部来自规则层返回的 plan。 */
export function summarizePlan(plan: PlanResult, estScore: number, estimated: boolean) {
  const lines: string[] = [];
  lines.push(
    `按估分 ${estScore} 分（${estimated ? "按绩点推的，可以改" : "你说的"}）算，库里对上 ${plan.coverage.found} 个方向（其中 ${
      plan.coverage.verifiedCount
    } 条是 2026 年官方公示数据），排成三档：`,
  );

  (["REACH", "MATCH", "SAFE"] as Tier[]).forEach((t) => {
    const list = plan.tiers[t];
    if (!list.length) return;
    lines.push(`${TIER_LABEL[t]}：`);
    for (const p of list) {
      const r = p.requirements;
      const gap = p.targetGap >= 0 ? `已够 ${p.targetGap} 分` : `还差 ${Math.abs(p.targetGap)} 分`;
      const quota = r.enrollPlan != null ? `统考 ${r.enrollPlan} 人` : "名额未公示";
      const risk = p.riskNotes.length ? `｜${p.riskNotes[0]}` : "";
      lines.push(`· ${p.schoolName}｜复试线 ${p.retestLine}｜按 ${r.targetScore} 准备（${gap}）｜${quota}${risk}`);
    }
  });

  const all = [...plan.tiers.REACH, ...plan.tiers.MATCH, ...plan.tiers.SAFE];
  const tightest = [...all].sort((a, b) => a.targetGap - b.targetGap)[0];
  const easiest = [...all].sort((a, b) => b.targetGap - a.targetGap)[0];

  if (tightest && tightest.targetGap < 0) {
    lines.push("");
    lines.push(
      `最够不着的是 ${tightest.schoolName}：2026 年录取水位到 ${tightest.requirements.targetScore} 分，你还差 ${Math.abs(
        tightest.targetGap,
      )} 分。要冲它，先把数学和专业课的分数拿回来。`,
    );
  }
  if (easiest) {
    lines.push(
      `相对最稳的是 ${easiest.schoolName}：目标 ${easiest.requirements.targetScore} 分，你现在${
        easiest.targetGap >= 0 ? `高出 ${easiest.targetGap} 分` : `还差 ${Math.abs(easiest.targetGap)} 分`
      }，可以拿它当主线或保底。`,
    );
  }
  if (plan.coverage.missingRegions.length) {
    lines.push(
      `注意：${plan.coverage.missingRegions.join("、")} 库里还没有院校，这几条是用其他地区补的。`,
    );
  }
  return lines.join("\n");
}

function adviceFor(slots: Slots) {
  const concerns = slots.concerns ?? [];
  const lines: string[] = [];
  if (concerns.includes("跨考")) {
    lines.push("跨考先把目标院校的专业课范围定下来：408 是数据结构、组成原理、操作系统、计算机网络四门合卷，复习量按四门算，别按一门算。");
  }
  if (concerns.includes("数学基础")) {
    lines.push("数学弱就先定考数一还是数二：数二不考概率论，能省一整块；但具体考哪门以目标院校当年招生目录为准。");
  }
  if (concerns.includes("求稳")) {
    lines.push("想稳，就看统考名额和复试差额，别只看复试线——名额个位数、差额 1.5:1 的学校，分数够了也可能被刷。");
  }
  if (concerns.includes("读博")) {
    lines.push("想读博优先看学硕和导师方向，专硕在部分学校读博要额外考核，报名前问清学院。");
  }
  if (concerns.includes("就业")) {
    lines.push("以就业为目标，城市和实习机会比学校排名更值钱，优先选能进当地企业的院校。");
  }
  if (concerns.includes("接受调剂")) {
    lines.push("接受调剂就保留一所分数线明显低于你估分的学校当退路，别九所全压在冲档。");
  }
  return lines;
}

export async function fallbackTurn(input: AgentTurnInput): Promise<AgentTurnResult> {
  const known = await schoolNames();
  const schools = schoolsIn(input.text, known);
  const intent = intentOf(input.text, schools);
  const family = resolveFamily(input.slots.majorCode, input.slots.degreePref);
  const trace: string[] = [];
  let text = "";
  let planReady = false;
  let goalId: string | null = null;

  const askNext = () => {
    const q = nextQuestion(input.slots);
    return q ? { text: q.text, quickReplies: q.quickReplies } : { text: "", quickReplies: [] };
  };

  if (intent === "COMPARE" && schools.length >= 2) {
    const run = await runTool("compare_schools", JSON.stringify({ schools, family }), input);
    trace.push(run.label);
    const d = asData(run.data);
    const 对照 = asData(d["对照"]);
    const 逐校 = typeof 对照["逐校"] === "string" ? 对照["逐校"] : "";
    const 判断 = typeof 对照["判断依据"] === "string" ? 对照["判断依据"] : "";
    const 缺失 = Array.isArray(d["库里没有"]) ? (d["库里没有"] as string[]) : [];

    if (!run.ok || !逐校) {
      text = `这几所我没在库里对上（${schools.join("、")}）。库里目前是南京、上海 8 所院校的 2026 公示数据，我不拿别的学校凑数。你要么换个学校，要么告诉我方向，我按分数给你排。`;
    } else {
      text = [
        逐校,
        判断 ? `\n${判断}` : "",
        缺失.length ? `\n${缺失.join("、")} 库里没有，没参与对比。` : "",
        "\n（这段是规则模式直接按公示数据算的：只摆数字和代价，不替你拍板。接上模型后，我会把「为什么这么选」讲得更细。）",
      ]
        .filter(Boolean)
        .join("");
    }
  } else if (intent === "SCHOOL" && schools.length === 1) {
    const run = await runTool("explain_requirements", JSON.stringify({ school: schools[0], family }), input);
    trace.push(run.label);
    const d = asData(run.data);
    const list = Array.isArray(d["结果"]) ? (d["结果"] as Record<string, unknown>[]) : [];
    if (!list.length) {
      text = `库里没有「${schools[0]}」的公示数据。目前覆盖南京、上海 8 所（${known.join("、")}），方向是 0812 / 0854 / 0802。换一所，或者告诉我估分和地区，我按分数给你排。`;
    } else {
      const first = list[0];
      const 要求 = (first["要求逐条"] as string[]) ?? [];
      const 风险 = (first["风险"] as string[]) ?? [];
      const 要求Obj = asData(first["要求"]);
      text = [
        `${first["学校"]} ${first["方向"]}（${first["年份"]} 年）：`,
        ...要求.map((l) => `· ${l}`),
        风险.length ? `要注意：\n${风险.map((l) => `· ${l}`).join("\n")}` : "",
        `来源：${first["来源"] ?? "学校研究生院"}（${first["已核对"] ? "已人工核对" : "待核对"}）`,
        typeof 要求Obj["admitRatio"] === "number" ? `统考报录比约 ${要求Obj["admitRatio"]} : 1，别只看分数线。` : "",
        "\n（规则模式：数字全部来自公示数据，判断只到「门槛 + 代价」这一层。）",
      ]
        .filter(Boolean)
        .join("\n");
    }
  } else if (intent === "RESOURCE") {
    const run = await runTool("search_resources", JSON.stringify({ query: input.text }), input);
    trace.push(run.label);
    const d = asData(run.data);
    const hits = Array.isArray(d["命中"]) ? (d["命中"] as Record<string, unknown>[]) : [];
    text = hits.length
      ? [
          "资料库里对得上的是这几份：",
          ...hits.map((h) => `· ${h["标题"]}（${h["科目"]}）：${String(h["片段"] ?? "").slice(0, 60)}…`),
          "\n要哪一份我可以把段落原文给你。",
        ].join("\n")
      : "资料库里没有这块内容，我不编书名。你告诉我具体科目（数学 / 英语 / 政治 / 专业课），我按现有笔记给你排顺序。";
  } else if (intent === "PROFILE") {
    const run = await runTool("read_profile", "{}", input);
    trace.push(run.label);
    const d = asData(run.data);
    text = [
      `我这边记着：${describeSlots(input.slots) || "还没填"}。`,
      d["上次方向"] ? `上次排的方向：${JSON.stringify(d["上次方向"])}，梯度表 ${d["梯度表条数"] ?? 0} 条。` : "还没排过梯度表。",
      "要改哪一项直接说新的，比如「地区换成上海」「估分按 330 算」。",
    ].join("\n");
  } else if (intent === "ADVICE") {
    const advice = adviceFor(input.slots);
    const q = missingSlot(input.slots) ? askNext() : null;
    text = [
      advice.length ? advice.join("\n") : "这个问题要结合你的分数和目标院校才有意义。",
      q?.text ? `\n先补一个关键信息：${q.text}` : "",
      !q && input.slots.estScore !== undefined
        ? `\n按你现在 ${input.slots.estScore} 分的估分，我可以直接给你排一版冲稳保，说「帮我排」就行。`
        : "",
      "\n（规则模式：这类经验型回答只能给到通用结论，接上模型后能结合你的具体情况说。）",
    ]
      .filter(Boolean)
      .join("");
  } else if (missingSlot(input.slots) && !input.forcePlan) {
    const q = askNext();
    text = q.text || "再多说一点：现在大几、什么专业、想去哪。";
  } else {
    // 信息齐了但没问具体事：直接出梯度表，不让他等
    // 这里直接调 buildGoalAndPlan，而不是走工具：缺分数时要沿用「按绩点线性推算 + 标估」的老口径，
    // 工具层拿不到这个标记，走了会让页面把推算值当成学生自己说的分数。
    const filled = fillDefaults(input.slots);
    const built = await buildGoalAndPlan(input.studentId, {
      family,
      majorName: FAMILY_NAME[family as Family],
      regions: filled.regions ?? ["全国"],
      estScore: filled.estScore ?? 320,
      estScoreEstimated: filled.estScoreEstimated,
      degreePref: filled.degreePref ?? null,
    });
    trace.push(built.ok ? `规则层重算梯度表（${built.built.count} 条）` : "算梯度表（无数据）");

    if (built.ok) {
      planReady = true;
      goalId = built.built.goalId;
      const assumed = filled.assumed ?? [];
      text =
        (input.forcePlan && missingSlot(input.slots)
          ? `问了这么多轮还没齐，我先按最保守的假设排一版，缺的部分都标了「估」，你随时可以改：\n\n`
          : "") +
        summarizePlan(built.built.plan, built.built.estScore, built.built.estScoreEstimated) +
        (assumed.length ? `\n\n其中按假设补的：${assumed.join("；")}。` : "");
    } else {
      text = `库里没有「${input.slots.majorName ?? "这个方向"}」的院校数据，目前覆盖 0812 / 0854 / 0802。换个方向，我马上算。`;
    }
  }

  const q = planReady || !missingSlot(input.slots) ? null : nextQuestion(input.slots);

  return {
    text,
    trace,
    modelUsed: null,
    planReady,
    goalId,
    quickReplies: q?.quickReplies ?? [],
    unverified: [],
  };
}
