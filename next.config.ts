import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 上传目录在 public/ 下，Next 会当静态资源直接对外，MVP 阶段够用
  serverExternalPackages: ["ioredis"],
  // 默认 .next。本地验证可以用 NEXT_DIST_DIR 指到别的目录：
  // 沙箱会拦「清空 .next」这类批量删除，换个新目录构建可以不动已有产物。
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
