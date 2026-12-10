"use client";

import { useState } from "react";

/** 学生发组队请求，公司发招聘信息；类型由接口按身份判定，这里只负责文案 */
export function PlazaPostForm({ role }: { role: "STUDENT" | "COMPANY" }) {
  const isCompany = role === "COMPANY";
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [region, setRegion] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/plaza/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, region: region || null, contact: contact || null }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error?.message ?? `发布失败（HTTP ${res.status}）`);
      window.location.href = "/plaza";
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  }

  return (
    <form className="card card-pad" onSubmit={submit} style={{ marginTop: 14 }}>
      <h2 className="section-title">{isCompany ? "发布招聘信息" : "发布组队请求"}</h2>
      <p className="muted" style={{ marginTop: 6, lineHeight: 1.8 }}>
        {isCompany
          ? "写清楚岗位、面向年级、工作地点与投递方式。测试版直接发布，不做审核。"
          : "写清楚要做什么、缺几个人、希望什么专业与截止时间。测试版直接发布，不做审核。"}
      </p>

      <div style={{ marginTop: 14 }}>
        <label className="label" htmlFor="post-title">
          标题 <span className="req">*</span>
        </label>
        <input
          id="post-title"
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={isCompany ? "如 2027 届校园招聘 · 后端开发实习生" : "如 数模国赛组队，缺一名会写作的队友"}
          required
        />
      </div>

      <div style={{ marginTop: 12 }}>
        <label className="label" htmlFor="post-body">
          正文 <span className="req">*</span>
        </label>
        <textarea
          id="post-body"
          className="textarea"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={
            isCompany
              ? "岗位职责、任职要求、实习时间、薪资范围（可选）"
              : "项目/比赛名称、目前进度、需要什么能力、预计投入时间"
          }
          rows={5}
          required
        />
      </div>

      <div className="login-grid-2" style={{ marginTop: 12 }}>
        <div>
          <label className="label" htmlFor="post-region">
            地区
          </label>
          <input
            id="post-region"
            className="input"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            placeholder="如 南京 / 线上"
          />
        </div>
        <div>
          <label className="label" htmlFor="post-contact">
            {isCompany ? "投递 / 联系邮箱" : "联系方式（微信 / QQ）"}
          </label>
          <input
            id="post-contact"
            className="input"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder={isCompany ? "如 hr@example.com" : "如 wx: linxiao2026"}
          />
        </div>
      </div>

      {err ? (
        <p className="notice notice-danger" style={{ marginTop: 12 }}>
          {err}
        </p>
      ) : null}

      <div className="row" style={{ gap: 10, marginTop: 16 }}>
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "发布中…" : isCompany ? "发布招聘信息" : "发布组队请求"}
        </button>
        <a className="btn btn-ghost" href="/plaza">
          先不发
        </a>
      </div>
    </form>
  );
}
