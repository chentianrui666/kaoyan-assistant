import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "考研助手 · 长周期成长管理",
  description:
    "面向二本、民办院校学生的考研成长管理系统：定方向、拆任务、留证据、出经历卡。",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
