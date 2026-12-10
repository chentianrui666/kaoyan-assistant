import Link from "next/link";
import { pageStudent } from "@/lib/auth";
import { ProfileForm, type ProfileValues } from "@/components/ProfileForm";
import { RecordBoard } from "@/components/RecordBoard";
import { listRecords } from "@/lib/records-db";

export const dynamic = "force-dynamic";

function joined(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default async function MePage() {
  const student = await pageStudent();
  if (!student) {
    return (
      <main className="page page-narrow">
        <h1 style={{ fontSize: 22, fontWeight: 600 }}>先选身份再进来</h1>
        <Link className="btn btn-primary" href="/login" style={{ marginTop: 14 }}>
          去登录 →
        </Link>
      </main>
    );
  }

  const isCompany = student.accountType === "COMPANY";

  const values: ProfileValues = {
    nickname: student.nickname ?? "",
    school: student.school ?? "",
    majorName: student.majorName ?? "",
    majorCode: student.majorCode ?? "",
    gradeLabel: student.gradeLabel ?? "",
    targetMajor: student.targetMajor ?? "",
    region: student.region ?? "",
    phone: student.phone ?? "",
    contactName: student.contactName ?? "",
    companyName: student.companyName ?? "",
    companyTitle: student.companyTitle ?? "",
    companyEmail: student.companyEmail ?? "",
    licenseNo: student.licenseNo ?? "",
    proofName: student.proofName ?? "",
  };

  const studentFilled = [values.nickname, values.school, values.gradeLabel, values.majorName, values.region].filter(
    Boolean,
  ).length;
  const companyFilled = [values.companyName, values.contactName, values.companyEmail, values.licenseNo, values.proofName].filter(
    Boolean,
  ).length;
  const filled = isCompany ? companyFilled : studentFilled;
  const total = 5;

  // 公司账号不填奖惩；学生进来才查，查不到表也只影响这一块
  const records = isCompany ? { items: [], ready: true } : await listRecords(student.id);
  const awardCount = records.items.filter((r) => r.kind === "AWARD").length;

  return (
    <main className="page page-narrow">
      <section className="hero" style={{ paddingBottom: 12 }}>
        <div className="row between" style={{ marginBottom: 10 }}>
          <span className="eyebrow">我的信息</span>
          <span className="chip chip-brand">{isCompany ? "公司账号" : "学生账号"}</span>
        </div>
        <h1 style={{ fontSize: 24 }}>{isCompany ? values.companyName || student.nickname : values.nickname}</h1>
        <p>
          {isCompany
            ? `${values.contactName || "联系人未填"}${values.companyTitle ? ` · ${values.companyTitle}` : ""} · 资料完整度 ${filled}/${total}`
            : [values.school, values.gradeLabel, values.majorName].filter(Boolean).join(" · ") ||
              "还没填学校和年级，填了之后资料库与定方向会更准"}
        </p>
        <div className="row" style={{ gap: 6, marginTop: 10, flexWrap: "wrap" }}>
          <span className="chip">加入于 {joined(student.createdAt)}</span>
          {isCompany ? (
            <span className={student.verifyStatus === "VERIFIED" ? "chip chip-ok" : "chip chip-warn"}>
              {student.verifyStatus === "VERIFIED" ? "已核验" : "待核验（测试版不校验）"}
            </span>
          ) : (
            <span className="chip">资料完整度 {filled}/{total}</span>
          )}
          {!isCompany ? (
            <span className="chip chip-brand">
              奖惩材料 {records.items.length} 条{awardCount ? `（奖 ${awardCount}）` : ""}
            </span>
          ) : null}
        </div>
      </section>

      <ProfileForm role={isCompany ? "COMPANY" : "STUDENT"} initial={values} />

      {isCompany ? null : <RecordBoard initial={records.items} ready={records.ready} />}

      <section className="card card-pad" style={{ marginTop: 14 }}>
        <h2 className="section-title">资料会被用在哪</h2>
        <div className="company-rows">
          {(isCompany
            ? [
                ["首页", "公司名称与认证状态显示在首页面板"],
                ["信息广场", "发布招聘信息时，公司名称与联系人随帖展示"],
                ["隐私", "企业邮箱与信用代码不对学生公开展示"],
              ]
            : [
                ["定方向", "年级、专业、目标地区决定入口问题与可选专业"],
                ["资料库", "专业代码决定默认筛选的科目与题目"],
                ["信息广场", "常驻地区决定优先推荐的赛事与实习"],
                ["经历卡", "奖惩记录随卡公开：只放名称、单位、日期与材料链接，标注「本人上传」"],
                ["隐私", "手机号只用于事后核验，不会出现在经历卡"],
              ]
          ).map(([k, v]) => (
            <div className="company-row" key={k}>
              <span className="muted">{k}</span>
              <span>{v}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
