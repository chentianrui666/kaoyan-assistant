import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

const MAX_BYTES = 20 * 1024 * 1024;
const ALLOWED = new Map([
  ["application/pdf", "pdf"],
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["application/zip", "zip"],
  ["application/x-zip-compressed", "zip"],
]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  const task = await prisma.task.findFirst({
    where: { id, studentId: auth.student.id },
  });
  if (!task) return fail("NOT_FOUND", "任务不存在");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("INVALID_ARGUMENT", "请用 multipart/form-data 上传");
  }

  const file = form.get("file");
  const title = String(form.get("title") ?? "").trim();
  const kind = String(form.get("kind") ?? "报告").trim();

  if (!(file instanceof File)) return fail("INVALID_ARGUMENT", "没有收到文件");
  if (!title) return fail("INVALID_ARGUMENT", "给这份成果起个名字");
  if (file.size === 0) return fail("INVALID_ARGUMENT", "文件是空的");
  if (file.size > MAX_BYTES) return fail("INVALID_ARGUMENT", "文件超过 20MB，请压缩后再传");

  const ext = ALLOWED.get(file.type);
  if (!ext) {
    return fail("INVALID_ARGUMENT", "只收 pdf / jpg / png / zip 四种格式");
  }

  const now = new Date();
  const dir = path.join(process.cwd(), "public", "uploads", `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);

  const name = `${crypto.randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  // 云端（Netlify / Lambda）文件系统只读，这里必须降级成可读的错误提示，
  // 否则前端只会看到一个没有信息量的 500。
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, name), buffer);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "EROFS" || code === "EACCES" || code === "EPERM") {
      return fail(
        "UNSUPPORTED",
        "当前部署环境是只读文件系统，暂不支持上传附件；本地运行时可用。",
      );
    }
    throw err;
  }

  const deliverable = await prisma.deliverable.create({
    data: {
      taskId: id,
      kind,
      title,
      fileUrl: `/uploads/${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}/${name}`,
    },
  });

  if (task.status !== "DONE") {
    await prisma.task.update({ where: { id }, data: { status: "DONE", completedAt: now } });
    await prisma.taskLog.create({ data: { taskId: id, note: `提交成果：${title}` } });
  }

  return ok(
    {
      id: deliverable.id,
      taskId: id,
      kind: deliverable.kind,
      title: deliverable.title,
      fileUrl: deliverable.fileUrl,
      needsEvidence: true,
      evidenceHint: "请填一位能为你确认的指导老师信息，没有确认的成果进不了经历卡",
    },
    { status: 201 },
  );
}
