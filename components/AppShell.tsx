"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const LINKS = [
  { href: "/", label: "首页", roles: ["STUDENT", "COMPANY"] },
  { href: "/agent", label: "定方向", roles: ["STUDENT"] },
  { href: "/plaza", label: "信息广场", roles: ["STUDENT", "COMPANY"] },
  { href: "/library", label: "资料库", roles: ["STUDENT", "COMPANY"] },
  { href: "/plan", label: "我的计划", roles: ["STUDENT"] },
];

/** 角色写在 cookie 里（登录接口下发），客户端读一下即可，不必再请求接口 */
function readRoleFromCookie(): "STUDENT" | "COMPANY" {
  if (typeof document === "undefined") return "STUDENT";
  const hit = document.cookie.match(/(?:^|;\s*)ky_role=([A-Z]+)/);
  return hit?.[1] === "COMPANY" ? "COMPANY" : "STUDENT";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [role, setRole] = useState<"STUDENT" | "COMPANY">("STUDENT");

  useEffect(() => {
    setRole(readRoleFromCookie());
  }, [pathname]);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  // 登录页是独立版面：不套顶栏、底栏与页脚
  if (pathname === "/login") return <>{children}</>;

  const links = LINKS.filter((l) => l.roles.includes(role));
  const isCompany = role === "COMPANY";

  return (
    <div className="shell">
      <header className="nav">
        <div className="nav-inner">
          <Link href="/" className="brand">
            <span className="brand-mark">学</span>
            学业规划助手
          </Link>
          <nav className="nav-links">
            {links.map((l) => (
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
          <div className="nav-account">
            <span className="chip chip-brand">{isCompany ? "公司" : "学生"}</span>
            <a href="/api/auth/logout" className="nav-link">
              退出
            </a>
          </div>
        </div>
      </header>
      {children}
      <footer className="footer">
        学业规划助手 · 招生数据取自各校研究生院 2026 年复试线与报考录取公示（核对日期 2026-12-10），
        每条可点开来源；未核对的记录会标「待核对」
      </footer>

      {/* 移动端底部导航：窄屏隐藏顶部链接，改用固定底栏，入口一屏可见 */}
      <nav
        className="tabbar"
        aria-label="主导航"
        style={{ gridTemplateColumns: `repeat(${links.length}, 1fr)` }}
      >
        {links.map((l) => (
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
