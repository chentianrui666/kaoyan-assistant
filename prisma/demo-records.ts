/**
 * 演示学生的奖惩记录。单独成文件是为了两件事：
 *   1. `seed.ts` 只负责「清库 + 灌全量」，细节数据放这里，读起来不累；
 *   2. 线上环境（Neon）通常不重跑全量种子，只需要补这一小段，可以用一次性脚本单独调用。
 */
import type { PrismaClient } from "@prisma/client";
import { newFileKey } from "../lib/records";

/**
 * 生成一份「能打开的」演示材料 PDF。
 * 演示卡上的材料链接必须真的点得开，否则「可查验」四个字就是空话。
 * 中文不嵌字体（要带 CJK 字体文件），所以演示 PDF 用英文写，这是有意的取舍。
 */
export function miniPdf(title: string, lines: string[]): Buffer {
  const safe = (s: string) => s.replace(/[^\x20-\x7e]/g, "?").replace(/[()\\]/g, " ");
  const text = [
    `BT /F1 17 Tf 56 762 Td (${safe(title)}) Tj ET`,
    ...lines.map((l, i) => `BT /F1 11 Tf 56 ${730 - i * 22} Td (${safe(l)}) Tj ET`),
  ].join("\n");

  const objs = [
    "<</Type /Catalog /Pages 2 0 R>>",
    "<</Type /Pages /Kids [3 0 R] /Count 1>>",
    "<</Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources <</Font <</F1 5 0 R>>>> /Contents 4 0 R>>",
    `<</Length ${Buffer.byteLength(text)}>>\nstream\n${text}\nendstream`,
    "<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>",
  ];

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<</Size ${objs.length + 1} /Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** 演示学生的奖惩：两奖一惩，各有可点开的材料 —— 也顺便示范「主动记处分」怎么写 */
export async function seedDemoRecords(prisma: PrismaClient, studentId: string) {
  const rows = [
    {
      kind: "AWARD" as const,
      title: "全国大学生数学建模竞赛 省级二等奖",
      issuer: "中国工业与应用数学学会",
      level: "省级",
      occurredOn: new Date("2025-11-08T00:00:00.000Z"),
      certNo: "MCM2025-JS-1837",
      summary: "三人队，负责建模与论文写作",
      pdfTitle: "Certificate of Award (DEMO)",
      pdf: [
        "2025 CUMCM - Provincial Second Prize",
        "Team of three. Role: modeling and paper writing.",
        "Cert No. MCM2025-JS-1837",
      ],
      fileName: "数模省二证书-演示.pdf",
    },
    {
      kind: "AWARD" as const,
      title: "校级一等奖学金",
      issuer: "南京理工大学紫金学院 学生工作处",
      level: "校级",
      occurredOn: new Date("2025-10-20T00:00:00.000Z"),
      certNo: "NJIT-SCH-2025-0421",
      summary: "2024-2025 学年，专业排名 12/56",
      pdfTitle: "Scholarship Certificate (DEMO)",
      pdf: [
        "2024-2025 Academic Year Scholarship",
        "First Prize, university level.",
        "Rank 12/56 in major. Cert No. NJIT-SCH-2025-0421",
      ],
      fileName: "一等奖学金-演示.pdf",
    },
    {
      kind: "PENALTY" as const,
      title: "宿舍晚归 通报批评",
      issuer: "南京理工大学紫金学院 学生工作处",
      level: "院级",
      occurredOn: new Date("2024-11-05T00:00:00.000Z"),
      certNo: "XG-2024-1105",
      summary: "已整改，之后无同类记录",
      pdfTitle: "Notice of Criticism (DEMO)",
      pdf: [
        "Notice of Criticism (DEMO)",
        "Late return to dormitory, 2024-11-05.",
        "Rectified. No repeated record since.",
      ],
      fileName: "通报批评-演示.pdf",
    },
  ];

  for (const r of rows) {
    // Prisma 的 Bytes 字段要 Uint8Array<ArrayBuffer>，Buffer 直接塞会被 tsc 拒
    const bytes = new Uint8Array(miniPdf(r.pdfTitle, r.pdf));
    await prisma.studentRecord.create({
      data: {
        studentId,
        kind: r.kind,
        title: r.title,
        issuer: r.issuer,
        level: r.level,
        occurredOn: r.occurredOn,
        certNo: r.certNo,
        summary: r.summary,
        files: {
          create: [
            {
              fileName: r.fileName,
              mimeType: "application/pdf",
              size: bytes.length,
              data: bytes,
              fileKey: newFileKey(),
            },
          ],
        },
      },
    });
  }

  return rows.length;
}
