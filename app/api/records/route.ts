import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";
import { listRecords } from "@/lib/records-db";
import {
  ALLOWED_MIME,
  MAX_FILES,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  RECORD_KINDS,
  RECORD_LEVELS,
  newFileKey,
  serializeRecord,
  type RecordRow,
} from "@/lib/records";

export const dynamic = "force-dynamic";

const FILE_META = {
  select: { id: true, fileName: true, mimeType: true, size: true, fileKey: true },
} as const;

/** 我的奖惩列表 */
export async function GET(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { items, ready } = await listRecords(auth.student.id);
  return ok({
    items,
    ready,
    limits: {
      maxFiles: MAX_FILES,
      maxFileBytes: MAX_FILE_BYTES,
      maxTotalBytes: MAX_TOTAL_BYTES,
      mime: Object.keys(ALLOWED_MIME),
      levels: RECORD_LEVELS,
    },
  });
}

function parseDay(raw: string): Date | null | "bad" {
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "bad";
  const d = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return "bad";
  // 未来日期直接拒：拿还没发生的奖去复试，是把自己往坑里推
  if (d.getTime() > Date.now() + 24 * 3600 * 1000) return "bad";
  if (d.getUTCFullYear() < 2000) return "bad";
  return d;
}

/**
 * 手动上传一条奖惩。
 * 不按「先填元信息再传文件」两步走：一条记录和它的材料是同一件事，
 * 拆成两步最容易出现「填了奖但没材料」的半成品。
 */
export async function POST(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  if (auth.student.accountType !== "STUDENT") {
    return fail("INVALID_ARGUMENT", "奖惩记录属于学生档案，公司账号不需要填写");
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("INVALID_ARGUMENT", "请用 multipart/form-data 提交，并附上材料文件");
  }

  const kind = String(form.get("kind") ?? "").trim();
  const title = String(form.get("title") ?? "").trim();
  const issuer = String(form.get("issuer") ?? "").trim();
  const level = String(form.get("level") ?? "").trim();
  const certNo = String(form.get("certNo") ?? "").trim();
  const summary = String(form.get("summary") ?? "").trim();
  const occurredRaw = String(form.get("occurredOn") ?? "").trim();

  if (!RECORD_KINDS.includes(kind as (typeof RECORD_KINDS)[number])) {
    return fail("INVALID_ARGUMENT", "先选这是获奖还是处分");
  }
  if (!title) return fail("INVALID_ARGUMENT", "写清楚得的是什么奖 / 什么处分");
  if (title.length > 80) return fail("INVALID_ARGUMENT", "名称太长，80 字以内");
  if (issuer.length > 60) return fail("INVALID_ARGUMENT", "颁发单位 60 字以内");
  if (level && !RECORD_LEVELS.includes(level)) {
    return fail("INVALID_ARGUMENT", `级别只能是：${RECORD_LEVELS.join(" / ")}`);
  }
  if (certNo.length > 40) return fail("INVALID_ARGUMENT", "证书编号 40 字以内");
  if (summary.length > 300) return fail("INVALID_ARGUMENT", "说明 300 字以内");

  const occurredOn = parseDay(occurredRaw);
  if (occurredOn === "bad") {
    return fail("INVALID_ARGUMENT", "日期格式应为 2025-11-08，且不能填未来日期");
  }

  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_FILES) {
    return fail("INVALID_ARGUMENT", `一条记录最多 ${MAX_FILES} 份材料（证书 + 公示）`);
  }
  let total = 0;
  for (const f of files) {
    if (!ALLOWED_MIME[f.type]) {
      return fail("INVALID_ARGUMENT", `${f.name}：只收 PDF / JPG / PNG，手机拍的 HEIC 请先转成 JPG`);
    }
    if (f.size > MAX_FILE_BYTES) {
      return fail("INVALID_ARGUMENT", `${f.name}：单份不能超过 3MB，扫描件可先压缩`);
    }
    total += f.size;
  }
  if (total > MAX_TOTAL_BYTES) {
    return fail("INVALID_ARGUMENT", "材料合计不要超过 5MB");
  }
  if (files.length === 0) {
    return fail("INVALID_ARGUMENT", "没有材料就不叫可查验：请上传证书扫描件或公示截图");
  }

  const record = await prisma.studentRecord.create({
    data: {
      studentId: auth.student.id,
      kind: kind as "AWARD" | "PENALTY",
      title,
      issuer: issuer || null,
      level: level || null,
      occurredOn: occurredOn instanceof Date ? occurredOn : null,
      certNo: certNo || null,
      summary: summary || null,
      files: {
        create: await Promise.all(
          files.map(async (f) => ({
            fileName: f.name.slice(0, 120),
            mimeType: f.type,
            size: f.size,
            data: Buffer.from(await f.arrayBuffer()),
            fileKey: newFileKey(),
          })),
        ),
      },
    },
    include: { files: FILE_META },
  });

  return ok(serializeRecord(record as RecordRow), { status: 201 });
}
