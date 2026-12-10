/**
 * 奖惩记录的共用定义。这里只放「纯数据」：
 * 标签、上限、序列化 —— 不 import prisma，客户端组件（RecordBoard）与页面共用同一份，
 * 避免前端写一套中文、后端另写一套，最后卡片上出现没翻译过的 AWARD。
 */

export const RECORD_KINDS = ["AWARD", "PENALTY"] as const;
export type RecordKindValue = (typeof RECORD_KINDS)[number];

export const RECORD_KIND_LABEL: Record<string, string> = {
  AWARD: "获奖 / 荣誉",
  PENALTY: "处分 / 通报",
};

export const RECORD_LEVELS = ["院级", "校级", "市级", "省级", "国家级", "其他"];

/** 单条最多两份：证书扫描件 + 公示名单，再多的场景走人工，不让表单变成网盘 */
export const MAX_FILES = 2;
/** Netlify 函数请求体上限 6MB，留出 multipart 开销后单份卡 3MB */
export const MAX_FILE_BYTES = 3 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 5 * 1024 * 1024;

export const ALLOWED_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export type RecordFileView = {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  /** 可点开的查验链接，公开可访问（随机串，不可枚举） */
  url: string;
};

export type RecordView = {
  id: string;
  kind: string;
  title: string;
  issuer: string | null;
  level: string | null;
  occurredOn: string | null;
  certNo: string | null;
  summary: string | null;
  source: string;
  createdAt: string;
  files: RecordFileView[];
};

/** 未登录 / 老卡片 / 表还没迁移时都用它，别让页面因为「没材料」而崩 */
export type RecordQueryResult = { items: RecordView[]; ready: boolean };

export type RecordRow = {
  id: string;
  kind: string;
  title: string;
  issuer: string | null;
  level: string | null;
  occurredOn: Date | null;
  certNo: string | null;
  summary: string | null;
  source: string;
  createdAt: Date;
  files: { id: string; fileName: string; mimeType: string; size: number; fileKey: string }[];
};

export function proofUrl(fileKey: string) {
  return `/api/proofs/${fileKey}`;
}

export function serializeRecord(r: RecordRow): RecordView {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    issuer: r.issuer,
    level: r.level,
    // 只存日期，不存时区：卡片上要的是「2025 年 11 月」，不是 00:00:00Z
    occurredOn: r.occurredOn ? r.occurredOn.toISOString().slice(0, 10) : null,
    certNo: r.certNo,
    summary: r.summary,
    source: r.source,
    createdAt: r.createdAt.toISOString(),
    files: r.files.map((f) => ({
      id: f.id,
      fileName: f.fileName,
      mimeType: f.mimeType,
      size: f.size,
      url: proofUrl(f.fileKey),
    })),
  };
}

const KEY_CHARS = "abcdefghijkmnpqrstuvwxyz23456789";

/** 查验链接的键：28 位随机串，猜不出来，也不含学号姓名 */
export function newFileKey() {
  let s = "";
  for (let i = 0; i < 28; i++) s += KEY_CHARS[Math.floor(Math.random() * KEY_CHARS.length)];
  return s;
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDay(iso: string | null) {
  if (!iso) return "日期未填";
  const [y, m, d] = iso.split("-");
  return `${y} 年 ${Number(m)} 月${d && d !== "01" ? ` ${Number(d)} 日` : ""}`;
}
