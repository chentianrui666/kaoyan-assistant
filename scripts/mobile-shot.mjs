// 用 CDP 把视口精确设为手机尺寸，测量溢出并截图
import { writeFileSync } from "node:fs";

const [, , path = "/", out = "shot.png", w = "390", h = "844"] = process.argv;
// SHOT_BASE 可指向线上地址：SHOT_BASE=https://xxx.netlify.app node scripts/mobile-shot.mjs /
const BASE = process.env.SHOT_BASE || "http://127.0.0.1:3000";
const width = Number(w);
const height = Number(h);

const PORT = process.env.CDP_PORT || "9333";
const list = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json());
const page = list.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener("open", resolve));

let seq = 0;
const pending = new Map();
ws.addEventListener("message", (e) => {
  const d = JSON.parse(e.data);
  if (d.id && pending.has(d.id)) {
    pending.get(d.id)(d);
    pending.delete(d.id);
  }
});
function send(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

// CLEAN_COOKIES=1：清掉该浏览器已存的登录态，截「第一次来」的样子
if (process.env.CLEAN_COOKIES) {
  await send("Network.enable");
  await send("Network.clearBrowserCookies");
}
await send("Emulation.setDeviceMetricsOverride", {
  width,
  height,
  deviceScaleFactor: 2,
  mobile: true,
});
await send("Page.enable");
// DEMO_LOGIN=1：先走一次 /api/demo/login 把演示账号的 cookie 拿到，再截目标页
if (process.env.DEMO_LOGIN) {
  await send("Page.navigate", { url: BASE + "/api/demo/login" });
  await new Promise((r) => setTimeout(r, 2000));
}
// COMPANY_LOGIN=1：在 /login 用接口登录成公司账号，再截目标页
if (process.env.COMPANY_LOGIN) {
  await send("Page.navigate", { url: BASE + "/login" });
  await new Promise((r) => setTimeout(r, 1500));
  await send("Runtime.evaluate", {
    awaitPromise: true,
    expression: `fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role:"COMPANY",companyName:"青柠科技（南京）有限公司",contactName:"王敏",companyTitle:"校园招聘负责人",companyEmail:"campus@qingning.example.com",licenseNo:"91320100TEST0001XY",proofName:"营业执照-青柠科技.pdf"})}).then(r=>r.status)`,
  });
  await new Promise((r) => setTimeout(r, 800));
}
await send("Page.navigate", { url: BASE + path });
await new Promise((r) => setTimeout(r, 3500));

// TAB_COMPANY=1：登录页切到「我是公司」再看公司要填什么
if (process.env.TAB_COMPANY) {
  await send("Runtime.evaluate", {
    expression: `document.querySelectorAll(".login-tab")[1]?.click()`,
  });
  await new Promise((r) => setTimeout(r, 600));
}

// CLICK="#records .btn-primary"：点击某个元素再截图（用来截展开后的表单 / 抽屉）
if (process.env.CLICK) {
  await send("Runtime.evaluate", {
    expression: `document.querySelector(${JSON.stringify(process.env.CLICK)})?.click()`,
  });
  await new Promise((r) => setTimeout(r, 600));
}

// CLICK_TEXT="南邮和南航哪个好考？"：按按钮文字点（聊天示例按钮用这个）
if (process.env.CLICK_TEXT) {
  await send("Runtime.evaluate", {
    expression: `(() => {
      const t = ${JSON.stringify(process.env.CLICK_TEXT)};
      const btn = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").includes(t));
      if (btn) { btn.click(); return "clicked"; }
      return "not-found";
    })()`,
  });
  await new Promise((r) => setTimeout(r, Number(process.env.WAIT_MS || 6000)));
}

// SCROLL=1400：先往下滑，用来验证顶部导航是否吸住不消失
if (process.env.SCROLL) {
  await send("Runtime.evaluate", {
    expression: `window.scrollTo(0, ${Number(process.env.SCROLL)})`,
  });
  await new Promise((r) => setTimeout(r, 500));
}

const expr = `(() => {
  const W = document.documentElement.clientWidth;
  const out = [];
  document.querySelectorAll("body *").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.right > W + 1 || r.width > W + 1) {
      out.push({ tag: el.tagName.toLowerCase(), cls: (el.className && el.className.toString ? el.className.toString() : "").slice(0, 36), w: Math.round(r.width), right: Math.round(r.right) });
    }
  });
  const nav = document.querySelector(".nav");
  return JSON.stringify({ path: ${JSON.stringify(path)}, viewport: W, scrollWidth: document.documentElement.scrollWidth, overflowCount: out.length, scrollY: Math.round(window.scrollY), navTop: nav ? Math.round(nav.getBoundingClientRect().top) : null, items: out.slice(0, 8) });
})()`;
const m = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
console.log(m.result?.result?.value ?? JSON.stringify(m));

const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
if (shot.result?.data) {
  writeFileSync(out, Buffer.from(shot.result.data, "base64"));
  console.log("saved", out);
}
ws.close();
process.exit(0);
