-- ============================================================================
-- pgvector 初始化 / 索引补齐（幂等，跑几次都行）
--
-- 两种执行时机，都用这一个文件：
--   1) docker compose up -d 时自动执行（挂到 docker-entrypoint-initdb.d）
--      —— 此时表还不存在，只建扩展，索引部分自动跳过
--   2) npx prisma migrate dev --name init 之后手工再跑一次
--      —— 此时表已存在，补建向量索引与关键词索引
--
-- 手工执行：
--   docker exec -i kaoyan-db psql -U kaoyan -d kaoyan < prisma/setup-vector.sql
--
-- 为什么必须手工建索引：Prisma 不认识 vector 类型，
-- schema.prisma 里只能写 Unsupported("vector(1024)")，索引没法用 Prisma 声明。
-- ============================================================================

-- 1) 扩展（任何时机都安全）
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2) 索引（表不存在时自动跳过，避免容器首次初始化时中断）
DO $$
BEGIN
  -- 向量索引：IVFFlat + 余弦距离。
  -- lists = 100 对 1k~10k 行够用；涨到 10 万行以上再考虑换 HNSW。
  IF to_regclass('public.kb_chunks') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS kb_chunks_embedding_idx
             ON public.kb_chunks USING ivfflat (embedding vector_cosine_ops)
             WITH (lists = 100)';

    -- 关键词兜底：没有 embedding 或检索为空时，用模糊匹配降级（见 docs/02-API.md）
    EXECUTE 'CREATE INDEX IF NOT EXISTS kb_chunks_content_trgm_idx
             ON public.kb_chunks USING gin (content gin_trgm_ops)';

    RAISE NOTICE 'kb_chunks 索引已就绪';
  ELSE
    RAISE NOTICE 'kb_chunks 尚不存在，跳过索引创建（migrate 之后再跑一次本文件）';
  END IF;
END $$;

-- ============================================================================
-- 检索示例（Prisma 里用 $queryRaw 跑这个形状）：
--
--   SELECT c.id, c.doc_id, c.content, d.title,
--          1 - (c.embedding <=> $1::vector) AS score
--   FROM kb_chunks c
--   JOIN kb_docs d ON d.id = c.doc_id
--   WHERE d.major_code = $2
--     AND c.embedding IS NOT NULL
--   ORDER BY c.embedding <=> $1::vector
--   LIMIT 5;
--
-- 注意：
--   <=>  余弦距离（越小越像，最常用）
--   <->  欧氏距离
--   <#>  负内积
--   别用混。向量维度必须等于 1024，与 EMBEDDING_DIM 一致。
-- ============================================================================
