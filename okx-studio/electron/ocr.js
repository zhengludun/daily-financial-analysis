const path = require('path');
const os = require('os');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { utilityProcess } = require('electron');

function dataUrlToBuffer(dataUrl) {
  const idx = String(dataUrl).indexOf(',');
  return Buffer.from(idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl, 'base64');
}

/* ---------- 方案一：Windows 系统 OCR（零依赖、质量高） ---------- */
function recognizeWin(buffer) {
  const ps1 = path.join(__dirname, '..', 'assets', 'ocr-win.ps1');
  if (!fs.existsSync(ps1)) throw new Error('ocr-win.ps1 missing');
  const tmp = path.join(os.tmpdir(), 'okx-ocr-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.png');
  fs.writeFileSync(tmp, buffer);
  try {
    const out = execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', ps1, '-Path', tmp
    ], { windowsHide: true, timeout: 45000, maxBuffer: 10 * 1024 * 1024 });
    const text = Buffer.from(out).toString('utf8').replace(/\r/g, '\n').trim();
    if (!text) throw new Error('EMPTY');
    return { text, confidence: 100, engine: 'windows' };
  } finally {
    try { fs.unlinkSync(tmp); } catch (e) {}
  }
}

/* ---------- 方案二：内置 tesseract，跑在独立 Node 子进程 ---------- */
let child = null;
let seq = 0;
const pending = new Map();

function startChild() {
  const script = path.join(__dirname, 'ocr-worker.js');
  child = utilityProcess.fork(script, [], { stdio: 'pipe' });
  child.on('message', (msg) => {
    const id = msg && msg.id;
    if (!id) return;
    const fn = pending.get(id);
    if (fn) { pending.delete(id); fn(msg); }
  });
  child.on('exit', () => {
    child = null;
    for (const [, fn] of pending) fn({ text: '', error: 'ocr worker exited' });
    pending.clear();
  });
  if (child.stdout) child.stdout.on('data', (d) => console.log('[ocr-worker]', d.toString().trim()));
  if (child.stderr) child.stderr.on('data', (d) => console.error('[ocr-worker]', d.toString().trim()));
}

function askChild(dataUrl, timeoutMs) {
  return new Promise((resolve) => {
    if (!child) startChild();
    const id = ++seq;
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({ text: '', error: 'timeout' });
    }, timeoutMs || 60000);
    pending.set(id, (msg) => { clearTimeout(timer); resolve(msg); });
    try {
      child.postMessage({ id, dataUrl });
    } catch (e) {
      clearTimeout(timer);
      pending.delete(id);
      resolve({ text: '', error: String((e && e.message) || e) });
    }
  });
}

async function recognize(dataUrl, opts) {
  const preferWin = process.platform === 'win32';
  if (preferWin) {
    try {
      const r = recognizeWin(dataUrlToBuffer(dataUrl));
      if (r.text) return r;
    } catch (e) {
      console.warn('[ocr] windows ocr failed:', e.message);
    }
  }
  const r = await askChild(dataUrl, (opts && opts.timeoutMs) || 60000);
  return r;
}

function dispose() {
  if (child) { try { child.kill(); } catch (e) {} child = null; }
}

module.exports = { recognize, dispose };
