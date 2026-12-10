-- 账号类型：学生 / 公司
CREATE TYPE "AccountType" AS ENUM ('STUDENT', 'COMPANY');

-- 登录资料（测试版：填写即可登录，不做真实资质校验）
ALTER TABLE "students"
  ADD COLUMN "account_type"   "AccountType" NOT NULL DEFAULT 'STUDENT',
  ADD COLUMN "profile_done"   BOOLEAN       NOT NULL DEFAULT false,
  ADD COLUMN "contact_name"   TEXT,
  ADD COLUMN "phone"          TEXT,
  ADD COLUMN "grade_label"    TEXT,
  ADD COLUMN "target_major"   TEXT,
  ADD COLUMN "company_name"   TEXT,
  ADD COLUMN "company_title"  TEXT,
  ADD COLUMN "company_email"  TEXT,
  ADD COLUMN "license_no"     TEXT,
  ADD COLUMN "proof_name"     TEXT,
  ADD COLUMN "verify_status"  TEXT          NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN "is_demo"        BOOLEAN       NOT NULL DEFAULT false;
