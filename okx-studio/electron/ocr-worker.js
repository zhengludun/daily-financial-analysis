const path = require('path');
const fs = require('fs');
const http = require('http');
const { createWorker } = require('tesseract.js');

const LANGS = path.join(__dirname, '..', 'assets', 'langs');

let wp = null;
let langServer = null;

/* tesseract.js 在 Node 下只吃绝对 URL，这里起一个只读本机小服务喂语言包 */
function startLangServer() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const name = decodeURIComponent(String(req.url || '').split('/').pop() || '');
      if (!/^[A-Za-z0-9._-]+$/.test(name)) { res.statusCode = 400; res.end('bad'); return; }
      const file = path.join(LANGS, name);
      if (!file.startsWith(LANGS) || !fs.existsSync(file)) { res.statusCode = 404; res.end('nf'); return; }
      res.setHeader('content-type', 'application/octet-stream');
      fs.createReadStream(file).pipe(res);
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => resolve(srv.address().port));
  });
}

async function getWorker() {
  if (wp) return wp;
  if (!langServer) {
    const port = await startLangServer();
    langServer = 'http://127.0.0.1:' + port;
    console.log('[ocr-worker] lang server on', langServer);
  }
  wp = await createWorker('chi_sim+eng', 1, {
    langPath: langServer,
    gzip: false,
    cachePath: LANGS,
    cacheMethod: 'none',
    logger: () => {},
    errorHandler: (e) => console.error('[ocr-worker] err', e && e.message ? e.message : e)
  });
  return wp;
}

process.parentPort.on('message', async (e) => {
  const msg = e.data || {};
  const id = msg.id;
  try {
    const b64 = String(msg.dataUrl || '').split(',')[1] || '';
    const buf = Buffer.from(b64, 'base64');
    const w = await getWorker();
    const r = await w.recognize(buf);
    process.parentPort.postMessage({
      id,
      text: (r.data && r.data.text) || '',
      confidence: Math.round((r.data && r.data.confidence) || 0),
      engine: 'tesseract'
    });
  } catch (err) {
    process.parentPort.postMessage({ id, text: '', error: String((err && err.message) || err) });
  }
});

process.parentPort.postMessage({ ready: true });
