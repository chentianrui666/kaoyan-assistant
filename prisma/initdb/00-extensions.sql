-- 容器首次初始化时自动执行（数据目录为空才会跑）
-- 此时业务表还不存在，所以这里只建扩展，不建索引。
-- 索引在 prisma migrate 之后用 prisma/setup-vector.sql 补。
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
