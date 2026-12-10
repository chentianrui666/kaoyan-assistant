"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Tier = "REACH" | "MATCH" | "SAFE";

type Requirements = {
  targetScore: number;
  retestLine: number;
  singleLine100: number | null;
  singleLine150: number | null;
  enrollPlan: number | null;
  recommendExempt: number | null;
  admitMin: number | null;
  admitRatio: number | null;
  reexamRatio: number | null;
  verified: boolean;
  sourceName: string | null;
  sourceUrl: string;
  note: string | null;
};

type PlanItem = {
  id: string;
  schoolName: string;
  majorName: string;
  tier: Tier;
  retestLine: number | null;
  admitRatio: number | null;
  gapScore: number | null;
  gapReason: string | null;
  sourceRefs: string[];
  requirements: Requirements | null;
  requirementLines: string[];
  riskNotes: string[];
  targetGap: number | null;
  degreeType: string | null;
  filledFrom: Tier | null;
  hasTasks: boolean;
};

type Deliverable = {
  id: string;
  title: string;
  kind: string;
  fileUrl: string | null;
  evidences: { id: string; confirmerName: string; confirmerRole: string; confirmedAt: string }[];
};

type Task = {
  id: string;
  title: string;
  detail: string | null;
  kind: string;
  priority: number;
  status: "TODO" | "DOING" | "DONE" | "SKIPPED";
  dueDate: string | null;
  daysLeft: number | null;
  planItemId: string | null;
  logCount: number;
  lastLog: string | null;
  deliverables: Deliverable[];
};

type Data = {
  goal: {
    id: string;
    majorName: string;
    examYear: number;
    regions: string[];
    estScore: number | null;
    status: string;
  } | null;
  planItems: PlanItem[];
  tasks: Task[];
  card: { id: string; title: string; summary: string | null; shareSlug: string } | null;
  stats: Record<string, number>;
};

const TIER_LABEL: Record<Tier, string> = { REACH: "冲", MATCH: "稳", SAFE: "保" };
const TIER_NOTE: Record<Tier, string> = {
  REACH: "差 10 分以上，要专门补",
  MATCH: "在复试线附近，主攻",
  SAFE: "高出 10 分以上，兜底",
};
const KIND_LABEL: Record<string, string> = {
  GPA: "绩点",
  COMPETITION: "竞赛",
  RESEARCH: "科研",
  INTERNSHIP: "实习",
  MATERIAL: "资料",
};
const STATUS_LABEL: Record<Task["status"], string> = {
  TODO: "待办",
  DOING: "进行中",
  DONE: "已完成",
  SKIPPED: "已跳过",
};
const ROLE_LABEL: Record<string, string> = {
  MENTOR: "导师",
  TEACHER: "任课老师",
  ENTERPRISE: "企业 HR",
  ORGANIZER: "赛事组委会",
};

export function PlanBoard() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<"plan" | "board" | "card">("plan");
  const [selected, setSelected] = useState<string[]>([]);
  const [active, setActive] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [logNote, setLogNote] = useState("");
  const [logMin, setLogMin] = useState("");
  const [logs, setLogs] = useState<{ id: string; note: string; minutes: number | null; loggedAt: string }[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [fileTitle, setFileTitle] = useState("");
  const [confirmer, setConfirmer] = useState("");
  const [role, setRole] = useState("MENTOR");
  const [contact, setContact] = useState("");
  const [deepTask, setDeepTask] = useState<string | null>(null);

  // 首页融合后，旧的 /plan?tab=board&task=xx 会转成 /?tab=board&task=xx，
  // 这里把地址栏参数读回来，保持深链可用。
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    if (t === "plan" || t === "board" || t === "card") setTab(t);
    setDeepTask(sp.get("task"));
  }, []);

  useEffect(() => {
    if (!data || !deepTask) return;
    const hit = data.tasks.find((t) => t.id === deepTask);
    if (hit) setActive(hit);
  }, [data, deepTask]);

  async function loadLogs(taskId: string) {
    const res = await fetch(`/api/tasks/${taskId}/logs`);
    if (!res.ok) {
      setLogs([]);
      return;
    }
    const json = await res.json();
    setLogs(json?.data?.items ?? []);
  }

  async function load() {
    const res = await fetch("/api/plan");
    if (!res.ok) {
      setToast("数据加载失败，先确认数据库已启动");
      return;
    }
    const json = await res.json();
    setData(json.data);
    // 抽屉里的任务要跟着刷新，否则刚传的成果不会出现
    const params = new URLSearchParams(window.location.search);
    const taskId = params.get("task");
    setActive((cur) => {
      const id = taskId ?? cur?.id;
      if (!id) return null;
      return (json.data.tasks as Task[]).find((t) => t.id === id) ?? null;
    });
    if (selected.length === 0 && json.data.planItems.length) {
      setSelected(
        json.data.planItems.filter((p: PlanItem) => p.tier === "MATCH").map((p: PlanItem) => p.id),
      );
    }
  }

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "board" || t === "card" || t === "plan") setTab(t);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 抽屉换任务就重新拉这条任务的进度记录
  useEffect(() => {
    if (active?.id) void loadLogs(active.id);
    else setLogs([]);
  }, [active?.id]);

  const grouped = useMemo(() => {
    const g: Record<Tier, PlanItem[]> = { REACH: [], MATCH: [], SAFE: [] };
    data?.planItems.forEach((p) => g[p.tier].push(p));
    return g;
  }, [data]);

  async function makeTasks() {
    if (!data?.goal || selected.length === 0) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/goals/${data.goal.id}/plan/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planItemIds: selected, weeks: 12 }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message ?? "生成失败");
      setToast(`已生成 ${j.data.created} 条任务${j.data.skipped ? `，跳过已生成的 ${j.data.skipped} 所` : ""}`);
      await load();
      setTab("board");
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function patchTask(id: string, status: Task["status"]) {
    setBusy(true);
    try {
      await fetch(`/api/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      await load();
      setActive((t) => (t && t.id === id ? { ...t, status } : t));
    } finally {
      setBusy(false);
    }
  }

  async function addLog() {
    if (!active || !logNote.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/tasks/${active.id}/logs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          note: logNote.trim(),
          minutes: logMin ? Number(logMin) : null,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message ?? "提交失败");
      setLogNote("");
      setLogMin("");
      setToast("进度已记下");
      await Promise.all([load(), loadLogs(active.id)]);
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function upload() {
    if (!active || !file || !fileTitle.trim()) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", fileTitle.trim());
      fd.append("kind", "报告");
      const res = await fetch(`/api/tasks/${active.id}/deliverables`, { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message ?? "上传失败");
      setFile(null);
      setFileTitle("");
      setToast("成果已提交，下一步找老师确认");
      await load();
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(deliverableId: string) {
    if (!confirmer.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/deliverables/${deliverableId}/evidence`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmerName: confirmer.trim(),
          confirmerRole: role,
          confirmerContact: contact.trim() || undefined,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message ?? "确认失败");
      setConfirmer("");
      setContact("");
      setToast("确认已记录（待回访核验）");
      await load();
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function generateCard() {
    setBusy(true);
    try {
      const res = await fetch("/api/cards/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message ?? "生成失败");
      setToast(`卡片已生成：${j.data.itemCount} 条记录，${j.data.skipped.length} 条未计入`);
      await load();
      setTab("card");
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <section className="card card-pad" id="plan" style={{ marginTop: 18 }}>
        <h2 className="section-title">我的计划</h2>
        <p className="muted" style={{ marginTop: 8 }}>正在读你的计划…</p>
        {toast ? <p className="notice notice-danger" style={{ marginTop: 12 }}>{toast}</p> : null}
      </section>
    );
  }

  if (!data.goal) {
    return (
      <section className="card card-pad" id="plan" style={{ marginTop: 18 }}>
        <h2 className="section-title">我的计划</h2>
        <p className="muted" style={{ marginTop: 8, lineHeight: 1.8 }}>
          还没有定目标。先花三分钟把方向定下来，这里就会出现冲稳保和任务。
        </p>
        <Link className="btn btn-primary btn-sm" href="/direction" style={{ marginTop: 12 }}>
          帮我定方向 →
        </Link>
      </section>
    );
  }

  const activeDeliverables = active?.deliverables ?? [];

  return (
    <section id="plan" style={{ marginTop: 20 }}>
      <div className="row between" style={{ alignItems: "flex-end", marginBottom: 10 }}>
        <div>
          <span className="eyebrow">我的计划</span>
          <h2 style={{ fontSize: 19, marginTop: 6 }}>
            {data.goal.majorName} · {data.goal.regions.join(" / ")} · 估分{" "}
            {data.goal.estScore ?? "—"}
          </h2>
          <p className="muted" style={{ marginTop: 4 }}>
            冲 {grouped.REACH.length} 所 · 稳 {grouped.MATCH.length} 所 · 保{" "}
            {grouped.SAFE.length} 所 · 任务 {data.tasks.length} 条 · 已确认成果{" "}
            {data.stats.evidenced} 份
          </p>
        </div>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <button
            className={`btn btn-sm ${tab === "plan" ? "btn-primary" : ""}`}
            onClick={() => setTab("plan")}
          >
            梯度表
          </button>
          <button
            className={`btn btn-sm ${tab === "board" ? "btn-primary" : ""}`}
            onClick={() => setTab("board")}
          >
            任务板
          </button>
          <button
            className={`btn btn-sm ${tab === "card" ? "btn-primary" : ""}`}
            onClick={() => setTab("card")}
          >
            记录与卡片
          </button>
        </div>
      </div>

      {toast ? (
        <div className="notice" style={{ marginBottom: 12 }}>
          {toast}
        </div>
      ) : null}

      {tab === "plan" ? (
        <>
          <div className="tier-grid">
            {(["REACH", "MATCH", "SAFE"] as Tier[]).map((t) => (
              <div key={t} className={`tier-col tier-${t}`}>
                <div className="tier-head">
                  <span>
                    {TIER_LABEL[t]} · {TIER_NOTE[t]}
                  </span>
                  <span>{grouped[t].length}</span>
                </div>
                {grouped[t].length === 0 ? (
                  <div className="tier-item muted">库里没有这一档的院校</div>
                ) : (
                  grouped[t].map((p) => (
                    <label className="tier-item" key={p.id} style={{ display: "block" }}>
                      <div className="row between">
                        <div className="row" style={{ gap: 8 }}>
                          <input
                            type="checkbox"
                            checked={selected.includes(p.id)}
                            onChange={(e) =>
                              setSelected((s) =>
                                e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id),
                              )
                            }
                          />
                          <h4>{p.schoolName}</h4>
                        </div>
                        <span className={p.gapScore !== null && p.gapScore >= 0 ? "gap-pos" : "gap-neg"}>
                          {p.gapScore !== null ? `${p.gapScore > 0 ? "+" : ""}${p.gapScore}` : "—"}
                        </span>
                      </div>
                      <p className="muted" style={{ marginTop: 2, fontSize: 12 }}>
                        {p.majorName}
                        {p.degreeType ? ` · ${p.degreeType === "PROFESSIONAL" ? "专硕" : "学硕"}` : ""}
                      </p>
                      <div className="tier-meta" style={{ marginTop: 6 }}>
                        <span>复试线 {p.retestLine ?? "—"}</span>
                        <span>目标 {p.requirements?.targetScore ?? "—"}</span>
                        <span>
                          {p.requirements?.enrollPlan != null
                            ? `统考 ${p.requirements.enrollPlan} 人`
                            : "统考名额未公布"}
                        </span>
                        {p.hasTasks ? <span className="chip chip-brand">已拆任务</span> : null}
                        {p.filledFrom ? (
                          <span className="chip">从{TIER_LABEL[p.filledFrom]}档补</span>
                        ) : null}
                        <span className={p.requirements?.verified ? "chip chip-ok" : "chip chip-warn"}>
                          {p.requirements?.verified ? "已核对 2026" : "待核对"}
                        </span>
                      </div>
                      {p.requirementLines.length > 0 ? (
                        <ul className="req-list">
                          {p.requirementLines.slice(0, 4).map((line, i) => (
                            <li key={i}>{line}</li>
                          ))}
                        </ul>
                      ) : null}
                      {p.riskNotes.length > 0 ? (
                        <div className="tier-meta" style={{ marginTop: 6 }}>
                          {p.riskNotes.map((n, i) => (
                            <span key={i} className="chip chip-danger">
                              {n}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      <p className="muted" style={{ marginTop: 8, lineHeight: 1.7 }}>
                        {p.gapReason}
                      </p>
                      {p.sourceRefs.length > 0 ? (
                        <a
                          href={p.sourceRefs[0]}
                          target="_blank"
                          rel="noreferrer"
                          className="muted"
                          style={{ textDecoration: "underline", fontSize: 12 }}
                        >
                          来源：{p.requirements?.sourceName ?? "查看公示"}
                        </a>
                      ) : null}
                    </label>
                  ))
                )}
              </div>
            ))}
          </div>

          <div className="card card-pad" style={{ marginTop: 14 }}>
            <div className="row between">
              <div>
                <h2 className="section-title">把选中的院校拆成任务</h2>
                <p className="muted" style={{ marginTop: 4 }}>
                  每所 4 条（绩点 / 真题 / 竞赛 / 实习），按 12 周铺开。已生成过的会跳过。
                </p>
              </div>
              <button className="btn btn-primary" disabled={busy || selected.length === 0} onClick={() => void makeTasks()}>
                拆 {selected.length} 所 → 生成 {selected.length * 4} 条任务
              </button>
            </div>
          </div>
        </>
      ) : null}

      {tab === "board" ? (
        <div className="board">
          {(["TODO", "DOING", "DONE", "SKIPPED"] as Task["status"][]).map((s) => (
            <div className="board-col" key={s}>
              <div className="board-head">
                <span>{STATUS_LABEL[s]}</span>
                <span>{data.tasks.filter((t) => t.status === s).length}</span>
              </div>
              {data.tasks
                .filter((t) => t.status === s)
                .map((t) => (
                  <div className="task-card" key={t.id} onClick={() => setActive(t)}>
                    <h4>{t.title}</h4>
                    <div className="meta">
                      <span className={`chip ${t.kind === "MATERIAL" ? "chip-brand" : ""}`}>
                        {KIND_LABEL[t.kind] ?? t.kind}
                      </span>
                      {t.daysLeft !== null ? (
                        <span style={{ color: t.daysLeft <= 3 ? "var(--warn)" : undefined }}>
                          {t.daysLeft < 0 ? "已超期" : `${t.daysLeft} 天后`}
                        </span>
                      ) : null}
                      {t.deliverables.length > 0 ? <span>成果 {t.deliverables.length}</span> : null}
                      {t.logCount > 0 ? <span>进度 {t.logCount}</span> : null}
                    </div>
                  </div>
                ))}
            </div>
          ))}
        </div>
      ) : null}

      {tab === "card" ? (
        <div style={{ display: "grid", gap: 14 }}>
          <div className="card card-pad">
            <div className="row between">
              <div>
                <h2 className="section-title">记录与确认</h2>
                <p className="muted" style={{ marginTop: 4 }}>
                  只有「交了成果 + 有人确认」的才算数。缺哪一步，这里会直接写出来。
                </p>
                <p className="muted" style={{ marginTop: 4 }}>
                  获奖与处分材料在{" "}
                  <Link href="/me#records" style={{ textDecoration: "underline" }}>
                    我的信息
                  </Link>{" "}
                  里自己上传，会随卡片一起展示，不用重新生成。
                </p>
              </div>
              <button className="btn btn-primary" disabled={busy} onClick={() => void generateCard()}>
                生成本期经历卡
              </button>
            </div>
            <div style={{ marginTop: 10 }}>
              {data.tasks
                .filter((t) => t.deliverables.length > 0)
                .map((t) => (
                  <div key={t.id} style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}>
                    <div className="row between">
                      <span style={{ fontSize: 13 }}>{t.title}</span>
                      <button className="btn btn-sm" onClick={() => setActive(t)}>
                        查看 / 补确认
                      </button>
                    </div>
                    {t.deliverables.map((d) => (
                      <div key={d.id} className="muted" style={{ marginTop: 6 }}>
                        成果：{d.title} ·{" "}
                        {d.evidences.length > 0 ? (
                          <span style={{ color: "var(--brand)" }}>
                            已由 {d.evidences[0].confirmerName}（
                            {ROLE_LABEL[d.evidences[0].confirmerRole]}）确认
                          </span>
                        ) : (
                          <span style={{ color: "var(--warn)" }}>还没有人确认，进不了卡</span>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              {data.tasks.filter((t) => t.deliverables.length > 0).length === 0 ? (
                <p className="muted" style={{ marginTop: 10 }}>
                  还没有交过成果。去任务板上传一份报告或代码，再回来这里。
                </p>
              ) : null}
            </div>
          </div>

          {data.card ? (
            <div className="card card-pad">
              <div className="row between">
                <div>
                  <h2 className="section-title">{data.card.title}</h2>
                  <p className="muted" style={{ marginTop: 4 }}>{data.card.summary}</p>
                </div>
                <Link className="btn btn-primary" href={`/card/${data.card.shareSlug}`}>
                  打开公开卡 →
                </Link>
              </div>
            </div>
          ) : (
            <p className="notice">
              还没有生成经历卡。生成后会得到一个公开链接，复试老师打开就能看到条目和确认人，不含你的手机号和邮箱。
            </p>
          )}
        </div>
      ) : null}

      {/* 任务抽屉 */}
      {active ? (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(20,24,22,0.28)",
            zIndex: 50,
            display: "flex",
            justifyContent: "flex-end",
          }}
          onClick={() => setActive(null)}
        >
          <div
            className="card"
            style={{ width: 420, maxWidth: "92vw", height: "100%", borderRadius: 0, overflowY: "auto", padding: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row between">
              <span className="eyebrow">任务</span>
              <button className="btn btn-sm btn-ghost" onClick={() => setActive(null)}>
                关闭
              </button>
            </div>
            <h3 style={{ fontSize: 16, lineHeight: 1.5, marginTop: 8 }}>{active.title}</h3>
            <p className="muted" style={{ marginTop: 6 }}>
              {KIND_LABEL[active.kind]} · {STATUS_LABEL[active.status]}
              {active.daysLeft !== null ? ` · ${active.daysLeft} 天后截止` : ""}
            </p>
            {active.detail ? (
              <p style={{ fontSize: 12, lineHeight: 1.8, color: "var(--ink-2)", marginTop: 8 }}>
                {active.detail}
              </p>
            ) : null}

            <div className="row" style={{ marginTop: 12, gap: 6 }}>
              {active.status !== "DOING" ? (
                <button className="btn btn-sm" onClick={() => void patchTask(active.id, "DOING")}>
                  开始做
                </button>
              ) : null}
              {active.status !== "DONE" ? (
                <button className="btn btn-sm" onClick={() => void patchTask(active.id, "DONE")}>
                  标记完成
                </button>
              ) : null}
              {active.status !== "SKIPPED" ? (
                <button className="btn btn-sm" onClick={() => void patchTask(active.id, "SKIPPED")}>
                  跳过
                </button>
              ) : null}
            </div>

            <hr className="divider" style={{ margin: "16px 0" }} />

            <h4 className="section-title">记一条进度</h4>
            <textarea
              className="textarea"
              placeholder="今天做到哪了？比如：做完 2015—2019 真题，错在级数"
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
              style={{ marginTop: 8 }}
            />
            <div className="row" style={{ marginTop: 8 }}>
              <input
                className="input"
                style={{ width: 110 }}
                placeholder="分钟（选填）"
                value={logMin}
                onChange={(e) => setLogMin(e.target.value.replace(/\D/g, ""))}
              />
              <button className="btn btn-sm btn-primary" disabled={busy || !logNote.trim()} onClick={() => void addLog()}>
                提交
              </button>
            </div>

            {logs.length ? (
              <div style={{ marginTop: 12 }}>
                <p className="muted" style={{ fontSize: 12 }}>
                  已记 {logs.length} 条
                  {logs.some((l) => l.minutes) ? `，累计 ${logs.reduce((s, l) => s + (l.minutes ?? 0), 0)} 分钟` : ""}
                </p>
                <div style={{ marginTop: 6 }}>
                  {logs.map((l) => (
                    <div key={l.id} className="list-item" style={{ alignItems: "flex-start" }}>
                      <div>
                        <p style={{ fontSize: 13, lineHeight: 1.7 }}>{l.note}</p>
                        <p className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                          {new Date(l.loggedAt).toLocaleDateString("zh-CN")}
                          {l.minutes ? ` · ${l.minutes} 分钟` : ""}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <hr className="divider" style={{ margin: "16px 0" }} />

            <h4 className="section-title">交一份成果</h4>
            <p className="muted" style={{ marginTop: 4 }}>
              pdf / jpg / png / zip，20MB 以内。交完才能进经历卡。
            </p>
            <input
              className="input"
              style={{ marginTop: 8 }}
              placeholder="成果名称，如：数模校赛论文"
              value={fileTitle}
              onChange={(e) => setFileTitle(e.target.value)}
            />
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.zip"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              style={{ marginTop: 8, fontSize: 12 }}
            />
            <button
              className="btn btn-sm btn-primary"
              style={{ marginTop: 8 }}
              disabled={busy || !file || !fileTitle.trim()}
              onClick={() => void upload()}
            >
              上传成果
            </button>

            {activeDeliverables.length > 0 ? (
              <>
                <hr className="divider" style={{ margin: "16px 0" }} />
                <h4 className="section-title">已交的成果</h4>
                {activeDeliverables.map((d) => (
                  <div key={d.id} style={{ marginTop: 10, borderTop: "1px solid var(--line)", paddingTop: 10 }}>
                    <div style={{ fontSize: 13 }}>{d.title}</div>
                    {d.evidences.length > 0 ? (
                      <p className="muted" style={{ marginTop: 4 }}>
                        已确认：{d.evidences[0].confirmerName}（{ROLE_LABEL[d.evidences[0].confirmerRole]}）
                      </p>
                    ) : (
                      <div style={{ marginTop: 6 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <input
                            className="input"
                            placeholder="确认人姓名"
                            value={confirmer}
                            onChange={(e) => setConfirmer(e.target.value)}
                          />
                          <select
                            className="input"
                            style={{ width: 120 }}
                            value={role}
                            onChange={(e) => setRole(e.target.value)}
                          >
                            {Object.entries(ROLE_LABEL).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                        </div>
                        <input
                          className="input"
                          style={{ marginTop: 6 }}
                          placeholder="联系方式（选填，用于事后核验）"
                          value={contact}
                          onChange={(e) => setContact(e.target.value)}
                        />
                        <button
                          className="btn btn-sm btn-primary"
                          style={{ marginTop: 6 }}
                          disabled={busy || !confirmer.trim()}
                          onClick={() => void confirm(d.id)}
                        >
                          记录确认
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </>
            ) : null}

            <p className="muted" style={{ marginTop: 18, lineHeight: 1.7 }}>
              小提示：确认人不能是本人；同一份成果同一个人只能确认一次。确认时间由服务端写。
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
