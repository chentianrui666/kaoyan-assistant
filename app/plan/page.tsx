import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * 「我的计划」已并入首页（导航第五项改为「我的信息」）。
 * 旧链接 /plan、/plan?tab=board、/plan?task=xx 统一转到首页对应区块，收藏夹不会失效。
 */
export default async function PlanRedirect({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; task?: string }>;
}) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  q.set("tab", sp.tab === "board" || sp.tab === "card" ? sp.tab : "plan");
  if (sp.task) q.set("task", sp.task);
  redirect(`/?${q.toString()}`);
}
