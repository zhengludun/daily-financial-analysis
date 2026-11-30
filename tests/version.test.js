'use strict';
/* 版本号一致性检查：VERSION 是唯一来源，manifest、构建产物、页面显示都要跟它一致。
   纯静态、零依赖，只用 Node 内置 test runner。 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ver = read('VERSION').trim();

describe('版本号一致性', () => {
  it('VERSION 是 x.y.z 形式', () => {
    assert.match(ver, /^\d+\.\d+\.\d+$/);
  });

  it('AndroidManifest 的 versionName 与 VERSION 一致', () => {
    const m = read('android/AndroidManifest.xml').match(/android:versionName="([^"]+)"/);
    assert.ok(m, 'manifest 里找不到 versionName');
    assert.equal(m[1], ver);
  });

  it('AndroidManifest 的 versionCode 是正整数', () => {
    const m = read('android/AndroidManifest.xml').match(/android:versionCode="(\d+)"/);
    assert.ok(m);
    assert.ok(parseInt(m[1], 10) > 0);
  });

  it('带版本号的产物副本存在且与主产物一致', () => {
    const plain = read('每日金融分析.html');
    const copy = read(`每日金融分析-v${ver}.html`);
    assert.equal(copy, plain);
  });

  it('网页版产物没有漏替换的占位符', () => {
    assert.ok(!read('每日金融分析.html').includes('__VER__'));
  });
});
