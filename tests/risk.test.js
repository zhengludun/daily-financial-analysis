'use strict';
/* 风险词权重模型单元测试：不触网。
   覆盖强/弱信号、白名单封顶、高流量抵消、自动替换、动态禁用词与写稿校验。
   运行：node --test tests/risk.test.js */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./lib/harness');

describe('风险词权重模型', () => {
  let ctx, A;
  beforeEach(() => { ctx = loadApp(); A = ctx.__app; });

  it('分级阈值：0-3 观察、4-7 建议替换、8+ 硬禁', () => {
    assert.equal(A.riskLevelOf(0), 0);
    assert.equal(A.riskLevelOf(3), 0);
    assert.equal(A.riskLevelOf(4), 1);
    assert.equal(A.riskLevelOf(7), 1);
    assert.equal(A.riskLevelOf(8), 2);
    assert.equal(A.riskLevelOf(20), 2);
  });

  it('橙色条强信号：新词一次 +10 直接硬禁', () => {
    const r = A.bumpRisk('抵押', 10, 1, 0);
    assert.equal(r.s, 10);
    assert.equal(r.lv, 2);
    assert.equal(r.fail, 1);
    assert.ok(A.hardBanned().includes('抵押'));
  });

  it('bumpFromFail 批量入库，高危词到硬禁、普通词只到软', () => {
    A.bumpFromFail(['清算线', '返佣', '回购', '限额', '执行任务']);
    // 清算线会被清洗成高危语素「清算」
    ['清算', '返佣', '回购'].forEach(w => {
      assert.equal(A.S.risk[w].lv, 2, w + ' 应硬禁');
      assert.equal(A.S.risk[w].fail, 1);
    });
    ['限额', '执行任务'].forEach(w => {
      assert.equal(A.S.risk[w].lv, 1, w + ' 首次只到建议替换');
      assert.equal(A.S.risk[w].fail, 1);
    });
  });

  it('白名单通用词即使被强信号统计也封顶在建议替换', () => {
    assert.ok(A.isWhite('节点'));
    const r = A.bumpRisk('节点', 10, 1, 0);
    assert.equal(r.s, 10);
    assert.equal(r.lv, 1);
    assert.ok(!A.hardBanned().includes('节点'));
    assert.ok(A.softBanned().includes('节点'));
  });

  it('低流量弱信号：只给在库词 +1，不自动扩新词', () => {
    A.bumpFromLow(['不存在的词XYZ']);
    assert.ok(!('不存在的词XYZ' in A.S.risk));
    A.bumpRisk('返佣', 1, 0, 1);
    assert.equal(A.S.risk['返佣'].lv, 0);
    assert.equal(A.S.risk['返佣'].low, 1);
  });

  it('弱信号累加到 4 进建议替换、到 8 进硬禁', () => {
    for (let i = 0; i < 4; i++) A.bumpRisk('返佣', 1, 0, 1);
    assert.equal(A.S.risk['返佣'].lv, 1);
    for (let i = 0; i < 4; i++) A.bumpRisk('返佣', 1, 0, 1);
    assert.equal(A.S.risk['返佣'].lv, 2);
    assert.equal(A.S.risk['返佣'].low, 8);
  });

  it('高流量抵消：每次 -1，最低不低于 0', () => {
    A.bumpRisk('返佣', 8, 0, 0);
    A.offsetFromHigh(['返佣']);
    assert.equal(A.S.risk['返佣'].s, 7);
    for (let i = 0; i < 10; i++) A.offsetFromHigh(['返佣']);
    assert.equal(A.S.risk['返佣'].s, 0);
    assert.equal(A.S.risk['返佣'].lv, 0);
  });

  it('高流量抵消只作用于在库词，不扩词', () => {
    A.offsetFromHigh(['新词ABC']);
    assert.ok(!('新词ABC' in A.S.risk));
  });

  it('低流量判定：不到篇均 30% 为低流量', () => {
    assert.ok(A.isLowTraffic(20, 100));
    assert.ok(A.isLowTraffic(29, 100));
    assert.ok(!A.isLowTraffic(30, 100));
    assert.ok(!A.isLowTraffic(200, 100));
    assert.ok(!A.isLowTraffic(50, 0)); // 没有篇均时不判低流量
  });

  it('自动替换：长词先替换，确定性不耗 token', () => {
    const out = A.applyRiskReplace('清算线到了，抵押被清算，返佣、回购、借贷');
    assert.equal(out, '强平线到了，质押被强平，奖励、收回、持仓');
  });

  it('静态 BANNED 向后兼容：加载即硬禁', () => {
    A.hardBanned().forEach(w => assert.equal(A.S.risk[w].lv, 2));
  });

  it('checkArticle 用动态硬禁表拦截新学来的词', () => {
    A.bumpRisk('抵押', 10, 1, 0);
    const r = A.checkArticle({ title: 't', body: makeBodyWith('这里要抵押才行'), coins: ['BTC'] });
    assert.ok(r.ban.includes('抵押'));
    assert.equal(r.banOK, false);
  });

  it('checkArticle 暴露 soft 软风险词但不阻断', () => {
    A.bumpRisk('节点', 10, 1, 0); // 白名单封顶 lv1
    const r = A.checkArticle({ title: 't', body: makeBodyWith('节点在跑任务'), coins: ['BTC'] });
    assert.ok(r.soft.includes('节点'));
    assert.ok(!r.ban.includes('节点'));
  });

  it('getRules 动态拼接当前硬禁词', () => {
    assert.ok(!A.getRules().includes('抵押'));
    A.bumpRisk('抵押', 10, 1, 0);
    assert.ok(A.getRules().includes('抵押'));
  });

  it('applyTrafficWeights：低流量标题命中在库词 +1，高流量 -1', () => {
    A.bumpRisk('抵押', 2, 0, 0); // 先放进库、留在观察级
    // 构造台账篇均 = 100
    A.S.posts = [{ v: 100 }, { v: 100 }];
    A.applyTrafficWeights([
      { title: '带抵押的标题', views: 20 },   // 低流量
      { title: '另一篇抵押', views: 300 },     // 高流量
    ]);
    // +1 再 -1，回到 2
    assert.equal(A.S.risk['抵押'].s, 2);
  });
});

/* 拼一个满足 $ 标签数量的正文，便于专注验证禁用词逻辑 */
function makeBodyWith(fragment) {
  return fragment + ' $BTC $ETH $SOL，现报 100（近 24 小时 +1.00%）。机制讲够字数，节点跑任务，链上撮合，费用透明，数据可查。';
}
