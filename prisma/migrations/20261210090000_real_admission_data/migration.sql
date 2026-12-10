-- 2026 真实招生数据改造
-- 1) benchmarks 增加报考方向大类、单科线、统考名额、推免人数、进复试人数、来源名称
-- 2) 增加按方向大类查询的索引

ALTER TABLE "benchmarks"
  ADD COLUMN IF NOT EXISTS "family" TEXT NOT NULL DEFAULT '0812',
  ADD COLUMN IF NOT EXISTS "single_line_100" INTEGER,
  ADD COLUMN IF NOT EXISTS "single_line_150" INTEGER,
  ADD COLUMN IF NOT EXISTS "enroll_plan" INTEGER,
  ADD COLUMN IF NOT EXISTS "recommend_exempt" INTEGER,
  ADD COLUMN IF NOT EXISTS "reexam_count" INTEGER,
  ADD COLUMN IF NOT EXISTS "admit_count" INTEGER,
  ADD COLUMN IF NOT EXISTS "note" TEXT,
  ADD COLUMN IF NOT EXISTS "source_name" TEXT;

CREATE INDEX IF NOT EXISTS "benchmarks_family_year_idx" ON "benchmarks" ("family", "year");
CREATE INDEX IF NOT EXISTS "benchmarks_school_code_year_idx" ON "benchmarks" ("school_code", "year");
