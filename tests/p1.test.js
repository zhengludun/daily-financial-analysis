'use strict';
/* v4.11.2：风险词学习闸门 + 老数据迁移 + 成稿入库校验 */
const { describe, it } = require('node:test');
const assert = require('node:assert');
const { loadApp, makeStore } = require('./lib/harness');

function seedStore(state) {
  const store = makeStore();
  store.setItem('okxwb_v4', JSON.stringify(state));
  return store;
}
const MINI_POST = { t: '老帖甲', c: ['BTC'], v: 1200, h: 4, cat: 'A', d: '2026-12-01', b: '手动' };

/* 造一篇刚好在 400–450 之间、3 个 $、结尾问句的合格稿 */
function mkBody(A) {
  const f = '这条链上的机制会说清楚每一步谁在付钱、钱进到哪个池子、什么时候能拿出来。';
  const notes = ['$BEAT 现报1.00（近24小时+1.00%）。', '$SLX 现报2.00（近24小时-1.00%）。', '$BICO 现报3.00（近24小时+2.00%）。'];
  const tail = '你手里的这笔，真能按时拿出来吗？';
  const build = per => notes.map(n => per + n).join('\n\n') + '\n\n' + tail;
  const base = A.chars(notes.join('') + tail);
  let per = f.repeat(Math.max(1, Math.ceil((425 - base) / f.length / 3)));
  let body = build(per);
  let guard = 0;
  while (A.chars(body) > 448 && per.length > 0 && guard++ < 60) { per = per.slice(0, -1); body = build(per); }
  while (A.chars(body) < 400 && guard++ < 120) { per += f; body = build(per); }
  return body;
}

describe('风险词学习闸门 riskJunk', () => {
  it('短语、含虚词、超长一律判为片段', () => {
    const A = loadApp();
    ['代理的钱包', '作恶会被罚', '独立持钱包', '给权限', '限额', '赎回', '抵押', '借贷', '清算线', '释放', '折价卖'].forEach(w => {
      assert.equal(A.riskJunk(w), true, w + ' 应判片段');
    });
  });

  it('真风险词和内置雷区照旧放过', () => {
    const A = loadApp();
    ['杠杆', '爆仓', '合约', '增发', '玩'].forEach(w => assert.equal(A.riskJunk(w), false, w + ' 不该被判片段'));
    assert.equal(A.riskJunk('跑路'), false);
  });
});

describe('normRiskWords 过滤', () => {
  it('禁区短语不进候选词', () => {
    const A = loadApp();
    const out = A.normRiskWords(['代理的钱包', '给权限', '限额', '赎回', '折价卖', '杠杆', '跑路']);
    ['代理的钱包', '给权限', '限额', '赎回', '折价卖'].forEach(w => assert.ok(!out.includes(w), w + ' 不该进词库'));
    assert.ok(out.includes('杠杆'));
    assert.ok(out.includes('跑路'));
  });

  it('bumpFromFail 不会把机制词学成硬禁', () => {
    const A = loadApp();
    A.bumpFromFail(['授权', '代理的钱包', '限额', '资源分配']);
    assert.ok(!A.__app.S.risk['代理的钱包']);
    assert.ok(!A.__app.S.risk['限额']);
    assert.ok(!A.__app.S.risk['资源分配']);
    const au = A.__app.S.risk['授权'];
    assert.ok(!au || au.lv < 2, '授权不该被抬到硬禁');
    assert.ok(!A.hardBanned().includes('授权'));
  });
});

describe('老备份迁移与清洗', () => {
  const polluted = () => seedStore({
    posts: [MINI_POST],
    titles: ['老帖甲'],
    corpus: [],
    settings: {},
    sent: { d: '', n: 0 },
    risk: {
      '授权': { s: 8, fail: 2, low: 0, lv: 2 },
      '代理的钱包': { s: 20, fail: 2, low: 0, lv: 2 },
      '给权限': { s: 20, fail: 2, low: 0, lv: 2 },
      '七天冷却': { s: 20, fail: 2, low: 0, lv: 2 },
      '杠杆': { s: 8, fail: 0, low: 0, lv: 2 },
    },
    riskWhite: ['价格', '手续费'],
  });

  it('历史污染词被删掉，内置雷区保留', () => {
    const A = loadApp({ store: polluted() });
    assert.equal(A.__app.S.risk['代理的钱包'], undefined);
    assert.equal(A.__app.S.risk['给权限'], undefined);
    assert.equal(A.__app.S.risk['七天冷却'], undefined);
    assert.equal(A.__app.S.risk['授权'], undefined);
    assert.equal(A.__app.S.risk['杠杆'].lv, 2);
    assert.ok(A.__app.MIG.risk >= 4, '应记录清洗条数');
  });

  it('内置白名单并进老备份的白名单', () => {
    const A = loadApp({ store: polluted() });
    assert.ok(A.__app.S.riskWhite.includes('授权'));
    assert.ok(A.__app.S.riskWhite.includes('给权限'));
    assert.ok(A.__app.S.riskWhite.includes('代理的钱包'));
    assert.ok(A.__app.MIG.white > 0);
  });

  it('能抽出高危语素的片段改成归并，不白丢覆盖', () => {
    const store = seedStore({
      posts: [MINI_POST], titles: [], settings: {}, sent: { d: '', n: 0 }, corpus: [],
      risk: { '清算线': { s: 20, fail: 2, low: 0, lv: 2 }, '代理的钱包': { s: 20, fail: 2, low: 0, lv: 2 } },
    });
    const A = loadApp({ store });
    assert.equal(A.__app.S.risk['清算线'], undefined, '短语本身要清掉');
    assert.ok(A.__app.S.risk['清算'], '「清算线」应归并成「清算」保留覆盖');
    assert.equal(A.__app.S.risk['清算'].lv, 2);
    assert.equal(A.__app.S.risk['代理的钱包'], undefined, '抽不出语素的直接删');
  });

  it('成稿库老字段名归一成 t/c/d/src', () => {
    const store = seedStore({
      posts: [MINI_POST], titles: [], settings: {}, sent: { d: '', n: 0 },
      corpus: [{ id: 'c1', title: '旧稿标题', body: '正文', coins: ['BTC', 'ETH'], ts: 1796089204213, mk: 'model', fix: '过审修复·自动替换' }],
    });
    const A = loadApp({ store });
    const c = A.__app.S.corpus[0];
    assert.equal(c.t, '旧稿标题');
    assert.deepEqual(c.c, ['BTC', 'ETH']);
    assert.equal(c.src, 'model');
    assert.match(c.d, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(A.__app.MIG.corpus >= 3);
  });
});

describe('成稿入库校验', () => {
  it('字数不够的残稿不入库', () => {
    const A = loadApp();
    const n = A.__app.S.corpus.length;
    assert.equal(A.corpusAdd({ title: '短稿测试' + Date.now(), body: '正文太短', coins: ['BTC'], cat: 'A' }, true), null);
    assert.equal(A.__app.S.corpus.length, n);
  });

  it('$ 标签不足 3 个不入库', () => {
    const A = loadApp();
    const body = mkBody(A).replace(/\$SLX/g, 'SLX');
    assert.equal(A.corpusAdd({ title: '$不足测试' + Date.now(), body, coins: ['BEAT', 'SLX', 'BICO'], cat: 'A' }, true), null);
  });

  it('没有结尾问句不入库', () => {
    const A = loadApp();
    const body = mkBody(A).replace('你手里的这笔，真能按时拿出来吗？', '你手里的这笔，先看清再动。');
    assert.equal(A.corpusAdd({ title: '无问句测试' + Date.now(), body, coins: ['BEAT', 'SLX', 'BICO'], cat: 'A' }, true), null);
  });

  it('合格稿正常入库并带上来源与修复标记', () => {
    const A = loadApp();
    const body = mkBody(A);
    assert.ok(A.chars(body) >= 400 && A.chars(body) <= 450, '构造稿字数应在区间内，实际 ' + A.chars(body));
    const e = A.corpusAdd({ title: '合格稿入库测试' + Date.now(), body, coins: ['BEAT', 'SLX', 'BICO'], cat: 'A', src: 'model', fix: '过审修复·自动替换' }, true);
    assert.ok(e, '合格稿应入库');
    assert.equal(e.src, 'model');
    assert.equal(e.fix, '过审修复·自动替换');
    assert.ok(e.t && e.body);
  });

  it('过审修复版太短不进库', () => {
    const A = loadApp();
    const n = A.__app.S.corpus.length;
    A.finishFailRewrite('残稿标题', '二级价格会偏离净值，恐慌时折价卖。', '自动替换');
    assert.equal(A.__app.S.corpus.length, n);
  });
});
