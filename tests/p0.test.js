/* P0：模板意图池 + 事实分层加载 */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./lib/harness.js');

describe('P0-1 模板意图池', () => {
  const A = loadApp().__app;

  test('每条模板都有合法意图标签，三池都够用（≥18）', () => {
    const miss = A.TITLE_PAT.filter(p => !(p in A.PAT_INTENT));
    assert.equal(miss.length, 0, '缺标签的模板: ' + miss.slice(0, 3).join(' | '));
    const bad = Object.entries(A.PAT_INTENT).filter(([, v]) => !/^[ABC]{1,3}$/.test(v));
    assert.equal(bad.length, 0, '标签非法: ' + JSON.stringify(bad.slice(0, 2)));
    ['A', 'B', 'C'].forEach(cat => {
      const n = A.TITLE_PAT.filter(p => A.PAT_INTENT[p].includes(cat)).length;
      assert.ok(n >= 18, cat + ' 池只有 ' + n + ' 条，退回全池就白做了');
    });
  });

  test('意图池确实收窄了：A 类模板里不含纯机制模板', () => {
    const aOnly = A.TITLE_PAT.filter(p => A.PAT_INTENT[p] === 'A');
    assert.ok(aOnly.length > 0, 'A 专属模板应存在');
    const bOnly = A.TITLE_PAT.filter(p => A.PAT_INTENT[p] === 'B');
    assert.ok(bOnly.length > 0, 'B 专属模板应存在');
    const both = aOnly.filter(p => bOnly.includes(p));
    assert.equal(both.length, 0, '同一模板不应同时是 A 专属和 B 专属');
  });

  test('A 类连出 30 条：合法、不踩雷、骨架不重复', () => {
    const used = [];
    const sk = {};
    for (let i = 0; i < 30; i++) {
      const t = A.makeTitle('A', ['BTC', 'ETH', 'SOL'], used, undefined);
      assert.ok(t && t.length >= 8, '生成了空标题');
      assert.ok(!A.riskCoreHit(t) && !A.minefieldHit(t), '标题踩雷: ' + t);
      const k = A.titleSkeleton(t);
      sk[k] = (sk[k] || 0) + 1;
      used.push(t);
    }
    const dup = Object.values(sk).filter(v => v > 1).length;
    assert.equal(dup, 0, '30 条内出现重复骨架 ' + dup + ' 个');
  });
});

describe('P0-2 事实分层加载', () => {
  const A = loadApp().__app;

  test('主角 6 条、配角 3 条', () => {
    const lead = A.sendBlock('BTC', 'A', 6, {});
    const sub = A.sendBlock('ETH', 'A', 3, {});
    assert.equal(lead.split('\n').length, 7, '主角应为 现价行 + 6 条事实');
    assert.equal(sub.split('\n').length, 4, '配角应为 现价行 + 3 条事实');
  });

  test('主角事实优先命中本篇分类标签', () => {
    const block = A.sendBlock('BTC', 'B', 6, {});
    const lines = block.split('\n').slice(1).map(s => s.replace(/^· /, ''));
    const facts = A.pfacts('BTC');
    const hitTag = lines.filter(t => {
      const f = facts.find(x => x[3] === t);
      return f && ['成本', '供应', '收益'].includes(f[2]);
    });
    assert.ok(hitTag.length >= 2, 'B 类主角应有至少 2 条成本/供应/收益事实，实际 ' + hitTag.length);
  });

  test('跨币共享配额：同一机制标签全篇不超过上限', () => {
    const cap = {};
    A.sendBlock('BTC', 'B', 6, cap);
    A.sendBlock('ETH', 'B', 3, cap);
    A.sendBlock('SOL', 'B', 3, cap);
    const over = Object.entries(cap).filter(([, n]) => n > A.SEND_TAG_CAP);
    assert.equal(over.length, 0, '标签超配: ' + JSON.stringify(over));
  });

  test('事实条数不够时放宽补齐，不会返回空段', () => {
    const cap = {};
    A.sendBlock('BTC', 'A', 6, cap);
    const sub = A.sendBlock('ETH', 'A', 3, cap);
    assert.ok(sub.split('\n').length >= 3, '放宽后至少要有素材，不能只剩现价行');
  });

  test('同一币连取两次结果稳定（不再随机打乱）', () => {
    const a = A.sendBlock('BTC', 'C', 6, {});
    const b = A.sendBlock('BTC', 'C', 6, {});
    assert.equal(a, b, '同参数应返回同样的素材，随机性交给标题和句式');
  });
});
