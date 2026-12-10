/**
 * 规则层单测式校验（不连数据库）。
 * 覆盖 TC-02-*、TC-04-2/3/4、TC-05-1、TC-09-1、TC-02-7（确定性）。
 * 运行：node node_modules/tsx/dist/cli.mjs scripts/rules-check.ts
 */
import { nextAction, type HomeSnapshot } from "../lib/rules/state";
import { buildPlan, tierOf } from "../lib/rules/plan";
import { tasksForPlan } from "../lib/rules/tasks";
import { buildCard } from "../lib/rules/card";
import { resolveFamily } from "../lib/rules/slots";

let pass = 0;
let total = 0;

function check(name: string, cond: boolean, extra: string | number = "") {
  total++;
  if (cond) pass++;
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${extra !== "" ? "  — " + extra : ""}`);
}

const base: HomeSnapshot = {
  hasGoal: false,
  planCount: 0,
  taskTotal: 0,
  todoCount: 0,
  doingCount: 0,
  loggedToday: false,
  deliverables: 0,
  pendingEvidence: 0,
  evidenceCount: 0,
  cardCount: 0,
  nearest: null,
  topTier: null,
};

// TC-02-1 新账号：只给一个「定方向」
const a1 = nextAction({ ...base });
check("TC-02-1 新账号 → 让 Agent 帮我定方向", a1.key === "ORIENT" && a1.href === "/agent" && a1.cta === "让 Agent 帮我定方向", a1.key);

// TC-02-2 有目标无梯度
const a2 = nextAction({ ...base, hasGoal: true });
check("TC-02-2 有目标无梯度 → 生成冲稳保", a2.key === "MAKE_PLAN" && a2.href === "/agent?resume=1", a2.key);

// TC-02-3 有梯度无任务
const a3 = nextAction({ ...base, hasGoal: true, planCount: 9 });
check("TC-02-3 有梯度无任务 → 拆成任务", a3.key === "MAKE_TASKS" && a3.href === "/plan", a3.key);

// TC-02-4 有任务未记进度 → 今天先做这一件（带 deep link）
const a4 = nextAction({
  ...base, hasGoal: true, planCount: 9, taskTotal: 8, todoCount: 5,
  nearest: { id: "t1", title: "做完 2015—2019 真题", daysLeft: 3 },
});
check("TC-02-4 未记进度 → 今天这一件 + 深链", a4.key === "DO_TODAY" && a4.href === "/plan?task=t1" && a4.title.includes("真题"), a4.href);

// TC-02-5 已记进度、有成果无确认
const snap5: HomeSnapshot = {
  ...base, hasGoal: true, planCount: 9, taskTotal: 8, todoCount: 5,
  loggedToday: true, deliverables: 3, pendingEvidence: 2,
};
const a5 = nextAction(snap5);
check("TC-02-5 有成果无确认 → 补确认（tab=card）", a5.key === "ASK_EVIDENCE" && a5.href === "/plan?tab=card", a5.href);

// TC-02-6 有确认、无卡
const a6 = nextAction({
  ...base, hasGoal: true, planCount: 9, taskTotal: 8, todoCount: 2,
  loggedToday: true, deliverables: 3, pendingEvidence: 0, evidenceCount: 2, cardCount: 0,
});
check("TC-02-6 有确认无卡 → 生成本期经历卡", a6.key === "MAKE_CARD" && a6.href === "/plan?tab=card", a6.key);

// TC-02-7 同一状态连续 5 次完全一致
const runs = Array.from({ length: 5 }, () => nextAction(snap5));
const allSame = runs.every((r) => JSON.stringify(r) === JSON.stringify(runs[0]));
check("TC-02-7 主按钮不随机", allSame && runs[0].key === "ASK_EVIDENCE", runs.map((r) => r.key).join(","));

// TC-04-2/3/4 分档边界
check("TC-04-2 gap=12 → SAFE（保）", tierOf(12) === "SAFE", tierOf(12));
check("TC-04-3 gap=0 → MATCH（稳）", tierOf(0) === "MATCH", tierOf(0));
check("TC-04-4 gap=-11 → REACH（冲）", tierOf(-11) === "REACH", tierOf(-11));
check("边界 gap=10 → SAFE", tierOf(10) === "SAFE", tierOf(10));
check("边界 gap=-10 → MATCH", tierOf(-10) === "MATCH", tierOf(-10));

// TC-05-1 两所院校拆 8 条，四种类型各 2 条，截止日递增
const made = tasksForPlan(
  [
    { schoolName: "南京理工大学", majorName: "计算机科学与技术", tier: "REACH", gapScore: -12, retestLine: 335 },
    { schoolName: "南京工业大学", majorName: "计算机科学与技术", tier: "MATCH", gapScore: 2, retestLine: 305 },
  ],
  { weeks: 12, gpa: 3.42 },
);
const kinds: Record<string, number> = {};
for (const t of made) kinds[t.kind] = (kinds[t.kind] ?? 0) + 1;
const dates = made.map((t) => t.dueDate.getTime());
const ascending = dates.every((v, i) => i === 0 || v >= dates[i - 1]);
check("TC-05-1 两所 → 8 条任务", made.length === 8, made.length);
check("TC-05-1 四种类型各 2 条", Object.keys(kinds).length === 4 && Object.values(kinds).every((n) => n === 2), JSON.stringify(kinds));
check("TC-05-1 截止日递增", ascending);

// TC-09-1 1 条完整 + 2 条缺确认
const card = buildCard([
  {
    id: "t1", title: "数模校赛", kind: "COMPETITION", completedAt: new Date("2026-03-10"),
    deliverables: [{ id: "d1", title: "论文", kind: "报告", evidences: [{ confirmerName: "王建国", confirmerRole: "MENTOR", confirmedAt: new Date("2026-03-12") }] }],
  },
  { id: "t2", title: "只勾了完成", kind: "MATERIAL", completedAt: new Date("2026-03-11"), deliverables: [] },
  {
    id: "t3", title: "交了没确认", kind: "RESEARCH", completedAt: new Date("2026-03-12"),
    deliverables: [{ id: "d3", title: "笔记", kind: "笔记", evidences: [] }],
  },
]);
check("TC-09-1 只收 1 条进卡", card.items.length === 1, card.items.length);
check("TC-09-1 skipped 2 条且各有原因", card.skipped.length === 2 && card.skipped.every((s) => Boolean(s.reason)), JSON.stringify(card.skipped.map((s) => s.reason)));

// ── 2026-12 新增：真实数据下的「考上的要求」────────────────────────────
const realRow = {
  schoolCode: "10288",
  schoolName: "南京理工大学",
  family: "0854",
  majorCode: "085404",
  majorName: "计算机技术（专硕）",
  degreeType: "PROFESSIONAL",
  year: 2026,
  retestLine: 360,
  admitMin: 361,
  admitMax: null,
  applicants: null,
  admits: 88,
  enrollPlan: 88,
  reexamCount: 123,
  admitCount: 88,
  singleLine100: 35,
  singleLine150: 53,
  sourceUrl: "https://gs.njust.edu.cn/",
  sourceName: "南京理工大学研究生院 2026 复试线",
  verifiedAt: new Date("2026-12-10"),
};
const realPlan = buildPlan(330, [realRow]);
const realEntry = [...realPlan.tiers.REACH, ...realPlan.tiers.MATCH, ...realPlan.tiers.SAFE][0];

check("TC-04-7 目标分按录取最低分留余量", realEntry.requirements.targetScore === 369, realEntry.requirements.targetScore);
check(
  "TC-04-8 要求清单含单科线与名额",
  realEntry.requirementLines.some((l) => l.includes("单科")) &&
    realEntry.requirementLines.some((l) => l.includes("统考名额")),
  realEntry.requirementLines.length,
);
check("TC-04-9 差额复试探算成风险提示", realEntry.riskNotes.some((n) => n.includes("复试")), JSON.stringify(realEntry.riskNotes));
check("TC-04-10 有核对日期才算已核对", realEntry.requirements.verified === true, String(realEntry.requirements.verified));

const noVerify = buildPlan(330, [{ ...realRow, verifiedAt: null }]);
const noVerifyEntry = [...noVerify.tiers.REACH, ...noVerify.tiers.MATCH, ...noVerify.tiers.SAFE][0];
check("TC-04-11 未核对记录标待核对", noVerifyEntry.requirements.verified === false, String(noVerifyEntry.requirements.verified));

check("TC-04-12 估分不够时讲清差多少分", realEntry.gapReason.includes("差 30 分"), realEntry.gapReason.slice(0, 40));

const emptyPlan = buildPlan(330, []);
check(
  "TC-04-14 说专硕切到 0854",
  resolveFamily("0812", "PROFESSIONAL") === "0854",
  resolveFamily("0812", "PROFESSIONAL"),
);
check("TC-04-15 没说学位保持 0812", resolveFamily("0812") === "0812", resolveFamily("0812"));
check("TC-04-16 机械不受学位偏好影响", resolveFamily("0802", "PROFESSIONAL") === "0802", resolveFamily("0802", "PROFESSIONAL"));

check("TC-04-13 空库不编院校", [emptyPlan.tiers.REACH, emptyPlan.tiers.MATCH, emptyPlan.tiers.SAFE].every((t) => t.length === 0));

console.log(`\n通过 ${pass} / ${total}`);
process.exit(pass === total ? 0 : 1);