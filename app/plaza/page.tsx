import Link from "next/link";
import { prisma } from "@/lib/db";
import { pageStudent } from "@/lib/auth";
import { deadlineText, daysLeft, matchReason, RESOURCE_KIND_LABEL } from "@/lib/rules/resource";
import { AddTaskButton } from "@/components/AddTaskButton";

export const dynamic = "force-dynamic";

const KINDS = [
  { key: "", label: "全部" },
  { key: "COMPETITION", label: "赛事" },
  { key: "RESEARCH", label: "科研" },
  { key: "INTERNSHIP", label: "实习" },
];

const REGIONS = ["", "南京", "上海", "杭州", "线上"];

function qs(base: Record<string, string | undefined>, patch: Record<string, string | undefined>) {
  const merged = { ...base, ...patch };
  const p = new URLSearchParams();
  Object.entries(merged).forEach(([k, v]) => {
    if (v) p.set(k, v);
  });
  const s = p.toString();
  return s ? `/plaza?${s}` : "/plaza";
}

export default async function PlazaPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; region?: string; major?: string }>;
}) {
  const sp = await searchParams;
  const student = await pageStudent();
  const major = sp.major ?? student?.majorCode ?? undefined;
  const kind = sp.kind && sp.kind in RESOURCE_KIND_LABEL ? sp.kind : undefined;
  const region = sp.region;

  const isCompany = student?.accountType === "COMPANY";

  const [rows, posts] = await Promise.all([
    prisma.resource.findMany({
      where: {
        ...(kind ? { kind: kind as "COMPETITION" | "RESEARCH" | "INTERNSHIP" } : {}),
        ...(region ? { OR: [{ region }, { region: "全国" }, { region: "线上" }] } : {}),
      },
      orderBy: [{ deadline: "asc" }, { createdAt: "desc" }],
    }),
    prisma.plazaPost.findMany({ orderBy: { createdAt: "desc" }, take: 8 }),
  ]);

  const items = rows.filter((r) => !major || r.majorCodes.length === 0 || r.majorCodes.includes(major));

  return (
    <main className="page">
      <section className="hero" style={{ paddingBottom: 12 }}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
          <span className="eyebrow">信息广场</span>
          <Link className="btn btn-primary btn-sm" href="/plaza/new" style={{ flex: "none" }}>
            {isCompany ? "发布招聘信息" : "发布组队请求"}
          </Link>
        </div>
        <h1>赛事、科研、实习，按你的专业筛一遍。</h1>
        <p>
          公众号只会广播，这里会判断「你能不能报、还剩几天」。链接指向主办方官网，具体通知以官网为准。
        </p>
      </section>

      {posts.length > 0 ? (
        <section className="card card-pad" style={{ marginBottom: 14 }}>
          <div className="row between">
            <h2 className="section-title">组队与招聘 · 最新</h2>
            <span className="muted">同学自发 / 公司发布</span>
          </div>
          <div style={{ marginTop: 8 }}>
            {posts.map((p) => (
              <div className="list-item" key={p.id} style={{ alignItems: "flex-start" }}>
                <span className={`kind-tag ${p.kind === "RECRUIT" ? "kind-INTERNSHIP" : "kind-RESEARCH"}`}>
                  {p.kind === "RECRUIT" ? "招" : "组"}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row between" style={{ alignItems: "flex-start" }}>
                    <div style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.6 }}>{p.title}</div>
                    <span className="chip">{p.kind === "RECRUIT" ? "招聘" : "组队"}</span>
                  </div>
                  <p style={{ fontSize: 12.5, lineHeight: 1.8, color: "var(--ink-2)", marginTop: 4 }}>
                    {p.body}
                  </p>
                  <div className="muted" style={{ marginTop: 4 }}>
                    {p.authorName}
                    {p.region ? ` · ${p.region}` : ""}
                    {p.contact ? ` · 联系：${p.contact}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {KINDS.map((k) => (
          <Link
            key={k.key}
            href={qs({ region, major }, { kind: k.key || undefined })}
            className={`btn btn-sm ${(kind ?? "") === k.key ? "btn-primary" : ""}`}
          >
            {k.label}
          </Link>
        ))}
        <span style={{ width: 1, height: 20, background: "var(--line)", margin: "0 4px" }} />
        {REGIONS.map((r) => (
          <Link
            key={r || "all"}
            href={qs({ kind, major }, { region: r || undefined })}
            className={`btn btn-sm ${(region ?? "") === r ? "btn-primary" : ""}`}
          >
            {r || "全部地区"}
          </Link>
        ))}
        <span className="muted" style={{ marginLeft: "auto" }}>
          共 {items.length} 条
        </span>
      </div>

      <div className="card" style={{ padding: "4px 18px" }}>
        {items.length === 0 ? (
          <p className="muted" style={{ padding: "20px 0" }}>
            这个筛选下没有内容。换一个分类或地区看看。
          </p>
        ) : (
          items.map((r) => {
            const d = daysLeft(r.deadline);
            const expired = d !== null && d < 0;
            return (
              <div className="list-item" key={r.id} style={{ opacity: expired ? 0.55 : 1 }}>
                <span className={`kind-tag kind-${r.kind}`}>
                  {RESOURCE_KIND_LABEL[r.kind].slice(0, 1)}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row between" style={{ alignItems: "flex-start" }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.6 }}>{r.title}</div>
                      <div className="muted" style={{ marginTop: 3 }}>
                        {r.organizer} · {r.region ?? "全国"}
                        {r.majorCodes.length ? ` · 限 ${r.majorCodes.join("/")}` : " · 不限专业"}
                      </div>
                    </div>
                    <span className={`chip ${expired ? "" : d !== null && d <= 14 ? "chip-warn" : "chip-brand"}`}>
                      {deadlineText(r.deadline)}
                    </span>
                  </div>

                  <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                    {r.tags.slice(0, 4).map((t) => (
                      <span className="chip" key={t}>
                        {t}
                      </span>
                    ))}
                    <span className="muted">· {matchReason(r, { majorCode: major })}</span>
                  </div>

                  <div className="row" style={{ gap: 8, marginTop: 10 }}>
                    <a className="btn btn-sm" href={r.url} target="_blank" rel="noreferrer">
                      去官网 →
                    </a>
                    {expired ? (
                      <span className="muted">已截止，收藏明年再看</span>
                    ) : (
                      <AddTaskButton title={r.title} dueDate={r.deadline?.toISOString() ?? null} kind={r.kind} />
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <p className="muted" style={{ marginTop: 14, lineHeight: 1.8 }}>
        说明：本期数据为人工整理的演示样例，30 条，链接指向主办方官网首页而非具体通知页（通知页会失效）。
        正式版接官网抓取后，这里会显示报名条件与所需材料。
      </p>
    </main>
  );
}
