import Link from "next/link";
import { pageStudent } from "@/lib/auth";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "登录 · 学业规划助手",
};

export default async function LoginPage() {
  const student = await pageStudent();
  // 注意：这里不做 redirect("/")。若 cookie 里还留着旧身份但「已登录」标记丢了，
  // 重定向会与中间件形成死循环（/login → / → /login），改为给一个「继续进入」的入口。
  const resumable = Boolean(student?.profileDone);

  return (
    <main className="login-shell">
      <section className="login-intro">
        <div className="brand" style={{ fontSize: 16 }}>
          <span className="brand-mark">学</span>
          学业规划助手
        </div>
        <h1 className="login-title">
          把「考哪儿」变成
          <br />
          「这周做什么」。
        </h1>
        <p className="login-sub">
          学生先说清自己的情况，拿到一份冲稳保和考上的具体要求；
          再把它拆成每周能做完的事，做完记一句，成果有对方确认，最后出成一张可核验的经历卡。
        </p>
        <ul className="login-points">
          <li>
            <span className="login-dot" />
            分数、单科线、统考名额都来自各校 2026 年公示原件，每条能点开来源
          </li>
          <li>
            <span className="login-dot" />
            分档由规则算，模型只负责把判断讲成人话，关掉模型结论不变
          </li>
          <li>
            <span className="login-dot" />
            公司可发布赛事、课题组、实习信息，学生接了就能进自己的计划
          </li>
        </ul>
        <p className="muted login-foot">测试版 · 登录不做校验，数据仅用于区分身份</p>
      </section>

      <section className="login-panel">
        <div className="login-panel-head">
          <h2>选择身份进入</h2>
          <p className="muted">学生看规划，公司发布机会。两类身份的资料各自独立。</p>
        </div>

        {resumable ? (
          <div className="login-resume">
            <div style={{ fontSize: 13 }}>
              这台设备上还有一份资料：
              <strong>{student?.nickname}</strong>
              <span className="chip" style={{ marginLeft: 8 }}>
                {student?.accountType === "COMPANY" ? "公司" : "学生"}
              </span>
            </div>
            <div className="row" style={{ gap: 10, marginTop: 10, flexWrap: "wrap" }}>
              <a className="btn btn-primary btn-sm" href="/api/auth/resume">
                继续进入
              </a>
              <a className="btn btn-sm" href="/api/auth/logout">
                换个身份
              </a>
            </div>
          </div>
        ) : null}

        <LoginForm />
        <p className="muted" style={{ marginTop: 14, textAlign: "center" }}>
          想看分享出去的{" "}
          <Link href="/card/demo2026card" style={{ textDecoration: "underline" }}>
            经历卡
          </Link>
          ？那条链接不用登录。
        </p>
      </section>
    </main>
  );
}
