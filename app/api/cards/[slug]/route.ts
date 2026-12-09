import { prisma } from "@/lib/db";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

/** 公开读：拿到链接的人都能看。只给卡片内容，不给联系方式。 */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;

  const card = await prisma.experienceCard.findUnique({
    where: { shareSlug: slug },
    include: {
      student: { select: { nickname: true, school: true, majorName: true } },
    },
  });
  if (!card) return fail("NOT_FOUND", "这张卡不存在，可能链接不完整");

  return ok({
    id: card.id,
    title: card.title,
    summary: card.summary,
    items: card.items,
    createdAt: card.createdAt.toISOString(),
    student: {
      nickname: card.student.nickname,
      school: card.student.school,
      majorName: card.student.majorName,
    },
  });
}
