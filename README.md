# 每日金融分析 · OKX 写稿工作台

- `OKX写稿工作台.html`：网页版单文件工作台（发布到 doubao-html）
- `src/`：生成网页版的模板与构建脚本（`wb4_template.html` + `build_wb4.py`）
- `okx-studio/`：Electron 桌面工程（`npm install && npm start`）

## 构建

```bash
python3 /tmp/fetch_q.py          # 拉 32 币行情到 /tmp/q32.json
cd src && python3 build_wb4.py   # 生成 ../OKX写稿工作台.html
cd ../okx-studio && python3 scripts/build-app.py   # 生成桌面版 app/index.html
```

## 发布

```bash
cd . && lark-cli apps +deploy --file-path ./OKX写稿工作台.html --app-id app_17jvpp0pbrg
```
