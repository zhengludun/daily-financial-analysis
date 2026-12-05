/* 字数硬闸：模型回稿再长也必须压到 450 以内，且保护 $ 注脚/三段/结尾问句 */
const { test, describe, it } = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./lib/harness.js');

const mech = (coin, n) => {
  let s = '';
  for (let i = 0; i < n; i++) {
    s += '这一段讲的是' + coin + '的机制细节，第' + (i + 1) + '句把成本和流程都说清楚，别只看报价。';
  }
  return s + '$' + coin + ' 现报 100（近 24 小时 -2.10%）。';
};
const buildBody = (n1, n2, n3) =>
  [mech('BTC', n1), mech('ETH', n2), mech('SOL', n3)].join('\n\n') + '\n\n你现在是抄底还是等它回落？';

describe('hardFit 字数硬闸', () => {
  it('520 字左右压到 450 以内，$ 注脚、三段、结尾问句全保留', () => {
    const A = loadApp().__app;
    const body = buildBody(4, 4, 4);
    assert.ok(A.chars(body) > A.MAX_CHARS, '样本应超上限，实际 ' + A.chars(body));
    const out = A.hardFit(body);
    assert.ok(A.chars(out) <= A.MAX_CHARS, '压完仍超：' + A.chars(out));
    assert.equal((out.match(/\$[A-Za-z0-9]{2,10}/g) || []).length, 3, '$ 注脚应保留 3 个');
    assert.equal(out.split(/\n{2,}/).length, 4, '三段正文 + 结尾问句应保留');
    assert.ok(/[？?]\s*$/.test(out), '结尾问句应保留');
  });

  it('800 字极端长稿也一定压到线内', () => {
    const A = loadApp().__app;
    const body = buildBody(8, 8, 8);
    assert.ok(A.chars(body) > 700, '样本应更长，实际 ' + A.chars(body));
    const out = A.hardFit(body);
    assert.ok(A.chars(out) <= A.MAX_CHARS, '压完仍超：' + A.chars(out));
    assert.equal((out.match(/\$[A-Za-z0-9]{2,10}/g) || []).length, 3, '$ 注脚应保留');
    assert.ok(/[？?]\s*$/.test(out), '结尾问句应保留');
  });

  it('本来就不超的正文原样返回，不做无谓改动', () => {
    const A = loadApp().__app;
    const body = buildBody(2, 2, 2);
    assert.ok(A.chars(body) <= A.MAX_CHARS);
    assert.equal(A.hardFit(body), body.trim());
  });

  it('没有 $ 也没有问句的超长文本也能裁到线内', () => {
    const A = loadApp().__app;
    let s = '';
    for (let i = 0; i < 30; i++) s += '这是第' + i + '句普通说明，句子本身没有标签也没有问号，只是纯粹凑长度。';
    assert.ok(A.chars(s) > 450);
    const out = A.hardFit(s);
    assert.ok(A.chars(out) <= A.MAX_CHARS, '压完仍超：' + A.chars(out));
  });

  it('压完的正文仍能过 checkArticle 的硬项', () => {
    const A = loadApp().__app;
    const body = buildBody(6, 5, 6);
    const out = A.hardFit(body);
    const r = A.checkArticle({ body: out, title: '测试标题不撞库的一行', coins: ['BTC', 'ETH', 'SOL'] });
    assert.ok(r.charOK, '字数应合格：' + r.chars);
    assert.equal(r.dollar, 3, '$ 应恰好 3 个');
    assert.ok(r.qOK, '结尾应有问句');
    assert.ok(r.footOK, '价格注脚应 3 处');
  });
});
