# 每日金融分析 · OKX 写稿工作台

一个自己用的写稿台子：把「排稿、写正文、配价格、查重、入库、复制发布」这条流水线塞进一个单文件网页；桌面版再把它做成本机软件，数据不外传。

<img src="okx-studio/assets/icon.png" width="88" alt="图标">

## 为什么要做

在 OKX 币种评论区发稿，靠正文里的 `$币种` 标签拿流量激励。一篇稿子 400–480 字、固定 3 个币、价格得是当下的，还得绕开一堆会被平台拦的词。手工一篇十几分钟，一天要发十几篇。

这个工具管的就是这条流水线：

- **开一批** —— 按行情和轮换规则排出这批写哪几个币、谁当主角、用什么标题
- **写正文** —— 调模型按模板成文，字数卡在 400–480，机制讲满，价格只作段尾注脚
- **查重** —— 新标题跟历史 210 条标题比对，撞了自动重写
- **入库** —— 挑中的进成稿库，「今日已发」份数跟着涨，分母是每日目标
- **读图** —— 行情 App 截图丢进去，自动认成一行一行的币种和价格
- **复制** —— 单篇只复制不入库，「全部入库」批量收完自动清空本批

## 技术栈

| 部分 | 做法 |
| --- | --- |
| 网页版 | 单个 HTML，原生 JS，无框架无构建，双击就能开 |
| 桌面版 | Electron，数据落本地 JSON，Key 用 `safeStorage` 加密 |
| 截图识别 | 优先让模型直接读整张图，没配 Key 才退回本地 tesseract |
| 行情 | Binance / Gate 公开接口，32 个币 |
| 模型 | DeepSeek，Key 自己填，只存本机 |

## 目录

```
OKX写稿工作台.html      网页版成品（文件名沿用早期命名）
src/wb4_template.html   网页版模板源
src/build_wb4.py        模板 → 成品，自包含
src/titles_used.txt     历史标题黑名单，查重用
okx-studio/             Electron 桌面工程
  electron/             主进程、存储、OCR
  app/index.html        桌面版页面（由模板生成）
  assets/               图标、OCR 语言包、Windows OCR 脚本
build.sh                一条命令构建并提交
```

## 跑起来

网页版：直接用浏览器打开 `OKX写稿工作台.html`，在设置里填自己的 Key。

桌面版：

```bash
cd okx-studio
npm install --registry=https://registry.npmmirror.com
npm start
```

改前端不要直接改成品的 HTML，改 `src/wb4_template.html`，然后：

```bash
cd src && python3 build_wb4.py                    # 出网页版
cd ../okx-studio && python3 scripts/build-app.py  # 同步桌面版
```

## 数据在哪

- 网页版：浏览器 localStorage
- 桌面版：`%APPDATA%\okx-studio\data\`（macOS/Linux 在 `~/.config/okx-studio/data/`）
- 台账 `store.json` 里 Key 存空串，真 Key 在 `secret.bin`，机器绑定；`backups/` 每天一份，留 14 天

## 几点说明

- 个人自用工具，不是面向所有人的产品，按钮位置是按自己习惯摆的
- Windows 包没有签名，第一次打开会弹未知开发者提示
- 行情和价格来自公开接口，发布前自己再看一眼盘面

---

更新时间 2026-11-29
