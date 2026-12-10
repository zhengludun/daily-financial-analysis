'use strict';
/* 降AI A/B 实验与字数口径测试：不触网。
   覆盖 50/50 分流、比例边界、成稿打标、分组对照统计与新字数口径。
   运行：node --test tests/ab.test.js */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./lib/harness');

describe('降AI A/B 分流', () => {
  let ctx, A;
  beforeEach(() => { ctx = loadApp(); A = ctx.__app; });

  it('默认降AI比例为 0.5', () => {
    assert.equal(A.S.settings.humanRatio, 0.5);
  });

  it('一批 10 篇按 50% 恰好 5 篇降AI、5 篇原版，且每篇都带布尔标志', () => {
    const items = A.planBatch(10);
    const humanN = items.filter(x => x.human === true).length;
    assert.equal(humanN, 5);
    assert.equal(items.filter(x => x.human === false).length, 5);
    assert.ok(items.every(x => typeof x.human === 'boolean'));
  });

  it('比例 0 时全部走原版，比例 1 时全部降AI', () => {
    A.S.settings.humanRatio = 0;
    assert.ok(A.planBatch(8).every(x => x.human === false));
    A.S.settings.humanRatio = 1;
    assert.ok(A.planBatch(8).every(x => x.human === true));
  });

  it('比例 30% 时一批 10 篇有 3 篇降AI', () => {
    A.S.settings.humanRatio = 0.3;
    assert.equal(A.planBatch(10).filter(x => x.human).length, 3);
  });

  it('成稿入库时 human 标志被记录', () => {
    A.corpusAdd({ title: 'AB测试标题甲' + Date.now(), body: 'x', coins: ['BTC'], cat: 'A', human: true, force: true }, true);
    A.corpusAdd({ title: 'AB测试标题乙' + Date.now(), body: 'x', coins: ['ETH'], cat: 'B', human: false, force: true }, true);
    const hit = A.S.corpus.find(c => c.t.includes('AB测试标题甲'));
    const plain = A.S.corpus.find(c => c.t.includes('AB测试标题乙'));
    assert.equal(hit.human, 1);
    assert.equal(plain.human, 0);
  });
});

describe('A/B 对照统计', () => {
  let ctx, A;
  beforeEach(() => { ctx = loadApp(); A = ctx.__app; });

  it('按降AI组/原版组分别统计篇数与平均流量（只计有流量的篇）', () => {
    A.S.corpus = [
      { t: 'h1', human: 1, v: 100 }, { t: 'h2', human: 1, v: 200 }, { t: 'h3', human: 1, v: 0 },
      { t: 'p1', human: 0, v: 50 }, { t: 'p2', human: 0, v: 150 },
    ];
    const st = A.humanABStats();
    assert.equal(st.human.n, 3);
    assert.equal(st.human.vn, 2);
    assert.equal(st.human.avg, 150); // (100+200)/2
    assert.equal(st.plain.n, 2);
    assert.equal(st.plain.avg, 100); // (50+150)/2
  });

  it('没有任何流量时平均为 0 而不是 NaN', () => {
    A.S.corpus = [{ t: 'x', human: 1, v: 0 }];
    const st = A.humanABStats();
    assert.equal(st.human.avg, 0);
    assert.equal(st.plain.avg, 0);
  });
});

describe('字数新口径', () => {
  let ctx, A;
  beforeEach(() => { ctx = loadApp(); A = ctx.__app; });

  it('常量：下限 400、上限 450、目标 425、压缩到 435', () => {
    assert.equal(A.MIN_CHARS, 400);
    assert.equal(A.MAX_CHARS, 450);
    assert.equal(A.TARGET_CHARS, 425);
    assert.equal(A.TRIM_TO, 435);
  });

  it('getRules 输出 400-450、目标 425，且不再出现旧上限 480', () => {
    const r = A.getRules();
    assert.ok(r.includes('400-450'));
    assert.ok(r.includes('目标 425'));
    assert.ok(!r.includes('480'));
  });

  it('降机器腔要求只在 HUMAN_STYLE，全局 STYLE 不含', () => {
    assert.ok(A.HUMAN_STYLE.includes('长短句交替'));
    assert.ok(A.HUMAN_STYLE.includes('首先'));
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'wb4_template.html'), 'utf8');
    const styleLine = src.match(/const STYLE='[^']*'/)[0];
    assert.ok(!styleLine.includes('长短句交替'));
    assert.ok(!styleLine.includes('去机器腔'));
  });
});
