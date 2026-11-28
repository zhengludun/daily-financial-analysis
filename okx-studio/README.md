# OKX 写稿工作台 · 桌面版

把网页版工作台（`../OKX写稿工作台.html`）装进 Electron，做成本机软件：数据存本地、Key 加密落盘、托盘常驻、截图识别走本机。

---

## 一、直接用（Windows 免安装版）

拿到 `OKX写稿工作台-win-x64.zip` 后：

1. 解压到任意目录（建议 `D:\OKX写稿工作台`，别放 C 盘根目录）
2. 双击 `OKX写稿工作台.exe`
3. 首次启动会在右下角托盘留一个图标，关窗口不会退出，点托盘「退出」才真关

数据位置：`%APPDATA%\okx-studio\data\`

- `store.json` 台账、成稿库、设置（Key 存的是空串，真 Key 不在里面）
- `secret.bin` / `secret.key` 加密后的 Key
- `backups\` 每天一份备份，保留 14 份

> 未签名，Windows 可能弹「未知开发者」提示，点「更多信息 → 仍要运行」。

---

## 二、开发模式

```bash
npm install --registry=https://registry.npmmirror.com
npm start
```

---

## 三、自己出 Windows 安装包（带图标、安装向导）

在 Windows 机器上（需要 Node 18+，本机已装 Node 22）：

```bash
npm install --registry=https://registry.npmmirror.com
set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npm run dist
```

产物：`dist\OKX写稿工作台 Setup 0.1.0.exe`

安装包特性：可选安装目录、单用户安装、桌面快捷方式、卸载入口。

---

## 四、目录结构

```
okx-studio/
├─ package.json           # Electron 配置 + 打包配置
├─ app/index.html         # 工作台页面（由 scripts/build-app.py 生成，别手改）
├─ electron/
│  ├─ main.js             # 主进程：窗口、托盘、app:// 协议、IPC
│  ├─ preload.js          # 渲染进程桥（存储 + OCR）
│  ├─ store.js            # JSON 原子写入 + 每日备份 + Key 加密
│  ├─ ocr.js              # OCR 调度：Windows 系统 OCR 优先，失败转内置引擎
│  └─ ocr-worker.js       # 独立子进程里跑 tesseract，喂本地语言包
├─ assets/
│  ├─ icon.png / icon.ico / icon-256.png
│  ├─ ocr-win.ps1         # 调 Windows.Media.Ocr
│  └─ langs/              # chi_sim.traineddata(2.4M fast) + eng.traineddata
└─ scripts/build-app.py   # 网页版 HTML → 桌面版页面
```

---

## 五、改前端代码的正确姿势

前端**不要直接改 `app/index.html`**，它每次构建都会被覆盖。正确顺序：

1. 改工作台模板 `wb4_template.html`（在 agent 工作区）
2. `python3 build_wb4.py` → 生成 `../OKX写稿工作台.html`（网页版，可直接发布）
3. `python3 scripts/build-app.py` → 从网页版生成 `app/index.html`（桌面版）

`build-app.py` 做两件事：把 `localStorage.` 换成 `LS.`；注入存储桥（桌面走 IPC，浏览器自动降级 localStorage）。同一份页面两边都能跑。

---

## 六、OCR 两条路

| 环境 | 路径 | 速度 |
|---|---|---|
| Windows | `Windows.Media.Ocr`（系统自带，中文质量好） | 单行 < 0.5s |
| Windows 系统 OCR 失败 / 非 Windows | 独立 Node 子进程跑 tesseract + 本地语言包 | 单行 1–2s |

子进程用 Electron `utilityProcess.fork` 启动，不继承主进程参数，避免 tesseract 在 Electron 里挂起的老问题。

语言包走本机 `127.0.0.1` 临时 HTTP 服务喂给 tesseract（它只认绝对 URL），端口随机、只读、只允许 `assets/langs` 目录。

**实测**：800×1200 截图切 4 行，2.0 秒识别完，中文标题全对，置信度 92。

---

## 七、已知限制

- 免安装版 exe 是 Electron 默认图标（交叉编译跳过 exe 改写）；用 `npm run dist` 出的安装包才有自定义图标
- 未代码签名，首次运行有 SmartScreen 提示
- OCR 行切分参数（顶部偏移 / 行数）需要对着一张截图拖滑块对齐，换一套截图规格要重调
- 安装包约 100–110MB（Electron 全量运行时）

---

## 八、排错

- **启动白屏**：删 `%APPDATA%\okx-studio\data\store.json` 重试（先备份）
- **托盘图标不见了**：`任务管理器` 里结束 `OKX写稿工作台`，重新打开
- **OCR 一直转圈**：确认 `assets\langs\chi_sim.traineddata` 存在；Windows 上先看系统语言包有没有中文 OCR 组件
