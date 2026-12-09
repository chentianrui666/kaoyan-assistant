import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { deadlineText, daysLeft, matchReason } from "@/lib/rules/resource";

export const dynamic = "force-dynamic";

const KINDS = new Set(["COMPETITION", "RESEARCH", "INTERNSHIP"]);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind");
  const region = url.searchParams.get("region");
  const major = url.searchParams.get("major");
  const limit = Math.min(50, Number(url.searchParams.get("limit") ?? 30) || 30);
  const deadlineBefore = url.searchParams.get("deadlineBefore");

  if (kind && !KINDS.has(kind)) {
    return fail("INVALID_ARGUMENT", "kind 只能是 COMPETITION / RESEARCH / INTERNSHIP");
  }

  const rows = await prisma.resource.findMany({
    where: {
      ...(kind ? { kind: kind as "COMPETITION" | "RESEARCH" | "INTERNSHIP" } : {}),
      ...(region ? { OR: [{ region }, { region: "全国" }, { region: "线上" }] } : {}),
      ...(deadlineBefore ? { deadline: { lte: new Date(deadlineBefore) } } : {}),
    },
    orderBy: [{ deadline: "asc" }, { createdAt: "desc" }],
    take: limit * 2,
  });

  const items = rows
    .filter((r) => {
      if (!major) return true;
      return r.majorCodes.length === 0 || r.majorCodes.includes(major);
    })
    .slice(0, limit)
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      organizer: r.organizer,
      deadline: r.deadline?.toISOString() ?? null,
      daysLeft: daysLeft(r.deadline),
      deadlineText: deadlineText(r.deadline),
      url: r.url,
      tags: r.tags,
      region: r.region,
      majorCodes: r.majorCodes,
      matchReason: matchReason(r, { majorCode: major ?? undefined }),
    }));

  return ok({ items, nextCursor: null });
}
