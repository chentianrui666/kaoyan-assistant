import type { BenchmarkRow, PlanEntry, PlanResult, Requirements, Tier } from "./types";
import { round1 } from "./types";

/**
 * 梯度表 —— 整个产品最不能交给模型的一段。
 * 输入只有两样：学生估分、基准库的行。输出三档，每档最多 3 所。
 * 同一个输入连跑 100 次结果必须完全一致（冒烟测试第 3 条就是验这个）。
 *
 * 2026-12 改造：
 *   - 每所学校的「考上的要求」由规则层直接从公示数据算出来，模型不参与；
 *   - 分档仍只看「估分 - 复试线」，保证 TC-04 的边界行为不变；
 *   - 新增「目标分」= 复试线之外按录取水位留出的余量，解决「过了线也被刷」的误导。
 */

export const PER_TIER = 3;

/** 目标分在复试线之外留的余量：有录取最低分就贴它，没有再退到 12 分 */
const MARGIN_WITH_ADMIT_MIN = 8;
const MARGIN_ONLY_LINE = 12;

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
  majorCode: string;
  majorName: string;
  degreeType: string | null;
  retestLine: number;
  latestYear: number;
  admitRatio: number | null;
  reexamRatio: number | null;
  exemptShare: number | null;
  targetScore: number;
  sources: string[];
  sourceName: string | null;
  note: string | null;
  verified: boolean;
  enrollPlan: number | null;
  recommendExempt: number | null;
  admitCount: number | null;
  reexamCount: number | null;
  admitMin: number | null;
  singleLine100: number | null;
  singleLine150: number | null;
  gap: number;
  tier: Tier;
};

/** 国家线兜底：学校没单列单科线时，按 2026 工科 A 类 35 / 53 展示 */
const FALLBACK_SINGLE = { single100: 35, single150: 53 };

function targetScoreOf(latest: BenchmarkRow, retestLine: number) {
  const anchor = latest.admitMin ?? latest.admitCount ?? null;
  if (latest.admitMin != null) return Math.max(latest.admitMin + MARGIN_WITH_ADMIT_MIN, retestLine);
  if (anchor != null) return retestLine + MARGIN_ONLY_LINE;
  return retestLine + MARGIN_ONLY_LINE;
}

function aggregate(rows: BenchmarkRow[], estScore: number): Aggregated[] {
  const groups = new Map<string, BenchmarkRow[]>();
  for (const r of rows) {
    if (r.retestLine == null) continue;
    const key = `${r.schoolCode}|${r.majorCode}`;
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

    const enroll = latest.enrollPlan ?? null;
    const admitCount = latest.admitCount ?? latest.admits ?? null;
    // 报录比优先用「报考 / 统考名额」，没有统考名额才退回「报考 / 录取」
    const admitRatio =
      latest.applicants != null && enroll != null && enroll > 0
        ? round1(latest.applicants / enroll)
        : latest.applicants != null && admitCount != null && admitCount > 0
          ? round1(latest.applicants / admitCount)
          : null;
    const reexamRatio =
      latest.reexamCount != null && admitCount != null && admitCount > 0
        ? round1(latest.reexamCount / admitCount)
        : null;
    // 推免占比的分母是「招生计划总量 = 统考名额 + 推免名额」。
    // 不能拿推免人数去除统考录取人数：南邮 2026 计算机推免 33、统考 28，
    // 除出来是 118%，一眼就能看出算错了。
    const totalPlan =
      enroll != null && latest.recommendExempt != null ? enroll + latest.recommendExempt : null;
    const exemptShare =
      latest.recommendExempt != null && totalPlan != null && totalPlan > 0
        ? round1(Math.min(1, latest.recommendExempt / totalPlan))
        : latest.recommendExempt != null && admitCount != null && admitCount > 0
          ? round1(Math.min(1, latest.recommendExempt / admitCount))
          : null;

    const targetScore = targetScoreOf(latest, retestLine);
    const gap = estScore - retestLine;

    out.push({
      schoolCode: latest.schoolCode,
      schoolName: latest.schoolName,
      majorCode: latest.majorCode,
      majorName: latest.majorName,
      degreeType: latest.degreeType ?? null,
      retestLine,
      latestYear: latest.year,
      admitRatio,
      reexamRatio,
      exemptShare,
      targetScore,
      sources: Array.from(new Set(list.map((r) => r.sourceUrl))).slice(0, 3),
      sourceName: latest.sourceName ?? null,
      note: latest.note ?? null,
      verified: Boolean(latest.verifiedAt),
      enrollPlan: enroll,
      recommendExempt: latest.recommendExempt ?? null,
      admitCount,
      reexamCount: latest.reexamCount ?? null,
      admitMin: latest.admitMin ?? null,
      singleLine100: latest.singleLine100 ?? FALLBACK_SINGLE.single100,
      singleLine150: latest.singleLine150 ?? FALLBACK_SINGLE.single150,
      gap,
      tier: tierOf(gap),
    });
  }
  return out;
}

function requirementLines(a: Aggregated): string[] {
  const lines: string[] = [];
  lines.push(
    `${a.latestYear} 年进复试要 ${a.retestLine} 分，但按录取水位（${
      a.admitMin != null ? `录取最低 ${a.admitMin}` : "往年录取分布"
    }）建议按 ${a.targetScore} 分准备`,
  );
  lines.push(
    `单科：政治 / 外语 ≥ ${a.singleLine100} 分，数学 / 专业课 ≥ ${a.singleLine150} 分，单科不过线总分再高也进不了复试`,
  );
  if (a.enrollPlan != null) {
    lines.push(
      `统考名额 ${a.enrollPlan} 人${a.recommendExempt != null ? `（另收推免 ${a.recommendExempt} 人）` : ""}`,
    );
  }
  if (a.reexamCount != null && a.admitCount != null) {
    lines.push(`2026 年一志愿进复试 ${a.reexamCount} 人，录 ${a.admitCount} 人`);
  } else if (a.admitCount != null && a.admitCount !== a.enrollPlan) {
    lines.push(`2026 年统考录取 ${a.admitCount} 人`);
  }
  if (a.admitRatio != null) lines.push(`统考报录比约 ${a.admitRatio} : 1`);
  return lines;
}

function riskNotes(a: Aggregated): string[] {
  const notes: string[] = [];
  if (a.enrollPlan != null && a.enrollPlan <= 8) {
    notes.push(`统考只招 ${a.enrollPlan} 人，一个名额的波动就会改变结果`);
  }
  if (a.exemptShare != null && a.exemptShare >= 0.4) {
    notes.push(`推免占了招生计划的 ${Math.round(a.exemptShare * 100)}%，留给统考的名额被压得比较狠`);
  }
  if (a.reexamRatio != null && a.reexamRatio >= 1.35) {
    const cut = Math.round(((a.reexamRatio - 1) / a.reexamRatio) * 100);
    notes.push(`进复试与录取约 ${a.reexamRatio} : 1，复试要淘汰约 ${cut}% 的人`);
  }
  if (a.targetScore - a.retestLine >= 20) {
    notes.push(`复试线只是入场券，实际录取水位比线高 ${a.targetScore - a.retestLine} 分`);
  }
  if ((a.singleLine100 ?? 0) >= 45 || (a.singleLine150 ?? 0) >= 75) {
    notes.push("单科线比国家线高，政外和业务课不能留短板");
  }
  return notes;
}

function advice(a: Aggregated, estScore: number) {
  const diff = estScore - a.targetScore;
  const gapToLine = estScore - a.retestLine;

  if (gapToLine < 0) {
    return `差 ${Math.abs(gapToLine)} 分才够复试线。要拿下它，总分得提到 ${a.targetScore}（还差 ${Math.abs(
      diff,
    )} 分），数学和专业课是主要提分口。`;
  }
  if (diff < 0) {
    return `已经过线 ${gapToLine} 分，但 2026 年这个方向的录取水位在 ${a.targetScore} 附近，按现在的估分还差 ${Math.abs(
      diff,
    )} 分，属于「进了复试也可能被刷」的位置。`;
  }
  return `估分比建议目标分高 ${diff} 分，按 2026 年的录取水位算位置比较稳。复试别松，初试优势要靠专业课细节守住。`;
}

function reason(a: Aggregated, estScore: number) {
  // 卡片头部已经写了院校、方向、复试线和目标分，这里只讲「为什么落在这个档、怎么补」
  return advice(a, estScore);
}

function requirementsOf(a: Aggregated): Requirements {
  return {
    targetScore: a.targetScore,
    retestLine: a.retestLine,
    singleLine100: a.singleLine100,
    singleLine150: a.singleLine150,
    enrollPlan: a.enrollPlan,
    recommendExempt: a.recommendExempt,
    admitCount: a.admitCount,
    reexamCount: a.reexamCount,
    admitMin: a.admitMin,
    admitRatio: a.admitRatio,
    reexamRatio: a.reexamRatio,
    exemptShare: a.exemptShare,
    verified: a.verified,
    sourceName: a.sourceName,
    sourceUrl: a.sources[0] ?? "",
    note: a.note,
  };
}

function toEntry(a: Aggregated, estScore: number, filledFrom?: Tier): PlanEntry {
  return {
    schoolCode: a.schoolCode,
    schoolName: a.schoolName,
    majorCode: a.majorCode,
    majorName: a.majorName,
    degreeType: a.degreeType,
    tier: a.tier,
    retestLine: a.retestLine,
    admitRatio: a.admitRatio,
    gapScore: a.gap,
    targetGap: estScore - a.targetScore,
    gapReason: reason(a, estScore),
    requirementLines: requirementLines(a),
    riskNotes: riskNotes(a),
    requirements: requirementsOf(a),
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

export type BuildOptions = {
  estScoreEstimated?: boolean;
  /** 学生明确说了学硕 / 专硕：同档内优先排该学位类型，但不影响分档 */
  degreePref?: "ACADEMIC" | "PROFESSIONAL" | null;
};

export function buildPlan(estScore: number, rows: BenchmarkRow[], opts: BuildOptions = {}): PlanResult {
  const all = aggregate(rows, estScore);

  const buckets: Record<Tier, Aggregated[]> = { REACH: [], MATCH: [], SAFE: [] };
  for (const a of all) buckets[a.tier].push(a);
  for (const t of Object.keys(buckets) as Tier[]) {
    buckets[t].sort((x, y) => {
      const pref = opts.degreePref;
      if (pref) {
        const px = x.degreeType === pref ? 0 : 1;
        const py = y.degreeType === pref ? 0 : 1;
        if (px !== py) return px - py;
      }
      return byDifficulty(x, y);
    });
  }

  const picked: Record<Tier, PlanEntry[]> = { REACH: [], MATCH: [], SAFE: [] };
  const used = new Set<string>();
  for (const t of ["REACH", "MATCH", "SAFE"] as Tier[]) {
    for (const a of buckets[t].slice(0, PER_TIER)) {
      picked[t].push(toEntry(a, estScore));
      used.add(a.schoolCode + a.majorCode);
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
        if (used.has(a.schoolCode + a.majorCode)) continue;
        picked[t].push(toEntry(a, estScore, from));
        used.add(a.schoolCode + a.majorCode);
      }
    }
  }

  const verifiedCount = all.filter((a) => a.verified).length;

  return {
    estScore,
    estScoreEstimated: opts.estScoreEstimated ?? false,
    degreePref: opts.degreePref ?? null,
    tiers: picked,
    coverage: {
      found: all.length,
      requested: all.length,
      missingRegions: [],
      verifiedCount,
    },
  };
}

/**
 * 单条（或同一院校同一方向的多条）记录 → 「考上的要求」。
 * 复用它内部同一套聚合与文案，避免助手另写一套算法导致和梯度表对不上。
 */
export function requirementForRow(row: BenchmarkRow, estScore = 0) {
  const agg = aggregate([row], estScore)[0];
  if (!agg) return null;
  return {
    schoolName: agg.schoolName,
    majorName: agg.majorName,
    degreeType: agg.degreeType,
    year: agg.latestYear,
    tier: agg.tier,
    gap: agg.gap,
    targetGap: estScore - agg.targetScore,
    requirements: requirementsOf(agg),
    requirementLines: requirementLines(agg),
    riskNotes: riskNotes(agg),
    advice: advice(agg, estScore),
  };
}
