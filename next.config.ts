import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 上传目录在 public/ 下，Next 会当静态资源直接对外，MVP 阶段够用
  serverExternalPackages: ["ioredis"],
};

export default nextConfig;
