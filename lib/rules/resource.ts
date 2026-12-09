/**
 * 信息广场的展示规则。matchReason 用规则拼句，不为此调模型（02-API 4 节）。
 */

export type ResourceLike = {
  kind: "COMPETITION" | "RESEARCH" | "INTERNSHIP";
  title: string;
  deadline: Date | null;
  majorCodes: string[];
  region: string | null;
  tags: string[];
};

export const RESOURCE_KIND_LABEL = {
  COMPETITION: "赛事",
  RESEARCH: "科研",
  INTERNSHIP: "实习",
} as const;

export function daysLeft(deadline: Date | null): number | null {
  if (!deadline) return null;
  const ms = new Date(deadline).getTime() - Date.now();
  return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

export function deadlineText(deadline: Date | null): string {
  const d = daysLeft(deadline);
  if (d === null) return "常年开放";
  if (d < 0) return "已截止";
  if (d === 0) return "今天截止";
  if (d <= 14) return `还剩 ${d} 天`;
  return `${Math.round(d / 7)} 周后截止`;
}

export function matchReason(r: ResourceLike, ctx: { majorCode?: string; hasCompetition?: boolean }) {
  if (ctx.majorCode && r.majorCodes.includes(ctx.majorCode)) return "专业对得上";
  if (ctx.majorCode && r.majorCodes.length === 0) return "不限专业";
  const d = daysLeft(r.deadline);
  if (d !== null && d >= 0 && d <= 14) return "快截止了，先看这个";
  if (r.kind === "COMPETITION" && ctx.hasCompetition === false) return "你还缺一段竞赛经历";
  return "可以顺手关注";
}
