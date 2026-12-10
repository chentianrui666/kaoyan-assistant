import { prisma } from "@/lib/db";
import { fail, ok } from "@/lib/api";
import { listRecords } from "@/lib/records-db";

export const dynamic = "force-dynamic";

/**
 * 公开读：拿到链接的人都能看。只给卡片内容，不给联系方式。
 * 奖惩记录跟页面同源（listRecords），避免接口和页面各显示一套。
 */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;

  const card = await prisma.experienceCard.findUnique({
    where: { shareSlug: slug },
    include: {
      student: { select: { nickname: true, school: true, majorName: true } },
    },
  });
  if (!card) return fail("NOT_FOUND", "这张卡不存在，可能链接不完整");

  const records = await listRecords(card.studentId);

  return ok({
    id: card.id,
    title: card.title,
    summary: card.summary,
    items: card.items,
    records: records.items,
    recordsNote:
      "奖惩记录由学生本人上传材料，标注「待回访核验」；与 items 的第三方确认不是同一种可信度。",
    createdAt: card.createdAt.toISOString(),
    student: {
      nickname: card.student.nickname,
      school: card.student.school,
      majorName: card.student.majorName,
    },
  });
}
