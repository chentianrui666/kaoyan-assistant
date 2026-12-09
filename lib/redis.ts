import Redis from "ioredis";

/**
 * Redis 单例，供业务读取缓存/会话用。
 * lazyConnect=true：不在模块加载时就连，避免 next build 阶段去连数据库。
 */
const globalForRedis = globalThis as unknown as { redis?: Redis };

export function getRedis(): Redis {
  if (!globalForRedis.redis) {
    const client = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      lazyConnect: true,
      connectTimeout: 2000,
      maxRetriesPerRequest: 2,
      retryStrategy: () => null,
    });
    // 没有这个 handler，连接失败会抛未捕获的 error 事件把进程带崩
    client.on("error", () => {});
    globalForRedis.redis = client;
  }
  return globalForRedis.redis;
}

/**
 * 一次性探活：连一下、PING、断开。
 * 不复用单例，因为健康检查要能如实反映"现在连不连得上"。
 */
export async function pingRedis(): Promise<boolean> {
  const client = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    lazyConnect: true,
    connectTimeout: 1500,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });
  client.on("error", () => {});
  try {
    await client.connect();
    return (await client.ping()) === "PONG";
  } catch {
    return false;
  } finally {
    client.disconnect();
  }
}
