#!/bin/bash
# 我的影像室 macOS 启动脚本：双击运行，关闭窗口即停止服务。
cd "$(dirname "$0")" || exit 1

echo "=========================================="
echo "  我的影像室（macOS 离线版）"
echo "=========================================="
echo

if [ ! -f "runtime/node" ]; then
  echo "[错误] 缺少 runtime/node，请确认压缩包已完整解压。"
  echo
  read -n 1 -s -r -p "按任意键关闭窗口..."
  exit 1
fi

if [ ! -f "dist/index.html" ]; then
  echo "[错误] 缺少前端页面文件，请确认压缩包已完整解压。"
  echo
  read -n 1 -s -r -p "按任意键关闭窗口..."
  exit 1
fi

# 从浏览器下载的包会带隔离属性，首次运行可能被 Gatekeeper 拦住。
if xattr -p com.apple.quarantine "runtime/node" >/dev/null 2>&1; then
  echo "[提示] 若系统提示“无法验证开发者”，请在终端执行一次："
  echo "  xattr -dr com.apple.quarantine \"$(pwd)\""
  echo "  或右键点击本文件，选择“打开”。"
  echo
fi

echo "正在启动本地服务，浏览器会自动打开实际端口..."
echo "如果浏览器没有自动打开，请查看下方“监听地址”。"
echo "关闭本窗口即可停止服务。"
echo

chmod +x "runtime/node" 2>/dev/null
"runtime/node" "dist-server/server/index.js"
status=$?

if [ "$status" -ne 0 ]; then
  echo
  echo "[错误] 服务异常退出（退出码 $status），请查看上方提示。"
  echo "日志位置：$(pwd)/data/logs/server.log"
  echo
  read -n 1 -s -r -p "按任意键关闭窗口..."
fi
