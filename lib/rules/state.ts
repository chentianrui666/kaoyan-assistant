import type { Tier } from "./types";

/**
 * 首页只回答一个问题：现在点哪。
 * 「六个状态、一个按钮」来自计划书 2.2，规则由代码判断，模型不参与这个决定。
 * 顺序即优先级，改顺序等于改产品，先问。
 */

export type HomeSnapshot = {
  hasGoal: boolean;
  planCount: number;
  taskTotal: number;
  todoCount: number;
  doingCount: number;
  loggedToday: boolean;
  deliverables: number;
  pendingEvidence: number;
  evidenceCount: number;
  cardCount: number;
  nearest?: { id: string; title: string; daysLeft: number } | null;
  topTier?: Tier | null;
};

export type HomeAction = {
  key:
    | "ORIENT"
    | "MAKE_PLAN"
    | "MAKE_TASKS"
    | "DO_TODAY"
    | "ASK_EVIDENCE"
    | "MAKE_CARD"
    | "ALL_DONE";
  label: string;
  title: string;
  desc: string;
  cta: string;
  href: string;
};

export function nextAction(s: HomeSnapshot): HomeAction {
  if (!s.hasGoal) {
    return {
      key: "ORIENT",
      label: "还没定方向",
      title: "先花三分钟，把方向定下来",
      desc: "不用填表。告诉我年级、专业、想去的城市和大概的分数，我给你一份冲稳保。",
      cta: "帮我定方向",
      href: "/direction",
    };
  }

  if (s.planCount === 0) {
    return {
      key: "MAKE_PLAN",
      label: "目标有了，还没排梯度",
      title: "把目标拆成冲 / 稳 / 保三档",
      desc: "按你现在的估分，看看哪些学校够得着、哪些要再提一档。",
      cta: "生成冲稳保",
      href: "/direction?resume=1",
    };
  }

  if (s.taskTotal === 0) {
    return {
      key: "MAKE_TASKS",
      label: "梯度排好了，任务板还空着",
      title: "把梯度表变成这周就能动手的事",
      desc: "每所目标生成四条任务：绩点、真题、竞赛、实习，截止日按 12 周铺开。",
      cta: "把梯度表拆成任务",
      href: "/?tab=plan",
    };
  }

  if ((s.todoCount > 0 || s.doingCount > 0) && !s.loggedToday) {
    const near = s.nearest;
    return {
      key: "DO_TODAY",
      label: near ? `最近截止：${near.daysLeft} 天后` : "今天还没记进度",
      title: near ? near.title : "今天先推进一件",
      desc: near
        ? "不用想别的，把这一件做完，记一句进度就算今天没白过。"
        : "挑一件最小的开始，做完记一句，记录链就往前走了一格。",
      cta: "去做这一件",
      href: near ? `/?tab=board&task=${near.id}` : "/?tab=board",
    };
  }

  if (s.pendingEvidence > 0) {
    return {
      key: "ASK_EVIDENCE",
      label: `${s.pendingEvidence} 份成果还没人确认`,
      title: "让老师替你说一句「他做过」",
      desc: "没有对方确认的成果进不了经历卡。趁老师还记得，把确认信息补上。",
      cta: "补确认信息",
      href: "/?tab=card",
    };
  }

  if (s.evidenceCount > 0 && s.cardCount === 0) {
    return {
      key: "MAKE_CARD",
      label: "材料齐了",
      title: "把这学期的记录变成一张卡",
      desc: "生成后是一个公开链接，复试老师扫码就能看到条目和确认人，改一个字都对不上。",
      cta: "生成本期经历卡",
      href: "/?tab=card",
    };
  }

  return {
    key: "ALL_DONE",
    label: "这一轮走完了",
    title: "这一轮记录已经齐了",
    desc: "去信息广场看看下一段可以做什么，或者把目标往上提一档。",
    cta: "看看还有什么能参加",
    href: "/plaza",
  };
}

/** 首页四格进度用的百分比，除零保护 */
export function completion(s: HomeSnapshot) {
  const parts = [
    s.hasGoal ? 1 : 0,
    s.planCount > 0 ? 1 : 0,
    s.taskTotal > 0 ? 1 : 0,
    s.deliverables > 0 ? 1 : 0,
    s.evidenceCount > 0 ? 1 : 0,
    s.cardCount > 0 ? 1 : 0,
  ];
  return Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
}
