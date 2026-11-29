// APK 打包后的页面自动测试：以 file:// 打开 assets/index.html，模拟 WebView 环境
// 覆盖：页面自检、备份导出、备份导入、原始备份还原、原生桥接导出
const PORT = process.env.DF_PORT || '9447';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const l = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json();
const p = l.find(x => x.type === 'page');
const w = new WebSocket(p.webSocketDebuggerUrl);
let i = 0;
const m = new Map();
w.onmessage = e => {
  const d = JSON.parse(e.data);
  if (m.has(d.id)) { m.get(d.id)(d); m.delete(d.id); }
};
await new Promise(r => (w.onopen = r));

const ev = async expr => {
  const r = await new Promise(r => {
    const n = ++i;
    m.set(n, r);
    w.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } }));
  });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval error');
  return r.result?.result?.value;
};

let failed = 0;
const ok = (name, cond, detail) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (detail === undefined ? '' : '  ' + detail));
  if (!cond) failed++;
};

const gotoSet = async () => {
  await ev(`(function(){const t=document.querySelector('.tab[data-v="set"]'); if(t)t.click(); return 1})()`);
  await sleep(350);
};

const exportBackup = async () => {
  await gotoSet();
  const raw = await ev(`(function(){
    let cap=null; const orig=window.download;
    window.download=function(n,t){cap={name:n,txt:t}};
    const b=document.getElementById('stExp'); if(b) b.click();
    window.download=orig;
    return JSON.stringify(cap||{});
  })()`);
  return JSON.parse(raw);
};

const importFile = async (obj, fname) => {
  await gotoSet();
  await ev(`(async function(){
    const inp=document.getElementById('stFile');
    if(!inp) return 'no input';
    const dt=new DataTransfer();
    dt.items.add(new File([${JSON.stringify(JSON.stringify(obj))}],${JSON.stringify(fname)},{type:'application/json'}));
    inp.files=dt.files;
    inp.dispatchEvent(new Event('change',{bubbles:true}));
    await new Promise(r=>setTimeout(r,700));
    return 'ok';
  })()`);
  await sleep(300);
};

console.log('\n[1] 页面自检');
const self = JSON.parse(await ev('JSON.stringify((function(){const r=SELFTEST_run();return {pass:r.pass,total:r.total,items:r.items};})())'));
ok('自检全过', self.pass === self.total, self.pass + '/' + self.total);
if (self.pass !== self.total) self.items.filter(x => !x.ok).forEach(x => console.log('     ✗ ' + x.name + ' got=' + x.got));

console.log('\n[2] 运行环境');
ok('协议是 file', (await ev('location.protocol')) === 'file:');
ok('localStorage 可写', (await ev(`(function(){try{localStorage.setItem('__t','1');const v=localStorage.getItem('__t');localStorage.removeItem('__t');return v==='1'}catch(e){return false}})()`)) === true);
ok('核心函数齐全', (await ev('typeof planBatch==="function" && typeof exportCsv==="function" && typeof applyBackup==="function" && typeof checkBackup==="function"')) === true);

console.log('\n[3] 备份导出');
await gotoSet();
const exp = await exportBackup();
ok('导出名是 json', String(exp.name || '').endsWith('.json'), exp.name);
let backup = null;
try { backup = JSON.parse(exp.txt); } catch (e) {}
ok('备份能解析', !!backup);
let originPosts = 0, originTitles = 0;
if (backup) {
  originPosts = backup.posts.length;
  originTitles = backup.titles.length;
  ok('含台账字段', Array.isArray(backup.posts), originPosts + ' 篇');
  ok('含标题字段', Array.isArray(backup.titles), originTitles + ' 条');
  ok('含设置', !!backup.settings && typeof backup.settings.key !== 'undefined');
}

console.log('\n[4] 备份导入');
const fake = {
  posts: [{ t: '导入测试篇一', v: 1234, h: 9, cat: 'A', d: '2026-11-29', b: '手动' }],
  titles: ['t1', 't2'],
  settings: { key: 'sk-test', model: 'deepseek-chat', baseURL: 'https://api.deepseek.com', perDay: 15, startN: 5, noThink: true },
  corpus: [], pending: [], extraFacts: [], sent: { d: '', n: 0 }
};
await importFile(fake, 'bak.json');
const after = await exportBackup();
let aj = null;
try { aj = JSON.parse(after.txt); } catch (e) {}
ok('导入后能再导出', !!aj);
if (aj) {
  ok('台账换成备份里的 1 篇', aj.posts.length === 1, aj.posts.length + ' 篇');
  ok('标题库换成 2 条', aj.titles.length === 2, aj.titles.length + ' 条');
  ok('台账标题正确', aj.posts[0] && aj.posts[0].t === '导入测试篇一');
  ok('流量保留', aj.posts[0] && aj.posts[0].v === 1234, aj.posts[0] && aj.posts[0].v);
}

console.log('\n[5] 坏备份要被拦住');
await gotoSet();
const badRaw = await ev(`(async function(){
  const inp=document.getElementById('stFile');
  const dt=new DataTransfer();
  dt.items.add(new File(['{"foo":1}'],'bad.json',{type:'application/json'}));
  inp.files=dt.files;
  inp.dispatchEvent(new Event('change',{bubbles:true}));
  await new Promise(r=>setTimeout(r,500));
  return document.getElementById('toast') ? document.getElementById('toast').textContent : '';
})()`);
ok('坏备份给了提示', String(badRaw).includes('失败') || String(badRaw).includes('格式'), badRaw);
const stillOne = await exportBackup();
let sj = null;
try { sj = JSON.parse(stillOne.txt); } catch (e) {}
ok('坏备份没有破坏数据', !!sj && sj.posts.length === 1, sj ? sj.posts.length + ' 篇' : 'null');

console.log('\n[6] 还原原始备份');
await importFile(backup, 'origin.json');
const back = await exportBackup();
let bj2 = null;
try { bj2 = JSON.parse(back.txt); } catch (e) {}
ok('台账条数回到原值', !!bj2 && bj2.posts.length === originPosts, bj2 ? bj2.posts.length + '/' + originPosts : 'null');
ok('标题条数回到原值', !!bj2 && bj2.titles.length === originTitles, bj2 ? bj2.titles.length + '/' + originTitles : 'null');

console.log('\n[7] 原生导出桥接（模拟 Android）');
const bridge = await ev(`(function(){
  let got=null;
  window.AndroidBridge={ saveText:function(n,t){ got={name:n,len:String(t).length}; return '下载/'+n; } };
  try{ download('测试台账.csv','a,b,c'); }catch(e){ return 'ERR '+e.message; }
  window.AndroidBridge=undefined;
  return JSON.stringify(got||{});
})()`);
let br = null;
try { br = JSON.parse(bridge); } catch (e) {}
ok('桥收到文件名', !!br && String(br.name || '').endsWith('.csv'), br && br.name);
ok('桥收到内容', !!br && br.len > 0, br && br.len);
const errCase = await ev(`(function(){
  window.AndroidBridge={ saveText:function(){ throw new Error('disk full') } };
  let toastText='';
  const oldToast=window.toast; window.toast=function(m){toastText=m};
  download('x.csv','y');
  window.toast=oldToast; window.AndroidBridge=undefined;
  return toastText;
})()`);
ok('桥报错会提示而不是白屏', String(errCase).includes('失败'), errCase);

console.log('\n结果：' + (failed === 0 ? '全部通过' : failed + ' 项失败'));
w.close();
process.exit(failed === 0 ? 0 : 1);
