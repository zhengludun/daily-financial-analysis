'use strict';
/* 静态检查：通过 addJavascriptInterface 注入的类，其暴露给 JS 的 public 方法
   必须标注 @JavascriptInterface，否则真机上方法在 JS 里是 undefined（导出无反应）。
   纯静态、零依赖，只用 Node 内置 test runner。 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const JAVA = path.join(__dirname, '..', 'android', 'src',
  'com', 'luke', 'dailyfinance', 'MainActivity.java');

/* 字符级状态机去掉注释与字符串，正确处理转义，避免花括号/引号干扰配对 */
function stripComments(src) {
  let out = '', i = 0, n = src.length;
  while (i < n) {
    const c = src[i], c2 = src[i + 1];
    if (c === '/' && c2 === '/') { i += 2; while (i < n && src[i] !== '\n') i++; }
    else if (c === '/' && c2 === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; out += ' '; }
    else if (c === '"' || c === "'") {
      const q = c; i++;
      while (i < n && src[i] !== q) { if (src[i] === '\\') i++; i++; }
      i++; out += q + q;
    } else { out += c; i++; }
  }
  return out;
}

/* 返回 [{name, bodyStart, bodyEnd}]：类名与类体花括号区间 */
function classes(src) {
  const out = [];
  const re = /\bclass\s+(\w+)/g;
  let m;
  while ((m = re.exec(src))) {
    let i = src.indexOf('{', m.index);
    let depth = 0, j = i;
    for (; j < src.length; j++) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}') { depth--; if (depth === 0) break; }
    }
    out.push({ name: m[1], head: m.index, bodyStart: i, bodyEnd: j });
  }
  return out;
}

/* 列出类体「直接」声明的 public 方法（深度为类体第一层），
   跳过匿名内部类里的方法：[{name, isCtor, hasAnnotation}] */
function methods(src, cls) {
  const body = src.slice(cls.bodyStart, cls.bodyEnd);
  const lines = body.split('\n');
  const out = [];
  let depth = 0, pendingAnnotations = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (depth === 1 && line.startsWith('@')) {
      pendingAnnotations.push(line);
    } else if (depth === 1) {
      const mm = line.match(/public\s+(?:static\s+)?(?:[\w<>\[\],.?]+(?:\s+[\w<>\[\],.?]+)*?)\s+(\w+)\s*\(/);
      if (mm) {
        out.push({
          name: mm[1],
          isCtor: mm[1] === cls.name,
          hasAnnotation: pendingAnnotations.some(a => a.startsWith('@JavascriptInterface')),
        });
        pendingAnnotations = [];
      } else if (line && !line.startsWith('@')) {
        pendingAnnotations = [];
      }
    }
    for (const ch of line) { if (ch === '{') depth++; else if (ch === '}') depth--; }
  }
  return out;
}

describe('安卓 JavascriptInterface 静态检查', () => {
  const raw = fs.readFileSync(JAVA, 'utf8');
  const src = stripComments(raw);

  it('至少注入了一个桥接类', () => {
    const injected = [...src.matchAll(/addJavascriptInterface\(\s*new\s+(\w+)\s*\(/g)].map(m => m[1]);
    assert.ok(injected.length > 0);
  });

  it('注入类的每个 public 方法都带 @JavascriptInterface', () => {
    const injected = [...src.matchAll(/addJavascriptInterface\(\s*new\s+(\w+)\s*\(/g)].map(m => m[1]);
    const all = classes(src);
    const missing = [];
    for (const name of injected) {
      const cls = all.find(c => c.name === name);
      assert.ok(cls, `找不到被注入的类 ${name}`);
      for (const meth of methods(src, cls)) {
        if (meth.isCtor) continue;
        if (!meth.hasAnnotation) missing.push(`${name}.${meth.name}`);
      }
    }
    assert.equal(missing.join(', '), '');
  });
});
