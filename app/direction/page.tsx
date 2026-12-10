"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";

type Msg = { id: string; role: string; content: string; trace?: string[] };

type Slots = {
  grade?: number;
  gradeLevel?: number;
  majorName?: string;
  regions?: string[];
  gpa?: number;
  estScore?: number;
  estScoreEstimated?: boolean;
  assumed?: string[];
};

async function readSse(
  res: Response,
  onDelta: (t: string) => void,
): Promise<{ planReady: boolean; quickReplies: string[]; degraded: boolean; trace: string[] }> {
  const reader = res.body?.getReader();
  if (!reader) return { planReady: false, quickReplies: [], degraded: true, trace: [] };
  const decoder = new TextDecoder();
  let buf = "";
  let planReady = false;
  let quickReplies: string[] = [];
  let degraded = true;
  let trace: string[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx = buf.indexOf("\n\n");
    while (idx >= 0) {
      const raw = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const event = raw
        .split("\n")
        .find((l) => l.startsWith("event:"))
        ?.slice(6)
        .trim();
      const dataRaw = raw
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("");
      if (event === "token" && dataRaw) {
        try {
          onDelta(JSON.parse(dataRaw).delta ?? "");
        } catch {
          /* 忽略半截 JSON */
        }
      } else if (event === "done" && dataRaw) {
        try {
          const d = JSON.parse(dataRaw);
          planReady = Boolean(d.planReady);
          quickReplies = d.quickReplies ?? [];
          degraded = Boolean(d.degraded);
          trace = Array.isArray(d.trace) ? (d.trace as string[]) : [];
        } catch {
          /* 忽略 */
        }
      }
      idx = buf.indexOf("\n\n");
    }
  }
  return { planReady, quickReplies, degraded, trace };
}

export default function DirectionPage() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [slots, setSlots] = useState<Slots>({});
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [planReady, setPlanReady] = useState(false);
  const [ruleMode, setRuleMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function start() {
    setError(null);
    setMessages([]);
    setPlanReady(false);
    try {
      const res = await fetch("/api/agent/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: "ORIENTATION" }),
      });
      if (!res.ok) throw new Error("会话创建失败，先确认数据库已启动");
      const json = await res.json();
      setSessionId(json.data.id);
      setMessages([
        { id: json.data.openingMessage.id, role: "assistant", content: json.data.openingMessage.content },
      ]);
      setSlots(json.data.slots ?? {});
      setQuickReplies(json.data.quickReplies ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function send(textRaw?: string) {
    const text = (textRaw ?? input).trim();
    if (!text || !sessionId || busy) return;
    setInput("");
    setQuickReplies([]);
    setBusy(true);
    setPlanReady(false);

    const userMsg: Msg = { id: `u-${Date.now()}`, role: "user", content: text };
    const aiId = `a-${Date.now()}`;
    setMessages((m) => [...m, userMsg, { id: aiId, role: "assistant", content: "" }]);

    try {
      const res = await fetch(`/api/agent/sessions/${sessionId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        throw new Error(j?.error?.message ?? "发送失败，稍后再试");
      }
      const result = await readSse(res, (delta) => {
        setMessages((m) =>
          m.map((x) => (x.id === aiId ? { ...x, content: x.content + delta } : x)),
        );
      });
      setQuickReplies(result.quickReplies);
      setPlanReady(result.planReady);
      setRuleMode(result.degraded);
      setMessages((m) =>
        m.map((x) => (x.id === aiId ? { ...x, trace: result.trace } : x)),
      );

      const sres = await fetch(`/api/agent/sessions/${sessionId}`);
      if (sres.ok) {
        const sj = await sres.json();
        setSlots(sj.data.slots ?? {});
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setMessages((m) => m.filter((x) => x.id !== aiId));
    } finally {
      setBusy(false);
    }
  }

  const slotLines = [
    {
      k: "年级",
      v: slots.gradeLevel ? `大${["一", "二", "三", "四", "五"][slots.gradeLevel - 1]}` : slots.grade ? `${slots.grade} 级` : null,
    },
    { k: "专业", v: slots.majorName ?? null },
    { k: "地区", v: slots.regions?.join("、") ?? null },
    {
      k: "分数",
      v:
        slots.estScore !== undefined
          ? `估分 ${slots.estScore}${slots.estScoreEstimated ? "（估）" : ""}`
          : slots.gpa !== undefined
            ? `绩点 ${slots.gpa}`
            : null,
    },
  ];

  return (
    <main className="page">
      <section className="hero" style={{ paddingBottom: 16 }}>
        <div className="row between">
          <div>
            <span className="eyebrow">定方向</span>
            <h1 style={{ marginTop: 8 }}>先聊四句，再看该冲哪儿。</h1>
            <p>
              不用填表。一句话给我年级、专业、地区、分数，我就出表；也可以直接问「南邮和南航哪个好考」「某校要考多少分」，我先去查公示数据再答。
            </p>
          </div>
        </div>
      </section>

      <div className="direction-grid">
        <div className="card chat-box">
          <div className="chat-scroll" ref={scrollRef}>
            {error ? (
              <div className="notice notice-danger">
                {error}
                <div style={{ marginTop: 8 }}>
                  <button className="btn btn-sm" onClick={() => void start()}>
                    重试
                  </button>
                </div>
              </div>
            ) : null}

            {messages.map((m) => (
              <Fragment key={m.id}>
                <div className={`bubble ${m.role === "user" ? "bubble-user" : "bubble-ai"}`}>
                  {m.content || (busy ? "…" : "")}
                </div>
                {m.role !== "user" && m.trace && m.trace.length > 0 ? (
                  <div className="chat-trace">它做了：{m.trace.join(" → ")}</div>
                ) : null}
              </Fragment>
            ))}

            {ruleMode ? (
              <div className="chat-mode">
                规则模式：这次没走模型，回答由院校库 + 规则层合成。数字仍来自 2026 年公示数据，判断只到「门槛 + 代价」这一层。
              </div>
            ) : null}

            {planReady ? (
              <div className="notice" style={{ alignSelf: "stretch" }}>
                梯度表已经排好，存在你的计划里。
                <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                  <Link className="btn btn-primary btn-sm" href="/">
                    去看冲稳保 →
                  </Link>
                  <button className="btn btn-sm" onClick={() => void start()}>
                    换个方向重排
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {quickReplies.length > 0 && !busy ? (
            <div className="quick-row">
              {quickReplies.map((q) => (
                <button key={q} className="btn btn-sm" onClick={() => void send(q)}>
                  {q}
                </button>
              ))}
            </div>
          ) : null}

          <div className="chat-input">
            <textarea
              className="textarea"
              style={{ minHeight: 40, height: 40, padding: "9px 12px" }}
              placeholder="说情况，或直接问哪所好考"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <button className="btn btn-primary" disabled={busy || !input.trim()} onClick={() => void send()}>
              {busy ? "在想" : "发送"}
            </button>
          </div>
        </div>

        <aside style={{ display: "grid", gap: 12 }}>
          <div className="card card-pad">
            <h2 className="section-title">已经知道的</h2>
            <div style={{ marginTop: 10 }}>
              {slotLines.map((s) => (
                <div key={s.k} className="row between" style={{ padding: "6px 0" }}>
                  <span className="muted">{s.k}</span>
                  <span style={{ fontSize: 13 }}>{s.v ?? "—"}</span>
                </div>
              ))}
            </div>
            {slots.assumed?.length ? (
              <p className="muted" style={{ marginTop: 8, lineHeight: 1.7 }}>
                系统补的：{slots.assumed.join("；")}
              </p>
            ) : null}
          </div>

          <div className="card card-pad">
            <h2 className="section-title">可以这样问</h2>
            <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
              {[
                "南邮和南航哪个好考？",
                "南京理工大学要考多少分",
                "我数学不好，先复习什么",
                "帮我排一版冲稳保",
              ].map((t) => (
                <button key={t} className="btn btn-sm" style={{ justifyContent: "flex-start" }} onClick={() => void send(t)}>
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="card card-pad">
            <h2 className="section-title">这一步背后的规则</h2>
            <ul style={{ marginTop: 8, paddingLeft: 16, fontSize: 12, lineHeight: 2, color: "var(--ink-2)" }}>
              <li>它会自己决定查什么：院校库、两校对比、单校要求、梯度表、资料库；</li>
              <li>分档与目标分一律由规则层算，模型只负责挑和讲；</li>
              <li>回答里出现的分数要能在查询结果里找到，找不到会被标「这是推的」；</li>
              <li>查不到就说查不到，不编分数线、不拿别的学校凑数。</li>
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
