import Link from "next/link";
import { pageStudent } from "@/lib/auth";
import { PlazaPostForm } from "@/components/PlazaPostForm";

export const dynamic = "force-dynamic";

export default async function NewPlazaPostPage() {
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

  return (
    <main className="page page-narrow">
      <section className="hero" style={{ paddingBottom: 10 }}>
        <span className="eyebrow">信息广场 · 发布</span>
        <h1 style={{ fontSize: 24, marginTop: 8 }}>
          {isCompany ? "把招聘信息挂上来" : "找一个能一起做事的队友"}
        </h1>
        <p>
          {isCompany
            ? "发布后立即出现在信息广场，学生打开就能看到公司名称与投递方式。"
            : "发布后立即出现在信息广场，同专业的同学打开就能看到你的组队需求。"}
        </p>
      </section>

      <PlazaPostForm role={isCompany ? "COMPANY" : "STUDENT"} />

      <p className="muted" style={{ marginTop: 14, lineHeight: 1.8 }}>
        测试版：内容直接写入数据库，不做审核、不做举报与下架。正式版会加发布审核、有效期与投递记录。
      </p>
    </main>
  );
}
