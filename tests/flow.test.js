/* 流量学习 + 备份文件名：用真实浏览数据校准选币/选分类/选标题，但不许垄断 */
const { test, describe, it } = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./lib/harness.js');

const dayOffset = n => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const p = x => String(x).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
};

describe('流量学习：日均 + 平滑 + 乘子封顶', () => {
  it('无流量数据时回落到中性，不报错', () => {
    const A = loadApp().__app;
    A.S.posts = [];
    const tr = A.coinTraffic();
    assert.equal(tr.mean, 0);
    assert.deepEqual(tr.mult, {});
    const w = A.weightCats();
    assert.ok(Math.abs(w.A + w.B + w.C - 1) < 0.01, '无数据也要归一');
    assert.equal(w.hasData, false);
  });

  it('高日均币乘子更大，且全部夹在 [MIN, MAX]', () => {
    const A = loadApp().__app;
    A.S.posts = [
      { c: ['BEAT'], v: 90000, d: dayOffset(2), cat: 'A' },
      { c: ['BEAT'], v: 80000, d: dayOffset(3), cat: 'A' },
      { c: ['BEAT'], v: 70000, d: dayOffset(4), cat: 'A' },
      { c: ['OP'], v: 3000, d: dayOffset(2), cat: 'B' },
      { c: ['OP'], v: 2000, d: dayOffset(3), cat: 'B' },
      { c: ['OP'], v: 2500, d: dayOffset(4), cat: 'B' }
    ];
    const tr = A.coinTraffic();
    assert.ok(tr.mult.BEAT > tr.mult.OP, 'BEAT 乘子应高于 OP');
    Object.values(tr.mult).forEach(m => {
      assert.ok(m >= A.COIN_MULT_MIN - 1e-9 && m <= A.COIN_MULT_MAX + 1e-9, '乘子越界: ' + m);
    });
  });

  it('单篇爆款不会把币带飞：平滑后仍受上限约束', () => {
    const A = loadApp().__app;
    const posts = [{ c: ['NEW'], v: 2000000, d: dayOffset(1), cat: 'A' }];
    for (let i = 0; i < 20; i++) posts.push({ c: ['OLD'], v: 20000, d: dayOffset(i % 10 + 1), cat: 'B' });
    A.S.posts = posts;
    const tr = A.coinTraffic();
    assert.ok(tr.mult.NEW <= A.COIN_MULT_MAX + 1e-9, '爆款币乘子不得超过上限');
    assert.ok(tr.mult.NEW > 1, '爆款币仍应被识别为高流量');
  });

  it('总量相同但发布更早的币，日均更低、乘子更小', () => {
    const A = loadApp().__app;
    A.S.posts = [
      { c: ['FRESH'], v: 10000, d: dayOffset(1), cat: 'A' },
      { c: ['FRESH'], v: 10000, d: dayOffset(1), cat: 'A' },
      { c: ['STALE'], v: 10000, d: dayOffset(30), cat: 'B' },
      { c: ['STALE'], v: 10000, d: dayOffset(30), cat: 'B' },
      { c: ['MID'], v: 10000, d: dayOffset(10), cat: 'C' },
      { c: ['MID'], v: 10000, d: dayOffset(10), cat: 'C' }
    ];
    const tr = A.coinTraffic();
    assert.ok(tr.mult.FRESH > tr.mult.MID, '新帖日均应高于中龄帖');
    assert.ok(tr.mult.MID > tr.mult.STALE, '中龄帖日均应高于老帖');
  });

  it('分类权重按日均算且归一', () => {
    const A = loadApp().__app;
    const posts = [];
    for (let i = 0; i < 10; i++) posts.push({ c: ['BTC'], v: 50000, d: dayOffset(i % 5 + 1), cat: 'C' });
    for (let i = 0; i < 10; i++) posts.push({ c: ['BTC'], v: 5000, d: dayOffset(i % 5 + 1), cat: 'B' });
    A.S.posts = posts;
    const w = A.weightCats();
    assert.ok(Math.abs(w.A + w.B + w.C - 1) < 0.01, '权重应归一');
    assert.ok(w.C > w.B, '高流量分类 C 权重应高于 B');
    assert.ok(w.A > 0 && w.B > 0, '低流量分类也要保留基本权重');
  });
});

describe('标题流量倾斜：小而克制', () => {
  it('短模板加成、长模板压制、含「你」小幅加成', () => {
    const A = loadApp().__app;
    const short = '{c}不动了，{w}才开始';
    const long = '{c}最贵的时候，恰恰是{w}最便宜的时候';
    assert.ok(A.titleFlowTilt(short) > 1, '短模板应加成');
    assert.ok(A.titleFlowTilt(long) < 1, '长模板应压制');
    assert.ok(A.titleFlowTilt('{c}的{w}，你算过吗') > A.titleFlowTilt('{c}的{w}，一句话说清'), '含你应略高');
  });

  it('倾斜幅度限制在 ±25% 内，不能主导模板选择', () => {
    const A = loadApp().__app;
    A.TITLE_PAT.forEach(p => {
      const t = A.titleFlowTilt(p);
      assert.ok(t >= 0.85 && t <= 1.30, '倾斜越界 ' + t + '：' + p);
    });
  });
});

describe('导出备份文件名带日期时间', () => {
  it('格式为 okx工作台备份-YYYYMMDD-HHMM.json', () => {
    const A = loadApp().__app;
    const n = A.backupName();
    assert.match(n, /^okx工作台备份-\d{8}-\d{4}\.json$/, '文件名格式不对：' + n);
    assert.ok(!n.includes(':'), '文件名不能含冒号，否则安卓/桌面保存路径异常');
  });

  it('同一分钟内同名、跨分钟不同名', () => {
    const A = loadApp().__app;
    const a = A.backupName(new Date(2026, 11, 5, 9, 30));
    const b = A.backupName(new Date(2026, 11, 5, 9, 30));
    const c = A.backupName(new Date(2026, 11, 5, 9, 31));
    assert.equal(a, b, '同一分钟应同名');
    assert.notEqual(a, c, '跨分钟应不同名');
    assert.match(a, /20261205-0930/);
    assert.match(c, /20261205-0931/);
  });
});
