import type { Tier } from "./types";

/**
 * 梯度表 → 任务。数量、类型、截止日全由代码定，模型只可能改标题措辞。
 * 每个梯度条目固定 4 条：绩点 / 资料 / 竞赛 / 实习，对应四种 TaskKind。
 */

export type TaskKind = "GPA" | "COMPETITION" | "RESEARCH" | "INTERNSHIP" | "MATERIAL";

export type PlannedTask = {
  title: string;
  detail: string;
  kind: TaskKind;
  priority: number;
  dueDate: Date;
  planKey: string;
};

export type PlanInput = {
  schoolName: string;
  majorName: string;
  tier: Tier;
  gapScore: number;
  retestLine: number;
};

const KIND_ORDER: TaskKind[] = ["GPA", "MATERIAL", "COMPETITION", "INTERNSHIP"];

function addDays(base: Date, days: number) {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 59, 0);
  return d;
}

function titleFor(kind: TaskKind, p: PlanInput, gpa: number | undefined): string {
  switch (kind) {
    case "GPA":
      return `把绩点从 ${gpa?.toFixed(2) ?? "3.20"} 拉到 ${((gpa ?? 3.2) + 0.2).toFixed(1)}（${p.schoolName} 复试会看）`;
    case "MATERIAL":
      return `${p.majorName}真题第一轮：把 ${p.schoolName} 近五年卷子做完一遍`;
    case "COMPETITION":
      return `报一个和${p.majorName}相关的竞赛，先凑齐三个人`;
    case "INTERNSHIP":
      return `投 3 个${p.majorName}相关的实习或科研助理`;
    default:
      return "补一项能写进复试材料的内容";
  }
}

function detailFor(kind: TaskKind, p: PlanInput): string {
  switch (kind) {
    case "GPA":
      return `目标院校复试线 ${p.retestLine} 分。绩点是复试材料里唯一横向可比的一项，先保证不挂科、再修一门高分选修。`;
    case "MATERIAL":
      return `先做真题再决定看哪本书：做完把错题按章节归类，错得最多的两章才是你真正要补的。`;
    case "COMPETITION":
      return `赛事门槛不重要，重要的是有一段「你负责哪一块」能讲清楚。数模、蓝桥、大创任选一个，报名截止前把队友定下来。`;
    case "INTERNSHIP":
      return `不追求大厂。能拿到一段可写、可确认的经历就够；投递时把课程项目写成两行成果，比空泛的自我评价有用。`;
    default:
      return "";
  }
}

export function tasksForPlan(
  items: PlanInput[],
  opts: { weeks?: number; start?: Date; gpa?: number } = {},
): PlannedTask[] {
  const weeks = opts.weeks ?? 12;
  const start = opts.start ?? new Date();
  const totalDays = weeks * 7;
  const out: PlannedTask[] = [];

  items.forEach((p, itemIndex) => {
    // 同一所学校的 4 条任务按顺序铺开，不同学校之间错开，避免截止日全撞一天
    KIND_ORDER.forEach((kind, kindIndex) => {
      const slot = itemIndex * KIND_ORDER.length + kindIndex;
      const span = Math.max(1, Math.round(totalDays / Math.max(1, items.length * KIND_ORDER.length)));
      const due = addDays(start, Math.min(totalDays, (slot + 1) * span));
      const priority = kind === "MATERIAL" ? 1 : p.tier === "MATCH" ? 1 : 2;
      out.push({
        title: titleFor(kind, p, opts.gpa),
        detail: detailFor(kind, p),
        kind,
        priority,
        dueDate: due,
        planKey: `${p.schoolName}|${kind}`,
      });
    });
  });

  return out;
}

export const KIND_LABEL: Record<TaskKind, string> = {
  GPA: "绩点",
  COMPETITION: "竞赛",
  RESEARCH: "科研",
  INTERNSHIP: "实习",
  MATERIAL: "资料",
};
