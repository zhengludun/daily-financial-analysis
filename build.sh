#!/bin/bash
# 一键构建：拉行情 → 生成网页版 → 生成桌面版 → 提交 git
set -e
cd "$(dirname "$0")"
python3 /tmp/fetch_q.py
(cd src && python3 build_wb4.py)
(cd okx-studio && python3 scripts/build-app.py)
git add -A
git commit -m "${1:-更新 $(date '+%Y-%m-%d %H:%M')}" >/dev/null 2>&1 || echo "无改动"
if git remote get-url origin >/dev/null 2>&1; then git push -q origin HEAD; echo "已推送"; else echo "未配置远程，仅本地提交"; fi
