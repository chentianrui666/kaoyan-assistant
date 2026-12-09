#!/usr/bin/env node
/**
 * 公网隧道守护脚本
 * - 用 cloudflared 快速隧道把 localhost:3000 暴露到公网
 * - 自动抓取 https://xxx.trycloudflare.com 地址并写入 公网地址.txt
 * - 隧道断开自动重连（地址会变，脚本会更新文件）
 * 用法: node scripts/tunnel.mjs [port]
 */
import { spawn } from "node:child_process";
import { writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BIN = resolve(ROOT, "bin/cloudflared.exe");
const PORT = process.argv[2] || "3000";
const OUT = resolve(ROOT, "公网地址.txt");

if (!existsSync(BIN)) {
  console.error(`找不到隧道程序: ${BIN}`);
  process.exit(1);
}

let current = null;
let child = null;
let stopped = false;

function banner(url) {
  const line = "=".repeat(64);
  console.log(`\n${line}`);
  console.log("  手机 / 平板 打开下面这个地址（电脑不能关）:");
  console.log(`\n      ${url}\n`);
  console.log("  已同步写入文件: 公网地址.txt");
  console.log("  停止方法: 在这个窗口按 Ctrl + C");
  console.log(`${line}\n`);
}

function start() {
  const args = ["tunnel", "--url", `http://localhost:${PORT}`, "--no-autoupdate"];
  child = spawn(BIN, args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });

  const scan = (buf) => {
    const text = buf.toString();
    const m = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (m && m[0] !== current) {
      current = m[0];
      writeFileSync(OUT, `${current}\n`, "utf8");
      banner(current);
    }
  };

  child.stdout.on("data", scan);
  child.stderr.on("data", scan);

  child.on("exit", (code) => {
    if (stopped) return;
    console.log(`\n[隧道断开 code=${code}] 3 秒后重连，地址会变...`);
    setTimeout(start, 3000);
  });
}

process.on("SIGINT", () => {
  stopped = true;
  console.log("\n已停止隧道。");
  if (child) child.kill();
  process.exit(0);
});

console.log(`正在为 http://localhost:${PORT} 建立公网隧道，请稍候...`);
start();
