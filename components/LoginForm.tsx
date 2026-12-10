"use client";

import { useState } from "react";

type Role = "STUDENT" | "COMPANY";

const GRADES = ["大一", "大二", "大三", "大四", "已毕业", "其他"];

const STUDENT_FIELDS = [
  { key: "name", label: "姓名", placeholder: "如 林晓", required: true },
  { key: "school", label: "学校", placeholder: "如 南京工程学院" },
  { key: "majorName", label: "本科专业", placeholder: "如 计算机科学与技术" },
  { key: "phone", label: "手机号", placeholder: "选填，测试版不发送验证码" },
] as const;

const COMPANY_FIELDS = [
  { key: "companyName", label: "公司名称", placeholder: "如 某某科技有限公司", required: true },
  { key: "contactName", label: "联系人", placeholder: "如 王经理" },
  { key: "companyTitle", label: "职务", placeholder: "如 HR / 招聘经理" },
  { key: "companyEmail", label: "企业邮箱", placeholder: "如 hr@example.com" },
  { key: "licenseNo", label: "统一社会信用代码", placeholder: "选填，测试版不校验" },
] as const;

type FormState = Record<string, string>;

export function LoginForm({ initialRole = "STUDENT" }: { initialRole?: Role }) {
  const [role, setRole] = useState<Role>(initialRole);
  const [form, setForm] = useState<FormState>({ gradeLabel: "大三" });
  const [proofName, setProofName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isCompany = role === "COMPANY";
  const set = (k: string, v: string) => setForm((s) => ({ ...s, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // 测试版只卡「认清是谁」这一个字段，其余留空也能进
    const required = isCompany ? form.companyName : form.name;
    if (!required?.trim()) {
      setError(isCompany ? "公司名称填一个就能进（测试版不校验真假）" : "姓名填一个就能进（测试版不校验真假）");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, proofName, role }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "登录失败，稍后再试");
        setLoading(false);
        return;
      }
      // 整页跳转（不用 router）：服务端组件要按新 cookie 重新取数，
      // 客户端路由可能复用缓存里的旧身份
      window.location.replace("/");
    } catch {
      setError("网络不通，检查一下服务是否在运行");
      setLoading(false);
    }
  }

  function switchRole(next: Role) {
    if (next === role) return;
    setRole(next);
    setError(null);
  }

  return (
    <div className="login-card">
      <div className="login-tabs" role="tablist" aria-label="选择身份">
        <button
          type="button"
          role="tab"
          aria-selected={!isCompany}
          className="login-tab"
          data-active={!isCompany}
          onClick={() => switchRole("STUDENT")}
        >
          我是学生
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isCompany}
          className="login-tab"
          data-active={isCompany}
          onClick={() => switchRole("COMPANY")}
        >
          我是公司
        </button>
      </div>

      <form onSubmit={submit} className="login-form">
        {isCompany ? (
          <>
            {COMPANY_FIELDS.map((f) => (
              <div key={f.key}>
                <label className="label" htmlFor={f.key}>
                  {f.label}
                  {"required" in f && f.required ? <span className="req"> *</span> : null}
                </label>
                <input
                  id={f.key}
                  className="input"
                  value={form[f.key] ?? ""}
                  placeholder={f.placeholder}
                  onChange={(e) => set(f.key, e.target.value)}
                  autoComplete="off"
                />
              </div>
            ))}
            <div>
              <label className="label" htmlFor="proof">
                资质证明（营业执照 / 招聘授权书）
              </label>
              <label className="login-file" htmlFor="proof">
                <span className="login-file-btn">选择文件</span>
                <span className={`login-file-name${proofName ? "" : " muted"}`}>
                  {proofName || "未选择文件"}
                </span>
                <input
                  id="proof"
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setProofName(e.target.files?.[0]?.name ?? "")}
                />
              </label>
              <p className="muted" style={{ marginTop: 6 }}>
                测试版只记录文件名，不真正上传，也不做工商核验。
              </p>
            </div>
          </>
        ) : (
          <>
            {STUDENT_FIELDS.slice(0, 1).map((f) => (
              <div key={f.key}>
                <label className="label" htmlFor={f.key}>
                  {f.label}
                  <span className="req"> *</span>
                </label>
                <input
                  id={f.key}
                  className="input"
                  value={form[f.key] ?? ""}
                  placeholder={f.placeholder}
                  onChange={(e) => set(f.key, e.target.value)}
                  autoComplete="off"
                />
              </div>
            ))}
            <div className="login-grid-2">
              <div>
                <label className="label" htmlFor="school">
                  学校
                </label>
                <input
                  id="school"
                  className="input"
                  value={form.school ?? ""}
                  placeholder="如 南京工程学院"
                  onChange={(e) => set("school", e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div>
                <label className="label" htmlFor="gradeLabel">
                  年级
                </label>
                <select
                  id="gradeLabel"
                  className="input"
                  value={form.gradeLabel ?? ""}
                  onChange={(e) => set("gradeLabel", e.target.value)}
                >
                  <option value="">不选</option>
                  {GRADES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="login-grid-2">
              <div>
                <label className="label" htmlFor="majorName">
                  本科专业
                </label>
                <input
                  id="majorName"
                  className="input"
                  value={form.majorName ?? ""}
                  placeholder="如 计算机科学与技术"
                  onChange={(e) => set("majorName", e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div>
                <label className="label" htmlFor="targetRegion">
                  想去的城市
                </label>
                <input
                  id="targetRegion"
                  className="input"
                  value={form.targetRegion ?? ""}
                  placeholder="如 南京"
                  onChange={(e) => set("targetRegion", e.target.value)}
                  autoComplete="off"
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="phone">
                手机号
              </label>
              <input
                id="phone"
                className="input"
                value={form.phone ?? ""}
                placeholder="选填，测试版不发送验证码"
                onChange={(e) => set("phone", e.target.value)}
                autoComplete="off"
              />
            </div>
          </>
        )}

        {error ? <p className="notice notice-warn">{error}</p> : null}

        <button type="submit" className="btn btn-primary login-submit" disabled={loading}>
          {loading ? "进入中…" : isCompany ? "以公司身份进入" : "以学生身份进入"}
        </button>

        <p className="muted" style={{ lineHeight: 1.8 }}>
          当前是测试版：不做密码、不做短信验证，信息仅用于区分身份，随便填即可进入。
          正式版会接学校统一身份认证与企业资质审核，并支持手机号找回。
        </p>
      </form>
    </div>
  );
}
