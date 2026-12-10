'use strict';
/* 单元测试：不触网，覆盖纯逻辑与本地写稿引擎。
   运行：node --test tests/unit.test.js */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./lib/harness');

describe('基础工具函数', () => {
  let ctx;
  beforeEach(() => { ctx = loadApp(); });

  it('chars 去掉空白，中文标点计入', () => {
    assert.equal(ctx.chars('a b，c'), 4);
    assert.equal(ctx.chars('你好\n世界 。'), 5);
  });

  it('fp 按价格档位格式化', () => {
    assert.equal(ctx.fp(59401.34), '59401');
    assert.equal(ctx.fp(12.345), '12.35');
    assert.equal(ctx.fp(12), '12');
    assert.equal(ctx.fp(0.05), '0.05');
    assert.equal(ctx.fp(0.0023), '0.0023');
    assert.equal(ctx.fp(0), '0');
  });

  it('pct 带符号、两位小数', () => {
    assert.equal(ctx.pct(1.5), '+1.50%');
    assert.equal(ctx.pct(-2), '-2.00%');
    assert.equal(ctx.pct(0), '+0.00%');
  });

  it('norm 去掉标点、空白与 emoji', () => {
    assert.equal(ctx.norm(' 你好，世界！🔴'), '你好世界');
  });

  it('sim 相同标题为 1，完全不同为 0', () => {
    assert.equal(ctx.sim('大饼回到整数关口', '大饼回到整数关口'), 1);
    assert.equal(ctx.sim('abc', 'xyz'), 0);
    assert.ok(ctx.sim('大饼回到整数关口', '大饼回到心理关口') > 0);
  });

  it('cleanText 去掉代码块标记与“标题：”行', () => {
    const raw = '```html\n正文内容\n```\n标题：不该出现\n真实正文。';
    const out = ctx.cleanText(raw);
    assert.ok(!out.includes('```'));
    assert.ok(!out.includes('标题：'));
    assert.ok(out.includes('真实正文'));
  });
});

describe('排稿 planBatch', () => {
  it('每篇 3 个互不相同的币，且不出现 skip 币', () => {
    const ctx = loadApp();
    const items = ctx.planBatch(5);
    assert.equal(items.length, 5);
    for (const it of items) {
      assert.equal(it.coins.length, 3);
      assert.equal(new Set(it.coins).size, 3);
      assert.ok(!it.coins.includes('OKB'));
      assert.ok(!it.coins.includes('RE'));
      assert.ok(it.title.length > 0);
    }
  });

  it('同批三币组合不重复', () => {
    const ctx = loadApp();
    const items = ctx.planBatch(5);
    const trios = items.map(x => x.coins.slice().sort().join(','));
    assert.equal(new Set(trios).size, trios.length);
  });

  it('相邻篇重叠不超过 2 个币', () => {
    const ctx = loadApp();
    const items = ctx.planBatch(5);
    for (let i = 1; i < items.length; i++) {
      const overlap = items[i - 1].coins.filter(c => items[i].coins.includes(c)).length;
      assert.ok(overlap <= 2, `第 ${i} 篇重叠 ${overlap} 个`);
    }
  });
});

describe('校验 checkArticle', () => {
  it('本地拼装的文章全部规则通过', () => {
    const ctx = loadApp();
    const it = ctx.planBatch(1)[0];
    const r = ctx.checkArticle(it);
    assert.equal(r.chars >= 400 && r.chars <= 450, true);
    assert.equal(r.dollar, 3);
    assert.equal(r.ban.length, 0);
    assert.equal(r.foot >= 3, true);
    assert.equal(r.qOK, true);
    assert.equal(r.all, true);
  });

  it('插入禁用词能被检出', () => {
    const ctx = loadApp();
    const it = ctx.planBatch(1)[0];
    const bad = Object.assign({}, it, { body: it.body + ' 这个合约要小心。' });
    const r = ctx.checkArticle(bad);
    assert.ok(r.ban.includes('合约'));
    assert.equal(r.banOK, false);
    assert.equal(r.all, false);
  });

  it('$ 标签不是 3 个能被检出', () => {
    const ctx = loadApp();
    const it = ctx.planBatch(1)[0];
    const body = it.body.replace(/\$[A-Za-z0-9]+/, 'XXX');
    const r = ctx.checkArticle(Object.assign({}, it, { body }));
    assert.equal(r.dollar, 2);
    assert.equal(r.dollarOK, false);
  });

  it('字数越界能被检出', () => {
    const ctx = loadApp();
    const it = ctx.planBatch(1)[0];
    const long = Object.assign({}, it, { body: it.body + '废话。'.repeat(40) });
    const r = ctx.checkArticle(long);
    assert.equal(r.charOK, false);
    assert.ok(r.chars > 450);
  });
});

describe('成稿库 corpusAdd', () => {
  it('新文章入库，标题同时进标题库', () => {
    const ctx = loadApp();
    const before = ctx.__app.S.corpus.length;
    const e = ctx.corpusAdd({ title: '一个全新的测试标题XYZ', body: '正文', coins: ['BTC', 'ETH', 'SOL'], cat: 'A', force: true });
    assert.ok(e);
    assert.equal(ctx.__app.S.corpus.length, before + 1);
    assert.ok(ctx.__app.S.titles.includes('一个全新的测试标题XYZ'));
  });

  it('高度相似的标题不重复入库', () => {
    const ctx = loadApp();
    ctx.corpusAdd({ title: '大饼回到整数关口ABC', body: 'v1', coins: ['BTC'], cat: 'B', force: true }, true);
    const before = ctx.__app.S.corpus.length;
    const e = ctx.corpusAdd({ title: '大饼回到整数关口ABC', body: 'v2', coins: ['BTC'], cat: 'B', force: true }, true);
    assert.equal(ctx.__app.S.corpus.length, before);
    assert.equal(e.body, 'v2'); // 命中已有条目并更新
  });

  it('空标题返回 null', () => {
    const ctx = loadApp();
    assert.equal(ctx.corpusAdd({ title: '  ', body: 'x', force: true }), null);
  });
});

describe('标题生成 makeTitle', () => {
  it('生成的标题与历史库不撞（相似度低于阈值）', () => {
    const ctx = loadApp();
    for (let k = 0; k < 10; k++) {
      const t = ctx.makeTitle('A', ['BTC', 'ETH', 'SOL'], ctx.__app.S.titles, '授权');
      assert.ok(t.length > 0);
      const mx = Math.max(...ctx.__app.S.titles.map(x => ctx.sim(x, t)));
      assert.ok(mx < 0.25, `标题撞库: ${t} (${mx})`);
    }
  });
});

describe('截图识别解析', () => {
  let ctx;
  beforeEach(() => { ctx = loadApp(); });

  it('流量带万/千要换算成整数', () => {
    assert.equal(ctx.numOf('3.83万', ''), 38300);
    assert.equal(ctx.numOf('3.83万', '万'), 38300);
    assert.equal(ctx.numOf('1,183', ''), 1183);
    assert.equal(ctx.numOf('9.6k', ''), 9600);
    assert.equal(ctx.numOf(7664, ''), 7664);
    assert.equal(ctx.numOf('0', ''), 0);
  });

  it('parseItems 正常 JSON 原样解析，保留中文标点', () => {
    const raw = '{"items":[{"title":"你以为在买 ZEC，其实在买结构","views":"3.83万"},{"title":"滑点设错，你还没成交就先少一笔","views":1207}]}';
    const items = ctx.parseItems(raw);
    assert.equal(items.length, 2);
    assert.equal(items[0].title, '你以为在买 ZEC，其实在买结构');
    assert.equal(items[0].views, 38300);
  });

  it('parseItems 过滤正文段、界面词与账号名', () => {
    const raw = JSON.stringify({
      items: [
        { title: '这里有个细节手续费按字节算塞得越满越贵跟转账金额无关深度集中在小品种滑点大收入跟交易量绑行情冷下来手续费就少', views: 19200 },
        { title: 'luke每日资讯', views: 7664 },
        { title: '写入台账', views: 0 },
        { title: '币价走弱，收益率反而怎么变', views: 23400 },
      ],
    });
    const items = ctx.parseItems(raw);
    assert.equal(items.length, 1);
    assert.equal(items[0].title, '币价走弱，收益率反而怎么变');
  });

  it('parseItems 兼容代码块包裹与截断 JSON', () => {
    const fenced = '```json\n{"items":[{"title":"跨链卡在半路，谁来负责","views":82700}]}\n```';
    assert.equal(ctx.parseItems(fenced).length, 1);
    const broken = '{"items":[{"title":"交易所里的余额，算不算你的币","views":30400},{"title":"被截断的标';
    const got = ctx.parseItems(broken);
    assert.equal(got.length, 1);
    assert.equal(got[0].title, '交易所里的余额，算不算你的币');
  });

  it('medianArr 取中位数且不改原数组', () => {
    assert.equal(ctx.medianArr([3, 1, 2]), 2);
    assert.equal(ctx.medianArr([10, 20, 30, 40]), 30);
    const a = [5, 1, 3];
    ctx.medianArr(a);
    assert.deepEqual(a, [5, 1, 3]);
  });

  it('clusterHits 按间距把连续命中聚成簇', () => {
    const cluster = 150;
    const cs = ctx.clusterHits([100, 120, 140, 500, 520, 900], cluster);
    assert.equal(cs.length, 3);
    assert.equal(JSON.stringify(cs), JSON.stringify([[100, 120, 140], [500, 520], [900]]));
  });

  it('pruneEquidistant 剔除异常小间距里强度较弱的点', () => {
    /* 正常间距约 600，第二个点插在 300 处形成小间距，且强度更弱应被剔除 */
    const pts = [[100, 8], [300, 2], [700, 9], [1300, 7]];
    const out = ctx.pruneEquidistant(pts);
    assert.equal(JSON.stringify(out.map(p => p[0])), JSON.stringify([100, 700, 1300]));
    /* 输入不被修改 */
    assert.equal(pts.length, 4);
  });

  it('pruneEquidistant 等距点不被误删', () => {
    const pts = [[100, 5], [700, 5], [1300, 5]];
    const out = ctx.pruneEquidistant(pts);
    assert.equal(out.length, 3);
  });
});

describe('截图导入与流量权重', () => {
  let ctx;
  beforeEach(() => { ctx = loadApp(); });

  it('导入即写入台账，0 流量也进', () => {
    const S = ctx.__app.S;
    const before = S.posts.length;
    const r = ctx.applyImp([
      { title: '滑点设错，你还没成交就先少一笔', views: 0 },
      { title: '你以为在买 ZEC，其实在买结构', views: 38300 },
    ]);
    assert.equal(S.posts.length, before + 2);
    assert.equal(r.add, 2);
    assert.equal(S.posts.find(p => p.t.includes('滑点')).v, 0);
    const zec = S.posts.find(p => p.t.includes('你以为在买'));
    assert.equal(zec.c.length, 1);
    assert.equal(zec.c[0], 'ZEC');
  });

  it('同一批再导入不重复，只更新流量', () => {
    const S = ctx.__app.S;
    const rows = [{ title: '你以为在买 ZEC，其实在买结构', views: 100 }, { title: '滑点设错，你还没成交就先少一笔', views: 200 }];
    ctx.applyImp(rows);
    const mid = S.posts.length;
    const r2 = ctx.applyImp([{ title: '你以为在买 ZEC，其实在买结构', views: 500 }]);
    assert.equal(S.posts.length, mid);
    assert.equal(r2.add, 0);
    assert.equal(S.posts.find(p => p.t.includes('你以为在买')).v, 500);
  });

  it('类别权重随流量走，且被平滑收住', () => {
    const S = ctx.__app.S;
    S.posts.forEach(p => { p.cat = 'A'; p.v = 100000; });
    const w = ctx.weightCats();
    assert.ok(w.A > 0.5, 'A 类应占多数，实际 ' + w.A);
    assert.ok(w.B >= 0.14 && w.C >= 0.14, '低流量类别不能被压没');
    assert.ok(Math.abs(w.A + w.B + w.C - 1) < 0.02);
  });

  it('导出 CSV：一篇一行，没流量的填「暂无」', () => {
    const S = ctx.__app.S;
    S.posts = [
      { t: '有流量的一篇', v: 38300, cat: 'B', d: '2026-11-29', b: '截图导入' },
      { t: '没流量的一篇', v: 0, cat: 'C', d: '2026-11-20', b: '手动' },
    ];
    S.corpus = [{ t: '成稿库里的孤篇', d: '2026-11-18' }, { t: '有流量的一篇' }];
    const r = ctx.exportCsv();
    const lines = r.txt.replace(/^\ufeff/, '').split('\r\n');
    assert.equal(lines[0], '"序号","标题","流量","分类","日期","来源"');
    assert.equal(r.n, 3);
    assert.equal(lines[1], '"1","有流量的一篇","38300","B","2026-11-29","截图导入"');
    assert.equal(lines[2], '"2","没流量的一篇","暂无","C","2026-11-20","手动"');
    assert.equal(lines[3], '"3","成稿库里的孤篇","暂无","","2026-11-18","成稿库"');
  });

  it('导出 CSV 会转义引号，不会撑破列', () => {
    const S = ctx.__app.S;
    S.posts = [{ t: '带"引号"的标题', v: 100, cat: 'A', d: '2026-11-29', b: '手动' }];
    S.corpus = [];
    const txt = ctx.exportCsv().txt.split('\r\n')[1];
    assert.equal(txt, '"1","带""引号""的标题","100","A","2026-11-29","手动"');
  });

  it('mergeReads 排除段边界读数，按众数取流量', () => {
    const agg = new Map();
    agg.set('A', [{ title: 'A', views: 999, edge: true }, { title: 'A', views: 100, edge: false }, { title: 'A', views: 100, edge: false }]);
    agg.set('B', [{ title: 'B', views: null, edge: false }, { title: 'B', views: 50, edge: true }]);
    agg.set('C', [{ title: 'C', views: null, edge: false }]);
    const out = ctx.mergeReads(agg);
    assert.equal(out.find(x => x.title === 'A').views, 100);
    assert.equal(out.find(x => x.title === 'B').views, 50);
    assert.equal(out.find(x => x.title === 'C').views, 0);
  });

  it('模型给 null 时不硬填 0，留给合并去补', () => {
    const r = ctx.parseItems('{"items":[{"title":"等 SEI 回到高点，你的仓位还在吗","views":null},{"title":"你以为在买 ZEC，其实在买结构","views":"3.83万"}]}');
    assert.equal(r.length, 2);
    assert.equal(r[0].views, null);
    assert.equal(r[1].views, 38300);
  });

  it('高流量币在排稿里出现更多', () => {
    const S = ctx.__app.S;
    for (let i = 0; i < 5; i++) S.posts.push({ t: 'ZEC测试' + i, v: 180000, h: 10, cat: 'B', c: ['ZEC'], d: '2026-11-20', b: '截图导入' });
    const count = (c, app) => {
      let n = 0;
      for (let k = 0; k < 80; k++) app.planBatch(5).forEach(it => { if (it.coins.includes(c)) n++; });
      return n;
    };
    const hot = count('ZEC', ctx);
    const cold = count('ZEC', loadApp());
    assert.ok(hot >= cold + 5, `高流量币应明显更多：热 ${hot} vs 冷 ${cold}`);
  });
});

describe('页面内置自检 SELFTEST_run', () => {
  it('23 项全部通过，且不改动用户数据', () => {
    const ctx = loadApp();
    const S = ctx.__app.S;
    const before = JSON.stringify({ c: S.corpus.length, t: S.titles.length, p: S.posts.length });
    const r = ctx.SELFTEST_run();
    assert.equal(r.fail, 0, '失败项：' + r.items.filter(x => !x.ok).map(x => x.name).join('、'));
    assert.equal(r.pass, r.total);
    assert.ok(r.total >= 20);
    const after = JSON.stringify({ c: S.corpus.length, t: S.titles.length, p: S.posts.length });
    assert.equal(after, before);
  });
});

describe('加载与默认设置', () => {
  it('首次加载拿到默认每日目标与计数结构', () => {
    const ctx = loadApp();
    const s = ctx.__app.S;
    assert.equal(s.settings.perDay, 15);
    assert.equal(s.settings.startN, 15);
    assert.equal(s.sent.d, '');
    assert.equal(s.sent.n, 0);
    assert.equal(s.settings.noThink, true);
  });
});
