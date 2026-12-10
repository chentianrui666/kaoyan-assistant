"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  MAX_FILES,
  MAX_FILE_BYTES,
  RECORD_LEVELS,
  formatDay,
  formatSize,
  type RecordView,
} from "@/lib/records";

type Msg = { ok: boolean; text: string };

const EMPTY = {
  kind: "AWARD",
  title: "",
  issuer: "",
  level: "校级",
  occurredOn: "",
  certNo: "",
  summary: "",
};

/**
 * 我的信息 → 奖惩记录。
 * 设计取舍：材料必须自己上传，没有材料的奖惩不进卡片 ——
 * 一张只写「省级二等奖」的空口无凭，比不写更掉分。
 */
export function RecordBoard({
  initial,
  ready,
}: {
  initial: RecordView[];
  ready: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState<RecordView[]>(initial);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ ...EMPTY });
  const [files, setFiles] = useState<File[]>([]);
  const [fileKey, setFileKey] = useState(0); // 换 key 才能清空 file input
  const [armed, setArmed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);

  const set = (k: keyof typeof EMPTY, v: string) => setForm((p) => ({ ...p, [k]: v }));

  async function reload() {
    const res = await fetch("/api/records");
    const json = await res.json().catch(() => null);
    if (res.ok) setItems(json?.data?.items ?? []);
    router.refresh();
  }

  function pick(list: FileList | null) {
    const picked = Array.from(list ?? []);
    const tooBig = picked.find((f) => f.size > MAX_FILE_BYTES);
    if (tooBig) {
      setMsg({ ok: false, text: `${tooBig.name} 超过 3MB，扫描件压缩后再传` });
      return;
    }
    const bad = picked.find((f) => !["application/pdf", "image/jpeg", "image/png"].includes(f.type));
    if (bad) {
      setMsg({ ok: false, text: `${bad.name} 不是 PDF / JPG / PNG` });
      return;
    }
    setMsg(null);
    setFiles(picked.slice(0, MAX_FILES));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) {
      setMsg({ ok: false, text: "写清楚得的是什么奖 / 什么处分" });
      return;
    }
    if (files.length === 0) {
      setMsg({ ok: false, text: "请上传证书扫描件或公示截图，材料是这张卡能被查验的依据" });
      return;
    }

    setBusy(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("kind", form.kind);
      fd.append("title", form.title.trim());
      fd.append("issuer", form.issuer.trim());
      fd.append("level", form.level);
      fd.append("occurredOn", form.occurredOn);
      fd.append("certNo", form.certNo.trim());
      fd.append("summary", form.summary.trim());
      files.forEach((f) => fd.append("files", f));

      const res = await fetch("/api/records", { method: "POST", body: fd });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error?.message ?? `保存失败（HTTP ${res.status}）`);

      setForm({ ...EMPTY });
      setFiles([]);
      setFileKey((k) => k + 1);
      setOpen(false);
      setMsg({ ok: true, text: "已保存。经历卡里马上能看到这条，标注「本人上传 · 待回访核验」。" });
      await reload();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  /**
   * 一键导出：新标签页打开 A4 打印版并直接弹打印框，浏览器「另存为 PDF」即可交付。
   * 不做前端拼字符串 —— 排版在服务端生成，样式与数据同一份，导出的和页面看到的一致。
   */
  function exportAll() {
    if (!items.length) return;
    window.open("/api/records/export?format=html&print=1", "_blank", "noopener,noreferrer");
  }

  async function remove(id: string) {
    if (armed !== id) {
      setArmed(id);
      return;
    }
    setBusy(true);
    setArmed(null);
    try {
      const res = await fetch(`/api/records/${id}`, { method: "DELETE" });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error?.message ?? "删除失败");
      setItems((list) => list.filter((r) => r.id !== id));
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  const awards = items.filter((r) => r.kind === "AWARD").length;
  const penalties = items.length - awards;

  return (
    <section className="card card-pad" style={{ marginTop: 14 }} id="records">
      <div className="row between" style={{ alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h2 className="section-title">奖惩记录 · 可查验</h2>
          <p className="muted" style={{ marginTop: 4, lineHeight: 1.8 }}>
            获奖与处分都记在这里，每条必须自己上传证书或公示材料。经历卡里会原样列出，
            标注「本人上传 · 待回访核验」，不写成已核验。
          </p>
        </div>
        <div className="row" style={{ gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span className="chip chip-brand">奖 {awards}</span>
          <span className="chip chip-warn">惩 {penalties}</span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!ready || items.length === 0}
            title={
              items.length === 0
                ? "先添加一条奖惩，才有内容可导出"
                : "导出 A4 打印版：打开即弹打印，选「另存为 PDF」即可"
            }
            onClick={exportAll}
          >
            一键导出
          </button>
          <button
            type="button"
            className={`btn btn-sm ${open ? "" : "btn-primary"}`}
            onClick={() => {
              setOpen((v) => !v);
              setMsg(null);
            }}
          >
            {open ? "收起" : "+ 添加奖惩"}
          </button>
        </div>
      </div>

      {items.length > 0 ? (
        <p className="muted" style={{ marginTop: 6, lineHeight: 1.7 }}>
          一键导出为 A4 打印版（姓名 / 学校 / 概览 + 获奖、处分分区 + 材料链接），打开即弹打印，
          选「另存为 PDF」即可；文档里还能下载 Markdown 继续改。
        </p>
      ) : null}

      {!ready ? (
        <p className="notice notice-warn" style={{ marginTop: 12 }}>
          当前环境的奖惩表还没建好（缺少数据库迁移），暂时不能上传。
        </p>
      ) : null}

      {msg ? (
        <p
          className={msg.ok ? "notice" : "notice notice-warn"}
          style={{ marginTop: 12, marginBottom: 0 }}
        >
          {msg.ok ? "✓ " : "× "}
          {msg.text}
        </p>
      ) : null}

      {open && ready ? (
        <form onSubmit={submit} style={{ marginTop: 14, borderTop: "1px solid var(--line)", paddingTop: 14 }}>
          <div className="login-grid-2">
            <div>
              <label className="label" htmlFor="rc-kind">类型</label>
              <select
                id="rc-kind"
                className="input"
                value={form.kind}
                onChange={(e) => set("kind", e.target.value)}
              >
                <option value="AWARD">获奖 / 荣誉</option>
                <option value="PENALTY">处分 / 通报</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="rc-level">级别</label>
              <select
                id="rc-level"
                className="input"
                value={form.level}
                onChange={(e) => set("level", e.target.value)}
              >
                {RECORD_LEVELS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label className="label" htmlFor="rc-title">
                名称 <span className="req">*</span>
              </label>
              <input
                id="rc-title"
                className="input"
                value={form.title}
                placeholder="如 全国大学生数学建模竞赛 省级二等奖 / 2025 年 学业警告"
                onChange={(e) => set("title", e.target.value)}
                autoComplete="off"
              />
            </div>
            <div>
              <label className="label" htmlFor="rc-issuer">颁发 / 处理单位</label>
              <input
                id="rc-issuer"
                className="input"
                value={form.issuer}
                placeholder="如 中国工业与应用数学学会"
                onChange={(e) => set("issuer", e.target.value)}
                autoComplete="off"
              />
            </div>
            <div>
              <label className="label" htmlFor="rc-date">日期</label>
              <input
                id="rc-date"
                className="input"
                type="date"
                value={form.occurredOn}
                onChange={(e) => set("occurredOn", e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="rc-cert">证书编号 / 文件号</label>
              <input
                id="rc-cert"
                className="input"
                value={form.certNo}
                placeholder="选填，对方可按号查询"
                onChange={(e) => set("certNo", e.target.value)}
                autoComplete="off"
              />
            </div>
            <div>
              <label className="label" htmlFor="rc-summary">一句说明</label>
              <input
                id="rc-summary"
                className="input"
                value={form.summary}
                placeholder="选填，如 三人队，负责建模与论文"
                onChange={(e) => set("summary", e.target.value)}
                autoComplete="off"
              />
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label className="label" htmlFor="rc-files">
                材料 <span className="req">*</span>
                <span className="muted" style={{ marginLeft: 6, fontWeight: 400 }}>
                  最多 {MAX_FILES} 份，PDF / JPG / PNG，单份 ≤ 3MB
                </span>
              </label>
              <label className="login-file" htmlFor="rc-files">
                <span className="login-file-btn">选择文件</span>
                <span className={`login-file-name${files.length ? "" : " muted"}`}>
                  {files.length
                    ? files.map((f) => `${f.name}（${formatSize(f.size)}）`).join(" · ")
                    : "未选择文件"}
                </span>
                <input
                  key={fileKey}
                  id="rc-files"
                  type="file"
                  multiple
                  accept=".pdf,image/jpeg,image/png"
                  onChange={(e) => pick(e.target.files)}
                />
              </label>
              <p className="muted" style={{ marginTop: 5 }}>
                材料直接存进数据库，不经过第三方网盘；链接是随机串，只在你的经历卡里出现。
              </p>
            </div>
          </div>

          <div className="row" style={{ gap: 10, marginTop: 14 }}>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? "上传中…" : "保存并上传材料"}
            </button>
            <button className="btn" type="button" disabled={busy} onClick={() => setOpen(false)}>
              取消
            </button>
          </div>
        </form>
      ) : null}

      <div style={{ marginTop: 14 }}>
        {items.length === 0 && ready ? (
          <p className="muted" style={{ lineHeight: 1.8 }}>
            还没有奖惩记录。有证书就传一张：竞赛、奖学金、荣誉称号都可以；
            受过处分也建议如实记一条，卡片上主动写清楚，比被问出来好。
          </p>
        ) : null}

        {items.map((r) => (
          <div className="rec-item" key={r.id}>
            <div className="row between" style={{ alignItems: "flex-start", gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className={`rec-kind ${r.kind === "AWARD" ? "rec-award" : "rec-penalty"}`}>
                    {r.kind === "AWARD" ? "奖" : "惩"}
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 500 }}>{r.title}</span>
                </div>
                <div className="muted" style={{ marginTop: 4, lineHeight: 1.7 }}>
                  {[r.level, r.issuer, formatDay(r.occurredOn), r.certNo ? `编号 ${r.certNo}` : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                {r.summary ? (
                  <div className="muted" style={{ marginTop: 2 }}>{r.summary}</div>
                ) : null}
                <div className="row" style={{ gap: 10, marginTop: 6, flexWrap: "wrap" }}>
                  {r.files.map((f) => (
                    <a
                      key={f.id}
                      className="rec-file"
                      href={f.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      查看材料 · {f.fileName}（{formatSize(f.size)}）
                    </a>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${armed === r.id ? "btn-danger" : "btn-ghost"}`}
                disabled={busy}
                onClick={() => void remove(r.id)}
                onBlur={() => setArmed(null)}
              >
                {armed === r.id ? "确认删除？" : "删除"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
