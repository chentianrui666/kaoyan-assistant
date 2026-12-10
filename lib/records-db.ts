import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { serializeRecord, type RecordQueryResult, type RecordRow } from "./records";

/** 列表只需要文件元信息，绝不能把 BYTEA 也 select 出来（一张卡能带出几 MB） */
const FILE_META = {
  select: { id: true, fileName: true, mimeType: true, size: true, fileKey: true },
} as const;

function isMissingTable(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2021";
}

/**
 * 读一个学生的奖惩记录。表还没迁移时（部署顺序搞反、或旧环境）返回空 + ready:false，
 * 让页面显示「材料功能暂不可用」，而不是整页 500 —— 奖惩是加分项，不该拖垮「我的信息」。
 */
export async function listRecords(studentId: string): Promise<RecordQueryResult> {
  try {
    const rows = await prisma.studentRecord.findMany({
      where: { studentId },
      orderBy: [{ occurredOn: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      include: { files: FILE_META },
    });
    return { items: rows.map((r) => serializeRecord(r as RecordRow)), ready: true };
  } catch (err) {
    if (isMissingTable(err)) {
      console.warn("[records] student_records 表不存在，先跑 prisma migrate deploy");
      return { items: [], ready: false };
    }
    throw err;
  }
}
