/**
 * 四条冒烟测试（docs/02-API.md 第 7 节）+ 几条关键反例。
 * 用法：先 npm run dev，再 npm run smoke
 */
import { buildPlan } from "../lib/rules/plan";

const BASE = process.env.SMOKE_BASE ?? "http://localhost:3000";
const token = `smoke-${Math.random().toString(36).slice(2, 10)}`;

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, ok: boolean, detail?: string) {
  if (ok) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    fail++;
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/** SSE 是切片推送的，直接对整段 includes 会被切断；这里按 delta 拼回正文 */
function sseText(raw: string) {
  let out = "";
  for (const line of raw.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload.startsWith("{") || !payload.includes('"delta"')) continue;
    try {
      out += (JSON.parse(payload) as { delta?: string }).delta ?? "";
    } catch {
      /* 半截 JSON 丢掉 */
    }
  }
  return out;
}

async function api(
  path: string,
  init: RequestInit & { token?: string } = {},
): Promise<{ status: number; json: any; text: string }> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      "x-session-token": init.token ?? token,
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* SSE 或非 JSON */
  }
  return { status: res.status, json, text };
}

async function main() {
  console.log(`冒烟测试 → ${BASE}\n`);

  // 1. 主链路
  const profile = await api("/api/profile");
  check("主链路：读档案 200", profile.status === 200, `status=${profile.status}`);

  const session = await api("/api/agent/sessions", { method: "POST", body: "{}" });
  check("主链路：开会话并给开场问题", session.status === 201 && Boolean(session.json?.data?.openingMessage?.content));

  const sessionId = session.json?.data?.id;
  const msg = await api(`/api/agent/sessions/${sessionId}/messages`, {
    method: "POST",
    body: JSON.stringify({ content: "大二，计算机，绩点 3.6，想去南京" }),
  });
  const planReady = msg.text.includes('"planReady":true');
  check("主链路：一句话给齐槽位后直接出表", msg.status === 200 && planReady, `status=${msg.status}`);

  const plan = await api("/api/plan");
  const items = plan.json?.data?.planItems ?? [];
  check("主链路：梯度表 9 条（冲稳保各 3）", items.length === 9, `实际 ${items.length}`);
  const tiers = new Set(items.map((i: any) => i.tier));
  check("主链路：三档齐全", tiers.size === 3, `tiers=${[...tiers].join(",")}`);

  const picked = items.slice(0, 2).map((i: any) => i.id);
  const goalId = plan.json?.data?.goal?.id;
  const tasks = await api(`/api/goals/${goalId}/plan/tasks`, {
    method: "POST",
    body: JSON.stringify({ planItemIds: picked, weeks: 12 }),
  });
  check("主链路：2 所拆出 8 条任务", tasks.json?.data?.created === 8, `created=${tasks.json?.data?.created}`);

  const again = await api(`/api/goals/${goalId}/plan/tasks`, {
    method: "POST",
    body: JSON.stringify({ planItemIds: picked, weeks: 12 }),
  });
  check("反例：重复拆任务不重复生成", again.json?.data?.created === 0, `created=${again.json?.data?.created}`);

  // 2. 降级（无 Key 时所有端点都应标 degraded）
  const degraded = msg.text.includes('"degraded":true');
  check("降级：无 Key 时回答标记 degraded=true", degraded);
  const sameNumbers = items.every((i: any) => typeof i.gapScore === "number");
  check("降级：梯度表数值仍然完整", sameNumbers);

  // 3. 规则不漂移
  const rows = [
    { schoolCode: "10288", schoolName: "南京理工大学", majorCode: "0812", majorName: "计算机", year: 2026, retestLine: 340, admitMin: 344, admitMax: 380, applicants: 620, admits: 78, sourceUrl: "https://www.njust.edu.cn" },
    { schoolCode: "10293", schoolName: "南京邮电大学", majorCode: "0812", majorName: "计算机", year: 2026, retestLine: 325, admitMin: 330, admitMax: 370, applicants: 700, admits: 95, sourceUrl: "https://www.njupt.edu.cn" },
    { schoolCode: "10304", schoolName: "南通大学", majorCode: "0812", majorName: "计算机", year: 2026, retestLine: 283, admitMin: 287, admitMax: 330, applicants: 220, admits: 55, sourceUrl: "https://www.ntu.edu.cn" },
  ];
  const runs = Array.from({ length: 5 }, () => JSON.stringify(buildPlan(330, rows)));
  check("规则不漂移：同输入 5 次结果完全一致", new Set(runs).size === 1);

  // 4. 数据来源
  const allSourced = items.every((i: any) => Array.isArray(i.sourceRefs) && i.sourceRefs.length > 0);
  check("数据来源：每条梯度表都有 sourceRefs", allSourced);

  // 反例：未覆盖专业
  const badGoal = await api("/api/goals", {
    method: "POST",
    body: JSON.stringify({
      majorCode: "9999",
      majorName: "不存在的专业",
      examYear: 2028,
      regions: ["南京"],
      estScore: 330,
      degreeType: "ACADEMIC",
    }),
  });
  const badPlan = await api(`/api/goals/${badGoal.json?.data?.id}/plan`);
  check("反例：未覆盖专业返回 422", badPlan.status === 422, `status=${badPlan.status}`);

  // 反例：空标题任务
  const emptyTask = await api("/api/tasks", {
    method: "POST",
    body: JSON.stringify({ title: "  " }),
  });
  check("反例：空标题任务被拒", emptyTask.status === 400, `status=${emptyTask.status}`);

  // 反例：越权改任务
  const otherToken = `smoke-other-${Math.random().toString(36).slice(2, 8)}`;
  const firstTaskId = tasks.json?.data?.tasks?.[0]?.id;
  const cross = await api(`/api/tasks/${firstTaskId}`, {
    method: "PATCH",
    token: otherToken,
    body: JSON.stringify({ status: "DONE" }),
  });
  check("反例：越权改别人的任务返回 404", cross.status === 404, `status=${cross.status}`);

  // 信息广场
  const plaza = await api("/api/resources?kind=RESEARCH");
  const onlyResearch = (plaza.json?.data?.items ?? []).every((r: any) => r.kind === "RESEARCH");
  check("信息广场：按类型筛选只返回该类", plaza.status === 200 && onlyResearch);

  // 资料库
  const kb = await api("/api/kb/query", {
    method: "POST",
    body: JSON.stringify({ question: "政治什么时候开始复习", subject: "POLITICS" }),
  });
  check("资料库：提问返回流式回答", kb.status === 200 && kb.text.includes("event: token"));

  // 测验
  const quiz = await api("/api/quiz?subject=MATH&limit=5");
  check("测验：抽题不泄露答案", quiz.status === 200 && !JSON.stringify(quiz.json).includes("explanation"));

  // 奖惩记录：材料的「可查验」链路（上传 → 列表 → 公开链接 → 进经历卡 → 删除）
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/wFIAJ8AAAAASUVORK5CYII=",
    "base64",
  );
  const mkRecord = (over: Record<string, string> = {}, withFile = true) => {
    const fd = new FormData();
    fd.append("kind", over.kind ?? "AWARD");
    fd.append("title", over.title ?? "省级二等奖（冒烟）");
    fd.append("level", over.level ?? "省级");
    fd.append("occurredOn", over.occurredOn ?? "2025-11-08");
    fd.append("certNo", over.certNo ?? "SMOKE-1");
    if (withFile) fd.append("files", new Blob([new Uint8Array(png)], { type: "image/png" }), "证书.png");
    return fetch(`${BASE}/api/records`, {
      method: "POST",
      headers: { "x-session-token": token },
      body: fd,
    });
  };

  const created = await mkRecord();
  const createdJson: any = await created.json().catch(() => null);
  const proofUrl = createdJson?.data?.files?.[0]?.url;
  check("奖惩：上传带材料返回 201", created.status === 201, `status=${created.status}`);
  check("奖惩：材料给出可查验链接", typeof proofUrl === "string" && proofUrl.startsWith("/api/proofs/"));

  const proof = await fetch(`${BASE}${proofUrl}`);
  check(
    "奖惩：查验链接免登录可打开",
    proof.status === 200 && (proof.headers.get("content-type") ?? "").includes("image/png"),
    `status=${proof.status}`,
  );

  const noFile = await mkRecord({ title: "没有材料的奖" }, false);
  check("反例：没有材料不许入卡", noFile.status === 400, `status=${noFile.status}`);

  const future = await mkRecord({ title: "还没发生的奖", occurredOn: "2099-01-01" });
  check("反例：未来日期被拒", future.status === 400, `status=${future.status}`);

  const list = await api("/api/records");
  check("奖惩：榜单里能读回这条", (list.json?.data?.items ?? []).length === 1, `count=${(list.json?.data?.items ?? []).length}`);

  // 一键导出：排版、绝对链接、缓存头、空账号
  const expRes = await fetch(`${BASE}/api/records/export?format=html`, {
    headers: { "x-session-token": token },
  });
  const expHtml = await expRes.text();
  check(
    "导出：一键导出返回 A4 打印版",
    expRes.status === 200 && expHtml.includes("奖惩情况一览") && expHtml.includes("省级二等奖（冒烟）"),
    `status=${expRes.status}`,
  );
  check("导出：有版心与奖/惩分区", expHtml.includes("@page") && expHtml.includes("一、获奖与荣誉"));
  check("导出：材料链接拼成绝对地址", expHtml.includes(`${BASE}/api/proofs/`));
  check(
    "导出：私有缓存且不收进搜索引擎",
    (expRes.headers.get("cache-control") ?? "").includes("no-store") &&
      expRes.headers.get("x-robots-tag") === "noindex",
    `${expRes.headers.get("cache-control")} / ${expRes.headers.get("x-robots-tag")}`,
  );
  const expMd = await fetch(`${BASE}/api/records/export?format=md&download=1`, {
    headers: { "x-session-token": token },
  });
  check(
    "导出：Markdown 以附件下载",
    expMd.status === 200 &&
      (expMd.headers.get("content-disposition") ?? "").includes("attachment") &&
      (expMd.headers.get("content-type") ?? "").startsWith("text/markdown"),
    `status=${expMd.status}`,
  );
  const expEmpty = await fetch(`${BASE}/api/records/export?format=html`, {
    headers: { "x-session-token": `smoke-empty-${Math.random().toString(36).slice(2, 8)}` },
  });
  const expEmptyHtml = await expEmpty.text();
  check(
    "导出：没有记录也能导出（写明没录入）",
    expEmpty.status === 200 && expEmptyHtml.includes("还没有录入奖惩记录"),
    `status=${expEmpty.status}`,
  );

  const cardRes = await api("/api/cards/generate", { method: "POST", body: "{}" });
  const cardSlug = cardRes.json?.data?.shareSlug;
  const cardRead = await fetch(`${BASE}/api/cards/${cardSlug}`);
  const cardJson: any = await cardRead.json().catch(() => null);
  check(
    "奖惩：生成的经历卡带上奖惩与材料",
    (cardJson?.data?.records ?? []).length === 1 && Boolean(cardJson?.data?.records?.[0]?.files?.[0]?.url),
    `records=${(cardJson?.data?.records ?? []).length}`,
  );

  const foreignDel = await api(`/api/records/${createdJson?.data?.id}`, {
    method: "DELETE",
    token: `smoke-other-${Math.random().toString(36).slice(2, 8)}`,
  });
  check("反例：越权删别人的奖惩返回 404", foreignDel.status === 404, `status=${foreignDel.status}`);

  const del = await api(`/api/records/${createdJson?.data?.id}`, { method: "DELETE" });
  const after = await api("/api/records");
  check(
    "奖惩：删除后记录与材料一起消失",
    del.status === 200 && (after.json?.data?.items ?? []).length === 0,
    `status=${del.status}`,
  );
  const goneProof = await fetch(`${BASE}${proofUrl}`);
  check("奖惩：删掉后材料链接失效", goneProof.status === 404, `status=${goneProof.status}`);

  // 5. 助手：会自己决定查什么、比什么（不是只会按顺序问四个问题）
  const s2 = await api("/api/agent/sessions", { method: "POST", body: "{}" });
  const sid2 = s2.json?.data?.id;
  const cmpMsg = await api(`/api/agent/sessions/${sid2}/messages`, {
    method: "POST",
    body: JSON.stringify({ content: "南邮和南航哪个好考？" }),
  });
  check(
    "助手：两校对比会去查库并给出数字",
    cmpMsg.status === 200 && sseText(cmpMsg.text).includes("南京邮电大学") && sseText(cmpMsg.text).includes("复试线"),
    `status=${cmpMsg.status}`,
  );
  check("助手：回答里标明本轮做了什么", cmpMsg.text.includes('"trace":["比了 2 所学校"]'));
  check("助手：无 Key 时如实标规则模式", cmpMsg.text.includes('"degraded":true'));

  const reqMsg = await api(`/api/agent/sessions/${sid2}/messages`, {
    method: "POST",
    body: JSON.stringify({ content: "南京理工大学要考多少分？" }),
  });
  const reqText = sseText(reqMsg.text);
  check(
    "助手：单校问「要考多少分」给的是要求清单",
    reqText.includes("建议按") && reqText.includes("单科") && reqMsg.text.includes('"trace":["算了 2 条要求"]'),
    reqText.slice(0, 40),
  );

  const resMsg = await api(`/api/agent/sessions/${sid2}/messages`, {
    method: "POST",
    body: JSON.stringify({ content: "数学真题怎么用？" }),
  });
  check("助手：问资料会去查资料库（不是凭空报书名）", resMsg.text.includes("查资料库"));

  const advMsg = await api(`/api/agent/sessions/${sid2}/messages`, {
    method: "POST",
    body: JSON.stringify({ content: "我数学不好，还来得及吗？" }),
  });
  check(
    "助手：经验型问题给可执行建议，不编分数",
    advMsg.status === 200 && sseText(advMsg.text).includes("规则模式"),
  );

  console.log(`\n通过 ${pass} / ${pass + fail}`);
  if (failures.length) {
    console.log("失败项：");
    failures.forEach((f) => console.log(`  - ${f}`));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("冒烟测试跑挂：", e);
  process.exit(1);
});
