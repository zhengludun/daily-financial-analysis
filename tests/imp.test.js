/* 截图导入流量合并：只增不减；没识别到(null/0)保留原值；手动改小允许覆盖 */
const { test, it, describe, beforeEach } = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./lib/harness.js');

const T = '白名单这件事，OP 上的权限别乱开';

describe('截图导入流量合并 applyImp', () => {
  let A;
  beforeEach(() => {
    A = loadApp().__app;
    A.S.posts = [];
    A.S.batch = { items: [] };
    A.S.corpus = [];
  });

  it('normViews：空/null/0/负数/非数字都算没读到，正数取整', () => {
    assert.equal(A.normViews(null), null);
    assert.equal(A.normViews(undefined), null);
    assert.equal(A.normViews(''), null);
    assert.equal(A.normViews(0), null);
    assert.equal(A.normViews(-5), null);
    assert.equal(A.normViews('abc'), null);
    assert.equal(A.normViews('20200.6'), 20201);
  });

  it('已有 20200，这次没识别到(null)：保留 20200，状态 miss', () => {
    A.S.posts.push({ id: 'p1', t: T, v: 20200, d: '2026-12-05', c: ['OP'] });
    const r = A.applyImp([{ title: T, views: null }]);
    assert.equal(A.S.posts[0].v, 20200);
    assert.equal(r.miss, 1);
    assert.equal(r.status[0], 'miss');
    assert.equal(r.up, 0);
  });

  it('已有 20200，识别成 0：同样保留 20200（0 视同缺失）', () => {
    A.S.posts.push({ id: 'p1', t: T, v: 20200, d: '2026-12-05', c: ['OP'] });
    const r = A.applyImp([{ title: T, views: 0 }]);
    assert.equal(A.S.posts[0].v, 20200);
    assert.equal(r.miss, 1);
  });

  it('已有 20200，新值 18000（OCR 漏位/偏小）：自动模式保留较大值', () => {
    A.S.posts.push({ id: 'p1', t: T, v: 20200, d: '2026-12-05', c: ['OP'] });
    const r = A.applyImp([{ title: T, views: 18000 }]);
    assert.equal(A.S.posts[0].v, 20200);
    assert.equal(r.keep, 1);
    assert.equal(r.status[0], 'keep');
  });

  it('已有 20200，新值 29600（真增长）：更新', () => {
    A.S.posts.push({ id: 'p1', t: T, v: 20200, d: '2026-12-05', c: ['OP'] });
    const r = A.applyImp([{ title: T, views: 29600 }]);
    assert.equal(A.S.posts[0].v, 29600);
    assert.equal(r.up, 1);
    assert.equal(r.status[0], 'up');
  });

  it('手动点「写入台账」填更小值：尊重用户纠错，允许改小', () => {
    A.S.posts.push({ id: 'p1', t: T, v: 20200, d: '2026-12-05', c: ['OP'] });
    const r = A.applyImp([{ title: T, views: 12000 }], null, true);
    assert.equal(A.S.posts[0].v, 12000);
    assert.equal(r.up, 1);
  });

  it('手动模式输入框留空：仍保留原值，不置 0', () => {
    A.S.posts.push({ id: 'p1', t: T, v: 20200, d: '2026-12-05', c: ['OP'] });
    const r = A.applyImp([{ title: T, views: null }], null, true);
    assert.equal(A.S.posts[0].v, 20200);
    assert.equal(r.miss, 1);
  });

  it('全新标题没读到数字：照常入库，v=0 且标记 miss，不报错', () => {
    const r = A.applyImp([{ title: '一条全新的标题讲 NEAR 到账机制细节', views: null }]);
    assert.equal(r.add, 1);
    assert.equal(r.miss, 1);
    assert.equal(A.S.posts.length, 1);
    assert.equal(A.S.posts[0].v, 0);
  });

  it('同批重复标题只处理一次', () => {
    const r = A.applyImp([
      { title: T, views: 100 },
      { title: T, views: 200 }
    ]);
    assert.equal(r.status.filter(x => x !== 'dup').length, 1);
    assert.equal(r.status[1], 'dup');
  });

  it('没读到流量的行不参与低流量加权，避免 0 污染词权重', () => {
    A.S.risk = { '滑点': { s: 0, lv: 0, fail: 0 } };
    A.S.posts = [
      { t: '高流量稿一', v: 50000, d: '2026-12-05', c: [] },
      { t: '高流量稿二', v: 40000, d: '2026-12-05', c: [] }
    ];
    const before = A.S.risk['滑点'].s;
    A.applyTrafficWeights([{ title: '这篇含滑点但没读到数字', views: null }]);
    assert.equal(A.S.risk['滑点'].s, before, 'null 行不应改动权重');
    A.applyTrafficWeights([{ title: '这篇含滑点且流量很低', views: 100 }]);
    assert.ok(A.S.risk['滑点'].s > before, '真正低流量行应加分');
  });

  it('impOldViews 能取到台账旧值用于 placeholder', () => {
    A.S.posts.push({ id: 'p1', t: T, v: 20200, d: '2026-12-05', c: ['OP'] });
    assert.equal(A.impOldViews(T), 20200);
    assert.equal(A.impOldViews('完全不存在的另一条标题XYZ'), 0);
  });
});
