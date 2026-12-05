'use strict';
/* 标题治理测试：模板池扩容、骨架判据、标题导入、同质化诊断。不触网。
   运行：node --test tests/title.test.js */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./lib/harness');

describe('模板池与骨架配额', () => {
  let A;
  beforeEach(() => { A = loadApp().__app; });

  it('模板池至少 60 个，且每个都含 {c} 或 {w} 占位符', () => {
    assert.ok(A.TITLE_PAT.length >= 60, '模板数 ' + A.TITLE_PAT.length);
    assert.ok(A.TITLE_PAT.every(p => p.includes('{c}') || p.includes('{w}')));
  });

  it('模板之间不重复', () => {
    assert.equal(new Set(A.TITLE_PAT).size, A.TITLE_PAT.length);
  });

  it('不再包含雷区词', () => {
    const bad = ['衍生品', '通胀', '增发', '合约', '杠杆', '爆仓', '押注', '赌', '彩票', '梭哈', '主力', '洗盘', '筹码', '盯死', '悄悄', '埋伏', '避险'];
    A.TITLE_PAT.forEach(p => {
      bad.forEach(w => assert.ok(!p.includes(w), '模板含雷区词 ' + w + '：' + p));
    });
  });

  it('每个模板都能算出骨架，用于反推用量', () => {
    A.TITLE_PAT.forEach(p => {
      const sk = A.patSkeleton(p);
      assert.ok(sk && sk.length >= 3, '骨架太短：' + p);
    });
  });

  it('模板骨架各不相同，不会互相混淆统计', () => {
    const sks = A.TITLE_PAT.map(p => A.patSkeleton(p));
    assert.equal(new Set(sks).size, sks.length);
  });

  it('连开 3 批共 30 条标题，骨架不重复、互不相同', () => {
    const all = [];
    for (let b = 0; b < 3; b++) {
      A.planBatch(10).forEach(x => { all.push(x.title); A.S.titles.push(x.title); });
    }
    assert.equal(new Set(all).size, all.length, '标题有重复');
    const cl = A.titleClusters(all);
    /* 普通骨架窗口内不重复；经验证的高流量句式允许有限次（≤PROVEN_CAP） */
    const prov = A.provenSkels();
    const dup = cl.filter(x => x.n >= 2 && !(prov.has(x.k) && x.n <= A.PROVEN_CAP));
    assert.equal(dup.length, 0, '仍有超限重复骨架：' + JSON.stringify(dup.slice(0, 3)));
  });

  it('新标题不撞全库换皮阈值，近期窗口也不过像', () => {
    const base = A.S.titles.slice();
    const items = A.planBatch(10);
    const recent = base.slice(-A.TITLE_SIM_WINDOW);
    items.forEach(it => {
      const mf = Math.max(...base.map(h => A.sim(h, it.title)));
      assert.ok(mf < A.TITLE_DUP_SIM, '全库换皮重复 ' + mf.toFixed(2) + '：' + it.title);
      const mr = Math.max(...recent.map(h => A.sim(h, it.title)));
      assert.ok(mr < 0.3, '近期过像 ' + mr.toFixed(2) + '：' + it.title);
    });
  });

  it('标题排版干净：中文之间和标点两侧没有多余空格', () => {
    const items = A.planBatch(20);
    items.forEach(it => {
      assert.ok(!/[，。、：；！？]\s/.test(it.title), '标点后有空格：' + it.title);
      assert.ok(!/[\u4e00-\u9fff]\s+[\u4e00-\u9fff]/.test(it.title), '中文间有空格：' + it.title);
      assert.equal(it.title, it.title.trim());
    });
  });
});

describe('骨架归一与聚类', () => {
  let A;
  beforeEach(() => { A = loadApp().__app; });

  it('币名、数字、时段、周X 都归一成占位符', () => {
    const sk = A.titleSkeleton('🌙 周日凌晨三个币：NEAR暴涨15%，大饼稳，LINK跟');
    assert.ok(!sk.includes('NEAR'));
    assert.ok(!sk.includes('15'));
    assert.ok(sk.includes('#C#'));
    assert.ok(sk.includes('#N#'));
    assert.ok(sk.includes('#T#'));
    assert.ok(sk.includes('#W#'));
  });

  it('同一个骨架换币名和关键词，归一后相同', () => {
    assert.equal(
      A.titleSkeleton('这笔 DOGE，你算过流通的账没有'),
      A.titleSkeleton('这笔 WLD，你算过授权的账没有')
    );
  });

  it('不同骨架归一后不同', () => {
    assert.notEqual(
      A.titleSkeleton('你手里的 BTC，机制到底算谁的'),
      A.titleSkeleton('先看机制，再看 BTC')
    );
  });

  it('聚类按出现次数倒序返回', () => {
    const cl = A.titleClusters(['这笔 A1，你算过流通的账没有', '这笔 B2，你算过授权的账没有', '完全不同的标题结构在这里']);
    assert.ok(cl[0].n >= cl[1].n);
  });
});

describe('只导入标题', () => {
  let A;
  beforeEach(() => { A = loadApp().__app; });

  it('工作台备份格式能抽出 titles', () => {
    const list = A.extractTitleList({ posts: [{ t: 'x' }], titles: ['标题甲', '标题乙'], settings: {} });
    assert.equal(list.length, 2);
    assert.equal(list.join('|'), '标题甲|标题乙');
  });

  it('纯字符串数组能抽出', () => {
    const list = A.extractTitleList(['标题甲', '标题乙']);
    assert.equal(list.length, 2);
    assert.equal(list.join('|'), '标题甲|标题乙');
  });

  it('{titles:[{t:...}]} 对象数组也能抽出', () => {
    const list = A.extractTitleList({ titles: [{ t: '标题甲' }, { title: '标题乙' }] });
    assert.equal(list.length, 2);
    assert.equal(list.join('|'), '标题甲|标题乙');
  });

  it('认不出的格式返回空数组，不报错', () => {
    assert.equal(A.extractTitleList({ foo: 1 }).length, 0);
    assert.equal(A.extractTitleList(null).length, 0);
    assert.equal(A.extractTitleList('随便一个字符串').length, 0);
  });

  it('导入只并标题，不碰台账和设置', () => {
    const postsBefore = JSON.stringify(A.S.posts);
    const keyBefore = A.S.settings.key;
    A.importTitles(['一个全新的标题结构测试用']);
    assert.equal(JSON.stringify(A.S.posts), postsBefore, '台账被改了');
    assert.equal(A.S.settings.key, keyBefore, '设置被改了');
  });

  it('重复的标题被跳过，不重复入库', () => {
    const before = A.S.titles.length;
    const exist = A.S.titles[0];
    const st = A.importTitles([exist]);
    assert.equal(st.add, 0);
    assert.equal(st.skip, 1);
    assert.equal(A.S.titles.length, before);
  });

  it('过短的标题被忽略', () => {
    const st = A.importTitles(['短', '这是一个足够长的新标题测试']);
    assert.equal(st.short, 1);
    assert.equal(st.add, 1);
  });

  it('导入后标题库确实变长，且新标题可用于后续查重', () => {
    const before = A.S.titles.length;
    const st = A.importTitles(['这条标题足够长而且之前绝对没有出现过']);
    assert.equal(st.add, 1);
    assert.equal(A.S.titles.length, before + 1);
  });
});

describe('高流量句式保留但限频（v4.10.2 / v4.10.3 调密度）', () => {
  it('「你算过吗」已收编为正式模板并标记为验证句式', () => {
    const A = loadApp().__app;
    assert.ok(A.TITLE_PAT.some(p => p.includes('你算过吗')), '模板池应收编该句式');
    assert.ok(A.provenSkels().size >= 1);
    assert.ok(A.PROVEN_CAP >= 5 && A.PROVEN_CAP <= 8, '验证句式配额应在 5-8 之间，实际 ' + A.PROVEN_CAP);
    assert.ok(A.PROVEN_SIM > A.TITLE_BAN_SIM && A.PROVEN_DUP_SIM <= 0.7, '验证句式两档阈值应放宽但不放空');
  });

  it('干净库连开 200 条：会出现但不刷屏、不相邻连发、任意 40 条不超窗口上限', () => {
    const A = loadApp().__app;
    const pool = ['BTC','ETH','SOL','UNI','ZEC','BEAT','BICO','ENA','NEAR','LINK','INJ','OP','ARB','DOGE'];
    const used = [];
    let suan = 0, adj = 0;
    let prevSk = '';
    const pos = [];
    for (let i = 0; i < 200; i++) {
      const cat = ['A','B','C'][i % 3];
      const t = A.makeTitle(cat, [pool[i % pool.length], 'ETH', 'SOL'], used, undefined);
      if (t.includes('你算过吗')) { suan++; pos.push(i); }
      const sk = A.titleSkeleton(t);
      if (prevSk && sk === prevSk) adj++;
      prevSk = sk;
      used.push(t);
    }
    /* v4.10.3 起目标密度约每 40 篇 5-6 次，200 条约 25-30 次，上限放到 18% */
    assert.ok(suan >= 3, '高流量句式应保留出现，实际 ' + suan);
    assert.ok(suan <= 36, '200 条中占比不应超过 18%，实际 ' + suan);
    assert.equal(adj, 0, '不应相邻连发同骨架');
    /* 任意 40 条窗口内不超过 PROVEN_CAP，这是硬顶不是平均值 */
    for (let i = 0; i < pos.length; i++) {
      let c = 1;
      for (let j = i + 1; j < pos.length && pos[j] - pos[i] < 40; j++) c++;
      assert.ok(c <= A.PROVEN_CAP, '40 条窗口内出现 ' + c + ' 次，超过硬顶 ' + A.PROVEN_CAP);
    }
  });
});

describe('大标题库下不再收敛到同一句兜底（v4.10.1 回归）', () => {
  it('相似度分两档：近期从严、全库只拦高度雷同', () => {
    const A = loadApp().__app;
    assert.ok(A.TITLE_SIM_WINDOW >= 40);
    assert.ok(A.TITLE_DUP_SIM > A.TITLE_BAN_SIM, '全库硬重复阈值应高于近期阈值');
  });

  it('300 条历史库连开 40 条：无写死兜底、字面高度多样、无序号后缀', () => {
    const A = loadApp().__app;
    const cats = ['A', 'B', 'C'];
    const coins = ['BTC', 'ETH', 'SOL', 'UNI', 'ZEC', 'BEAT', 'BICO', 'ENA', 'NEAR', 'LINK'];
    const used = [];
    for (let i = 0; i < 300; i++) {
      const p = A.TITLE_PAT[i % A.TITLE_PAT.length];
      const w = A.WLIB[cats[i % 3]][i % A.WLIB[cats[i % 3]].length];
      const c = coins[i % coins.length];
      used.push(p.replace(/\{c\}/g, c).replace(/\{w\}/g, w).replace(/\{a\}/g, '动手'));
    }
    const got = [];
    for (let i = 0; i < 40; i++) {
      const t = A.makeTitle(cats[i % 3], [coins[i % coins.length], 'ETH', 'SOL'], used, undefined);
      assert.ok(t && t.length >= 6, '标题非空');
      assert.ok(!/（\d+）$/.test(t), '不带序号后缀: ' + t);
      got.push(t);
      used.push(t);
    }
    assert.ok(new Set(got).size >= 30, '40 条至少 30 条字面不同，实际 ' + new Set(got).size);
    // 最近窗口内骨架不应大面积重复
    const sk = got.slice(-40).map(t => A.titleSkeleton(t));
    const uniq = new Set(sk).size;
    assert.ok(uniq >= 20, '最近生成骨架至少 20 种，实际 ' + uniq);
  });
});
