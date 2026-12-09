import { PrismaClient } from "@prisma/client";

/**
 * Prisma 单例。
 * Next.js 的 dev 模式会热重载模块，每次都 new 一个 PrismaClient 会把连接池打爆
 * （表现为 "too many clients already"），所以挂到 globalThis 上复用。
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
