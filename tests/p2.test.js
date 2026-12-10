'use strict';
/* v4.12 发布序列骨架新鲜度：真实发布时间序、骨架压力、生成避让、软提示不阻断、诊断榜。
   运行：node --test tests/p2.test.js */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./lib/harness');

describe('发布时间序 postTimeSeq', () => {
  let A;
  beforeEach(() => { A = loadApp().__app; });

  it('按日期升序，同日保持原数组顺序，手动稿无 id 也不丢', () => {
    A.S.posts = [
      { t: '乙', d: '2026-12-02' },
      { t: '甲', d: '2026-12-01' },
      { t: '丙', d: '2026-12-02' },
      { t: '无日期', d: '' },
    ];
    const seq = A.postTimeSeq().map(p => p.t);
    assert.deepEqual(seq, ['无日期', '甲', '乙', '丙']);
  });

  it('空标题和非字符串被过滤', () => {
    A.S.posts = [{ t: '有效', d: '2026-12-01' }, { t: '', d: '2026-12-02' }, { d: '2026-12-03' }];
    assert.deepEqual(A.postTimeSeq().map(p => p.t), ['有效']);
  });
});

describe('骨架压力 postSkelPressure', () => {
  let A;
  beforeEach(() => { A = loadApp().__app; });

  const sameFam = ['先看成本，再看BTC', '先看凭证，再看ETH', '先看排队，再看ZEC'];

  it('近窗出现过给 warn，相邻或达到软上限+1 给 bad', () => {
    A.S.posts = [
      { t: sameFam[0], d: '2026-12-01' },
      { t: '完全不同的另一个标题结构在这里', d: '2026-12-02' },
    ];
    const sk = A.titleSkeleton(sameFam[1]);
    const one = A.postSkelPressure(sameFam[1]);
    assert.equal(one.count, 1);
    assert.equal(one.lastSame, false);
    assert.equal(one.level, 'warn');

    /* 近窗已有 3 个同族：count=3 >= SOFT+1，bad */
    A.S.posts = sameFam.map((t, i) => ({ t, d: '2026-12-0' + (i + 1) }));
    const many = A.postSkelPressure('先看流动性，再看AAVE');
    assert.equal(many.count, 3);
    assert.equal(many.level, 'bad');
    assert.ok(sk);
  });

  it('prevTitle（同批上一篇）覆盖相邻判断，即使历史窗口没有', () => {
    const r = A.postSkelPressure('先看成本，再看BTC', [], '先看凭证，再看ETH');
    assert.equal(r.lastSame, true);
    assert.equal(r.level, 'bad');
  });

  it('全新骨架为 ok', () => {
    const r = A.postSkelPressure('一个从未出现过的独特长标题XYZ', ['#C#的#K#你算过吗'], '别的上一篇标题');
    assert.equal(r.level, 'ok');
    assert.equal(r.lastSame, false);
  });
});

describe('makeTitle 参考发布序列', () => {
  let A;
  beforeEach(() => { A = loadApp().__app; });
  const coins = ['BTC', 'ETH', 'SOL'];

  it('与发布上一篇同骨架的候选被硬跳过（不传第5参时行为不变）', () => {
    const target = A.titleSkeleton('先看成本，再看BTC');
    for (let i = 0; i < 30; i++) {
      const cat = ['A', 'B', 'C'][i % 3];
      const t = A.makeTitle(cat, coins, [], undefined, [target]);
      assert.notEqual(A.titleSkeleton(t), target, '第 ' + i + ' 次仍返回发布上一篇骨架：' + t);
    }
  });

  it('发布近窗某骨架过载时仍能正常出稿，不带序号后缀', () => {
    const crowded = A.titleSkeleton('先看成本，再看BTC');
    const postSk = new Array(6).fill(crowded);
    for (let i = 0; i < 10; i++) {
      const t = A.makeTitle('B', coins, [], undefined, postSk);
      assert.ok(t && t.length >= 6);
      assert.ok(!/（\d+）$/.test(t));
    }
  });

  it('旧的四参调用方式不受影响', () => {
    const t = A.makeTitle('A', coins, [], undefined);
    assert.ok(typeof t === 'string' && t.length >= 6);
  });
});

describe('checkArticle 软提示不阻断', () => {
  let A;
  beforeEach(() => { A = loadApp().__app; });

  it('psk 字段存在；与上一篇同框架时 all 不因此变 false', () => {
    const it = A.planBatch(1)[0];
    const r1 = A.checkArticle(it);
    assert.ok(r1.psk && typeof r1.psk.count === 'number');
    assert.ok(['ok', 'warn', 'bad'].includes(r1.psk.level));

    const r2 = A.checkArticle(it, { title: it.title, coins: [] });
    assert.equal(r2.psk.lastSame, true);
    assert.equal(r2.psk.level, 'bad');
    /* 软信号不进 all：同一篇的硬指标结论不变 */
    assert.equal(r2.all, r1.all);
    assert.equal(r2.all, true, '本地合格稿应通过硬指标');
  });
});

describe('诊断榜 postSkelTop', () => {
  let A;
  beforeEach(() => { A = loadApp().__app; });

  it('只列近窗 ≥2 次的骨架并按次数倒序', () => {
    A.S.posts = [
      { t: '先看成本，再看BTC', d: '2026-12-01' },
      { t: '先看凭证，再看ETH', d: '2026-12-02' },
      { t: '你手里的BTC，机制到底算谁的', d: '2026-12-03' },
    ];
    const top = A.postSkelTop(40);
    assert.equal(top.length, 1);
    assert.equal(top[0].n, 2);
    assert.ok(top[0].t.includes('先看'));
  });

  it('窗口参数生效：只统计最近 n 篇', () => {
    A.S.posts = [
      { t: '先看成本，再看BTC', d: '2026-12-01' },
      { t: '先看凭证，再看ETH', d: '2026-12-02' },
      { t: '独特标题甲在这里', d: '2026-12-03' },
      { t: '独特标题乙在这里', d: '2026-12-04' },
    ];
    /* 最近 2 篇是两个独特标题，同族已滑出窗口 */
    assert.equal(A.postSkelTop(2).length, 0);
    assert.equal(A.postSkelTop(40).length, 1);
  });
});

describe('planBatch 端到端避让最新发布框架', () => {
  let A;
  beforeEach(() => { A = loadApp().__app; });

  it('新一批第一篇不与台账最新一篇同骨架', () => {
    A.S.posts.push({ t: '先看成本，再看BTC', d: '2026-12-31', c: ['BTC'] });
    const target = A.titleSkeleton('先看成本，再看BTC');
    const items = A.planBatch(3);
    assert.ok(items.length >= 1);
    assert.notEqual(A.titleSkeleton(items[0].title), target);
  });
});
