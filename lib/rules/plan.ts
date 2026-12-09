import type { BenchmarkRow, PlanEntry, PlanResult, Tier } from "./types";
import { round1 } from "./types";

/**
 * 梯度表 —— 整个产品最不能交给模型的一段。
 * 输入只有两样：学生估分、基准库的行。输出三档，每档最多 3 所。
 * 同一个输入连跑 100 次结果必须完全一致（冒烟测试第 3 条就是验这个）。
 */

export const PER_TIER = 3;

export function tierOf(gap: number): Tier {
  if (gap >= 10) return "SAFE";
  if (gap >= -10) return "MATCH";
  return "REACH";
}

export const TIER_LABEL: Record<Tier, string> = {
  REACH: "冲",
  MATCH: "稳",
  SAFE: "保",
};

type Aggregated = {
  schoolCode: string;
  schoolName: string;
  majorName: string;
  retestLine: number;
  latestYear: number;
  admitRatio: number | null;
  sources: string[];
  gap: number;
  tier: Tier;
};

function aggregate(rows: BenchmarkRow[], estScore: number): Aggregated[] {
  const groups = new Map<string, BenchmarkRow[]>();
  for (const r of rows) {
    if (r.retestLine == null) continue;
    const key = `${r.schoolCode}|${r.majorName}`;
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }

  const out: Aggregated[] = [];
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => b.year - a.year);
    const latest = sorted[0];
    // 近三年最高复试线：保守口径，宁可低估学生的把握
    const retestLine = Math.max(...list.map((r) => r.retestLine ?? 0));
    const ratio =
      latest.applicants && latest.admits ? round1(latest.applicants / latest.admits) : null;
    const gap = estScore - retestLine;
    out.push({
      schoolCode: latest.schoolCode,
      schoolName: latest.schoolName,
      majorName: latest.majorName,
      retestLine,
      latestYear: latest.year,
      admitRatio: ratio,
      sources: Array.from(new Set(list.map((r) => r.sourceUrl))).slice(0, 3),
      gap,
      tier: tierOf(gap),
    });
  }
  return out;
}

function advice(tier: Tier, gap: number, ratio: number | null): string {
  const ratioText =
    ratio == null
      ? ""
      : ratio >= 6
        ? `报录比 ${ratio}，属于热门方向，`
        : ratio >= 3
          ? `报录比 ${ratio}，竞争中等，`
          : `报录比 ${ratio}，相对好考，`;

  if (tier === "REACH") {
    return `${ratioText}按近三年最高复试线算，你还差 ${Math.abs(gap)} 分。要冲它，数学每天固定 2 小时、专业课按真题倒推章节；初试前两个月再评估一次要不要换。`;
  }
  if (tier === "MATCH") {
    return `${ratioText}你的估分在复试线附近（${gap >= 0 ? "高" : "低"} ${Math.abs(gap)} 分）。这是主攻方向：近五年真题刷两遍，专业课笔记整理成自己的框架，复试提前找学长打听。`;
  }
  return `${ratioText}估分高出复试线 ${gap} 分，可以当保底。确认招生人数没有大幅缩减、复试科目与你的强项一致，就别再往下换学校了。`;
}

function reason(a: Aggregated) {
  const gapText =
    a.gap >= 0 ? `比复试线高 ${a.gap} 分` : `差 ${Math.abs(a.gap)} 分`;
  return `${a.schoolName} ${a.majorName} 近三年最高复试线 ${a.retestLine} 分（${a.latestYear} 年数据），你的估分${gapText}。${advice(a.tier, a.gap, a.admitRatio)}`;
}

function toEntry(a: Aggregated, filledFrom?: Tier): PlanEntry {
  return {
    schoolCode: a.schoolCode,
    schoolName: a.schoolName,
    majorName: a.majorName,
    tier: a.tier,
    retestLine: a.retestLine,
    admitRatio: a.admitRatio,
    gapScore: a.gap,
    gapReason: reason(a),
    sourceRefs: a.sources,
    latestYear: a.latestYear,
    ...(filledFrom ? { filledFrom } : {}),
  };
}

/** 同档按报录比从低到高（越好考越靠前），报录比缺失的排最后 */
function byDifficulty(a: Aggregated, b: Aggregated) {
  const ra = a.admitRatio ?? 99;
  const rb = b.admitRatio ?? 99;
  if (ra !== rb) return ra - rb;
  return b.gap - a.gap;
}

export function buildPlan(
  estScore: number,
  rows: BenchmarkRow[],
  opts: { estScoreEstimated?: boolean } = {},
): PlanResult {
  const all = aggregate(rows, estScore);

  const buckets: Record<Tier, Aggregated[]> = { REACH: [], MATCH: [], SAFE: [] };
  for (const a of all) buckets[a.tier].push(a);
  for (const t of Object.keys(buckets) as Tier[]) buckets[t].sort(byDifficulty);

  const picked: Record<Tier, PlanEntry[]> = { REACH: [], MATCH: [], SAFE: [] };
  const used = new Set<string>();
  for (const t of ["REACH", "MATCH", "SAFE"] as Tier[]) {
    for (const a of buckets[t].slice(0, PER_TIER)) {
      picked[t].push(toEntry(a));
      used.add(a.schoolCode + a.majorName);
    }
  }

  // 不足 3 所时从相邻档补，补进来的必须标原档位，不能假装是同档
  const neighbor: Record<Tier, Tier[]> = {
    REACH: ["MATCH", "SAFE"],
    MATCH: ["SAFE", "REACH"],
    SAFE: ["MATCH", "REACH"],
  };
  for (const t of ["REACH", "MATCH", "SAFE"] as Tier[]) {
    for (const from of neighbor[t]) {
      if (picked[t].length >= PER_TIER) break;
      for (const a of buckets[from]) {
        if (picked[t].length >= PER_TIER) break;
        if (used.has(a.schoolCode + a.majorName)) continue;
        picked[t].push(toEntry(a, from));
        used.add(a.schoolCode + a.majorName);
      }
    }
  }

  return {
    estScore,
    estScoreEstimated: opts.estScoreEstimated ?? false,
    tiers: picked,
    coverage: {
      found: all.length,
      requested: all.length,
      missingRegions: [],
    },
  };
}
