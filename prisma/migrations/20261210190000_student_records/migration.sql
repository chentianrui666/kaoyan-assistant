-- 奖惩记录 + 材料（经历卡里的「可查验奖惩」）
-- 说明：本迁移只加不删。kb_chunks 的向量 / 三元组索引由 setup-vector.sql 手工建，
-- 不在 Prisma 模型里，所以这里不要用 migrate diff 的全量脚本（它会把那些索引 DROP 掉）。
CREATE TYPE "RecordKind" AS ENUM ('AWARD', 'PENALTY');

CREATE TABLE "student_records" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "kind" "RecordKind" NOT NULL,
    "title" TEXT NOT NULL,
    "issuer" TEXT,
    "level" TEXT,
    "occurred_on" TIMESTAMP(3),
    "cert_no" TEXT,
    "summary" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SELF_UPLOAD',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_records_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "record_files" (
    "id" TEXT NOT NULL,
    "record_id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "file_key" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "record_files_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "student_records_student_id_kind_idx" ON "student_records"("student_id", "kind");
CREATE UNIQUE INDEX "record_files_file_key_key" ON "record_files"("file_key");
CREATE INDEX "record_files_record_id_idx" ON "record_files"("record_id");

ALTER TABLE "student_records" ADD CONSTRAINT "student_records_student_id_fkey"
  FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "record_files" ADD CONSTRAINT "record_files_record_id_fkey"
  FOREIGN KEY ("record_id") REFERENCES "student_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;
