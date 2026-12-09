"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "首页" },
  { href: "/agent", label: "定方向" },
  { href: "/plaza", label: "信息广场" },
  { href: "/library", label: "资料库" },
  { href: "/plan", label: "我的计划" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <div className="shell">
      <header className="nav">
        <div className="nav-inner">
          <Link href="/" className="brand">
            <span className="brand-mark">研</span>
            研途 · 考研助手
          </Link>
          <nav className="nav-links">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="nav-link"
                data-active={isActive(l.href)}
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div style={{ marginLeft: "auto" }} className="muted nav-demo">
            <Link href="/api/demo/login" className="nav-link">
              演示账号
            </Link>
          </div>
        </div>
      </header>
      {children}
      <footer className="footer">
        研途 · 考研助手 · 本地演示版 · 院校分数为人工整理的演示样例，界面标注「待核对」，正式版需接入研招网核对
      </footer>

      {/* 移动端底部导航：窄屏隐藏顶部链接，改用固定底栏，五个入口一屏可见 */}
      <nav className="tabbar" aria-label="主导航">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className="tab-item"
            data-active={isActive(l.href)}
          >
            {l.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
