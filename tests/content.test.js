/* 风险词分级 + 正文句式退避 */
const assert = require('assert');
const { loadApp } = require('./lib/harness');

const results = [];
function t(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, err: e.message });
  }
}

// —— 一、风险词分级：不是所有被拦的词都该判死刑 ——
t('高危语素一次硬禁', () => {
  const A = loadApp().__app;
  ['借贷', '清算线', '返佣', '回购', '赎回', '折价卖', '抵押'].forEach(w => {
    assert.strictEqual(A.riskCoreHit(w), true, w + ' 应判高危');
  });
});

t('高危语素判定是包含匹配', () => {
  const A = loadApp().__app;
  assert.strictEqual(A.riskCoreHit('借贷仓位有清算线'), true);
  assert.strictEqual(A.riskCoreHit('手续费进援助基金'), false);
});

t('普通词第一次只到建议替换', () => {
  const A = loadApp().__app;
  A.bumpFromFail(['跑路', '喊单', '画饼']);
  ['跑路', '喊单', '画饼'].forEach(w => {
    assert.ok(A.S.risk[w].s < 8, w + ' 首次不该到硬禁分（实际 ' + A.S.risk[w].s + '）');
    assert.strictEqual(A.riskLevelOf(A.S.risk[w].s), 1, w + ' 应为 lv1 建议替换');
  });
});

t('高危词第一次直接硬禁', () => {
  const A = loadApp().__app;
  A.bumpFromFail(['清算线', '回购', '返佣']);
  ['清算', '回购', '返佣'].forEach(w => {
    assert.ok(A.S.risk[w].s >= 8, w + ' 应立即到硬禁');
    assert.strictEqual(A.riskLevelOf(A.S.risk[w].s), 2);
  });
});

t('普通词被拦两次才升硬禁', () => {
  const A = loadApp().__app;
  A.bumpFromFail(['跑路']);
  assert.strictEqual(A.riskLevelOf(A.S.risk['跑路'].s), 1);
  A.bumpFromFail(['跑路']);
  assert.ok(A.S.risk['跑路'].s >= 8);
  assert.strictEqual(A.riskLevelOf(A.S.risk['跑路'].s), 2);
});

t('真实第二篇 14 词：硬禁不超过 4 个', () => {
  const A = loadApp().__app;
  const w = ['给权限', '代理的钱包', '限额', '分奖励', '释放', '独立持钱包', '执行任务',
    '资源分配', '赎回', '七天冷却', '缓冲池', '累进率', '吸收波动', '折价卖'];
  A.bumpFromFail(w);
  const clean = A.normRiskWords(w);
  const hard = clean.filter(x => A.S.risk[x] && A.S.risk[x].lv === 2);
  assert.ok(hard.length <= 4, '硬禁过多：' + hard.join(','));
});

t('真实第一篇：机制词不再误伤，真凶照抓', () => {
  const A = loadApp().__app;
  A.bumpFromFail(['抵押', '作恶会被罚', '报酬', '返佣', '借贷', '清算线', '自动平', '援助基金', '回购']);
  ['清算', '返佣', '回购', '自动平'].forEach(x => assert.strictEqual(A.S.risk[x].lv, 2, x + ' 应硬禁'));
  ['抵押', '借贷', '作恶会被罚', '援助基金'].forEach(x => {
    assert.strictEqual(A.S.risk[x], undefined, x + ' 属学习禁区，不该进词库');
  });
});

t('替换出口不能自己也在高危表里', () => {
  const A = loadApp().__app;
  // 抵押→质押、清算线→强平线 是自动替换的走向，换了还被拦等于没换
  assert.strictEqual(A.riskCoreHit('质押'), false, '质押是抵押的替换出口');
  assert.strictEqual(A.riskCoreHit('强平线'), false, '强平线是清算线的替换出口');
});

t('白名单词封顶建议替换', () => {
  const A = loadApp().__app;
  // 白名单词即使被硬扫也只封顶在 lv1
  A.bumpRisk('手续费', 20, 3, 0);
  assert.strictEqual(A.S.risk['手续费'].lv, 1, '手续费封顶 lv1');
  // 机制叙述必需的短语（v4.11.2 学习禁区）压根不进词库
  A.bumpFromFail(['给权限', '授权', '七天冷却', '缓冲池', '累进率', '吸收波动', '资源分配']);
  ['给权限', '授权', '七天冷却', '缓冲池', '累进率', '吸收波动', '资源分配'].forEach(w => {
    assert.strictEqual(A.S.risk[w], undefined, w + ' 属学习禁区，不该进词库');
  });
});

t('硬禁总数有上限，超了淘汰最低分', () => {
  const A = loadApp().__app;
  const CAP = A.HARD_CAP;
  for (let i = 0; i < CAP + 20; i++) A.bumpFromFail(['测试高危词' + i, '清算线']);
  const n = A.hardBanned().length;
  assert.ok(n <= CAP, '硬禁 ' + n + ' 个超过上限 ' + CAP);
});

t('trimHard 返回淘汰数量', () => {
  const A = loadApp().__app;
  const before = A.hardBanned().length;
  const cut = A.trimHard();
  assert.ok(cut >= 0 && typeof cut === 'number');
  assert.ok(A.hardBanned().length <= Math.max(before, A.HARD_CAP));
});


t('词条清洗：句子片段不占词库位', () => {
  const A = loadApp().__app;
  const got = A.normRiskWords(['这一句话特别长不该进词库', '手续费进援助基金', '跑路']);
  assert.ok(got.indexOf('这一句话特别长不该进词库') < 0, '长句该丢');
  assert.ok(got.indexOf('手续费进援助基金') < 0, '长句该丢');
  assert.ok(got.indexOf('跑路') >= 0, '短词该留');
});

t('词条清洗：长词收成高危语素', () => {
  const A = loadApp().__app;
  const got = A.normRiskWords(['折价卖', '清算线', '借贷仓位']);
  assert.ok(got.indexOf('折价') >= 0);
  assert.ok(got.indexOf('清算') >= 0);
  // 借贷属学习禁区：即使写成「借贷仓位」也不收，避免把机制稿锁死
  assert.ok(got.indexOf('借贷') < 0);
});

t('词条清洗：标点空格剥掉后仍可用', () => {
  const A = loadApp().__app;
  assert.deepStrictEqual(A.normRiskWords(['「回购」', ' 返佣 ', '清算线,']), ['回购', '返佣', '清算']);
});

// —— 二、正文同质化：句子池扩容 + 跨篇退避 ——
t('过渡词池至少 20 个', () => { assert.ok(loadApp().__app.CONN.length >= 20, 'CONN=' + loadApp().__app.CONN.length); });
t('判断句每类至少 6 句', () => {
  const A = loadApp().__app;
  Object.keys(A.JUDGE).forEach(k => assert.ok(A.JUDGE[k].length >= 6, 'JUDGE.' + k + '=' + A.JUDGE[k].length));
});
t('问句每类至少 6 句', () => {
  const A = loadApp().__app;
  Object.keys(A.QUES).forEach(k => assert.ok(A.QUES[k].length >= 6, 'QUES.' + k + '=' + A.QUES[k].length));
});

t('连续取判断句不重复', () => {
  const A = loadApp().__app;
  const seen = new Set();
  for (let i = 0; i < 6; i++) {
    const got = A.pickJudges('A', 1);
    assert.ok(!seen.has(got[0]), '判断句重复：' + got[0]);
    seen.add(got[0]);
  }
});

t('连续取结尾问句不重复', () => {
  const A = loadApp().__app;
  const seen = new Set();
  for (let i = 0; i < 6; i++) {
    const q = A.pickQues('A');
    assert.ok(!seen.has(q), '问句重复：' + q);
    seen.add(q);
  }
});

t('退避窗口有上限，不会无限长', () => {
  const A = loadApp().__app;
  for (let i = 0; i < 40; i++) A.rememberBody('judge', '第' + i + '句');
  assert.ok(A.recentList('judge').length <= A.BODY_RECENT_MAX);
});

t('同一句重复记录只留一份', () => {
  const A = loadApp().__app;
  A.rememberBody('conn', '说白了，');
  A.rememberBody('conn', '说白了，');
  const n = A.recentList('conn').filter(x => x === '说白了，').length;
  assert.strictEqual(n, 1);
});

t('从成稿正文能学到过渡词和段尾判断句', () => {
  const A = loadApp().__app;
  const body = '第一段机制写在这里，说得直白点就是钱先出去。\n\n$BTC 现报 90000（近 24 小时 +1.20%）。这一步不做，风险就一直挂在你账上。\n\n第二段继续讲。\n\n$ETH 现报 3000（近 24 小时 -0.50%）。规则写得再细，你没看就等于没有。\n\n那你到底看清没有？';
  const n = A.learnBodyPatterns(body);
  assert.ok(n >= 3, 'learned=' + n);
  assert.ok(A.recentList('conn').some(x => x.replace(/，$/,'') === '说得直白点'), '没学到过渡词');
});

t('连写 15 篇过渡词高度分散', () => {
  const A = loadApp().__app;
  const CN = A.CONN;
  const stat = {};
  for (let b = 0; b < 3; b++) {
    A.planBatch(5).forEach(x => {
      CN.forEach(k => { if (String(x.body).includes(k)) stat[k] = (stat[k] || 0) + 1; });
      A.corpusAdd({ title: x.title, body: x.body, coins: x.coins, cat: x.cat }, true);
    });
  }
  const total = Object.keys(stat).reduce((a, k) => a + stat[k], 0);
  const max = Math.max.apply(null, Object.keys(stat).map(k => stat[k]).concat([0]));
  // 15 篇共用过渡词，任何一个不该占 1/4 以上
  assert.ok(max <= 5, '单过渡词用了 ' + max + ' 次 / 共 ' + total + ' 次');
});

t('正文复用统计能挑出重复句', () => {
  const A = loadApp().__app;
  const st = A.bodyReuseStats(20);
  assert.ok(st.n >= 0);
  assert.ok(Array.isArray(st.conn) && Array.isArray(st.judge) && Array.isArray(st.ques));
  st.judge.forEach(x => assert.ok(x.n >= 2, '统计里不该出现只用了 1 次的'));
});

t('模型提示词带最近过渡词清单', () => {
  const A = loadApp().__app;
  A.rememberBody('conn', '说白了，');
  A.rememberBody('conn', '问题是，');
  const rc = A.recentConn();
  assert.ok(rc.length >= 2);
  assert.ok(/过渡词/.test(A.STYLE) || rc.length > 0);
});

t('STYLE 不再点名具体过渡词诱导复用', () => {
  const A = loadApp().__app;
  assert.ok(!/说白了.*问题是.*关键在于/.test(A.STYLE), 'STYLE 里不该列举具体词例');
});


// —— 三、标题后缀与雷区 ——
t('标题不再出现（2）这类序号后缀', () => {
  const A = loadApp().__app;
  const used = A.S.titles.slice();
  const out = [];
  for (let i = 0; i < 20; i++) {
    const t = A.makeTitle(['A', 'B', 'C'][i % 3], ['LDO'], used, '');
    used.push(t); out.push(t);
  }
  out.forEach(t => assert.ok(!/[（(]\s*\d+\s*[）)]/.test(t), '出现序号：' + t));
});

t('老台账 200+ 条时标题仍不重复', () => {
  const A = loadApp().__app;
  const hist = A.S.titles.slice();
  assert.ok(hist.length > 200, '历史库应有 200 条以上');
  const used = hist.slice();
  const out = [];
  for (let i = 0; i < 20; i++) { const t = A.makeTitle(['A', 'B', 'C'][i % 3], ['SUI'], used, ''); used.push(t); out.push(t); }
  for (let i = 0; i < out.length; i++)
    for (let j = i + 1; j < out.length; j++)
      assert.ok(A.sim(out[i], out[j]) < 0.25, '内部重复：' + out[i] + ' / ' + out[j]);
  out.forEach(t => { hist.forEach(h => assert.ok(A.sim(h, t) < 0.30, '撞历史：' + t)); });
});

t('标题不含高危词与雷区词', () => {
  const A = loadApp().__app;
  const bad = [];
  for (let i = 0; i < 60; i++) {
    const t = A.makeTitle(['A', 'B', 'C'][i % 3], ['LDO'], [], '');
    if (A.riskCoreHit(t) || A.minefieldHit(t)) bad.push(t);
  }
  assert.strictEqual(bad.length, 0, '带高危/雷区的标题：' + bad.join(' | '));
});

t('关键词库已经清掉高危词', () => {
  const A = loadApp().__app;
  ['A', 'B', 'C'].forEach(k => A.WLIB[k].forEach(w => {
    assert.ok(!A.riskCoreHit(w), 'WLIB.' + k + ' 里的「' + w + '」仍是高危词');
    assert.ok(!A.minefieldHit(w), 'WLIB.' + k + ' 里的「' + w + '」仍是雷区词');
  }));
});

t('关键词库每个词都有对应动作', () => {
  const A = loadApp().__app;
  ['A', 'B', 'C'].forEach(k => A.WLIB[k].forEach(w => {
    assert.ok(typeof A.ACTL[w] === 'string' && A.ACTL[w].length > 0, w + ' 缺 ACTL');
  }));
});

t('剥后缀：只剥结尾的（数字）', () => {
  const A = loadApp().__app;
  assert.strictEqual(A.stripDupSuffix('LDO 不动了，清算线才开始（2）'), 'LDO 不动了，清算线才开始');
  assert.strictEqual(A.stripDupSuffix('标题（12）'), '标题');
  // 中间的括号不动
  assert.strictEqual(A.stripDupSuffix('看（2）个细节'), '看（2）个细节');
});

t('一键清理台账后缀', () => {
  const A = loadApp().__app;
  A.S.titles = ['A 这一篇标题很长（2）', 'B 这一篇标题也不短', 'C 这一篇标题够长（3）'];
  const n = A.cleanTitleSuffixes();
  assert.strictEqual(n, 2);
  assert.ok(!A.S.titles.some(x => /（\d+）/.test(x)));
});

t('导入标题顺手剥后缀', () => {
  const A = loadApp().__app;
  A.S.titles = [];
  const r = A.importTitles(['比特币这波走完该看什么（2）', '以太坊的手续费到底进了谁的口袋']);
  assert.strictEqual(r.add, 2);
  assert.strictEqual(r.fixed, 1);
});

t('骨架窗口只看最近 40 条', () => {
  const A = loadApp().__app;
  assert.strictEqual(typeof A.SKEL_WINDOW, 'number');
  assert.ok(A.SKEL_WINDOW >= 20 && A.SKEL_WINDOW <= 100);
  // 造 45 条同一个模板产出的标题，全库统计应该 45，窗口统计只到 40
  const p = A.TITLE_PAT[0];
  const one = p.replace(/\{c\}/g, 'BTC').replace(/\{w\}/g, '手续费').replace(/\{a\}/g, '看清');
  const list = [];
  for (let i = 0; i < 45; i++) list.push(one);
  const all = A.patUsage(list).reduce((a, b) => a + b, 0);
  const win = A.patUsage(list, A.SKEL_WINDOW).reduce((a, b) => a + b, 0);
  assert.strictEqual(all, 45, '全库统计应为 45');
  assert.strictEqual(win, A.SKEL_WINDOW, '窗口统计应封顶在 ' + A.SKEL_WINDOW);
});


// —— 四、重复识别不重复计分 ——
t('同一篇稿的指纹稳定一致', () => {
  const A = loadApp().__app;
  const body = '$BTC 现报 90000（近 24 小时 +1.20%）。节点要抵押，作恶会被罚。';
  assert.strictEqual(A.bodyFinger('标题A', body), A.bodyFinger('标题A', body));
  assert.strictEqual(A.bodyFinger('标题A', body), A.bodyFinger('标题A', body.replace(/\s+/g, '')));
});

t('不同稿子指纹不同', () => {
  const A = loadApp().__app;
  assert.notStrictEqual(A.bodyFinger('标题A', '这是第一篇的内容，讲授权和提款'), A.bodyFinger('标题B', '这是第二篇的内容，讲滑点和深度'));
});

t('同一篇 6 小时内不会重复计分', () => {
  const A = loadApp().__app;
  const k = A.bodyFinger('标题A', '同样是这段正文内容');
  A.markFailSeen(k);
  assert.strictEqual(A.failSeenRecently(k), true);
});

t('重复识别不把边界词顶成硬禁', () => {
  const A = loadApp().__app;
  const body = '$BTC 现报 90000。跑路之前先想清楚，喊单要自己判断。';
  const k = A.bodyFinger('测试标题', body);
  // 第一次：跑路、喊单各 +4，落在建议替换
  A.bumpFromFail(['跑路', '喊单']);
  assert.strictEqual(A.S.risk['跑路'].lv, 1);
  A.markFailSeen(k);
  // 第二次同一篇：走重复分支，不再加分
  if (!A.failSeenRecently(k)) A.bumpFromFail(['跑路', '喊单']);
  assert.strictEqual(A.S.risk['跑路'].lv, 1, '第二次不该升级');
  assert.ok(A.S.risk['跑路'].s <= 4, '分数不该翻倍');
});

t('真重复两次才会升级（对照）', () => {
  const A = loadApp().__app;
  // 用能正常入库的普通词；「释放」这类学习禁区词根本不进词库，测不出升级
  A.bumpFromFail(['喊单']);
  assert.strictEqual(A.S.risk['喊单'].lv, 1);
  A.bumpFromFail(['喊单']);
  assert.strictEqual(A.S.risk['喊单'].lv, 2, '两次不同的稿子被拦，才该升级');
});

t('指纹表有上限不无限增长', () => {
  const A = loadApp().__app;
  for (let i = 0; i < 80; i++) A.markFailSeen('k' + i);
  assert.ok(Object.keys(A.S.failSeen).length <= 60);
});

// —— 学习型素材 JSON 导入 ——
t('normFactRow 校验与清洗', () => {
  const A = loadApp().__app;
  const f = A.normFactRow(['sol', 'x', '结构', '基础费很低，优先费另算']);
  assert.strictEqual(f[0], 'SOL');
  assert.strictEqual(f[1], 'm', '非法 kind 回退 m');
  assert.strictEqual(f[3], '基础费很低，优先费另算');
  assert.strictEqual(A.normFactRow(['BTC', 'm', '结构', '短']), null, '文本过短丢弃');
  assert.strictEqual(A.normFactRow(['坏币!', 'm', '结构', 'xxxxxxxx']), null, '非法币名丢弃');
  assert.strictEqual(A.normFactRow('notarray'), null);
});

t('importFactsJSON 去重/计数/兼容纯数组', () => {
  const A = loadApp().__app;
  const payload = { facts: [
    ['ZEC', 'm', '安全', '查看密钥只能对账不能花费，权限分离'],
    ['ZEC', 'm', '安全', '查看密钥只能对账不能花费，权限分离'],
    ['BAD', 'm', '结构', '短'],
    ['LINK', 'm', '结构', 'CCIP 按代币池和方向分别限流，额度随时间恢复'],
  ]};
  const r = A.importFactsJSON(JSON.stringify(payload));
  assert.strictEqual(r.added, 2, '两条合法且不重复');
  assert.strictEqual(r.dup, 1, '同批完全重复算 dup');
  assert.strictEqual(r.bad, 1, '坏行算 bad');
  assert.ok(A.pfacts('ZEC').some(f => f[3].includes('查看密钥')));
  // 再导一次：与已入库高相似，全部跳过
  const r2 = A.importFactsJSON(JSON.stringify([['LINK','m','结构','CCIP 按代币池和方向分别限流，额度随时间恢复']]));
  assert.strictEqual(r2.added, 0);
  assert.strictEqual(r2.dup, 1);
  assert.throws(() => A.importFactsJSON('{not json'), /JSON/);
  assert.throws(() => A.importFactsJSON(JSON.stringify({foo:1})), /facts/);
});

t('facts_learn.json 结构合法、币种在池、零静态雷区', () => {
  const fs = require('fs'), path = require('path');
  const A = loadApp().__app;
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'facts_learn.json'), 'utf8'));
  const rows = raw.facts;
  assert.ok(rows.length >= 30, '至少 30 条，实际 ' + rows.length);
  const coins = new Set(A.D.coins.map(c => c.s));
  const banned = A.D.banned || [];
  rows.forEach(r => {
    assert.strictEqual(r.length, 4, '必须 4 元组: ' + JSON.stringify(r));
    assert.ok(coins.has(r[0]), '币种不在池: ' + r[0]);
    assert.ok(['m','p','g','a'].includes(r[1]), 'kind 非法: ' + r[1]);
    banned.forEach(w => assert.ok(!r[3].includes(w), '命中雷区「' + w + '」: ' + r[3]));
  });
});

// —— 汇总 ——
let pass = 0, fail = 0;
results.forEach(r => {
  if (r.ok) { pass++; console.log('ok   ' + r.name); }
  else { fail++; console.log('FAIL ' + r.name + '\n     ' + r.err); }
});
console.log('\n# pass ' + pass);
console.log('# fail ' + fail);
process.exit(fail ? 1 : 0);
