/**
 * 规则层单测式校验（不连数据库）。
 * 覆盖 TC-02-*、TC-04-2/3/4、TC-05-1、TC-09-1、TC-02-7（确定性）。
 * 运行：node node_modules/tsx/dist/cli.mjs scripts/rules-check.ts
 */
import { nextAction, type HomeSnapshot } from "../lib/rules/state";
import { buildPlan, requirementForRow, tierOf } from "../lib/rules/plan";
import { compareFacts, intentOf, schoolsIn, scoreClaims, unverifiedClaims, type Fact } from "../lib/agent/format";
import { tasksForPlan } from "../lib/rules/tasks";
import { buildCard } from "../lib/rules/card";
import { resolveFamily } from "../lib/rules/slots";
import type { RecordView } from "../lib/records";
import { buildExportModel, renderExportHtml, renderExportMarkdown, ruleOverview, statsOf } from "../lib/records-export";
import { factsHold } from "../lib/records-ai";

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
check("TC-02-1 新账号 → 帮我定方向", a1.key === "ORIENT" && a1.href === "/direction" && a1.cta === "帮我定方向", a1.key);

// TC-02-2 有目标无梯度
const a2 = nextAction({ ...base, hasGoal: true });
check("TC-02-2 有目标无梯度 → 生成冲稳保", a2.key === "MAKE_PLAN" && a2.href === "/direction?resume=1", a2.key);

// TC-02-3 有梯度无任务
const a3 = nextAction({ ...base, hasGoal: true, planCount: 9 });
check("TC-02-3 有梯度无任务 → 拆成任务", a3.key === "MAKE_TASKS" && a3.href === "/?tab=plan", a3.key);

// TC-02-4 有任务未记进度 → 今天先做这一件（带 deep link）
const a4 = nextAction({
  ...base, hasGoal: true, planCount: 9, taskTotal: 8, todoCount: 5,
  nearest: { id: "t1", title: "做完 2015—2019 真题", daysLeft: 3 },
});
check("TC-02-4 未记进度 → 今天这一件 + 深链", a4.key === "DO_TODAY" && a4.href === "/?tab=board&task=t1" && a4.title.includes("真题"), a4.href);

// TC-02-5 已记进度、有成果无确认
const snap5: HomeSnapshot = {
  ...base, hasGoal: true, planCount: 9, taskTotal: 8, todoCount: 5,
  loggedToday: true, deliverables: 3, pendingEvidence: 2,
};
const a5 = nextAction(snap5);
check("TC-02-5 有成果无确认 → 补确认（tab=card）", a5.key === "ASK_EVIDENCE" && a5.href === "/?tab=card", a5.href);

// TC-02-6 有确认、无卡
const a6 = nextAction({
  ...base, hasGoal: true, planCount: 9, taskTotal: 8, todoCount: 2,
  loggedToday: true, deliverables: 3, pendingEvidence: 0, evidenceCount: 2, cardCount: 0,
});
check("TC-02-6 有确认无卡 → 生成本期经历卡", a6.key === "MAKE_CARD" && a6.href === "/?tab=card", a6.key);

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

// ---------------------------------------------------------------------------
// TC-18 奖惩导出排版（纯函数，不连库、不联网）
// ---------------------------------------------------------------------------
const rv = (over: Partial<RecordView>): RecordView => ({
  id: Math.random().toString(36).slice(2),
  kind: "AWARD",
  title: "省级二等奖",
  issuer: "学会",
  level: "省级",
  occurredOn: "2025-11-08",
  certNo: null,
  summary: null,
  source: "SELF_UPLOAD",
  createdAt: "2025-11-09T00:00:00.000Z",
  files: [],
  ...over,
});

const exportItems = [
  rv({ id: "a1", title: "数模省二", level: "省级" }),
  rv({ id: "a2", title: "一等奖学金", level: "校级", occurredOn: "2024-11-20" }),
  rv({ id: "p1", kind: "PENALTY", title: "宿舍晚归 通报批评", level: "院级", occurredOn: "2024-11-05" }),
];
const exportStats = statsOf(exportItems);
check("TC-18-1 统计按奖/惩分开计数", exportStats.total === 3 && exportStats.awards === 2 && exportStats.penalties === 1, `${exportStats.awards}/${exportStats.penalties}`);
check("TC-18-2 级别按国家级→院级排序", exportStats.byLevel.map((l) => l.level).join(",") === "省级,校级", exportStats.byLevel.map((l) => l.level).join(","));
check("TC-18-3 规则概览只用加减法", ruleOverview(exportStats).includes("共 3 条") && ruleOverview(exportStats).includes("获奖与荣誉 2 项"), ruleOverview(exportStats).slice(0, 30));
check("TC-18-4 空列表概览不编内容", ruleOverview(statsOf([])) === "还没有录入奖惩记录。");

const exportModel = buildExportModel({
  profile: { name: "张三", school: "南京理工大学", major: "计算机", grade: "大三", phone: "13800000000" },
  items: exportItems,
  narrative: { overview: ruleOverview(exportStats), tip: null, source: "rule" },
  origin: "http://127.0.0.1:3000",
  now: new Date("2026-12-10T09:30:00"),
});
const html = renderExportHtml(exportModel);
check("TC-18-5 打印版含 A4 版心与分区", html.includes("@page") && html.includes("一、获奖与荣誉") && html.includes("二、处分与通报"));
check("TC-18-6 打印时隐藏工具栏", html.includes("@media print") && html.includes(".bar { display:none"));
check("TC-18-7 文件名带姓名与日期", exportModel.fileBase === "奖惩一览-张三-20261210", exportModel.fileBase);

const xss = renderExportHtml(
  buildExportModel({
    profile: { name: "李四", school: null, major: null, grade: null, phone: null },
    items: [rv({ title: `<img src=x onerror="alert(1)">`, summary: `<b>粗体</b>` })],
    narrative: { overview: "规则概述", tip: null, source: "rule" },
    origin: "http://x.test",
  }),
);
check(
  "TC-18-8 条目标题做转义，不注入标签",
  xss.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;") && !xss.includes("<img src=x"),
);

const md = renderExportMarkdown(exportModel);
check("TC-18-9 Markdown 带表格与材料链接区", md.includes("| 姓名 | 张三 |") && md.includes("## 一、获奖与荣誉") && md.includes("## 二、处分与通报"));

const allowed = new Set(["3", "2", "1", "2025", "2024", "11", "8", "20", "5"]);
check("TC-18-10 有国家级字样但没国家级奖项 → 判为编造", !factsHold("荣获国家级一等奖 2 项", exportStats, allowed));
check("TC-18-11 出现事实之外的数字 → 判为编造", !factsHold("累计获奖 9 项", exportStats, allowed));
check("TC-18-12 只用事实数字的概述可通过", factsHold("共 3 条记录，获奖 2 项、处分 1 项。", exportStats, allowed));

// ---------------------------------------------------------------------------
// TC-19 助手（工具循环 / 意图 / 数字核验）——纯函数部分
// ---------------------------------------------------------------------------
const knownSchools = [
  "南京理工大学",
  "南京邮电大学",
  "南京航空航天大学",
  "河海大学",
  "南京师范大学",
  "南京信息工程大学",
  "上海大学",
  "上海理工大学",
];

const two = schoolsIn("南邮和南航哪个好考？", knownSchools);
check("TC-19-1 简称能对上全名（南邮 / 南航）", two.length === 2 && two[0] === "南京邮电大学" && two[1] === "南京航空航天大学", two.join(","));
check("TC-19-2 提到两所学校判为「对比」", intentOf("南邮和南航哪个好考？", two) === "COMPARE");
check("TC-19-3 提到一所学校判为「问某校」", intentOf("南京理工大学要考多少分", ["南京理工大学"]) === "SCHOOL");
check("TC-19-4 「帮我排」判为出梯度表", intentOf("帮我排一版冲稳保", []) === "PLAN");
check("TC-19-5 复习方法类判为经验型问题", intentOf("数学不好先复习什么", []) === "ADVICE");

const claims = scoreClaims("复试线 340，专业课考 408，2026 年");
check("TC-19-6 科目代码 408 与年份不算分数", claims.length === 1 && claims[0] === 340, claims.join(","));
check("TC-19-7 回答里的分数都有出处 → 不标记", unverifiedClaims("按 352 分准备，线 340", [340, 352]).length === 0);
check("TC-19-8 数据外的分数被标出来", unverifiedClaims("按 360 分准备", [340, 352]).join(",") === "360");

const factA: Fact = {
  schoolName: "南京邮电大学", majorName: "计算机科学与技术", year: 2026,
  retestLine: 303, targetScore: 315, singleLine100: 35, singleLine150: 53,
  enrollPlan: 28, recommendExempt: 33, admitCount: 28, reexamCount: null,
  reexamRatio: null, exemptShare: 0.5, admitRatio: 10.4, verified: true,
  sourceName: "南邮研究生院", sourceUrl: "https://example.edu/1",
};
const factB: Fact = { ...factA, schoolName: "南京航空航天大学", majorName: "软件工程", retestLine: 340, targetScore: 352, enrollPlan: 15, recommendExempt: null, exemptShare: null, admitRatio: null };

const cmp = compareFacts([factA, factB])!;
check("TC-19-9 对比给出线差（37 分）", cmp.deltas.some((d) => d.includes("37")));
check("TC-19-10 对比结论提到名额代价", cmp.judgement.includes("15") && cmp.judgement.includes("名额"));
check("TC-19-11 只有一所学校时不做对比", compareFacts([factA]) === null);

const njuptRow = {
  schoolCode: "10293", schoolName: "南京邮电大学", family: "0812", majorCode: "081201",
  majorName: "计算机科学与技术", degreeType: "ACADEMIC", year: 2026, region: "南京",
  retestLine: 303, singleLine100: 35, singleLine150: 53, enrollPlan: 28,
  recommendExempt: 33, reexamCount: null, admitCount: 28, admitMin: 315, admitMax: null,
  applicants: 292, admits: 28, note: null, sourceUrl: "https://example.edu/1",
  sourceName: "南邮研究生院", verifiedAt: new Date("2026-06-01"),
};
const req = requirementForRow(njuptRow as never)!;
check(
  "TC-19-12 推免占比按「统考 + 推免」算（28+33 → 54%，不是 118%）",
  req.requirements.exemptShare !== null && Math.abs(req.requirements.exemptShare - 0.5) < 0.06,
  String(req.requirements.exemptShare),
);
check("TC-19-13 建议目标分不低于复试线", req.requirements.targetScore >= req.requirements.retestLine);

console.log(`\n通过 ${pass} / ${total}`);
process.exit(pass === total ? 0 : 1);