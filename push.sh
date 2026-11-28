#!/bin/bash
# 配置远程后一键推送：push.sh <github用户名> <仓库名>
# 默认仓库名 daily-financial-analysis（仓库显示名与描述用“每日金融分析”）
set -e
cd "$(dirname "$0")"
U="$1"; R="${2:-daily-financial-analysis}"
git remote remove origin >/dev/null 2>&1 || true
git remote add origin "https://github.com/$U/$R.git"
git branch -M main
git push -u origin main
