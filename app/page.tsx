import Link from "next/link";
import { prisma } from "@/lib/db";
import { pageStudent } from "@/lib/auth";
import { getHealth } from "@/lib/health";
import { completion, nextAction, type HomeSnapshot } from "@/lib/rules/state";
import { deadlineText, RESOURCE_KIND_LABEL } from "@/lib/rules/resource";

export const dynamic = "force-dynamic";

function daysToExam(examYear: number) {
  const date = new Date(examYear - 1, 11, 25);
  return Math.ceil((date.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

/** 公司首页：只展示「我是谁、认证到哪一步、还能做什么」，不做发布功能（正式版再做） */
function CompanyHome({
  student,
}: {
  student: {
    companyName: string | null;
    contactName: string | null;
    companyTitle: string | null;
    companyEmail: string | null;
    licenseNo: string | null;
    proofName: string | null;
    verifyStatus: string;
    nickname: string;
  };
}) {
  const rows: Array<[string, string]> = [
    ["公司名称", student.companyName ?? "未填"],
    ["联系人", [student.contactName, student.companyTitle].filter(Boolean).join(" · ") || "未填"],
    ["企业邮箱", student.companyEmail ?? "未填"],
    ["统一社会信用代码", student.licenseNo ?? "未填"],
    ["资质证明", student.proofName ?? "未上传"],
  ];

  return (
    <main className="page page-narrow">
      <section className="hero">
        <div className="row between" style={{ marginBottom: 10 }}>
          <span className="eyebrow">公司账号</span>
          <span className="chip chip-warn">
            {student.verifyStatus === "VERIFIED" ? "已核验" : "待核验（测试版不校验）"}
          </span>
        </div>
        <h1 style={{ fontSize: 26 }}>{student.companyName ?? student.nickname}</h1>
        <p>
          这份资料只用于区分身份。发布赛事 / 课题组 / 实习信息、查看投递与确认记录，正式版开放；
          现在可以先看信息广场和数据口径，判断要不要合作。
        </p>
      </section>

      <section className="card card-pad">
        <h2 className="section-title">账号资料</h2>
        <div className="company-rows">
          {rows.map(([k, v]) => (
            <div className="company-row" key={k}>
              <span className="muted">{k}</span>
              <span>{v}</span>
            </div>
          ))}
        </div>
        <p className="muted" style={{ marginTop: 12, lineHeight: 1.8 }}>
          测试版只记录证明文件名，没有真正上传与工商核验；正式版会接企业资质审核，
          核验通过后公司名会显示在发布的每一条信息上。
        </p>
      </section>

      <section className="stat-grid" style={{ marginTop: 14 }}>
        <div className="stat">
          <div className="stat-label">可发布类型</div>
          <div className="stat-value" style={{ fontSize: 18 }}>
            赛事 / 课题 / 实习
          </div>
          <div className="stat-hint">对应信息广场的三个标签</div>
        </div>
        <div className="stat">
          <div className="stat-label">学生侧数据口径</div>
          <div className="stat-value" style={{ fontSize: 18 }}>
            2026 公示
          </div>
          <div className="stat-hint">每条复试线可点开来源</div>
        </div>
        <div className="stat">
          <div className="stat-label">发布功能</div>
          <div className="stat-value" style={{ fontSize: 18 }}>
            未开放
          </div>
          <div className="stat-hint">当前为测试版，无写入入口</div>
        </div>
        <div className="stat">
          <div className="stat-label">资料库</div>
          <div className="stat-value" style={{ fontSize: 18 }}>
            <Link href="/library" style={{ textDecoration: "underline" }}>
              去查看
            </Link>
          </div>
          <div className="stat-hint">只读，不改动内容</div>
        </div>
      </section>

      <div className="row" style={{ gap: 10, marginTop: 16, flexWrap: "wrap" }}>
        <Link className="btn btn-primary" href="/plaza">
          看信息广场 →
        </Link>
        <Link className="btn" href="/library">
          看资料库
        </Link>
        <a className="btn btn-ghost" href="/api/auth/logout">
          退出登录
        </a>
      </div>
    </main>
  );
}

function DbDown() {
  return (
    <main className="page page-narrow">
      <h1 style={{ fontSize: 22, fontWeight: 600 }}>数据库还没准备好</h1>
      <p style={{ marginTop: 8, fontSize: 13, color: "var(--ink-2)", lineHeight: 1.8 }}>
        页面能打开，说明 Next.js 正常。这里读不到数据表，通常是两种情况：Postgres 容器没跑，
        或者容器跑起来了但还没建表。按下面三行依次执行（已经做过的会跳过），再刷新这一页。
      </p>
      <div className="card card-pad" style={{ marginTop: 16 }}>
        <pre style={{ margin: 0, fontSize: 12, lineHeight: 2, overflowX: "auto" }}>
{`docker compose up -d
npx prisma migrate dev
npm run db:seed`}
        </pre>
      </div>
      <p className="muted" style={{ marginTop: 12 }}>
        如果 Docker Desktop 没启动，先从开始菜单打开它，等托盘图标不再转圈。
      </p>
    </main>
  );
}

export default async function HomePage() {
  const student = await pageStudent();
  if (!student) return <DbDown />;

  // 公司账号走另一套首页：给学生看的是规划，给公司看的是「能发布什么、当前状态」
  if (student.accountType === "COMPANY") return <CompanyHome student={student} />;

  const [goal, tasks, card, resources, health] = await Promise.all([
    prisma.goal.findFirst({
      where: { studentId: student.id, status: { in: ["DRAFT", "CONFIRMED"] } },
      orderBy: { createdAt: "desc" },
      include: { planItems: true },
    }),
    prisma.task.findMany({
      where: { studentId: student.id },
      include: { deliverables: { include: { evidences: true } } },
      orderBy: [{ dueDate: "asc" }],
    }),
    prisma.experienceCard.findFirst({
      where: { studentId: student.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.resource.findMany({
      where: { deadline: { gte: new Date() } },
      orderBy: { deadline: "asc" },
      take: 3,
    }),
    getHealth(),
  ]);

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const loggedToday = await prisma.taskLog
    .count({
      where: { task: { studentId: student.id }, loggedAt: { gte: todayStart } },
    })
    .then((n) => n > 0)
    .catch(() => false);

  const pendingEvidence = tasks.reduce(
    (n, t) => n + t.deliverables.filter((d) => d.evidences.length === 0).length,
    0,
  );
  const evidenceCount = tasks.reduce(
    (n, t) => n + t.deliverables.filter((d) => d.evidences.length > 0).length,
    0,
  );
  const nearest = tasks
    .filter((t) => t.status !== "DONE" && t.status !== "SKIPPED" && t.dueDate)
    .sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime())[0];

  const snapshot: HomeSnapshot = {
    hasGoal: Boolean(goal),
    planCount: goal?.planItems.length ?? 0,
    taskTotal: tasks.length,
    todoCount: tasks.filter((t) => t.status === "TODO").length,
    doingCount: tasks.filter((t) => t.status === "DOING").length,
    loggedToday,
    deliverables: tasks.reduce((n, t) => n + t.deliverables.length, 0),
    pendingEvidence,
    evidenceCount,
    cardCount: card ? 1 : 0,
    nearest: nearest
      ? {
          id: nearest.id,
          title: nearest.title,
          daysLeft: Math.ceil((nearest.dueDate!.getTime() - Date.now()) / 86400000),
        }
      : null,
  };

  const action = nextAction(snapshot);
  const pct = completion(snapshot);
  const examDays = goal ? daysToExam(goal.examYear) : null;
  const hour = new Date().getHours();
  const greet = hour < 6 ? "还没睡" : hour < 12 ? "早上好" : hour < 18 ? "下午好" : "晚上好";

  return (
    <main className="page">
      <section className="hero">
        <div className="row between" style={{ marginBottom: 10 }}>
          <span className="eyebrow">
            {greet}，{student.nickname}
          </span>
          {goal ? (
            <span className="chip chip-brand">
              {goal.majorName} · {goal.regions.join(" / ")} · 估分 {goal.estScore ?? "—"}
            </span>
          ) : (
            <span className="chip">还没定目标</span>
          )}
        </div>
        <h1>
          {goal
            ? `距离 ${goal.examYear - 1} 年 12 月初试还有 ${examDays} 天。`
            : "先花三分钟，把方向定下来。"}
        </h1>
        <p>
          {goal
            ? "不用一次想清楚四年。今天只做一件事，做完记一句，这条记录链就往前走一格。"
            : "不用填表、不用先想好考哪。告诉我年级、专业、想去的城市，我给你一份冲稳保，再把它拆成这周能动的事。"}
        </p>
      </section>

      <section className="action-card">
        <div className="eyebrow">{action.label}</div>
        <h2>{action.title}</h2>
        <p>{action.desc}</p>
        <Link className="btn btn-primary" href={action.href}>
          {action.cta} →
        </Link>
      </section>

      <section className="stat-grid" style={{ marginTop: 14 }}>
        <div className="stat">
          <div className="stat-label">待办 / 进行中</div>
          <div className="stat-value">
            {snapshot.todoCount}
            <span style={{ fontSize: 13, color: "var(--ink-3)", fontWeight: 400 }}>
              {" "}/ {snapshot.doingCount}
            </span>
          </div>
          <div className="stat-hint">今天记进度了吗：{loggedToday ? "记了" : "还没"}</div>
        </div>
        <div className="stat">
          <div className="stat-label">已完成</div>
          <div className="stat-value">
            {tasks.filter((t) => t.status === "DONE").length}
          </div>
          <div className="stat-hint">
            含跳过 {tasks.filter((t) => t.status === "SKIPPED").length} 条
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">已确认成果</div>
          <div className="stat-value">{evidenceCount}</div>
          <div className="stat-hint">
            {pendingEvidence > 0 ? `${pendingEvidence} 份待确认` : "没有待确认的"}
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">记录链完成度</div>
          <div className="stat-value">{pct}%</div>
          <div className="stat-hint">目标 → 梯度 → 任务 → 成果 → 确认 → 卡片</div>
        </div>
      </section>

      <div className="home-split">
        <section className="card card-pad">
          <div className="row between">
            <h2 className="section-title">最近的几件事</h2>
            <Link href="/plan" className="btn btn-ghost btn-sm">
              全部任务 →
            </Link>
          </div>
          {tasks.filter((t) => t.status !== "DONE" && t.status !== "SKIPPED").length === 0 ? (
            <p className="muted" style={{ marginTop: 12 }}>
              还没有进行中的任务。{goal ? "去计划页把梯度表拆成任务。" : "先去定方向。"}
            </p>
          ) : (
            <div style={{ marginTop: 8 }}>
              {tasks
                .filter((t) => t.status !== "DONE" && t.status !== "SKIPPED")
                .slice(0, 4)
                .map((t) => {
                  const left = t.dueDate
                    ? Math.ceil((t.dueDate.getTime() - Date.now()) / 86400000)
                    : null;
                  return (
                    <div className="task-row" key={t.id}>
                      <span className={`dot ${left !== null && left <= 3 ? "dot-warn" : ""}`} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, lineHeight: 1.6 }}>{t.title}</div>
                        <div className="muted" style={{ marginTop: 2 }}>
                          {t.status === "DOING" ? "进行中" : "待办"}
                          {left !== null ? ` · ${left < 0 ? "已超期" : `${left} 天后截止`}` : ""}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </section>

        <section className="card card-pad">
          <div className="row between">
            <h2 className="section-title">信息广场 · 快截止</h2>
            <Link href="/plaza" className="btn btn-ghost btn-sm">
              全部 →
            </Link>
          </div>
          {resources.length === 0 ? (
            <p className="muted" style={{ marginTop: 12 }}>
              库里还没有信息。跑一次 <code>npm run db:seed</code>。
            </p>
          ) : (
            <div style={{ marginTop: 8 }}>
              {resources.map((r) => (
                <div className="task-row" key={r.id}>
                  <span
                    className={`kind-tag kind-${r.kind}`}
                    style={{ width: 32, height: 32, fontSize: 10 }}
                  >
                    {RESOURCE_KIND_LABEL[r.kind].slice(0, 1)}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, lineHeight: 1.5 }}>{r.title}</div>
                    <div className="muted" style={{ marginTop: 2 }}>
                      {r.organizer} · {deadlineText(r.deadline)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card card-pad" style={{ marginTop: 14 }}>
        <div className="row between">
          <h2 className="section-title">环境自检</h2>
          <span className="muted">
            Postgres {health.db.ok ? "已连接" : "断开"} · 表 {health.db.tables.length}/17 ·
            向量 {health.db.extensions.includes("vector") ? "已装" : "缺失"} · Redis{" "}
            {!health.redis.configured ? "未启用" : health.redis.ok ? "PONG" : "无响应"}
          </span>
        </div>
        {!health.db.ok ? (
          <p className="notice notice-danger" style={{ marginTop: 10 }}>
            数据库连不上：{health.db.error?.slice(0, 120)}。先{" "}
            <code>docker compose up -d</code>，再 <code>npx prisma migrate dev</code>。
          </p>
        ) : (
          <p className="muted" style={{ marginTop: 8 }}>
            四项全绿说明前后端与数据层都通了。检查详情见 <code>/api/health</code>。
          </p>
        )}
      </section>
    </main>
  );
}
