"use client";

import { useState } from "react";

type Citation = { docId: string; chunkId: string; title: string; snippet: string };

const SUBJECTS = [
  { key: "", label: "全部" },
  { key: "MATH", label: "数学" },
  { key: "ENGLISH", label: "英语" },
  { key: "POLITICS", label: "政治" },
  { key: "DS", label: "数据结构" },
];

type QuizItem = { id: string; stem: string; options: string[] };
type QuizResult = {
  itemId: string;
  choice: string;
  correct: boolean;
  answer: string | null;
  explanation: string | null;
  stem: string;
};

const LETTERS = ["A", "B", "C", "D"];

export default function LibraryPage() {
  const [subject, setSubject] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [cites, setCites] = useState<Citation[]>([]);
  const [asking, setAsking] = useState(false);
  const [mode, setMode] = useState<string>("");
  const [degraded, setDegraded] = useState(false);

  const [quizSubject, setQuizSubject] = useState("MATH");
  const [quiz, setQuiz] = useState<QuizItem[]>([]);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [results, setResults] = useState<QuizResult[] | null>(null);
  const [quizBusy, setQuizBusy] = useState(false);

  async function ask() {
    if (!question.trim() || asking) return;
    setAsking(true);
    setAnswer("");
    setCites([]);
    setResults(null);
    try {
      const res = await fetch("/api/kb/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: question.trim(),
          subject: subject || undefined,
          topK: 5,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        throw new Error(j?.error?.message ?? "提问失败");
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error("浏览器不支持流式响应");
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx = buf.indexOf("\n\n");
        while (idx >= 0) {
          const raw = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const event = raw.split("\n").find((l) => l.startsWith("event:"))?.slice(6).trim();
          const dataRaw = raw
            .split("\n")
            .filter((l) => l.startsWith("data:"))
            .map((l) => l.slice(5).trim())
            .join("");
          if (event === "token" && dataRaw) {
            try {
              const d = JSON.parse(dataRaw);
              setAnswer((a) => a + (d.delta ?? ""));
            } catch {
              /* ignore */
            }
          } else if (event === "citation" && dataRaw) {
            try {
              setCites((c) => [...c, JSON.parse(dataRaw)]);
            } catch {
              /* ignore */
            }
          } else if (event === "done" && dataRaw) {
            try {
              const d = JSON.parse(dataRaw);
              setDegraded(Boolean(d.degraded));
              setMode(d.mode ?? "");
            } catch {
              /* ignore */
            }
          }
          idx = buf.indexOf("\n\n");
        }
      }
    } catch (e) {
      setAnswer(e instanceof Error ? e.message : String(e));
    } finally {
      setAsking(false);
    }
  }

  async function startQuiz() {
    setQuizBusy(true);
    setResults(null);
    setPicked({});
    try {
      const res = await fetch(`/api/quiz?subject=${quizSubject}&limit=10`);
      const j = await res.json();
      setQuiz(j.data.items ?? []);
    } finally {
      setQuizBusy(false);
    }
  }

  async function submitQuiz() {
    const answers = quiz
      .filter((q) => picked[q.id])
      .map((q) => ({ itemId: q.id, choice: picked[q.id] }));
    if (answers.length !== quiz.length) {
      setResults([]);
      return;
    }
    setQuizBusy(true);
    try {
      const res = await fetch("/api/quiz/attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message ?? "提交失败");
      setResults(j.data.results);
    } finally {
      setQuizBusy(false);
    }
  }

  const score = results ? results.filter((r) => r.correct).length : 0;

  return (
    <main className="page">
      <section className="hero" style={{ paddingBottom: 12 }}>
        <span className="eyebrow">资料库</span>
        <h1 style={{ marginTop: 8 }}>公共课怎么复习，先问一句再翻书。</h1>
        <p>
          数学、英语、政治、数据结构四科，答案只从资料里来，右侧能对照原文。院校分数不在这里——去计划页的梯度表看。
        </p>
      </section>

      <div className="row" style={{ gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
        {SUBJECTS.map((s) => (
          <button
            key={s.key}
            className={`btn btn-sm ${subject === s.key ? "btn-primary" : ""}`}
            onClick={() => setSubject(s.key)}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="lib-grid">
        <section className="card card-pad">
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="input"
              placeholder="比如：政治什么时候开始？数学一和数学二差在哪？"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void ask();
              }}
            />
            <button className="btn btn-primary" disabled={asking || !question.trim()} onClick={() => void ask()}>
              {asking ? "查资料中" : "提问"}
            </button>
          </div>

          <div style={{ marginTop: 14, minHeight: 120 }}>
            {answer ? (
              <>
                <div className="row" style={{ gap: 6, marginBottom: 8 }}>
                  {degraded ? (
                    <span className="chip chip-warn">离线可用结果</span>
                  ) : (
                    <span className="chip chip-brand">带原文引用</span>
                  )}
                  {mode ? <span className="muted">检索方式：{mode === "vector" ? "向量" : "关键词"}</span> : null}
                </div>
                <div style={{ fontSize: 13, lineHeight: 1.9, whiteSpace: "pre-wrap" }}>{answer}</div>
              </>
            ) : (
              <p className="muted">
                还没有提问。资料库现在覆盖 12 篇：数学 4、英语 3、政治 3、数据结构 2。
              </p>
            )}
          </div>
        </section>

        <aside className="card card-pad">
          <h2 className="section-title">原文对照</h2>
          {cites.length === 0 ? (
            <p className="muted" style={{ marginTop: 8 }}>
              提问后这里会列出命中的原文片段，句句有出处。
            </p>
          ) : (
            <div style={{ marginTop: 10 }}>
              {cites.map((c, i) => (
                <div className="cite" key={c.chunkId}>
                  <div style={{ fontSize: 11, color: "var(--ink-3)", marginBottom: 2 }}>
                    [{i + 1}] {c.title}
                  </div>
                  {c.snippet}…
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      <section className="card card-pad" style={{ marginTop: 18 }}>
        <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <h2 className="section-title">模拟测验</h2>
            <p className="muted" style={{ marginTop: 4 }}>
              每次抽 10 题，答完立刻判分给解析。题目来自资料库对应科目。
            </p>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <select className="input" style={{ width: 130 }} value={quizSubject} onChange={(e) => setQuizSubject(e.target.value)}>
              {SUBJECTS.filter((s) => s.key).map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <button className="btn btn-primary" disabled={quizBusy} onClick={() => void startQuiz()}>
              {quiz.length ? "换一组" : "开始测验"}
            </button>
          </div>
        </div>

        {quiz.length > 0 ? (
          <div style={{ marginTop: 14 }}>
            {quiz.map((q, qi) => {
              const r = results?.find((x) => x.itemId === q.id);
              return (
                <div key={q.id} style={{ padding: "14px 0", borderTop: "1px solid var(--line)" }}>
                  <div style={{ fontSize: 13, lineHeight: 1.8, fontWeight: 500 }}>
                    {qi + 1}. {q.stem}
                  </div>
                  <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                    {q.options.map((opt, oi) => {
                      const letter = LETTERS[oi];
                      const chosen = picked[q.id] === letter;
                      const isCorrect = r?.answer === letter;
                      const isWrong = Boolean(r) && chosen && !r?.correct;
                      return (
                        <label
                          key={letter}
                          className="option"
                          data-selected={chosen && !r}
                          data-correct={isCorrect && Boolean(r)}
                          data-wrong={isWrong}
                        >
                          <input
                            type="radio"
                            name={q.id}
                            checked={chosen}
                            disabled={Boolean(results)}
                            onChange={() => setPicked((p) => ({ ...p, [q.id]: letter }))}
                            style={{ marginTop: 3 }}
                          />
                          <span>
                            {letter}. {opt}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {r ? (
                    <p className="muted" style={{ marginTop: 8, lineHeight: 1.8 }}>
                      {r.correct ? "对了。" : `正确答案 ${r.answer}。`}
                      {r.explanation}
                    </p>
                  ) : null}
                </div>
              );
            })}

            <div className="row between" style={{ marginTop: 14 }}>
              {results ? (
                <span style={{ fontSize: 14, fontWeight: 600 }}>
                  {score} / {quiz.length}
                  <span className="muted" style={{ fontWeight: 400, marginLeft: 8 }}>
                    {score === quiz.length ? "全对，可以加难度了" : "错题看解析，再过一遍对应章节"}
                  </span>
                </span>
              ) : (
                <span className="muted">
                  已答 {Object.keys(picked).length} / {quiz.length}
                </span>
              )}
              <button className="btn btn-primary" disabled={quizBusy || Boolean(results)} onClick={() => void submitQuiz()}>
                {results ? "已提交" : "提交答案"}
              </button>
            </div>
            {results && results.length === 0 ? (
              <p className="notice notice-warn" style={{ marginTop: 10 }}>
                还有题没答，全部选完再提交。
              </p>
            ) : null}
          </div>
        ) : null}
      </section>
    </main>
  );
}
