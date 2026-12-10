"use client";

import { useState } from "react";

type Role = "STUDENT" | "COMPANY";

export type ProfileValues = {
  nickname: string;
  school: string;
  majorName: string;
  majorCode: string;
  gradeLabel: string;
  targetMajor: string;
  region: string;
  phone: string;
  contactName: string;
  companyName: string;
  companyTitle: string;
  companyEmail: string;
  licenseNo: string;
  proofName: string;
};

const GRADES = ["大一", "大二", "大三", "大四", "已毕业", "往届"];

type FieldSpec = {
  key: keyof ProfileValues;
  label: string;
  placeholder?: string;
  required?: boolean;
  hint?: string;
  wide?: boolean;
};

const COMPANY_FORM: FieldSpec[] = [
  { key: "companyName", label: "公司名称", placeholder: "如 某某科技有限公司", required: true },
  { key: "contactName", label: "联系人", placeholder: "如 王经理" },
  { key: "companyTitle", label: "职务", placeholder: "如 HR / 招聘经理" },
  { key: "companyEmail", label: "企业邮箱", placeholder: "如 hr@example.com" },
  { key: "licenseNo", label: "统一社会信用代码", placeholder: "测试版不校验" },
  { key: "region", label: "所在城市", placeholder: "如 南京" },
  {
    key: "proofName",
    label: "资质证明（文件名）",
    placeholder: "如 营业执照-青柠科技.pdf",
    hint: "测试版只记录文件名，正式版接对象存储与工商核验",
    wide: true,
  },
];

const STUDENT_FORM: FieldSpec[] = [
  { key: "nickname", label: "姓名", placeholder: "如 林晓", required: true },
  { key: "school", label: "学校", placeholder: "如 南京工程学院" },
  { key: "majorName", label: "本科专业", placeholder: "如 计算机科学与技术" },
  { key: "majorCode", label: "专业代码", placeholder: "4 位，如 0812", hint: "0812 学硕 / 0854 专硕 / 0802 机械" },
  { key: "targetMajor", label: "想考的专业方向", placeholder: "如 计算机技术" },
  { key: "region", label: "常驻 / 目标地区", placeholder: "如 南京" },
  { key: "phone", label: "手机号", placeholder: "测试版不发送验证码" },
];

/** 学生 / 公司两套字段：一套表单，按身份渲染，保存时只发改动的字段 */
export function ProfileForm({ role, initial }: { role: Role; initial: ProfileValues }) {
  const [values, setValues] = useState<ProfileValues>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const fields = role === "COMPANY" ? COMPANY_FORM : STUDENT_FORM;

  const set = (k: keyof ProfileValues, v: string) =>
    setValues((prev) => ({ ...prev, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);

    const payload: Record<string, string | null> =
      role === "COMPANY"
        ? {
            companyName: values.companyName.trim(),
            contactName: values.contactName.trim() || null,
            companyTitle: values.companyTitle.trim() || null,
            companyEmail: values.companyEmail.trim() || null,
            licenseNo: values.licenseNo.trim() || null,
            proofName: values.proofName.trim() || null,
            region: values.region.trim() || null,
          }
        : {
            nickname: values.nickname.trim(),
            school: values.school.trim() || null,
            majorName: values.majorName.trim() || null,
            majorCode: values.majorCode.trim() || null,
            gradeLabel: values.gradeLabel || null,
            targetMajor: values.targetMajor.trim() || null,
            region: values.region.trim() || null,
            phone: values.phone.trim() || null,
            contactName: values.nickname.trim(),
          };

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error?.message ?? `保存失败（HTTP ${res.status}）`);
      setMsg({ ok: true, text: "已保存，导航与首页会同步显示新资料。" });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card card-pad" onSubmit={save} style={{ marginTop: 14 }}>
      <div className="row between">
        <h2 className="section-title">{role === "COMPANY" ? "公司资料" : "我的资料"}</h2>
        <span className="muted">测试版不校验真实性，随时可改</span>
      </div>

      <div className="login-grid-2" style={{ marginTop: 12 }}>
        {fields.map((f) => (
          <div key={f.key} style={f.wide ? { gridColumn: "1 / -1" } : undefined}>
            <label className="label" htmlFor={`pf-${f.key}`}>
              {f.label}
              {f.required ? <span className="req"> *</span> : null}
            </label>
            <input
              id={`pf-${f.key}`}
              className="input"
              value={values[f.key]}
              placeholder={f.placeholder}
              onChange={(e) => set(f.key, e.target.value)}
              autoComplete="off"
            />
            {f.hint ? <p className="muted" style={{ marginTop: 4 }}>{f.hint}</p> : null}
          </div>
        ))}

        {role === "STUDENT" ? (
          <div>
            <label className="label" htmlFor="pf-gradeLabel">
              年级
            </label>
            <select
              id="pf-gradeLabel"
              className="input"
              value={values.gradeLabel}
              onChange={(e) => set("gradeLabel", e.target.value)}
            >
              <option value="">未填</option>
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      <div className="row" style={{ gap: 10, marginTop: 16, alignItems: "center" }}>
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "保存中…" : "保存修改"}
        </button>
        {msg ? (
          <span style={{ fontSize: 12.5, color: msg.ok ? "var(--brand-deep)" : "var(--danger)" }}>
            {msg.ok ? "✓ " : "× "}
            {msg.text}
          </span>
        ) : null}
      </div>
    </form>
  );
}
