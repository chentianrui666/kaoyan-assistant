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
  /** 哪些槽位是系统补的缺省值，界面要如实标出来 */
  assumed?: string[];
};

export type BenchmarkRow = {
  schoolCode: string;
  schoolName: string;
  majorCode: string;
  majorName: string;
  year: number;
  retestLine: number | null;
  admitMin: number | null;
  admitMax: number | null;
  applicants: number | null;
  admits: number | null;
  sourceUrl: string;
};

export type PlanEntry = {
  schoolCode: string;
  schoolName: string;
  majorName: string;
  tier: Tier;
  retestLine: number;
  admitRatio: number | null;
  gapScore: number;
  gapReason: string;
  sourceRefs: string[];
  latestYear: number;
  /** 从相邻档补进来的，值为原档位 */
  filledFrom?: Tier;
};

export type PlanResult = {
  estScore: number;
  estScoreEstimated: boolean;
  tiers: Record<Tier, PlanEntry[]>;
  coverage: { found: number; requested: number; missingRegions: string[] };
};

export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function round1(n: number) {
  return Math.round(n * 10) / 10;
}
