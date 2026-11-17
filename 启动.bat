@echo off
chcp 65001 >nul
cd /d %~dp0
if not exist node_modules (
  echo 首次运行，正在安装依赖...
  call npm install
)
call npx vite build
start "" http://127.0.0.1:5178
call npx tsx src/server/index.ts
pause
