/**
 * 经历卡聚合。价值观落在这一条规则上：
 * 只有「有交付物 + 有对方确认」的任务才算数，其余必须列进 skipped 给用户看。
 */

export type CardTask = {
  id: string;
  title: string;
  kind: string;
  completedAt: Date | null;
  deliverables: {
    id: string;
    title: string;
    kind: string;
    evidences: { confirmerName: string; confirmerRole: string; confirmedAt: Date }[];
  }[];
};

export type CardItem = {
  taskId: string;
  title: string;
  kind: string;
  period: string;
  deliverableTitle: string;
  confirmer: { name: string; role: string; confirmedAt: string };
};

export type CardSkipped = { taskId: string; title: string; reason: string };

export const ROLE_LABEL: Record<string, string> = {
  MENTOR: "导师 / 课题组老师",
  TEACHER: "任课老师 / 辅导员",
  ENTERPRISE: "企业 HR / 上级",
  ORGANIZER: "赛事组委会",
};

function periodOf(date: Date | null) {
  if (!date) return "时间未记录";
  const d = new Date(date);
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`;
}

export function buildCard(tasks: CardTask[]) {
  const items: CardItem[] = [];
  const skipped: CardSkipped[] = [];

  for (const t of tasks) {
    if (t.deliverables.length === 0) {
      skipped.push({ taskId: t.id, title: t.title, reason: "只勾了完成，没有交过成果" });
      continue;
    }
    const confirmed = t.deliverables.find((d) => d.evidences.length > 0);
    if (!confirmed) {
      skipped.push({ taskId: t.id, title: t.title, reason: "成果还没人确认" });
      continue;
    }
    const e = confirmed.evidences[0];
    items.push({
      taskId: t.id,
      title: t.title,
      kind: t.kind,
      period: periodOf(t.completedAt),
      deliverableTitle: confirmed.title,
      confirmer: {
        name: e.confirmerName,
        role: ROLE_LABEL[e.confirmerRole] ?? e.confirmerRole,
        confirmedAt: new Date(e.confirmedAt).toISOString(),
      },
    });
  }

  return { items, skipped };
}

export function cardSummary(items: CardItem[], skipped: CardSkipped[]) {
  if (items.length === 0) {
    return "这一学期还没有可核验的记录。补一份成果、找一位老师确认，就能生成第一张卡。";
  }
  const roles = Array.from(new Set(items.map((i) => i.confirmer.role)));
  const skipText = skipped.length
    ? `另有 ${skipped.length} 条因为缺少成果或确认没有计入。`
    : "";
  return `本学期完成 ${items.length} 项并取得确认（${roles.join("、")}）。${skipText}`;
}
