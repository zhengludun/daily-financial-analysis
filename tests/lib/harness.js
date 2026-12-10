'use strict';
/* 测试夹具：把模板脚本放进 node:vm 跑，注入最小浏览器环境。
   不依赖 jsdom / 第三方包，只用 Node 内置模块。 */
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');

function makeStore() {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    clear: () => m.clear(),
    _map: m,
  };
}

function makeEl(id) {
  return {
    id, innerHTML: '', textContent: '', value: '', style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    querySelectorAll: () => [],
    querySelector: () => null,
    closest: () => null,
    matches: () => false,
    appendChild() {}, removeChild() {},
    addEventListener() {}, removeEventListener() {},
    focus() {}, click() {}, select() {},
    setAttribute() {}, getAttribute: () => null,
    onclick: null,
  };
}

function makeDocument() {
  const els = new Map();
  const get = id => {
    if (!els.has(id)) els.set(id, makeEl(id));
    return els.get(id);
  };
  return {
    getElementById: get,
    querySelectorAll: () => [],
    querySelector: () => null,
    createElement: tag => makeEl(tag),
    body: makeEl('body'),
    documentElement: makeEl('html'),
    addEventListener() {},
  };
}

/* 从构建产物里提取真实 D（与线上数据一致） */
function realData() {
  const built = fs.readFileSync(path.join(ROOT, '每日金融分析.html'), 'utf8');
  const m = built.match(/const D = ([\s\S]*?);\nconst KEY/);
  if (!m) throw new Error('提取不到构建数据 D');
  return m[1];
}

function loadApp(opts = {}) {
  const tpl = fs.readFileSync(path.join(ROOT, 'src', 'wb4_template.html'), 'utf8');
  const start = tpl.indexOf('<script>') + '<script>'.length;
  const end = tpl.lastIndexOf('</script>');
  let code = tpl.slice(start, end);

  const dataExpr = opts.data ? JSON.stringify(opts.data) : realData();
  code = code.replace('const D = __DATA__;', 'const D = ' + dataExpr + ';');
  // 暴露内部变量给测试（let/const 不会自动挂到 vm context）
  code += '\n;globalThis.__app={S,D,RT,LOG,POOL,planBatch,corpusAdd,humanABStats,HUMAN_STYLE,chars,splitSents,MIN_CHARS,MAX_CHARS,TARGET_CHARS,TRIM_TO,TITLE_PAT,PAT_CAP,SKEL_CAP,TITLE_SIM_WINDOW,TITLE_DUP_SIM,TITLE_BAN_SIM,PROVEN_CAP,PROVEN_BOOST,PROVEN_SIM,PROVEN_DUP_SIM,provenSkels,patSkeleton,patUsage,titleSkeleton,titleClusters,importTitles,extractTitleList,makeTitle,sim,stripDupSuffix,cleanTitleSuffixes,bodyFinger,failSeenRecently,markFailSeen,FAIL_SEEN_TTL,minefieldHit,SKEL_WINDOW,WLIB,ACTL,riskLevelOf,isWhite,bumpRisk,bumpFromFail,bumpFromLow,offsetFromHigh,isLowTraffic,hardBanned,softBanned,applyRiskReplace,applyTrafficWeights,detectPublishFail,checkArticle,getRules,CONN,JUDGE,QUES,BODY_RECENT_MAX,HARD_CAP,wordFits,WORD_CLASS,PAT_OK_CLASS,PAT_OK_WORDS,pageReview,pageDash,pageSet,pageWrite,artCard,hardFit,RISK_CORE,riskCoreHit,riskCoreIn,normRiskWords,RISK_WORD_MAX,trimHard,recentList,rememberBody,recentConn,learnBodyPatterns,bodyReuseStats,pickJudges,pickQues,importFactsJSON,normFactRow,pfacts,FACT_KINDS,STYLE,postDays,postDaily,titleFlowTilt,coinTraffic,weightCats,FLOW_PRIOR_N,COIN_MULT_MIN,COIN_MULT_MAX,CAT_PRIOR_N,TITLE_FLOW_SHORT,TITLE_FLOW_LONG,TITLE_FLOW_YOU,backupName,applyImp,normViews,mergeViews,impOldViews,impFlag,PAT_INTENT,sendBlock,SEND_TAG_CAP,RISK_LEARN_BLOCK,riskJunk,sanitizeRisk,migrateCorpus,MIG,finishFailRewrite,postTimeSeq,recentPostSkels,postSkelPressure,postSkelTop,POST_SKEL_WINDOW,POST_SKEL_SOFT};';

  const store = opts.store || makeStore();
  const sandbox = {
    console,
    localStorage: store,
    LS: store,
    document: makeDocument(),
    location: { search: '', href: '', reload() {} },
    fetch: opts.fetch || globalThis.fetch,
    setTimeout, clearTimeout, setInterval, clearInterval,
    URLSearchParams, URL,
    confirm: () => true,
    alert() {},
    navigator: { clipboard: { writeText: async () => {} }, platform: 'node' },
    Date, Math, JSON, RegExp, Array, Object, String, Number, Boolean,
    Set, Map, Promise, Error, TypeError, Symbol, parseInt, parseFloat, isNaN,
    encodeURIComponent, decodeURIComponent, structuredClone,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'wb4_template.vm.js' });
  return sandbox;
}

module.exports = { loadApp, makeStore, makeDocument, ROOT };
