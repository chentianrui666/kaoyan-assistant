"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * 五项导航（顺序即产品结构）：
 * 首页（含我的计划）/ 定方向 / 资料库 / 信息广场 / 我的信息
 * 公司账号没有「定方向」，少一项，其余一致。
 */
const LINKS = [
  { href: "/", label: "首页", roles: ["STUDENT", "COMPANY"] },
  { href: "/direction", label: "定方向", roles: ["STUDENT"] },
  { href: "/library", label: "资料库", roles: ["STUDENT", "COMPANY"] },
  { href: "/plaza", label: "信息广场", roles: ["STUDENT", "COMPANY"] },
  { href: "/me", label: "我的信息", roles: ["STUDENT", "COMPANY"] },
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

  // 登录页是独立版面：不套顶栏与页脚
  if (pathname === "/login") return <>{children}</>;

  const links = LINKS.filter((l) => l.roles.includes(role));
  const isCompany = role === "COMPANY";

  return (
    <div className="shell">
      {/* 顶部导航：桌面一行、手机两行；整块 sticky，下滑不消失 */}
      <header className="nav">
        <div className="nav-inner">
          <div className="nav-row">
            <Link href="/" className="brand">
              <span className="brand-mark">学</span>
              <span className="brand-text">学业规划助手</span>
            </Link>
            <div className="nav-account">
              <span className="chip chip-brand">{isCompany ? "公司" : "学生"}</span>
              <a href="/api/auth/logout" className="nav-link">
                退出
              </a>
            </div>
          </div>
          <nav className="nav-links" aria-label="主导航">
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
        </div>
      </header>
      {children}
      <footer className="footer">
        学业规划助手 · 招生数据取自各校研究生院 2026 年复试线与报考录取公示（核对日期 2026-12-10），
        每条可点开来源；未核对的记录会标「待核对」
      </footer>
    </div>
  );
}
