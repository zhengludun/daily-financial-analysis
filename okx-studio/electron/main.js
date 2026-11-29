const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, dialog, safeStorage, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const Store = require('./store');
const ocr = require('./ocr');

let win = null;
let tray = null;
let store = null;
let quitting = false;

const ASSETS = path.join(__dirname, '..', 'assets');
const SECRET_BIN = path.join(app.getPath('userData'), 'secret.bin');
const SECRET_PLAIN = path.join(app.getPath('userData'), 'secret.key');

function readSecret() {
  try {
    if (fs.existsSync(SECRET_BIN)) {
      const buf = fs.readFileSync(SECRET_BIN);
      if (safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(buf);
      return buf.toString('utf8');
    }
    if (fs.existsSync(SECRET_PLAIN)) return fs.readFileSync(SECRET_PLAIN, 'utf8');
  } catch (e) {}
  return '';
}

function writeSecret(v) {
  try {
    if (!v) {
      for (const f of [SECRET_BIN, SECRET_PLAIN]) {
        try { fs.unlinkSync(f); } catch (e) {}
      }
      return;
    }
    if (safeStorage.isEncryptionAvailable()) {
      fs.writeFileSync(SECRET_BIN, safeStorage.encryptString(v));
      try { fs.unlinkSync(SECRET_PLAIN); } catch (e) {}
    } else {
      fs.writeFileSync(SECRET_PLAIN, v, { mode: 0o600 });
    }
  } catch (e) {
    console.error('[secret]', e.message);
  }
}

// 落盘前把 key 抽出来单独加密，内存里再注入回去
function scrubSecret(raw) {
  if (typeof raw !== 'string') return raw;
  try {
    const o = JSON.parse(raw);
    if (o && o.settings && o.settings.key) {
      writeSecret(o.settings.key);
      o.settings.key = '';
    }
    return JSON.stringify(o);
  } catch (e) {
    return raw;
  }
}

function injectSecret(raw) {
  if (typeof raw !== 'string') return raw;
  try {
    const o = JSON.parse(raw);
    if (o && o.settings) {
      const k = readSecret();
      if (k) o.settings.key = k;
    }
    return JSON.stringify(o);
  } catch (e) {
    return raw;
  }
}

// 自定义 app:// 协议：让页面里的 fetch / Web Worker / wasm 能正常读取本地资源
protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
}]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    const ROOT = path.join(__dirname, '..');
    protocol.handle('app', (req) => {
      let p;
      try {
        p = decodeURIComponent(new URL(req.url).pathname);
      } catch (e) {
        return new Response('bad request', { status: 400 });
      }
      const full = path.normalize(path.join(ROOT, p));
      if (!full.startsWith(ROOT)) return new Response('forbidden', { status: 403 });
      return net.fetch('file://' + full);
    });

    store = new Store(app.getPath('userData'));
    store.load();
    store.backupDaily();
    createWindow();
    createTray();
    setInterval(() => store.backupDaily(), 6 * 60 * 60 * 1000);
  });

  app.on('window-all-closed', (e) => {
    // 托盘常驻：不随窗口关闭退出
    e.preventDefault();
  });

  app.on('before-quit', () => {
    quitting = true;
    if (store) store.flush();
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 860,
    minWidth: 900,
    minHeight: 660,
    backgroundColor: '#0d1114',
    title: 'OKX 写稿工作台',
    icon: path.join(ASSETS, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      // 本地页面直连模型 API：file:// 下 Origin 为 null，关掉同源限制避免被服务端拒绝
      webSecurity: false
    }
  });

  win.loadURL('app://local/app/index.html');

  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

function createTray() {
  let img = nativeImage.createFromPath(path.join(ASSETS, 'icon.png'));
  if (!img.isEmpty()) img = img.resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('OKX 写稿工作台');
  const menu = Menu.buildFromTemplate([
    { label: '打开工作台', click: () => { if (win) { win.show(); win.focus(); } } },
    { type: 'separator' },
    { label: '数据目录', click: () => { require('electron').shell.openPath(app.getPath('userData')); } },
    { type: 'separator' },
    { label: '退出', click: () => { quitting = true; app.quit(); } }
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => { if (win) { win.show(); win.focus(); } });
}

ipcMain.on('store:all', (e) => {
  const all = Object.assign({}, store ? store.all() : {});
  if (all['okxwb_v4']) all['okxwb_v4'] = injectSecret(all['okxwb_v4']);
  e.returnValue = all;
});

ipcMain.handle('store:set', (e, key, value) => {
  if (!store) return;
  store.set(key, key === 'okxwb_v4' ? scrubSecret(value) : value);
});

ipcMain.handle('store:clear', () => {
  if (store) store.clear();
});

ipcMain.handle('ocr:run', async (e, dataUrl) => {
  return await ocr.recognize(dataUrl);
});

ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  dataDir: app.getPath('userData')
}));

ipcMain.handle('app:saveText', async (e, name, text) => {
  const safeName = String(name || 'okx导出.txt').replace(/[\\/:*?"<>|]/g, '_');
  const r = await dialog.showSaveDialog(win, {
    title: '导出',
    defaultPath: path.join(app.getPath('documents'), safeName),
    filters: [
      { name: 'CSV', extensions: ['csv'] },
      { name: '文本', extensions: ['txt'] },
      { name: 'JSON', extensions: ['json'] }
    ]
  });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  try {
    fs.writeFileSync(r.filePath, String(text == null ? '' : text), 'utf8');
    return { ok: true, path: r.filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('app:export', async () => {
  if (!store) return { ok: false, error: 'no store' };
  const stamp = new Date().toISOString().slice(0, 10);
  const r = await dialog.showSaveDialog(win, {
    title: '导出备份',
    defaultPath: path.join(app.getPath('documents'), 'okx备份-' + stamp + '.json'),
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  try {
    store.flush();
    fs.copyFileSync(store.file, r.filePath);
    return { ok: true, path: r.filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});
