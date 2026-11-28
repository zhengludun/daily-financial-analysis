'use strict';
/* 本地 mock 接口：零网络依赖，可编排响应。
   handler(url, body, nth) => { status, json } 或 { status, raw } */
const http = require('node:http');

function startMock(handler) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let chunks = '';
    req.on('data', c => { chunks += c; });
    req.on('end', () => {
      let body = null;
      try { body = chunks ? JSON.parse(chunks) : null; } catch (e) { body = chunks; }
      const nth = requests.filter(r => r.url === req.url).length;
      requests.push({ method: req.method, url: req.url, body });
      let out;
      try {
        out = handler(req.url, body, nth) || { status: 200, json: {} };
      } catch (e) {
        out = { status: 500, json: { error: { message: 'mock handler 异常: ' + e.message } } };
      }
      res.statusCode = out.status || 200;
      res.setHeader('Content-Type', 'application/json');
      if (out.raw !== undefined) res.end(out.raw);
      else res.end(JSON.stringify(out.json));
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        url: 'http://127.0.0.1:' + port,
        requests,
        close: () => new Promise(r => server.close(r)),
      });
    });
  });
}

/* 标准成功响应 */
function okReply(content, extra = {}) {
  return {
    status: 200,
    json: {
      id: 'mock',
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
      usage: { prompt_tokens: 100, completion_tokens: 80, total_tokens: 180 },
      ...extra,
    },
  };
}

function errReply(status, message) {
  return { status, json: { error: { message, code: 'mock_err' } } };
}

function emptyReply(finishReason) {
  return {
    status: 200,
    json: {
      choices: [{ index: 0, finish_reason: finishReason, message: { content: '' } }],
      usage: { total_tokens: 10 },
    },
  };
}

module.exports = { startMock, okReply, errReply, emptyReply };
