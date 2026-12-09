import { prisma } from "./db";
import { pingRedis } from "./redis";

/**
 * 健康检查的唯一实现。首页状态卡和 /api/health 都调它，
 * 避免两处各写一套、改完一处忘另一处。
 */
export type HealthReport = {
  ok: boolean;
  checkedAt: string;
  latencyMs: number;
  db: {
    ok: boolean;
    version?: string;
    tables: string[];
    extensions: string[];
    vectorIndex?: string;
    error?: string;
  };
  redis: { ok: boolean; configured: boolean };
};

export async function getHealth(): Promise<HealthReport> {
  const started = Date.now();

  const db: HealthReport["db"] = { ok: false, tables: [], extensions: [] };

  try {
    const [row] = await prisma.$queryRaw<{ version: string }[]>`select version()`;
    db.version = row?.version?.split(" on ")[0] ?? "unknown";

    const tables = await prisma.$queryRaw<{ table_name: string }[]>`
      select table_name
      from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
      order by table_name
    `;
    db.tables = tables.map((t) => t.table_name);

    const extensions = await prisma.$queryRaw<{ extname: string }[]>`
      select extname from pg_extension where extname in ('vector', 'pg_trgm')
    `;
    db.extensions = extensions.map((e) => e.extname);

    // 向量索引是 Prisma 建不出来的，只能靠 setup-vector.sql 补，所以单独探一下
    // （用 ivfflat 建的，不是 hnsw；换索引方式时这里要一起改）
    const [idx] = await prisma.$queryRaw<{ indexname: string }[]>`
      select indexname from pg_indexes
      where tablename = 'kb_chunks'
        and (indexdef ilike '%ivfflat%' or indexdef ilike '%hnsw%')
      limit 1
    `;
    db.vectorIndex = idx?.indexname;

    db.ok = true;
  } catch (err) {
    db.ok = false;
    db.error = err instanceof Error ? err.message : String(err);
  }

  // Redis 只做缓存，MVP 阶段不配也能跑：没配 REDIS_URL 就跳过，别把它算成故障。
  const redisConfigured = Boolean(process.env.REDIS_URL);
  const redisOk = redisConfigured ? await pingRedis() : true;

  return {
    ok: db.ok && redisOk,
    checkedAt: new Date().toISOString(),
    latencyMs: Date.now() - started,
    db,
    redis: { ok: redisOk, configured: redisConfigured },
  };
}
