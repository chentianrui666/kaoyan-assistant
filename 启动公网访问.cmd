@echo off
title 考研助手 - 公网访问
cd /d "%~dp0"

echo ============================================
echo   考研助手 公网访问
echo ============================================
echo.

curl -s -m 3 -o nul http://localhost:3000/api/health
if errorlevel 1 goto NOSERVER

echo [1/2] 本机服务正常
echo [2/2] 正在建立公网隧道，约 10 秒...
echo.
node scripts\tunnel.mjs 3000

echo.
echo 隧道已退出。按任意键关闭窗口。
pause >nul
exit /b 0

:NOSERVER
echo [x] 3000 端口没有服务在跑。
echo.
echo     请先另开一个窗口，在项目目录执行：
echo         npm start
echo.
echo     等出现 Ready 字样后，再双击本文件。
echo.
pause >nul
exit /b 1
