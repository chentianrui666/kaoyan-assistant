/**
 * 规则层的公共类型。故意不 import @prisma/client：
 * 这些函数要能在没有数据库的情况下单测，也要能塞进任何脚本里跑。
 */

export type Tier = "REACH" | "MATCH" | "SAFE";

export type SlotKey = "grade" | "major" | "regions" | "score";

export type Slots = {
  /** 入学年份，如 2024 */
  grade?: number;
  /** 大几，只用于回话，不落库 */
  gradeLevel?: number;
  majorCode?: string;
  majorName?: string;
  regions?: string[];
  gpa?: number;
  estScore?: number;
  /** 估分是系统补的，不是学生说的 */
  estScoreEstimated?: boolean;
  examYear?: number;
  /** 学位类型偏好：明确说了「学硕 / 专硕」才填，没说就是不限 */
  degreePref?: "ACADEMIC" | "PROFESSIONAL";
  /** 学生原话里提到的顾虑（跨考、数学差、只求上岸…），只影响措辞，不影响分档 */
  concerns?: string[];
  /** 哪些槽位是系统补的缺省值，界面要如实标出来 */
  assumed?: string[];
};

export type BenchmarkRow = {
  schoolCode: string;
  schoolName: string;
  /** 报考方向大类：0812 / 0854 / 0802 */
  family?: string;
  majorCode: string;
  majorName: string;
  degreeType?: string;
  year: number;
  region?: string | null;
  retestLine: number | null;
  singleLine100?: number | null;
  singleLine150?: number | null;
  enrollPlan?: number | null;
  recommendExempt?: number | null;
  reexamCount?: number | null;
  admitCount?: number | null;
  admitMin: number | null;
  admitMax?: number | null;
  applicants: number | null;
  admits: number | null;
  note?: string | null;
  sourceUrl: string;
  sourceName?: string | null;
  /** 有核对日期才算「已核对」，否则界面标「待核对」 */
  verifiedAt?: Date | null;
};

/** 一所学校「考上的要求」——全部是能查证的数字，不含主观判断 */
export type Requirements = {
  /** 建议目标分：复试线之外还要留的余量，取录取最低分/进复试均值为锚 */
  targetScore: number;
  retestLine: number;
  singleLine100: number | null;
  singleLine150: number | null;
  /** 统考招生计划（不含推免） */
  enrollPlan: number | null;
  recommendExempt: number | null;
  admitCount: number | null;
  reexamCount: number | null;
  admitMin: number | null;
  /** 统考报录比 = 报考人数 / 统考名额（缺失为 null） */
  admitRatio: number | null;
  /** 复试差额比 = 进复试人数 / 录取人数 */
  reexamRatio: number | null;
  /** 推免占全部录取的比例（0–1），越高说明统考名额被压缩得越厉害 */
  exemptShare: number | null;
  verified: boolean;
  sourceName: string | null;
  sourceUrl: string;
  note: string | null;
};

export type PlanEntry = {
  schoolCode: string;
  schoolName: string;
  majorCode: string;
  majorName: string;
  degreeType: string | null;
  tier: Tier;
  retestLine: number;
  admitRatio: number | null;
  gapScore: number;
  /** 估分与建议目标分的差：正数=已经够稳，负数=还差多少 */
  targetGap: number;
  gapReason: string;
  /** 「考上的要求」逐条中文，页面直接渲染 */
  requirementLines: string[];
  /** 风险提示：名额极少 / 推免占比高 / 复试差额大 / 单科容易卡 */
  riskNotes: string[];
  requirements: Requirements;
  sourceRefs: string[];
  latestYear: number;
  /** 从相邻档补进来的，值为原档位 */
  filledFrom?: Tier;
};

export type PlanResult = {
  estScore: number;
  estScoreEstimated: boolean;
  /** 学生填的偏好，用于措辞 */
  degreePref?: "ACADEMIC" | "PROFESSIONAL" | null;
  tiers: Record<Tier, PlanEntry[]>;
  coverage: {
    found: number;
    requested: number;
    missingRegions: string[];
    /** 参与计算的记录里，已人工核对的比例 */
    verifiedCount: number;
  };
};

export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function round1(n: number) {
  return Math.round(n * 10) / 10;
}
