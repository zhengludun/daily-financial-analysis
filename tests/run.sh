#!/bin/bash
# 跑全部自动测试（零依赖，只用 Node 内置 test runner）
set -e
cd "$(dirname "$0")"
node --test unit.test.js api.test.js risk.test.js ab.test.js title.test.js android-bridge.test.js version.test.js
