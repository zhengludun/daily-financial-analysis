#!/bin/bash
# 跑全部自动测试（零依赖，只用 Node 内置 test runner）
set -e
cd "$(dirname "$0")"
node --test unit.test.js api.test.js risk.test.js ab.test.js title.test.js flow.test.js fit.test.js imp.test.js p0.test.js p1.test.js p2.test.js android-bridge.test.js version.test.js
# 风险词分级 + 正文句式退避（自定义 runner，不走 node --test）
node content.test.js
