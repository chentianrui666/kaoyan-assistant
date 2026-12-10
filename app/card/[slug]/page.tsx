import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { listRecords } from "@/lib/records-db";
import { formatDay, formatSize, RECORD_KIND_LABEL } from "@/lib/records";

export const dynamic = "force-dynamic";

type Item = {
  taskId: string;
  title: string;
  kind: string;
  period: string;
  deliverableTitle: string;
  confirmer: { name: string; role: string; confirmedAt: string };
};

const KIND_LABEL: Record<string, string> = {
  GPA: "学业",
  COMPETITION: "竞赛",
  RESEARCH: "科研",
  INTERNSHIP: "实习",
  MATERIAL: "备考",
};

export default async function CardPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const card = await prisma.experienceCard.findUnique({
    where: { shareSlug: slug },
    include: { student: { select: { nickname: true, school: true, majorName: true } } },
  });
  if (!card) notFound();

  const items = (card.items as unknown as Item[]) ?? [];

  // 奖惩不跟着卡片快照走：任务条目是「当时做出来的东西」，写死才可信；
  // 奖惩是学生随时能补的身份材料，卡片跟着最新记录走，免得每传一条都要重新生成卡。
  const records = await listRecords(card.studentId);
  const awardCount = records.items.filter((r) => r.kind === "AWARD").length;
  const penaltyCount = records.items.length - awardCount;

  return (
    <main className="page page-narrow">
      <div className="row between" style={{ marginBottom: 12 }}>
        <Link href="/" className="btn btn-sm">
          ← 回到首页
        </Link>
        <span className="muted">公开页 · 不含联系方式</span>
      </div>

      <article className="share-card">
        <div className="share-head">
          <div className="share-mark">学业规划助手 · 可核验经历卡</div>
          <h1 className="share-title">{card.title}</h1>
          <p style={{ marginTop: 8, fontSize: 13, lineHeight: 1.8, color: "var(--ink-2)" }}>
            {card.summary}
          </p>
          <div className="row" style={{ gap: 8, marginTop: 14, flexWrap: "wrap" }}>
            <span className="chip chip-brand">{card.student.nickname}</span>
            <span className="chip">{card.student.school ?? "学校未填"}</span>
            <span className="chip">{card.student.majorName ?? "专业未填"}</span>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="share-item muted">还没有可核验的条目。</div>
        ) : (
          items.map((it, i) => (
            <div className="share-item" key={it.taskId}>
              <div className="row between" style={{ alignItems: "flex-start" }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.6 }}>
                    {i + 1}. {it.title}
                  </div>
                  <div className="muted" style={{ marginTop: 4 }}>
                    {KIND_LABEL[it.kind] ?? it.kind} · {it.period} · 成果：{it.deliverableTitle}
                  </div>
                </div>
                <span className="chip chip-brand">已确认</span>
              </div>
              <div style={{ marginTop: 8, fontSize: 12, color: "var(--ink-2)" }}>
                确认人：{it.confirmer.name}（{it.confirmer.role}） ·{" "}
                {new Date(it.confirmer.confirmedAt).toLocaleDateString("zh-CN")}
              </div>
            </div>
          ))
        )}

        {records.items.length > 0 ? (
          <div className="share-section">
            <div className="share-section-title">
              奖惩记录
              <span className="chip chip-brand">奖 {awardCount}</span>
              <span className="chip chip-danger">惩 {penaltyCount}</span>
            </div>
            <p className="share-section-note">
              以下条目由本人上传证书或公示材料，材料链接可直接点开查验（随机地址，不含姓名学号）。
              与本卡上方的任务记录不同：这部分只做了「材料在不在」的检查，尚未回访颁奖单位，
              统一标注「待回访核验」。
            </p>

            {records.items.map((r) => (
              <div className="rec-item" key={r.id}>
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className={`rec-kind ${r.kind === "AWARD" ? "rec-award" : "rec-penalty"}`}>
                    {r.kind === "AWARD" ? "奖" : "惩"}
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.6 }}>{r.title}</span>
                  <span className="chip">{RECORD_KIND_LABEL[r.kind] ?? r.kind}</span>
                  <span className="chip chip-warn">待回访核验</span>
                </div>
                <div className="muted" style={{ marginTop: 4 }}>
                  {[r.level, r.issuer, formatDay(r.occurredOn), r.certNo ? `编号 ${r.certNo}` : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                {r.summary ? <div className="muted" style={{ marginTop: 2 }}>{r.summary}</div> : null}
                <div className="row" style={{ gap: 10, marginTop: 6, flexWrap: "wrap" }}>
                  {r.files.map((f) => (
                    <a key={f.id} className="rec-file" href={f.url} target="_blank" rel="noreferrer">
                      查看材料 · {f.fileName}（{formatSize(f.size)}）
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <div className="share-foot">
          <div>
            校验码 <span className="mono">{card.shareSlug.toUpperCase()}</span> ·
            生成于 {card.createdAt.toLocaleDateString("zh-CN")}
          </div>
          <div style={{ marginTop: 6 }}>
            任务记录只收录「有交付物 + 有对方确认」的，未确认的不计入；
            奖惩记录为本人上传、材料可点开，标注「待回访核验」。
            如需核实，请联系学业规划助手管理员调取原始材料。
          </div>
        </div>
      </article>

      <p className="muted" style={{ marginTop: 14, textAlign: "center" }}>
        改一个字校验码就对不上，所以这张卡不能靠截图伪造。
      </p>
    </main>
  );
}
