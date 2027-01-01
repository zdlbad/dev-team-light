// 给 document、location 装个假的，把页面脚本跑一遍，每一级各画一次；报错就说明页面会白板。
// 页面挂在 main、窗口那一层（#pop）、顶栏、document 上的处理函数都记下来，断言里能模拟点一下。
// 页面里写死的样例是样板 sample/ 照工作台的算法算出来的那一份；断言里的模块名、号都是样板的。
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const html = fs.readFileSync(`${__dirname}/小样.html`, 'utf8');
const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const { pageData } = require('../../lib/project.js');
const { cardLines } = require('../../lib/card.js');
const els = {}, docOn = {};
const el = (id) => (els[id] ??= { innerHTML: '', hidden: false, disabled: false, scrollTop: 0, remove() {}, on: {}, addEventListener(k, f) { (this.on[k] ??= []).push(f) }, dataset: {}, className: '', style: {} });
global.Shell = require('../../lib/shell.js').Shell;
global.document = { getElementById: el, querySelector: el, querySelectorAll: () => [], addEventListener(k, f) { (docOn[k] ??= []).push(f) } };
global.location = { hash: '', search: '' };
global.innerWidth = 1200; global.innerHeight = 800;
// 答、留言、选做不做的时候 post 出去的记下来看（不真发）
global.__posts = [];
global.fetch = (u, o) => { global.__posts.push({ u: decodeURIComponent(u), body: JSON.parse(o.body) }); return new Promise(() => {}) };
// 把页面脚本跑一遍：hash 是地址，data 是工作台注入的数据（不给就是单开，用页面里写死的样例），search 是地址「?」后面的，tail 是跑完接着跑的一句，pre 是页面画第一遍之前先跑的一句（用来临时改页面里那份样例，sample/ 不动）。
// 跑完以后 APP 是页面里活的那一个多级页面，P 是页面里的几样东西（tail 里往 global.__P 上放）
let APP = null, P = null;
const FIRST_DRAW = ";({ cx: context, v: view } = parseHash('map'))";
if (script.split(FIRST_DRAW).length !== 2) throw new Error('页面脚本里找不到画第一遍的那一句');
function run(hash, { data, search = '', tail = '', pre = '' } = {}) {
  global.window = { addEventListener() {}, DATA: data };
  global.location.hash = hash; global.location.search = search;
  for (const k of Object.keys(els)) delete els[k];
  for (const k of Object.keys(docOn)) delete docOn[k];
  global.__posts.length = 0;
  eval(script.replace(FIRST_DRAW, () => pre + FIRST_DRAW) + '\n global.__P = { ml: ML(), view: () => view, sample: SAMPLE_DATA, keyOf, parseHash, answerModule: typeof answerModule === "function" ? answerModule : null, live: LIVE, dec: () => (DEC ? DEC.items : null) };\n' + tail + '\n');
  P = global.__P; APP = P.ml;
}
const fire = (list, ev) => (list ?? []).forEach((f) => f(ev));
const at = (map) => ({ closest: (q) => map[q] ?? null });
const click = (sel, dataset) => fire(els.main.on.click, { preventDefault() {}, target: { closest: (q) => (q === sel ? { dataset } : q === '.ml' ? {} : null) } });
const canvas = () => els.canvas.innerHTML, biz = () => els['col-biz'].innerHTML, fnCol = () => els['col-fn'].innerHTML, memCol = () => els['col-mem'].innerHTML;
const count = (s, t) => s.split(t).length - 1;
const text = (s) => s.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, '');
let pass = 0, fail = 0;
const ok = (name, cond, more) => { if (cond) pass++; else { fail++; console.log('不过：' + name + (more ? '\n  ' + String(more).slice(0, 600) : '')) } };
const attempt = (name, f) => { try { f() } catch (e) { fail++; console.log('不过：' + name + '\n  报错了：' + (e.stack ?? e.message).split('\n').slice(0, 4).join(' | ')) } };
// 画出来的每个矩形都得在画布里（translate 算进去）
const inBounds = (s) => {
  const m = s.match(/<svg width="([\d.]+)" height="([\d.]+)"[^>]*>/); if (!m) return false;
  const svg = s.slice(m.index, s.indexOf('</svg>', m.index));
  const t = svg.match(/translate\(([-\d.]+) ([-\d.]+)\)/), dx = t ? +t[1] : 0, dy = t ? +t[2] : 0;
  const vb = m[0].match(/viewBox="[-\d.]+ ([-\d.]+) ([\d.]+) ([\d.]+)"/), oy = vb ? +vb[1] : 0;
  const W = vb ? +vb[2] : +m[1], H = vb ? +vb[3] : +m[2];
  let n = 0;
  for (const r of svg.matchAll(/<rect[^>]*? x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)) {
    const x = +r[1] + dx, y = +r[2] + dy - oy; n++;
    if (x < 0 || y < 0 || x + +r[3] > W + 0.5 || y + +r[4] > H + 0.5) return false;
  }
  return n > 0;
};
const CX = '样例系统';
// 页面文件里写死的那一行，照原样读出来（页面跑起来以后会往这份数据上添东西，所以不拿跑过的那一份比）
const WRITTEN = (() => { const l = html.split('\n').filter((x) => x.startsWith('const SAMPLE_DATA = ')); if (l.length !== 1) throw new Error('页面里开头是「const SAMPLE_DATA = 」的行要正好一行'); return JSON.parse(l[0].slice('const SAMPLE_DATA = '.length).trim()) })();
const SAMPLE = () => { const { OPEN, OPENC, ...d } = pageData(path.join(root, 'sample'), '业务'); return d };
const LIVE_DATA = (edit) => { const d = JSON.parse(JSON.stringify(pageData(path.join(root, 'sample'), '业务'))); d.WB = { project: 'sample', pages: ['总览', '业务', '界面', '架构与代码'], current: '业务', base: '/sample', protos: [] }; edit?.(d); return d };

// ---- 一、写死的样例和工作台算的一模一样 ----
attempt('写死的样例', () => {
  run('#' + CX + '/map');
  ok('页面里写死的样例，和工作台照 sample/ 算出来的那一份一模一样（不一样就重跑合样板的脚本）', JSON.stringify(WRITTEN) === JSON.stringify(SAMPLE()));
  ok('单开页面时不算接着工作台', P.live === false);
  ok('多级页面拿到样板里写了的三个模块', Object.keys(APP.MODS).join() === [CX + '/参与者档案', CX + '/她名下的钱', CX + '/服务与申报'].join(), Object.keys(APP.MODS).join());
});

// ---- 二、每一级点开，画得出来、不报错、不空，页面上没有旧的叫法 ----
const BAD = /undefined|NaN|\[object Object\]|null</;
const OLDWORD = /主题|业务模块|旧写法/;
const seen = { mod: 0, item: 0, stage: 0, step: 0, fn: 0, mem: 0, beh: 0, box: 0 };
function open(key, name) {
  let err = null;
  try { APP.select(key) } catch (e) { err = e }
  ok(name + '：点得开', !err, err && err.stack);
  if (err) return false;
  ok(name + '：选中的就是它', APP.state().SEL === key, APP.state().SEL);
  ok(name + '：画布不空', canvas().length > 100, canvas().slice(0, 200));
  const all = canvas() + biz() + fnCol() + memCol();
  const m = all.match(BAD);
  ok(name + '：画布和三栏里没有 undefined、NaN、[object Object]', !m, m && all.slice(Math.max(0, m.index - 160), m.index + 40));
  const w = text(all).match(OLDWORD);
  ok(name + '：画布和三栏的字里没有「主题」「业务模块」「旧写法」', !w, w && text(all).slice(Math.max(0, w.index - 80), w.index + 40));
  return true;
}
attempt('每一级点开', () => {
  run('#' + CX + '/map');
  const K = APP.K;
  open('x:home', '项目那一级');
  open(K.sys(APP.SYS[CX]), '系统 ' + CX);
  for (const T of Object.values(APP.MODS)) {
    const tid = T.id;
    if (open(K.mod(T), '模块 ' + tid)) {
      seen.mod++;
      const c = canvas(), intro = T.raw.info.intro || {};
      const at3 = ['<div class="mcd"', '<h3 class="msh">输入和数据落点', '<h3 class="msh">每个人来这里做什么'].map((x) => c.indexOf(x));
      ok('模块 ' + tid + '：从上到下是卡片、输入和数据落点、每个人来这里做什么；没有「负责的业务场景」那一块', at3.every((x, i) => x > 0 && (!i || x > at3[i - 1])) && !c.includes('负责的业务场景'), at3.join());
      ok('模块 ' + tid + '：地址是 <系统>/module/<模块>', location.hash === CX + '/module/' + tid && P.view() === 'module/' + tid, location.hash);
      ok('模块 ' + tid + '：每个人来这里做什么一个角色一个名字', (intro.roles || []).length > 0 && (intro.roles || []).every((r) => c.includes('<div class="rl"><b>' + r.who + '</b><ul><li>')));
      ok('模块 ' + tid + '：数据落点一个成员一张卡，点了去成员', T.members.length > 0 && T.members.every((m) => c.includes('data-tf="mem:' + m.name + '"><a class="op" data-go="' + K.mem(T, m.name) + '">打开</a><b>' + m.name + '</b>')));
      ok('模块 ' + tid + '：中间的框写模块的名字，下方一个业务事项一行', c.includes('<div class="tbox"><b>' + T.title + '</b>') && T.items.every((it) => c.includes('data-tf="it:' + it.gid + '"')));
    }
    for (const it of T.items) {
      if (open(K.item(T, it.gid), '事项 ' + tid + ' ' + it.gid)) {
        seen.item++;
        const c = canvas();
        ok('事项 ' + tid + ' ' + it.gid + '：标题「业务事项：名字」', c.includes('<h2 class="ttl">业务事项：' + it.node.name + '</h2>'));
        if (!it.listed) ok('事项 ' + tid + ' ' + it.gid + '：' + (it.stages.length ? '「分 n 段，从左到右」，最上面一条色带' : '「不分段 · n 步」，没有色带'), it.stages.length ? c.includes('分 ' + it.stages.length + ' 段，从左到右') && count(c, '<div class="fg-band"') >= it.stages.length : c.includes('不分段 · ' + it.all.length + ' 步') && !c.includes('class="fg-band"'));
        if (!it.listed) ok('事项 ' + tid + ' ' + it.gid + '：一行一个来办的人，最下面一行写系统办了什么', c.includes('class="fg-l" data-lane=') && c.includes('这一步里系统办了什么'));
      }
      const stages = []; const go = (S) => { stages.push(S); S.sub.forEach(go) }; it.stages.forEach(go);
      for (const S of stages) if (open(K.stage(T, S.gid), '段 ' + tid + ' ' + S.gid)) { seen.stage++; ok('段 ' + tid + ' ' + S.gid + '：标题是段名，下面有「这一段谁来做什么」的图', canvas().includes('<h2 class="ttl">' + S.label + '：') && canvas().includes('这一段谁来做什么')) }
      for (const e of it.all) if (open(K.step(T, e.gid), '步骤 ' + tid + ' ' + e.gid)) {
        seen.step++;
        ok('步骤 ' + tid + ' ' + e.gid + '：画的是这一步那条命令（或者查询、响应）的图，有能办的人', canvas().includes('class="mcg"') && canvas().includes('<h3 class="msh">这一步的' + T.fns[e.fid].kind) && canvas().includes('能办的人'));
        ok('步骤 ' + tid + ' ' + e.gid + '：地址是 <系统>/module/<模块>/<号>', location.hash === CX + '/module/' + tid + '/' + e.gid, location.hash);
      }
    }
    for (const fid of Object.keys(T.fns)) if (open(K.fn(T, fid), '系统功能 ' + tid + ' ' + fid)) { seen.fn++; ok('系统功能 ' + tid + ' ' + fid + '：标题里有它的名字', canvas().includes(T.fns[fid].f.name)) }
    for (const m of T.members) {
      if (open(K.mem(T, m.name), '成员 ' + tid + ' ' + m.name)) { seen.mem++; ok('成员 ' + tid + ' ' + m.name + '：有「它有哪些属性」的表，表头是属性', canvas().includes('<h3 class="msh">它有哪些属性') && canvas().includes('<tr><th>属性</th><th>哪一类</th><th>是什么</th></tr>')) }
      for (const b of m.behaviors || []) if (open(K.beh(T, b.id), '行为 ' + tid + ' ' + b.id)) seen.beh++;
    }
  }
  for (const id of ['评估与分资金', '照护计划与预算', '系统名录']) if (open('x:box:' + CX + '/' + id, '只留了框的模块 ' + id)) seen.box++;
  open('x:none:聊天 app', '业务还没有画的系统');
  ok('三个写了的模块、三个只留了框的模块、七个业务事项、十五步都点到了', seen.mod === 3 && seen.box === 3 && seen.item === 7 && seen.step === 15 && seen.fn > 20 && seen.mem >= 8 && seen.beh > 5, JSON.stringify(seen));
});

// ---- 三、左边栏：项目、系统、模块 ----
attempt('左边栏', () => {
  run('#' + CX + '/map');
  const b = biz();
  ok('左边栏最上面一行是项目，写着有几个系统', b.includes('<div class="tr sys0" style="--d:0" data-tg="x:sys-shut">') && b.includes('<b>AgedCareProvider</b></span><small>项目 · 3 个系统</small>'), b.slice(0, 300));
  ok('左边栏一个上下文一行，叫系统，写着几个模块、写了几个', b.includes('<a class="nm" data-go="sys:' + CX + '"><b>' + CX + '</b></a><small title="系统 · 6 个模块，写了 3 个">系统 · 6 个模块，写了 3 个</small>'));
  ok('左边栏没有「共享内核」这一行', !text(b).includes('共享内核'));
  const order = ['mod:' + CX + '/参与者档案', 'mod:' + CX + '/她名下的钱', 'mod:' + CX + '/服务与申报', 'x:box:' + CX + '/评估与分资金', 'x:box:' + CX + '/照护计划与预算', 'x:box:' + CX + '/系统名录'].map((k) => b.indexOf('data-go="' + k + '"'));
  ok('系统下面先是写了的模块，后面是全局图上只留了框的模块', order.every((x, i) => x > 0 && (!i || x > order[i - 1])), order.join());
  ok('只留了框的模块灰着，行尾写「还没有写」', b.includes('<div class="tr off" style="--d:1"><span class="tri"></span><a class="nm" data-go="x:box:' + CX + '/系统名录">系统名录</a><small>还没有写</small></div>'));
  ok('业务还没有画的系统也列一行', b.includes('data-go="x:none:聊天 app"><b>聊天 app</b></a><small>这个系统的业务还没有画</small>'));
  ok('模块后面带没答的待定、没处理的留言的条数（单开时页面自己数）', b.includes('data-go="mod:' + CX + '/她名下的钱">她名下的钱</a><small title="2 个业务事项 · 3 步">2 个业务事项 · 3 步</small><i class="bdg" title="还没答的待定 6 条">6</i><i class="cmn" title="还没处理的留言 1 条">1</i>'));
  ok('最下面是「路线甘特图」一组，没有别的组', b.includes('class="tr tailg"') ? text(b.slice(b.indexOf('class="tr tailg"'))).includes('路线甘特图') : !b.includes('oldg'), text(b).slice(-200));
  APP.toggle('mod:' + CX + '/服务与申报');
  ok('展开一个模块：下面是它的业务事项', biz().includes('data-go="item:' + CX + '/服务与申报/g-1"'));
  click('[data-go]', { go: 'x:box:' + CX + '/系统名录' });
  ok('点只留了框的模块：画布上是它的卡片，地址是 <系统>/module/<模块>', APP.state().SEL === 'x:box:' + CX + '/系统名录' && canvas().includes('<div class="mcd off" data-card="系统名录">') && location.hash === CX + '/module/系统名录', APP.state().SEL + ' ' + location.hash);
  // 地址来回：每一种键写成地址，再从地址认回来
  const keys = ['x:home', 'sys:' + CX, 'mod:' + CX + '/她名下的钱', 'x:box:' + CX + '/评估与分资金', 'item:' + CX + '/服务与申报/g-1', 'step:' + CX + '/她名下的钱/g-2.1', 'fn:' + CX + '/她名下的钱/c-4', 'mem:' + CX + '/她名下的钱/基金账户'];
  const backs = keys.map((k) => { APP.select(k); const h = location.hash; location.hash = '#' + h; const { cx, v } = P.parseHash('cxmap'); location.hash = h; return P.keyOf(cx, v) === k ? '' : k + ' → ' + h + ' → ' + P.keyOf(cx, v) }).filter(Boolean);
  ok('地址来回：每一级写成地址，再打开这个地址，选中的还是它', backs.length === 0, backs.join('；'));
});

// ---- 四、模块的卡片 ----
attempt('模块的卡片', () => {
  run('#' + CX + '/module/她名下的钱');
  const c = canvas(), card = c.slice(c.indexOf('<div class="mcd"'), c.indexOf('<h3 class="msh">输入和数据落点'));
  const data = P.sample.BIZ[CX].CARDS['她名下的钱'];
  // 标签和次序照 lib/card.js 的 cardLines：它印的每一行开头是标签
  const want = cardLines(data).slice(1).map((l) => l.trim().split(/\s{2,}/)[0]);
  const got = [...card.matchAll(/<tr><th>([^<]+)<\/th>/g)].map((m) => m[1]);
  ok('卡片上每一行的标签和次序，和命令行印的卡片（lib/card.js 的 cardLines）一样', got.join() === want.join() && got.length >= 10, got.join() + ' ≠ ' + want.join());
  ok('卡片在模块画布的最上面：标题下面头一块', c.indexOf('<div class="mcd"') > 0 && c.indexOf('<div class="mcd"') < c.indexOf('<h3 class="msh">'));
  ok('卡片上的职责、负责的范围、不负责的范围是卡片数据里的话', text(card).includes(data.summary) && data.owns.every((s) => text(card).includes(s.replace(/[。.]+$/, ''))) && data.notOwns.every((s) => text(card).includes(s.replace(/[。.]+$/, ''))));
  ok('模块的职责只在卡片上写一遍，画布别处不再画', count(text(c), data.summary) === 1 && !c.includes('<h3 class="msh">模块职责'));
  ok('卡片上的成员点了去成员，对外提供的命令、查询点了去那一条', card.includes('<a data-go="mem:' + CX + '/她名下的钱/基金账户">基金账户</a>') && card.includes('<a data-go="fn:' + CX + '/她名下的钱/c-5">把分到的钱落到她名下的基金账户上</a>') && card.includes('<a data-go="fn:' + CX + '/她名下的钱/q-6">查一行申报行扣过款没有</a>'));
  ok('依赖的模块、依赖它的模块：一个模块一行，写出查询、调用命令的是哪一条，模块的名字点了去那个模块', card.includes('<div><a data-go="mod:' + CX + '/服务与申报">服务与申报</a>：查询「查一行申报行是否已通过政府审核」</div>') && card.includes('<div><a data-go="mod:' + CX + '/参与者档案">参与者档案</a>：调用命令「把分到的钱落到她名下的基金账户上」</div>'));
  ok('所在的业务路线说「环节」', text(card).includes('一位老人从建档到收到月结单：第二、第五个环节（这条路线共六个环节，对应 g-4、g-2.1）'));
  ok('没有的写「（没有）」', /<tr><th>对外发布的事件<\/th><td><div>（没有）/.test(card));
  click('[data-go]', { go: 'mod:' + CX + '/服务与申报' });
  ok('点卡片上别的模块的名字：去那个模块', APP.state().SEL === 'mod:' + CX + '/服务与申报' && canvas().includes('<div class="mcd" data-card="服务与申报">'));
  // 只留了框的模块：卡片上写明还没有写，带着全局图上那个框的 note，依赖它的模块照全局图上的线
  APP.select('x:box:' + CX + '/系统名录');
  const o = canvas();
  ok('只留了框的模块：标题下面写明全局图上只留了一个框、还没有写', o.includes('<h2 class="ttl">系统名录</h2>') && text(o).includes('模块 · 全局图上只留了一个框，还没有写'));
  ok('只留了框的模块：卡片头上写「还没有写」，下面是那个框的 note', o.includes('<span class="mco">全局图上只留了一个框，还没有写</span>') && o.includes('<p class="mcn">只留一个框，还没有写。</p>'));
  ok('只留了框的模块：依赖它的模块写全局图上那条线的话，写了的模块名点得过去', o.includes('<a data-go="mod:' + CX + '/服务与申报">服务与申报</a>：生成申报行的时候，问服务项所属的服务类型'));
  ok('只留了框的模块：成员只写名字、不带链接', /<tr><th>成员<\/th><td><div>服务组、服务类型、服务<\/div>/.test(o));
});

// ---- 五、系统一级：全局图、点一个框出卡片、共享内核 ----
attempt('系统一级', () => {
  run('#' + CX + '/map');
  const c = canvas(), map = c.slice(c.indexOf('<h3 class="msh">全局图'), c.indexOf('<h3 class="msh">共享内核'));
  const M = P.sample.BIZ[CX].MAP;
  ok('全局图上一个模块一个框，框上写模块的名字', M.modules.length === 6 && M.modules.every((g) => map.includes('data-g="' + g.id + '"') && map.includes('>' + g.id + '</text>')));
  ok('全局图画出来的框都在画布里', inBounds(map));
  ok('全局图上只留了框的模块画成另一种框，框里写「还没有写」', ['评估与分资金', '照护计划与预算', '系统名录'].every((id) => new RegExp('<g class="tp off[^"]*" data-g="' + id + '">').test(map)) && count(map, '<g class="tp off') === 3 && count(map, '>还没有写</text>') === 3 && ['参与者档案', '她名下的钱', '服务与申报'].every((id) => map.includes('<g class="tp" data-g="' + id + '">')));
  ok('全局图上的线：一条线一条，都带箭头', count(map, '<g class="ed') === M.edges.length || count(map, 'marker-end') >= 1, count(map, '<g class="ed') + ' / ' + M.edges.length);
  ok('没点框的时候，线都画着、不写字，没有哪条线亮着、哪个框变淡', !map.includes('class="lb') && !map.includes('class="ed on"') && !map.includes('class="ed dim"') && !/class="tp[^"]* dim"/.test(map));
  { click('.tp', { g: '服务与申报' });
    const c2 = canvas(), m2 = c2.slice(c2.indexOf('<h3 class="msh">全局图'), c2.indexOf('<h3 class="msh">共享内核'));
    const own = M.edges.filter((e) => e.from === '服务与申报' || e.to === '服务与申报').length;
    ok('点中一个框：它的线亮起来、线上写字，别的线变淡，和它没有关联的框变淡', own > 0 && count(m2, 'class="ed on"') === own && count(m2, 'class="ed dim"') === M.edges.length - own && m2.includes('class="lb') && /<g class="tp sel" data-g="服务与申报">/.test(m2) && /<g class="tp off dim" data-g="评估与分资金">/.test(m2), count(m2, 'class="ed on"') + ' / ' + own);
    click('.tp', { g: '服务与申报' }); }
  ok('没点框的时候，图下面是一句提示', map.includes('<p class="mut mcp">点全局图上的一个框，在这里看这个模块的卡片。</p>') && !map.includes('data-card='));
  {
    const R = P.sample.BIZ[CX].ROUTES, rt = c.slice(c.indexOf('<h3 class="msh">业务路线'), c.indexOf('<h3 class="msh">共享内核'));
    ok('全局图下面是「业务路线」：一条路线一张卡片，写着名字、目的和场景', R.length > 0 && c.indexOf('<h3 class="msh">业务路线') > c.indexOf('<h3 class="msh">全局图') && count(rt, 'class="mcd rtc"') === R.length && R.every((r) => rt.includes('<b>' + r.title + '</b>') && (!r.goal || rt.includes(r.goal.slice(0, 12))) && (!r.scene || rt.includes(r.scene.slice(0, 12)))), count(rt, 'class="mcd rtc"') + ' / ' + R.length);
    ok('业务路线的卡片上照先后列出经过的每一样，前面带模块的名字，点得过去', R.every((r) => r.items.length > 0) && count(rt, 'class="rtx') === R.reduce((n, r) => n + r.items.length, 0) && R[0].items.every((k) => rt.includes('<small>' + k.slice(0, k.indexOf('/')) + '</small><a data-go="')));
    ok('经过的每一样都往下写了步骤的路线，卡片上没有「还没有往下写」的那一句', !rt.includes('还没有往下写') && !rt.includes('class="rtw"'));
  }
  ok('从上到下：背景、全局图、共享内核、权限表；没有「模块」那一排小卡', (() => { const a = ['<p class="lead">', '<h3 class="msh">全局图', '<h3 class="msh">共享内核', '<h3 class="msh">权限表'].map((x) => c.indexOf(x)); return a.every((x, i) => x > 0 && (!i || x > a[i - 1])) })() && !c.includes('<h3 class="msh">模块<') && !c.includes('class="mcard') && !html.includes('.mcard'));
  fire(els.main.on.click, { preventDefault() {}, target: at({ '.tp': { dataset: { g: '她名下的钱' } } }) });
  const c2 = canvas(), m2 = c2.slice(c2.indexOf('<h3 class="msh">全局图'), c2.indexOf('<h3 class="msh">共享内核'));
  ok('点一个框：还在系统那一级，图下面显示这个模块的卡片，点中的框标出来', APP.state().SEL === 'sys:' + CX && m2.includes('<div class="mcd" data-card="她名下的钱">') && /<g class="tp sel" data-g="她名下的钱">/.test(m2) && m2.indexOf('data-card=') > m2.indexOf('</svg>'), m2.slice(m2.indexOf('</svg>'), m2.indexOf('</svg>') + 300));
  ok('点出来的卡片头上有「去这个模块」', m2.includes('<a class="mcl" data-go="mod:' + CX + '/她名下的钱">去这个模块</a>'));
  fire(els.main.on.click, { preventDefault() {}, target: at({ '.tp': { dataset: { g: '系统名录' } } }) });
  const c3 = canvas(), m3 = c3.slice(c3.indexOf('<h3 class="msh">全局图'), c3.indexOf('<h3 class="msh">共享内核'));
  ok('点一个只留了框的模块：显示它的 note 和「还没有写」，没有「去这个模块」', m3.includes('<div class="mcd off" data-card="系统名录">') && m3.includes('<p class="mcn">只留一个框，还没有写。</p>') && m3.includes('<span class="mco">全局图上只留了一个框，还没有写</span>') && !m3.includes('class="mcl"') && count(m3, 'data-card=') === 1);
  fire(els.main.on.click, { preventDefault() {}, target: at({ '.tp': { dataset: { g: '系统名录' } } }) });
  ok('再点一次同一个框：卡片收起', !canvas().slice(0, canvas().indexOf('<h3 class="msh">共享内核')).includes('data-card='));
  // 共享内核
  const k = c.slice(c.indexOf('<h3 class="msh">共享内核'), c.indexOf('<h3 class="msh">权限表'));
  const K0 = P.sample.BIZ[CX].KERNEL[0];
  ok('角色表排在共享内核前面：一个角色一行，写他是谁、用不用这个系统、出处；不用系统的写明在系统外面办', c.indexOf('<h3 class="msh">角色表') > 0 && c.indexOf('<h3 class="msh">角色表') < c.indexOf('<h3 class="msh">共享内核') && c.includes('<tr><th>角色</th><th>他是谁</th><th>用不用这个系统</th><th>出处</th></tr>') && c.includes('<tr data-role="照护伙伴">') && c.includes('<tr data-role="政府">') && c.includes('不用，在系统外面办'), c.slice(c.indexOf('data-roles-sec'), c.indexOf('data-roles-sec') + 600));
  ok('共享内核：表头是概念、说明、属性、规则', k.includes('<tr><th>概念</th><th>说明</th><th>属性</th><th>规则</th></tr>'));
  ok('共享内核：一个概念一行，写名字、说明、属性', k.includes('<tr data-kernel="' + K0.name + '"><td class="kn"><b>' + K0.name + '</b></td><td>' + K0.note + '</td>') && count(k, '<tr data-kernel=') === P.sample.BIZ[CX].KERNEL.length && k.includes('<div><b>编号</b></div>'), k.slice(0, 900));
  ok('共享内核：下面列这个系统的端', k.includes('<span class="tg">这个系统的端</span><div class="tv"><span class="pill">网页</span></div>'));
  // 共享内核里没有概念、项目.json 没写端的系统
  run('#' + CX + '/map', { data: LIVE_DATA((d) => { d.BIZ[CX].KERNEL = []; d.BIZ[CX].ENDS = [] }) });
  ok('共享内核里没有概念、没有写端：各说一句', canvas().includes('这个系统的共享内核里还没有概念。') && canvas().includes('项目.json 里没有写这个系统有哪几个端。'));
  // 概念的属性带说明、带规则
  run('#' + CX + '/map', { data: LIVE_DATA((d) => { d.BIZ[CX].KERNEL = [{ name: '金额', note: '一笔钱', attrs: [{ name: '数', note: '到分' }, { name: '币种' }], rules: ['不许是负的'] }] }) });
  ok('共享内核：属性带说明的写在名字后面，规则一条一行', canvas().includes('<div><b>数</b>　到分</div><div><b>币种</b></div>') && canvas().includes('<td><div>不许是负的</div></td>'));
});

// ---- 六、成员的属性：共享内核的概念、指着别的模块的成员 ----
attempt('成员的属性', () => {
  run('#' + CX + '/module/参与者档案');
  const T = APP.MODS[CX + '/参与者档案'];
  APP.select(APP.K.mem(T, '参与者档案'));
  const c = canvas();
  const rowOf = (name) => { const i = c.indexOf('<td><b>' + name + '</b>'); return i < 0 ? '' : c.slice(i, c.indexOf('</tr>', i)) };
  ok('属性写了 kernel 的：标出用的是共享内核的哪个概念', rowOf('My Aged Care 编号').includes('<div class="akn"><span class="kn">共享内核</span>用的是共享内核的概念「') && text(rowOf('My Aged Care 编号')).includes('用的是共享内核的概念「My Aged Care 编号」'), rowOf('My Aged Care 编号'));
  ok('没写 kernel 的属性不标', count(c, '<div class="akn">') === 1);
  ok('属性的 to 指着别的模块的成员：写出模块的名字', text(rowOf('决定通知书')).includes('指着：模块「评估与分资金」的「决定通知书」') && text(rowOf('批了的服务类型')).includes('指着：模块「系统名录」的「服务类型」'), rowOf('决定通知书'));
  ok('装着的子成员的属性一样写出模块的名字', text(c).includes('指着：模块「照护计划与预算」的「服务协议」'));
  const T2 = APP.MODS[CX + '/她名下的钱'];
  APP.select(APP.K.mem(T2, '扣款记录'));
  const d = canvas();
  ok('属性的 to 指着同一个模块里的成员：只写成员的名字', text(d).includes('指着：成员「基金账户」') && text(d).includes('指着：模块「服务与申报」的「申报行」'));
  ok('指着的模块写了的，模块的名字点得过去', d.includes('data-go="mod:' + CX + '/服务与申报"'), (d.match(/指着：模块.{0,160}/) || [''])[0]);
  APP.select(APP.K.mem(APP.MODS[CX + '/服务与申报'], '申报行'));
  ok('别的模块的成员用同一个共享内核的概念，一样标', text(canvas()).includes('用的是共享内核的概念「My Aged Care 编号」'));
});

// ---- 七、接着工作台：数据、答、留言、做不做、导出 ----
attempt('接着工作台', () => {
  run('#' + CX + '/module/她名下的钱', { data: LIVE_DATA() });
  ok('接着工作台：照注入的数据画，没答的条数用工作台给的', P.live === true && biz().includes('<i class="bdg" title="还没答的待定 6 条">6</i>') && canvas().includes('<div class="mcd" data-card="她名下的钱">'));
  ok('接着工作台：右上角有「导出」，链接带 module=', (els.expmenu?.innerHTML ?? els.topbar.innerHTML).includes('module=' + encodeURIComponent('她名下的钱')) && !(els.expmenu?.innerHTML ?? '').includes('topic='), (els.expmenu?.innerHTML ?? '').slice(0, 400));
  const ask = P.sample.BIZ[CX].MODULES['她名下的钱'].asks.find((a) => !a.answer);
  P.answerModule({ module: '她名下的钱', ask: ask.id, opt: (ask.options ?? ['好'])[0] });
  const p = global.__posts.at(-1);
  ok('答一条待定：发的是「答」，带 context、module、ask', p && p.u === 'api/答' && p.body.context === CX && p.body.module === '她名下的钱' && p.body.ask === ask.id && !('topic' in p.body), JSON.stringify(p));
  // 做不做
  const row = LIVE_DATA().DECISIONS.rows[0];
  ok('做不做和先后：页面里的一份照文件的样子，键是 module', Array.isArray(P.dec()) && P.dec().length > 0 && P.dec().every((x) => x.module && !('topic' in x)), JSON.stringify(P.dec()).slice(0, 200));
  global.__posts.length = 0;
  fire(els.main.on.click, { preventDefault() {}, target: at({ 'button[data-dec-key]': { dataset: { decKey: row.key, dec: '不做' } } }) });
  const q = global.__posts.at(-1);
  ok('选做不做：发的是「做不做」，带 context、module、goal', q && q.u === 'api/做不做' && q.body.context === row.context && q.body.module === row.topic && q.body.goal === row.goal && !('topic' in q.body), JSON.stringify(global.__posts));
});
attempt('导出的一份', () => {
  run('#' + CX + '/module/她名下的钱', { data: (() => { const d = LIVE_DATA(); delete d.WB; d.EXPORT = { at: '2026-12-23 09:30', project: 'sample', context: CX, module: '她名下的钱', title: '她名下的钱' }; return d })() });
  const bar = els.expbar?.innerHTML ?? '';
  ok('导出的一份：顶上写项目、系统、模块', text(bar).includes('项目「sample」') && text(bar).includes('系统「' + CX + '」') && text(bar).includes('模块「她名下的钱」'), text(bar));
  ok('导出的一份：照样画得出模块的卡片，没有「导出」', canvas().includes('<div class="mcd" data-card="她名下的钱">') && !(els.topbar.innerHTML ?? '').includes('导出 ▾'));
});

// ---- 八、页面文件里没有旧的东西 ----
{
  const body = html.replace(/^const SAMPLE_DATA = .*$/m, '');
  ok('页面文件里没有「主题」「业务模块」「业务主题」「旧写法」这几个词（一个脚本文件的名字除外）', !/主题|业务模块|旧写法/.test(body.replace('生成并核对整个主题.js', '')), (body.replace('生成并核对整个主题.js', '').match(/.{0,60}(主题|业务模块|旧写法).{0,40}/) || [''])[0]);
  ok('页面文件里没有旧的键：MAP.topics、CONCEPTS、FLOWS、SAMPLE_MODULES、theme: 开头的键', !/MAP\.topics|CONCEPTS|FLOWS|SAMPLE_MODULES|'theme:|"theme:/.test(body));
  ok('旧写法的只读页面删掉了', !fs.existsSync(`${__dirname}/旧写法.html`));
  ok('页面的注释里没有工作文件夹的路径', !body.includes('_wip/'));
}


// ======== 以下照旧的自检搬回来的：对着现在仍然有的功能，号换成样板现在的模块和号 ========
const popup = () => (els.pop && !els.pop.hidden ? els.pop.innerHTML : '');
const winKeys = () => [...popup().matchAll(/<div class="wn" data-win="([^"]+)"/g)].map((m) => m[1]).join();
// 模块那一级的「待定」「留言」两块里的一块
const secOf = (k) => { const m = canvas(), i = m.indexOf('data-sec="' + k + '"'); if (i < 0) return ''; const a = m.lastIndexOf('<div class="sec', i), b = m.indexOf('<div class="bk', i); return m.slice(a, b < 0 ? m.indexOf('</aside>', i) : b) };
const hit = (sel, dataset, more = {}) => fire(els.main.on.click, { preventDefault() {}, target: at({ '.ml': {}, [sel]: { dataset }, ...more }) });
const hitPop = (sel, dataset, more = {}) => fire(els.pop.on.click, { preventDefault() {}, target: at({ [sel]: { dataset }, ...more }) });
const M1 = '参与者档案', M2 = '她名下的钱', M3 = '服务与申报';
const modData = (m) => WRITTEN.BIZ[CX].MODULES[m];
const openAsks = (m) => modData(m).asks.filter((a) => !a.answer).length;
// 线不穿过两端以外的框：把每条线（M/L/C/Q）取点，落进别的数据框、虚框（往里缩 3）就记一条；两端是起点、终点贴着的框（往外放 8）
const through = (s) => {
  const rects = [...s.matchAll(/<g class="(?:nd[^"]*|stub)"[^>]*data-n="([^"]+)"><rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((m) => ({ id: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] }))
  const bad = []
  for (const m of s.matchAll(/<g class="ed[^"]*" data-e="(\d+)"><path class="vis" d="([^"]+)"/g)) {
    const tok = m[2].trim().split(/[\s,]+/), pts = []
    let i = 0, cur = null
    while (i < tok.length) {
      const c = tok[i++]
      if (c === 'M' || c === 'L') { const p = { x: +tok[i++], y: +tok[i++] }; if (c === 'L' && cur) for (let t = 0; t <= 1; t += 0.02) pts.push({ x: cur.x + (p.x - cur.x) * t, y: cur.y + (p.y - cur.y) * t }); cur = p; pts.push(p) }
      else if (c === 'C') { const [p1, p2, p3] = [0, 1, 2].map(() => ({ x: +tok[i++], y: +tok[i++] })), p0 = cur
        for (let t = 0; t <= 1; t += 0.02) { const u = 1 - t; pts.push({ x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y }) }
        cur = p3 }
      else if (c === 'Q') { const [p1, p2] = [0, 1].map(() => ({ x: +tok[i++], y: +tok[i++] })), p0 = cur
        for (let t = 0; t <= 1; t += 0.02) { const u = 1 - t; pts.push({ x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y }) }
        cur = p2 }
    }
    if (!pts.length) continue
    const near = (r, p) => p.x >= r.x - 8 && p.x <= r.x + r.w + 8 && p.y >= r.y - 8 && p.y <= r.y + r.h + 8
    const ends = rects.filter((r) => near(r, pts[0]) || near(r, pts[pts.length - 1]))
    for (const r of rects) if (!ends.includes(r) && pts.some((p) => p.x > r.x + 3 && p.x < r.x + r.w - 3 && p.y > r.y + 3 && p.y < r.y + r.h - 3)) bad.push('线' + m[1] + '穿' + r.id)
  }
  if (bad.length) console.log('   穿框', bad.join('；'))
  return bad.length === 0
}
// 说明卡和它的角色标签不压框：每张卡（<g class="lb"> 里的卡、标签）不叠数据框、虚框、数据框头上的角色标签，也不叠别的卡
const covers = (s) => {
  const R = /<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/.source
  const boxes = [...s.matchAll(new RegExp('<g class="(?:nd[^"]*|stub)"[^>]*data-n="([^"]+)">' + R, 'g'))].map((m) => ({ id: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] }))
  const cut = s.indexOf('<g class="lb">'), head = cut < 0 ? s : s.slice(0, cut)
  for (const m of head.matchAll(new RegExp('<g class="rl" data-r="([^"]+)">' + R, 'g'))) boxes.push({ id: '标签' + m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] })
  const ov = (r, b) => r.x < b.x + b.w - 1 && b.x < r.x + r.w - 1 && r.y < b.y + b.h - 1 && b.y < r.y + r.h - 1
  // 一张卡：从它的 <g class="lb"> 到卡和标签那两层 </g> 收尾
  const cards = s.split('<g class="lb">').slice(1).map((p) => [...p.split('</g></g>')[0].matchAll(new RegExp(R, 'g'))].map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] })))
  const bad = []
  cards.forEach((rs, i) => {
    for (const b of boxes) if (rs.some((r) => ov(r, b))) bad.push('卡' + (i + 1) + '压' + b.id)
    cards.forEach((qs, j) => { if (j > i && rs.some((r) => qs.some((q) => ov(r, q)))) bad.push('卡' + (i + 1) + '叠卡' + (j + 1)) })
  })
  if (bad.length) console.log('   压框', bad.join('；'))
  return bad.length === 0
}

// ---- 九、模块那一级的「待定」「留言」两条书签和抽屉 ----
attempt('待定和留言的抽屉', () => {
  run('#' + CX + '/module/' + M1);
  let c = canvas();
  ok('两条书签在画布最前面，默认都收着：书签上写名字和没答的条数', c.includes('<aside class="thd"><div class="pg"><div class="bk red"><div class="tab" data-sec-toggle="asks" title="点了展开"><b>待定</b><i class="bn">' + openAsks(M1) + '</i></div><div class="sec red" data-sec="asks"') && c.includes('<div class="bk"><div class="tab" data-sec-toggle="cms" title="点了展开"><b>留言</b></div>') && c.indexOf('<aside class="thd">') < c.indexOf('<h2 class="ttl">') && count(c, 'class="sec open') === 0, c.slice(0, 500));
  ok('待定那一块的提示写几条没答、核对的提醒几处', /<span class="hint">\d+ 条没答；核对的提醒 \d+ 处<\/span>/.test(c) && c.includes('<span class="hint">' + openAsks(M1) + ' 条没答'), (c.match(/<span class="hint">[^<]*/) || [''])[0]);
  ok('只有待定、留言两块，没有别的块', ['asks', 'cms'].every((k) => c.includes('data-sec="' + k + '"')) && ['model', 'intro', 'tours', 'plan'].every((k) => !c.includes('data-sec="' + k + '"')));
  hit('[data-sec-toggle]', { secToggle: 'asks' });
  ok('点「待定」的书签：抽屉展开', canvas().includes('<div class="sec open red" data-sec="asks">') && canvas().includes('<div class="bk open red">'), canvas().slice(0, 300));
  ok('抽屉里待定的下面是收着的一组「以后再想的」：照支线、体验增强、细枝末节分开列，不带答的按钮，书签上的数不算它', canvas().includes('<details class="laterbox"><summary>以后再想的（3 条，现在不用答）</summary>') && canvas().includes('<div class="lab2">支线 · 业务上会出现的另一种情况（1）</div><ul class="later"><li>档案建好以后发现建错了人，照护伙伴把这份档案作废。') && canvas().includes('体验增强 · 提醒、催办、通知（1）') && canvas().includes('细枝末节 · 很少发生，碰到再做（1）') && !/<ul class="later">[\s\S]*?<\/ul>/.exec(canvas())[0].includes('mbtn') && canvas().includes('<b>待定</b><i class="bn">' + openAsks(M1) + '</i>'));
  hit('[data-sec-toggle]', { secToggle: 'cms' });
  ok('再点「留言」的书签：留言展开，待定收起，同一时刻只开一条', canvas().includes('class="sec open" data-sec="cms"') && !canvas().includes('<div class="sec open red" data-sec="asks">'), (canvas().match(/<div class="sec[^>]*>/g) || []).join());
  hit('[data-sec-toggle]', { secToggle: 'cms' });
  ok('再点一下：收起', count(canvas(), 'class="sec open') === 0);
  run('#' + CX + '/module/' + M1, { search: '?open=all' });
  ok('地址带 open=all：两块都展开；待定一条一行，没答的各有一排按钮', count(canvas(), 'class="sec open') === 2 && count(secOf('asks'), 'data-ask-row=') === modData(M1).asks.length && count(secOf('asks'), 'class="akr akb"') === openAsks(M1), count(canvas(), 'class="sec open') + ' ' + count(secOf('asks'), 'data-ask-row=') + ' ' + count(secOf('asks'), 'class="akr akb"'));
  ok('待定指着约束、目的的，写出是哪一种、是哪一句，点得过去', secOf('asks').includes('<span class="acl">约束</span><span class="ga" data-goal="g-1.1.1">') && secOf('asks').includes('<span class="acl">目的</span><span class="ga" data-goal="g-3.2">'), (secOf('asks').match(/<span class="acl">[^<]*<\/span><span class="ga"[^>]*>/g) || []).join());
  ok('抽屉里答的那一排按钮一个选项一个按钮，另有「另说」', secOf('asks').includes('class="mbtn') && /另说/.test(secOf('asks')), secOf('asks').slice(0, 900));
  run('#' + CX + '/module/' + M1, { search: '?open=asks' });
  APP.select('sys:' + CX); APP.select('mod:' + CX + '/' + M1);
  ok('去了别的一级再回到这个模块：哪一块展开着还记得', canvas().includes('<div class="sec open red" data-sec="asks">'));
  // 点「待定」的小记号
  run('#' + CX + '/module/' + M1);
  hit('[data-ask]', { ask: 'ask-3' });
  ok('点一个「待定」的小记号：到模块那一级，「待定」展开，那一条标出来', APP.state().SEL === 'mod:' + CX + '/' + M1 && canvas().includes('<div class="sec open red" data-sec="asks">') && canvas().includes('<div class="ak hi" data-ask-row="ask-3">'));
  run('#' + CX + '/module/' + M1 + '/参与者档案');
  ok('画布上有待定问着的那一处带「待定」的小记号（成员的属性）', /<b>共付比例<\/b><span class="akm" data-ask="ask-4"/.test(canvas()), (canvas().match(/<b>共付比例<\/b>.{0,120}/) || [''])[0]);
  run('#' + CX + '/module/' + M1, { search: '?asked=beh:b-3%231' });
  ok('从一条待定点它问的那一步：画那个行为，每一步细说里那一步标出来', popup() === '' && APP.state().SEL === 'beh:' + CX + '/' + M1 + '/b-3' && canvas().includes('<div class="dr hi"><div class="dh"><span class="dn">第 1 步</span>'), APP.state().SEL);
  // 单开时答
  run('#' + CX + '/module/' + M1, { search: '?open=asks' });
  const n0 = openAsks(M1), a1 = modData(M1).asks.find((a) => a.id === 'ask-1');
  hit('.mbtn', { module: M1, ask: 'ask-1', opt: a1.options[0] }, { '[data-ask]': { dataset: { ask: 'ask-1' } } });
  let m = secOf('asks');
  ok('单开时点一个选项就记下：那一条不再出按钮、写着答了什么，左边栏模块那一行后面少一条；点的是按钮，不当成小记号跳走', m.includes('<span class="hint">' + (n0 - 1) + ' 条没答') && count(m, 'class="akr akb"') === n0 - 1 && m.includes('<i>答了</i><span><b>' + a1.options[0] + '</b>') && biz().includes('<i class="bdg" title="还没答的待定 ' + (n0 - 1) + ' 条">' + (n0 - 1) + '</i>') && global.__posts.length === 0, m.slice(0, 400));
  ok('答过的那一行后面有「改答案」', /data-ask-change="ask-1"|改答案/.test(m), (m.match(/<i>答了<\/i>.{0,300}/) || [''])[0]);
});
attempt('工作台上答待定', () => {
  const D = () => LIVE_DATA((d) => { d.BIZ[CX].MODULES[M1].asks.forEach((a, i) => { a.sig = 's' + (i + 1) }) });
  const saved = {};
  global.sessionStorage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = String(v) }, removeItem: (k) => { delete saved[k] } };
  run('#' + CX + '/module/' + M1, { data: D(), search: '?open=asks' });
  P.answerModule({ module: M1, ask: 'ask-2', opt: '是这个目的' });
  const p = global.__posts.at(-1);
  ok('工作台上答：发给后端的是模块、上下文、待定号、答的话、这一版的记号', p && JSON.stringify(p.body) === JSON.stringify({ module: M1, context: CX, ask: 'ask-2', text: '是这个目的', sig: 's2' }), JSON.stringify(p));
  const kept = Object.entries(saved);
  ok('答之前把是哪个模块、滚到哪里记在这个页签里', kept.length === 1 && JSON.parse(kept[0][1]).k === CX + '/' + M1, JSON.stringify(saved));
  run('#' + CX + '/module/' + M1, { data: D() });
  ok('页面重新载入以后「待定」的抽屉照样开着，记下的用一次就清掉', canvas().includes('<div class="sec open red" data-sec="asks">') && Object.keys(saved).length === 0, JSON.stringify(saved) + (canvas().match(/<div class="sec[^>]*>/g) || []).join());
  delete global.sessionStorage;
  // 改答案
  run('#' + CX + '/module/' + M1, { data: LIVE_DATA((d) => { const a = d.BIZ[CX].MODULES[M1].asks.find((x) => x.id === 'ask-2'); a.answer = '是这个目的'; a.answeredAt = '2026-12-13'; a.sig = 'z' }), search: '?open=asks' });
  const row = () => { const s = secOf('asks'), i = s.indexOf('data-ask-row="ask-2"'); return s.slice(i, s.indexOf('data-ask-row=', i + 10) < 0 ? undefined : s.indexOf('data-ask-row=', i + 10)) };
  ok('答过的待定：写着答了什么，后面有「改答案」，没有选项的按钮', row().includes('<i>答了</i>') && row().includes('改答案') && !row().includes('class="mbtn'), row().slice(0, 700));
  const key = (row().match(/data-(ask-change|ask-redo|redo|change)="([^"]*)"/) || []);
  ok('「改答案」是一个点得到的东西', key.length > 0, row().slice(0, 900));
  if (key.length) {
    hit('[data-' + key[1] + ']', { [key[1].replace(/-(\w)/g, (_, x) => x.toUpperCase())]: key[2], module: M1, ask: 'ask-2' });
    ok('点「改答案」：下面重新摆出选项', row().includes('class="mbtn'), row().slice(0, 900));
    P.answerModule({ module: M1, ask: 'ask-2', opt: '不是', change: true });
    const q = global.__posts.at(-1);
    ok('改答案：发出去的带 change', q && q.body.change === true && q.body.ask === 'ask-2' && q.body.text === '不是', JSON.stringify(q));
  }
  run('#' + CX + '/module/' + M1, { data: LIVE_DATA((d) => { d.BIZ[CX].MODULES[M1].locked = { role: '业务建模', step: '补约束' } }) });
  ok('角色正在改这个模块的：画布上说一句等它交回再答', canvas().includes('<p class="lock">业务建模正在改这个模块（补约束）。等它交回再答待定'));
});
attempt('留言', () => {
  const CMS = (exp) => LIVE_DATA((d) => { d.BIZ[CX].MODULES[M1].comments = [{ id: 'cm-1', about: { goal: 'g-1' }, text: '这一句太口语', at: '2026-12-02 10:00' }, { id: 'cm-2', about: { module: true }, text: '模块的名字要改', at: '2026-12-02 10:05', done: { at: '2026-12-02 11:00', say: '改成了正式的说法' } }, { id: 'cm-3', about: { goal: 'g-1' }, text: '经理出差的时候能不能转给别人', at: '2026-12-08 10:12', from: '你' }, { id: 'cm-4', about: { module: true }, text: '这一屏放不下', at: '2026-12-08 10:20', from: 'UI 设计', done: { at: '2026-12-09 09:00', say: '好' } }]; d.OPENC = { [CX + '/module/' + M1]: 2 }; if (exp) { delete d.WB; d.EXPORT = { at: '2026-12-01 09:30', project: '一个项目', context: CX, module: M1, title: M1 } } });
  run('#' + CX + '/module/' + M1, { data: CMS(), search: '?open=all' });
  let c = canvas(), s = secOf('cms');
  ok('模块那一级标题下面有指着整个模块的留言的记号和「＋留言」', c.includes('<span class="cmm" data-cm="module"') && c.includes('<span class="cma" data-cm="module"'), (c.match(/<div class="mkl">.{0,400}/) || [''])[0]);
  ok('「留言」那一块列出来：几条没处理、留的话、角色回的话、指着哪一句', s.includes('2 条没处理') && s.includes('这一句太口语') && s.includes('<i>角色回的</i><span>改成了正式的说法') && s.includes('<span class="ga" data-goal="g-1">'), s.slice(0, 600));
  ok('替人记的留言写着谁记的、谁说的', s.includes('<span class="cmfrom">指挥记，你 说的</span>') && s.includes('<span class="cmfrom">指挥记，UI 设计 说的</span>'), (s.match(/<i>留于<\/i>.{0,200}/g) || []).join('|').slice(0, 600));
  ok('左边栏模块那一行后面数没处理的留言', biz().includes('<i class="cmn" title="还没处理的留言 2 条">2</i>'));
  ok('「＋留言」平时不显示，鼠标移到那一行才显出来；每一级标题下面那一行里的一直显着', /\.cma\{[^}]*display:none/.test(html) && /\.ml \.mkl \.cma,\.ml \.dh:hover \.cma,\.ml tr:hover \.cma,\.ml \.tv>div:hover \.cma\{display:inline\}/.test(html));
  APP.select('item:' + CX + '/' + M1 + '/g-1');
  ok('业务事项那一级标题下面：这一句目的上没处理的留言的记号', /<div class="mkl">.*?<span class="cmm on" data-cm="goal:g-1"/.test(canvas()) && canvas().includes('<span class="cma" data-cm="goal:g-1"'));
  APP.select('mem:' + CX + '/' + M1 + '/参与者档案');
  ok('成员、成员的属性都能留言', canvas().includes('data-cm="mem:参与者档案"') && canvas().includes('data-cm="attr:参与者档案-共付比例"'));
  APP.select('fn:' + CX + '/' + M1 + '/c-1');
  ok('命令、其中的一步、它守着的约束都能留言', canvas().includes('data-cm="host:c-1"') && /data-cm="step:c-1#\d"/.test(canvas()) && /data-cm="cons:[^"]+"/.test(canvas()), (canvas().match(/data-cm="[^"]+"/g) || []).join());
  APP.select('beh:' + CX + '/' + M1 + '/b-3');
  ok('行为和它的一步都能留言', canvas().includes('data-cm="host:b-3"') && canvas().includes('data-cm="step:b-3#1"'));
  APP.select('step:' + CX + '/' + M1 + '/g-1.1');
  ok('树上的一步能留言', canvas().includes('data-cm="goal:g-1.1"'));
  // 导出的一份
  run('#' + CX + '/module/' + M1, { data: CMS(true), search: '?open=all' });
  ok('导出的一份：留言看得到，不能留言', !canvas().includes('class="cma"') && !canvas().includes('data-cm-edit') && secOf('cms').includes('只能看，不能在这里留言'), secOf('cms').slice(0, 300));
  ok('导出的一份：待定看得到、不能答，写一句在这里答了不会存下来', secOf('asks').includes('data-ask-row="ask-1"') && !canvas().includes('class="mbtn') && !secOf('asks').includes('class="akr akb"') && secOf('asks').includes('<p class="lock">这是导出的一份，只能看，不能在这里答：在这里答了不会存下来。'), secOf('asks').slice(0, 400));
  const before = JSON.stringify(modData(M1).asks.length);
  P.answerModule({ module: M1, ask: 'ask-2', opt: '是这个目的' });
  ok('导出的一份：硬调答的函数也不发给后端', global.__posts.length === 0 && before === JSON.stringify(modData(M1).asks.length));
  APP.select('item:' + CX + '/' + M1 + '/g-1');
  ok('导出的一份：记号看得到，没有「＋留言」；没有做不做和先后那一行', canvas().includes('<span class="cmm on" data-cm="goal:g-1"') && !canvas().includes('class="cma"') && !canvas().includes('decbar') && !biz().includes('class="dcs'));
  // 发留言
  run('#' + CX + '/module/' + M2, { data: LIVE_DATA(), search: '?open=cms' });
  ok('样板里别的角色托指挥记的那一条留言列得出来', secOf('cms').includes('家属要收到扣款通知') && secOf('cms').includes('<span class="cmfrom">指挥记，UI 设计 说的</span>'), secOf('cms').slice(0, 500));
});

// ---- 十、悬浮的窗口：成员的看板、状态怎么走、概念图 ----
attempt('悬浮的窗口', () => {
  const at1 = '#' + CX + '/module/' + M3;
  for (const k of ['wf:1', 'wf:3', 'wf:5', 'concept:all', 'concept:0', 'concept:3']) {
    run(at1, { search: '?pop=' + k });
    ok('窗口 ' + k + '：开得出来，有图、有关闭，图上的框都在画布里', winKeys() === k && popup().includes('<svg') && inBounds(popup()) && popup().includes('data-pop-close="1"'), winKeys() + ' ' + popup().slice(0, 200));
  }
  for (const k of ['mem:0', 'mem:3']) {
    run(at1, { search: '?pop=' + k });
    ok('窗口 ' + k + '：成员的看板开得出来', winKeys() === k && popup().includes('data-pop-close="1"') && popup().includes('核心数据的看板') && popup().length > 1500, winKeys() + ' ' + popup().length);
  }
  run(at1, { search: '?pop=concept:all' });
  ok('整个模块的概念图：线不穿过两端以外的框', through(popup()));
  ok('整个模块的概念图：说明卡不压框、不叠别的卡', covers(popup()));
  ok('整个模块的概念图：六个根成员都在', modData(M3).members.every((m) => popup().includes('>' + m.name + '</text>')), modData(M3).members.filter((m) => !popup().includes('>' + m.name + '</text>')).map((m) => m.name).join());
  ok('概念图窗口下面说明这张图是页面从成员算出来的，虚框是别的模块的东西', text(popup()).includes('这张图是页面从成员算出来的') && text(popup()).includes('虚框是别的模块的东西'), text(popup()).slice(-500));
  for (const [m, k] of [[M1, 'concept:all'], [M2, 'concept:all'], [M2, 'concept:1']]) {
    run('#' + CX + '/module/' + m, { search: '?pop=' + k });
    ok(m + ' 的概念图 ' + k + '：图上的框都在画布里，线不穿框，卡不压框', winKeys() === k && inBounds(popup()) && through(popup()) && covers(popup()), winKeys());
  }
  run(at1, { search: '?pop=wf:5' });
  ok('状态怎么走：一个行为的 to 是一列的（申报行「登记审核结果」），画两条线、下面列两行', popup().includes('<span>已报送 → 审核通过</span><span class="chip bh" data-pop="beh:b-16">') && popup().includes('<span>已报送 → 已退回</span><span class="chip bh" data-pop="beh:b-16">') && !popup().includes('审核通过,已退回'), (popup().match(/<span>已报送[^<]*<\/span>/g) || []).join());
  // 命令、查询、行为、领域服务不开窗口：在画布上画出它，开着的窗口都关掉
  for (const [m, k, sel] of [[M1, 'feat:c-1', 'fn:' + CX + '/' + M1 + '/c-1'], [M2, 'feat:q-5', 'fn:' + CX + '/' + M2 + '/q-5'], [M1, 'beh:b-3', 'beh:' + CX + '/' + M1 + '/b-3'], [M2, 'svc:ds-1', 'beh:' + CX + '/' + M2 + '/ds-1']]) {
    run('#' + CX + '/module/' + m, { search: '?pop=mem:0,' + k });
    ok('地址带 pop=' + k + '：不开窗口，在画布上画出它，开着的窗口都关掉', popup() === '' && APP.state().SEL === sel && canvas().includes('每一步细说') && !BAD.test(canvas()), APP.state().SEL + ' ' + winKeys());
  }
  run('#' + CX + '/module/' + M2, { search: '?pop=feat:c-99,beh:b-99,svc:ds-9,mem:7,wf:1' });
  ok('数据里没有的号开不出窗口，不抛错，留在模块那一级；没有状态的成员没有「状态怎么走」的窗口', popup() === '' && APP.state().SEL === 'mod:' + CX + '/' + M2, winKeys() + ' ' + APP.state().SEL);
  // 成员画布上「看图」一行
  run('#' + CX + '/module/' + M3 + '/申报行');
  ok('成员的画布上「看图」一行：看板、状态转换、概念图、整个模块的概念图', canvas().includes('<span class="tg">看图</span>') && canvas().includes('<span class="chip core" data-pop="mem:5">看板：它从哪里来、到哪里去</span>') && /<span class="chip wf" data-pop="wf:5">状态转换 · \d+ 个状态<\/span>/.test(canvas()) && canvas().includes('data-pop="concept:5">概念图</span>') && canvas().includes('data-pop="concept:all">整个模块的概念图</span>'), (canvas().match(/<span class="tg">看图<\/span>.{0,700}/) || [''])[0]);
  hit('[data-pop]', { pop: 'wf:5' });
  ok('点「状态转换」：开窗口', winKeys() === 'wf:5');
  run('#' + CX + '/module/' + M2 + '/基金账户');
  ok('没有状态那一栏的成员没有状态转换的入口', canvas().includes('data-pop="mem:0"') && !canvas().includes('data-pop="wf:0"'));
  // 叠放和关闭
  run(at1);
  hit('[data-pop]', { pop: 'mem:5' }); hitPop('[data-pop]', { pop: 'wf:5' });
  ok('主区里点一个标签开一个窗口，窗口里再点一个再开一个、叠在上面；开着两个以上有「全部关闭」', winKeys() === 'mem:5,wf:5' && popup().includes('data-pop-close-all="1">全部关闭（2 个）'), winKeys());
  const two = () => run(at1, { search: '?pop=mem:5,wf:5' });
  two(); fire(els.pop.on.mousedown, { target: { closest: (q) => (q === '.wn[data-win]' ? { dataset: { win: 'mem:5' } } : null) } });
  ok('点下面的窗口：把它拿到最上面', winKeys() === 'wf:5,mem:5', winKeys());
  two(); fire(els.pop.on.click, { target: at({ '[data-pop-close]': { closest: () => ({ dataset: { win: 'mem:5' } }) } }) });
  ok('右上角「关闭」只关那一个', winKeys() === 'wf:5', winKeys());
  two(); fire(docOn.keydown, { key: 'Escape' });
  ok('Esc 关最上面的', winKeys() === 'mem:5', winKeys());
  two(); hitPop('[data-pop-close-all]', {});
  ok('「全部关闭」都关掉', popup() === '');
  two(); fire(els.pop.on.click, { target: { id: 'pop', closest: () => null } });
  ok('点窗口外面的空白关最上面的', winKeys() === 'mem:5', winKeys());
  run(at1, { search: '?pop=mem:5' }); hitPop('[data-pop]', { pop: 'fn:c-6' });
  ok('看板窗口里点一条命令：窗口关掉，画布画那条命令', popup() === '' && APP.state().SEL === 'fn:' + CX + '/' + M3 + '/c-6', winKeys() + ' ' + APP.state().SEL);
  run(at1, { search: '?pop=mem:5' }); APP.select('sys:' + CX);
  ok('选中了别的系统、别的模块：窗口都关掉', popup() === '' && location.hash === CX + '/map');
  run(at1, { search: '?pop=mem:5' }); APP.select('item:' + CX + '/' + M3 + '/g-1');
  ok('窗口开着时在模块里面换一级：窗口不关', winKeys() === 'mem:5' && location.hash === CX + '/module/' + M3 + '/g-1', winKeys() + ' ' + location.hash);
  run(at1, { search: '?pop=mem:5' }); hitPop('[data-goal]', { goal: 'g-1.2.1' });
  ok('窗口里点一句目的：窗口都关掉，在画布上选中它所在的那一级', popup() === '' && /^(step|stage|item):/.test(APP.state().SEL) && canvas().includes('<h2 class="ttl">'), APP.state().SEL);
});


// ---- 十一、做不做和先后（单开时按了只改页面上这一份） ----
const DK = { a1: CX + '/' + M1 + '/g-1', b4: CX + '/' + M2 + '/g-4', b2: CX + '/' + M2 + '/g-2', c1: CX + '/' + M3 + '/g-1', a3: CX + '/' + M1 + '/g-3', c3: CX + '/' + M3 + '/g-3', c2: CX + '/' + M3 + '/g-2' };
const decTbl = () => [...canvas().matchAll(/<tr class="(\w+)" data-dec-row="([^"]+)">/g)].map((m) => m[2].slice(CX.length + 1) + ':' + m[1]).join();
const decBtn = (key, ds) => fire(els.main.on.click, { preventDefault() {}, target: at({ 'button[data-dec-key]': { dataset: { decKey: key, ...ds } } }) });
const decIn = (key, ds, value) => fire(els.main.on.change, { target: at({ 'input[data-dec-key]': { dataset: { decKey: key, ...ds }, value } }) });
const decOf = (key) => { const [, m, g] = key.split('/'); return P.dec().find((r) => r.module === m && r.goal === g) };
const DECFILE = JSON.parse(fs.readFileSync(path.join(root, 'sample', '做不做和先后.json'), 'utf8'));
attempt('做不做和先后', () => {
  run('#cxmap');
  ok('页面里的那一份和 sample/做不做和先后.json 一样', JSON.stringify(P.dec()) === JSON.stringify(DECFILE.items), JSON.stringify(P.dec()).slice(0, 300) + ' ≠ ' + JSON.stringify(DECFILE.items).slice(0, 300));
  let m = canvas();
  ok('上下文地图下面一张「做不做和先后」的表：「做」的照先后在最上面，后面是再看的', decTbl() === [M1 + '/g-1:do', M2 + '/g-4:do', M2 + '/g-2:do', M3 + '/g-1:do', M1 + '/g-3:do', M3 + '/g-3:do', M3 + '/g-2:re'].join(), decTbl());
  ok('表的标题、表头（系统、模块、业务事项、做不做、先后、为什么）、定了做的个数；表在地图后面', m.includes('<div class="cap">做不做和先后 · 一个业务事项一行，你在这里填，角色只读</div>') && m.includes('<tr class="hd"><td>系统</td><td>模块</td><td>业务事项</td><td>做不做</td><td>先后</td><td title="这个业务事项的业务做到哪一轮为止：主线、支线各带着它的出错处理">做到哪一轮</td><td>为什么</td></tr>') && m.includes('定了做的 6 个，一共 7 个业务事项') && m.indexOf('class="diagram cxmap"') < m.indexOf('<div class="cap">做不做和先后'));
  ok('一行：业务事项的名字点了去它，底下小字是那一句目的；做、不做、再看三个按钮，选中的标出来', m.includes('<a class="dnm" data-go="item:' + DK.c1 + '" title="' + DK.c1 + '">服务的记录与申报</a><div class="dds">' + modData(M3).goals[0].desc + '</div>') && m.includes('<button type="button" class="dbtn on" data-dec-key="' + DK.c1 + '" data-dec="做" aria-pressed="true">做</button><button type="button" class="dbtn" data-dec-key="' + DK.c1 + '" data-dec="不做">不做</button>'));
  ok('先后那一格：一个能改的数，上移、下移；头一个不能上移，最后一个不能下移', m.includes('<input class="dnum" type="number" min="1" max="6" step="1" value="4" data-dec-key="' + DK.c1 + '" data-dec-order="1"') && new RegExp('data-dec-key="' + DK.a1 + '" data-dec-move="-1" title="往前挪一个" disabled>').test(m) && new RegExp('data-dec-key="' + DK.c3 + '" data-dec-move="1" title="往后挪一个" disabled>').test(m) && !new RegExp('data-dec-key="' + DK.c1 + '" data-dec-move="-1"[^>]*disabled').test(m));
  ok('再看的那一行：为什么那一格写着话，没有先后', m.includes('value="月结单上要不要列照护管理还没想好，先把服务的记录、申报和扣款做顺" data-dec-key="' + DK.c2 + '" data-dec-why="1" placeholder="可以写一句为什么"') && !m.includes('data-dec-key="' + DK.c2 + '" data-dec-order') && !BAD.test(m));
  ok('「各系统到哪一步」的表：事项一格写做完的 / 定了做的业务事项；一个定了做的都没有的写「—」', m.includes('<td title="做完的业务事项 / 定了做的业务事项">事项</td>') && !m.includes('<td>功能</td>') && m.includes('<td class="n">样例系统</td><td class="x role">老人从注册到服务到申报的全流程；档案、基金、服务记录都在它这</td><td><span class="st ">0 / 6</span></td>') && m.includes('<td class="n">聊天 app</td><td class="x role">照护伙伴和老人、家属在手机上说话；知道她签了协议、开始服务，不管钱</td><td><span class="st none">—</span></td>'));
  ok('做到哪一轮那一格：「做」的三个按钮，没有写的标着主线；再看的没有', m.includes('<td class="dup"><span class="dup"><button type="button" class="dbtn on" data-dec-key="' + DK.c1 + '" data-dec-upto="主线" aria-pressed="true">主线</button><button type="button" class="dbtn" data-dec-key="' + DK.c1 + '" data-dec-upto="支线">支线</button>') && !m.includes('data-dec-key="' + DK.c2 + '" data-dec-upto'));
  decBtn(DK.c1, { decUpto: '支线' });
  ok('按「支线」：这一行记下做到支线为止、标着支线，先后不变', decOf(DK.c1).upto === '支线' && decOf(DK.c1).order === 4 && canvas().includes('class="dbtn on" data-dec-key="' + DK.c1 + '" data-dec-upto="支线" aria-pressed="true"'), JSON.stringify(decOf(DK.c1)));
  decBtn(DK.c1, { decUpto: '主线' });
  ok('按回「主线」：这一行不再写 upto，和文件里原来的一样', decOf(DK.c1).upto === undefined);
  // 按「不做」
  decBtn(DK.a1, { dec: '不做' });
  ok('按「不做」：这一行排到最后、灰掉，拿掉它的先后，后面的往前补；为什么那一格标出来要写一句', decOf(DK.a1).decision === '不做' && decOf(DK.a1).order === undefined && /^\d{4}-\d\d-\d\d$/.test(decOf(DK.a1).at) && decOf(DK.b4).order === 1 && decOf(DK.c3).order === 5 && decTbl().endsWith(M3 + '/g-2:re,' + M1 + '/g-1:no') && canvas().includes('<input class="dwhy need" type="text" value="" data-dec-key="' + DK.a1 + '" data-dec-why="1" placeholder="写一句为什么不做：以后有人再提同一件事，看得到当时为什么不做">') && canvas().includes('定了做的 5 个，一共 7 个业务事项'), decTbl());
  ok('单开时按了不发给后端', global.__posts.length === 0);
  // 按「做」
  run('#cxmap');
  decBtn(DK.c2, { dec: '做' }); decBtn(DK.a1, { dec: '做' });
  ok('按「做」：再看的排到「做」的最后一个，原来写的为什么留着；已经是「做」的再按一次不动', decOf(DK.c2).decision === '做' && decOf(DK.c2).order === 7 && decOf(DK.c2).why === DECFILE.items.find((x) => x.goal === 'g-2' && x.module === M3).why && decOf(DK.a1).order === 1 && decTbl().endsWith(M3 + '/g-3:do,' + M3 + '/g-2:do'), decTbl());
  // 上移、下移
  run('#cxmap');
  decBtn(DK.c1, { decMove: '-1' }); decBtn(DK.c3, { decMove: '-1' });
  ok('上移、下移：和前一个、后一个换位，整列照旧是 1、2、3…', decTbl().startsWith([M1 + '/g-1:do', M2 + '/g-4:do', M3 + '/g-1:do', M2 + '/g-2:do', M3 + '/g-3:do', M1 + '/g-3:do'].join()) && P.dec().filter((r) => r.decision === '做').map((r) => r.order).sort().join() === '1,2,3,4,5,6', decTbl());
  // 改数
  run('#cxmap');
  let said = ''; global.alert = (t) => { said = t };
  decIn(DK.a1, { decOrder: '1' }, '9'); decIn(DK.c1, { decOrder: '1' }, '0');
  delete global.alert;
  ok('改数：比「做」的个数还大的排到最后；不是正整数的不改、说一句', decTbl().startsWith([M2 + '/g-4:do', M2 + '/g-2:do', M3 + '/g-1:do', M1 + '/g-3:do', M3 + '/g-3:do', M1 + '/g-1:do'].join()) && said === '先后要写一个正整数，1 最先做', decTbl() + ' ' + said);
  // 为什么
  run('#cxmap', { pre: "DEC.items = DEC.items.filter((x) => !(x.module === '" + M3 + "' && x.goal === 'g-1')); " });
  decIn(DK.a3, { decWhy: '1' }, ' 签协议以后才有服务 '); decIn(DK.c2, { decWhy: '1' }, '');
  ok('为什么那一格：写了就记下（两头的空拿掉），写空的拿掉；还没定的那一格不能写', decOf(DK.a3).why === '签协议以后才有服务' && !('why' in decOf(DK.c2)) && canvas().includes('data-dec-key="' + DK.c1 + '" data-dec-why="1" disabled placeholder="先选做、不做还是再看">') && decTbl().includes(M3 + '/g-1:un'), decTbl());
  // 左边栏上的标记
  run('#' + CX + '/module/' + M3);
  let b = biz();
  ok('左边栏业务事项那一行后面标做不做和先后：做的写第几，再看的标再看', b.includes('<b>服务的记录与申报</b></a><small title="3 段">3 段</small><i class="dcs do" title="做不做和先后：做，排第 4">第 4</i></div>') && b.includes('<i class="dcs re" title="做不做和先后：再看：月结单上要不要列照护管理还没想好，先把服务的记录、申报和扣款做顺">再看</i>') && b.includes('<i class="dcs do" title="做不做和先后：做，排第 6">第 6</i>') && !b.includes('class="tr no'), (b.match(/<i class="dcs[^>]*>[^<]*<\/i>/g) || []).join());
  run('#' + CX + '/module/' + M3, { pre: "DEC.items = DEC.items.filter((x) => !(x.module === '" + M3 + "' && x.goal === 'g-2')).map((x) => x.module === '" + M3 + "' && x.goal === 'g-3' ? { ...x, decision: '不做', why: '第一期用不上', order: undefined } : x); " });
  b = biz();
  ok('左边栏：不做的整行灰掉、标「不做」；还没定的标「还没定」', b.includes('<div class="tr no" style="--d:2">') && b.includes('<i class="dcs no" title="做不做和先后：不做：第一期用不上">不做</i>') && b.includes('<i class="dcs un" title="做不做和先后：还没定做不做">还没定</i>'), (b.match(/<i class="dcs[^>]*>[^<]*<\/i>/g) || []).join());
  // 事项画布最上面一行
  run('#' + CX + '/module/' + M3 + '/g-1');
  let c = canvas(), bar = (c.match(/<div class="decbar"[\s\S]*?<\/div>/) ?? [''])[0];
  ok('选中一个业务事项：面包屑下面、标题上面一行写着它的做不做和先后，能在这里改', c.indexOf('<div class="crumb">') < c.indexOf('<div class="decbar"') && c.indexOf('<div class="decbar"') < c.indexOf('<h2 class="ttl">业务事项：服务的记录与申报</h2>') && bar.startsWith('<div class="decbar" data-dec-row="' + DK.c1 + '"><span class="dl">做不做和先后</span><button type="button" class="dbtn on" data-dec-key="' + DK.c1 + '" data-dec="做" aria-pressed="true">做</button>') && bar.includes('value="4" data-dec-key="' + DK.c1 + '" data-dec-order="1"') && bar.includes('<span class="dat">2026-11-01 定的</span>'), bar);
  decBtn(DK.c1, { dec: '再看' });
  bar = (canvas().match(/<div class="decbar"[\s\S]*?<\/div>/) ?? [''])[0];
  ok('在事项画布上改成「再看」：这一行、左边栏跟着变，画布还是这个事项', bar.includes('class="dbtn on" data-dec-key="' + DK.c1 + '" data-dec="再看"') && !bar.includes('data-dec-order') && biz().includes('<i class="dcs re" title="做不做和先后：再看">再看</i>') && canvas().includes('<h2 class="ttl">业务事项：服务的记录与申报</h2>'), bar);
  APP.select('stage:' + CX + '/' + M3 + '/g-1.3');
  ok('段那一级没有这一行', !canvas().includes('class="decbar"') && canvas().includes('<h2 class="ttl">审核：'));
  APP.select('step:' + CX + '/' + M3 + '/g-1.3.1');
  ok('步骤那一级没有这一行', !canvas().includes('class="decbar"') && canvas().includes('<h2 class="ttl">'));
  // 工作台上
  const sync = (v) => ({ then: (f) => sync(f(v)) });
  const posts = []; const FETCH0 = global.fetch;
  const live = (rows) => LIVE_DATA((d) => { d.DECISIONS = { sig: 'v1', rows } });
  run('#cxmap', { data: live(LIVE_DATA().DECISIONS.rows.map(({ decision, order, why, at, ...r }) => r)), tail: 'global.__P.sig = () => DEC.sig' });
  global.fetch = (u, o) => { posts.push({ u, body: JSON.parse(o.body) }); return sync({ json: () => ({ ok: true, sig: 'v2', items: [{ context: CX, module: M1, goal: 'g-3', decision: '做', order: 1, at: '2026-12-08' }] }) }) };
  decBtn(DK.a3, { dec: '做' }); decBtn(DK.a3, { decMove: '-1' }); decIn(DK.a3, { decOrder: '1' }, '1'); decIn(DK.a3, { decOrder: '1' }, '2');
  global.fetch = FETCH0;
  ok('工作台上按了发「做不做」出去，带着上下文、模块、业务事项、这一版的记号', posts.length === 2 && posts[0].u === 'api/' + encodeURIComponent('做不做') && JSON.stringify(posts[0].body) === JSON.stringify({ context: CX, module: M1, goal: 'g-3', decision: '做', sig: 'v1' }), JSON.stringify(posts));
  ok('回来的整份换掉页面上这一份、重画，下一次带新的记号；挪不动的、没变的不发', posts.length === 2 && posts[1].body.sig === 'v2' && posts[1].body.order === 2 && decTbl().startsWith(M1 + '/g-3:do') && count(decTbl(), ':un') === 6 && P.sig() === 'v2', decTbl() + JSON.stringify(posts[1]));
  run('#cxmap', { data: live(LIVE_DATA().DECISIONS.rows) });
  said = ''; global.alert = (t) => { said = t };
  global.fetch = () => sync({ json: () => ({ ok: false, error: '这一处在你打开页面以后改过了：刷新页面，看一遍现在的再按' }) });
  decBtn(DK.a1, { dec: '不做' });
  global.fetch = FETCH0; delete global.alert;
  ok('后端说不行：照原样说给人看，页面上这一份不动', said === '这一处在你打开页面以后改过了：刷新页面，看一遍现在的再按' && decTbl().startsWith(M1 + '/g-1:do'), said + ' ' + decTbl());
});

attempt('模块那一级的画布上直接画着整个模块的概念图', () => {
  run('#' + CX + '/map');
  const T = APP.MODS[CX + '/' + M3]; APP.select(APP.K.mod(T));
  const c = canvas(), at = ['data-card=', '<h3 class="msh">概念图', 'data-mod-concept', '输入和数据落点'].map((x) => c.indexOf(x));
  ok('卡片下面、「输入和数据落点」上面是概念图', at.every((x, i) => x > 0 && (!i || x > at[i - 1])), at.join());
  const roots = modData(M3).members.filter((m) => m.name);
  ok('这个模块的每个根成员在图上有一个框，别的模块的东西画成虚框', roots.length > 0 && roots.every((m) => c.slice(at[2], at[3]).includes('>' + m.name + '</text>')) && c.slice(at[2], at[3]).includes('<g class="stub"'), roots.map((m) => m.name).join());
});

attempt('全局图：被很多模块用到的通用模块收在图下面的一个区域里', () => {
  const pre = "for (const m of ['参与者档案', '她名下的钱', '评估与分资金']) SAMPLE_DATA.BIZ['" + CX + "'].MAP.edges.push({ from: m, to: '系统名录', label: '问名录里的一项' }); ";
  run('#' + CX + '/map', { pre });
  const c = canvas(), map = c.slice(c.indexOf('<h3 class="msh">全局图'), c.indexOf('<h3 class="msh">共享内核'));
  ok('四个模块指着、自己不指着别人的模块认成通用的：画在区域里，不占格子', map.includes('<rect class="cmz"') && /<g class="tp cm off" data-g="系统名录">/.test(map) && count(map, '<g class="tp cm') === 1);
  ok('它自己指着两个模块的就不收：回到格子里', (() => { run('#' + CX + '/map', { pre: pre + "for (const m of ['参与者档案', '她名下的钱']) SAMPLE_DATA.BIZ['" + CX + "'].MAP.edges.push({ from: '系统名录', to: m, label: '问一件事' }); " }); const x = canvas(); const ok2 = x.includes('data-g="系统名录"') && !x.includes('class="cmz"'); run('#' + CX + '/map', { pre }); return ok2 })());
  ok('指着它的每个模块到区域只有一条虚线，原来那几条线不单画', count(map, 'class="ed cmline"') === 4 && !map.includes('>系统名录"'));
  click('.tp', { g: '她名下的钱' });
  const c2 = canvas(), m2 = c2.slice(c2.indexOf('<h3 class="msh">全局图'), c2.indexOf('<h3 class="msh">共享内核'));
  ok('点中一个用到它的模块：到区域的那条线亮起来，区域里那个框里写线上的话', count(m2, 'class="ed cmline on"') === 1 && count(m2, 'class="ed cmline dim"') === 3 && m2.includes('>问名录里的一项</text>'));
  click('.tp', { g: '系统名录' });
  const c3 = canvas(), m3 = c3.slice(c3.indexOf('<h3 class="msh">全局图'), c3.indexOf('<h3 class="msh">共享内核'));
  ok('点中区域里的一个：用到它的四条线都亮起来，线上写字', count(m3, 'class="ed cmline on"') === 4 && m3.includes('class="lb') && /<g class="tp cm off sel" data-g="系统名录">/.test(m3));
  ok('样例里原来的图没有哪个模块够得上通用的：不画这个区域', (() => { run('#' + CX + '/map'); const x = canvas(); return x.includes('data-g=') && !x.includes('class="cmz"') && !x.includes('cmline') })());
});

attempt('业务方案的去向：人在别的模块里办的，写明是哪个模块的哪一步', () => {
  const pre = "for (const l of SAMPLE_DATA.BIZ['" + CX + "'].MODULES['" + M3 + "'].goals[0].work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-26') a.to = { module: '" + M1 + "', goal: 'g-1.1' }; ";
  run('#' + CX, { pre });
  APP.select(APP.K.item(APP.MODS[CX + '/' + M3], 'g-1'));
  const c = canvas();
  ok('去向写成「在「模块」模块里办」加那一步的号，不写成仍在系统外面办', c.includes('在「' + M1 + '」模块里办 <span class="gid">g-1.1</span>'), c.slice(c.indexOf('ra-26') - 200, c.indexOf('ra-26') + 500));
});

attempt('共享内核的概念带着规则报的错误和测试', () => {
  const pre = "SAMPLE_DATA.BIZ['" + CX + "'].KERNEL[0].rules = [{ rule: '编号不能是空的。', error: '编号没有填' }, '印在决定通知书上。']; SAMPLE_DATA.BIZ['" + CX + "'].KERNEL[0].tests = [{ id: 'kt-1', given: '一个空的编号', when: '拿它当编号', then: '不收，报「编号没有填」' }]; ";
  run('#' + CX + '/map', { pre });
  const k = canvas();
  ok('带 error 的规则写明不合的报什么，一句话的规则照旧；概念的测试一条一行列在规则下面', k.includes('编号不能是空的。 <span class="mut">不合的报「编号没有填」</span>') && k.includes('<div>印在决定通知书上。</div>') && k.includes('data-ktest="kt-1"') && k.includes('不收，报「编号没有填」'), k.slice(k.indexOf('data-kernel-sec'), k.indexOf('data-kernel-sec') + 900));
});

// ---- 十二、只列了的业务事项（开局只列了，还没有往下写） ----
attempt('只列了的业务事项', () => {
  const LISTED = { id: 'g-4', name: '服务投诉的受理', desc: '老人和家属对服务的每一次投诉，都有人接住、有回音', scene: '李桂芳女士的女儿打电话来说，周二的上门洗澡没人来，也没人通知。因此要求：每一次投诉都记下来；三天之内有人回电话', source: '原料《服务协议》第九条' };
  const pre = "SAMPLE_DATA.BIZ['" + CX + "'].MODULES['" + M3 + "'].goals.push(" + JSON.stringify(LISTED) + "); ";
  run('#' + CX + '/module/' + M3, { pre });
  ok('左边栏那一行小字写「只列了」、没有小三角，做不做标「还没定」', biz().includes('<div class="tr" style="--d:2"><span class="tri"></span><a class="nm" data-go="item:' + CX + '/' + M3 + '/g-4" title="' + LISTED.desc + '"><b>服务投诉的受理</b></a><small title="只列了">只列了</small><i class="dcs un"'), (biz().match(/.{0,200}服务投诉的受理.{0,200}/) || [''])[0]);
  ok('模块那一级中间的框里照样列它，标「只列了」', canvas().includes('<span class="tn">服务投诉的受理</span><span class="tch"><em>只列了</em>') && !BAD.test(canvas()), (canvas().match(/.{0,100}服务投诉的受理.{0,200}/) || [''])[0]);
  APP.select('item:' + CX + '/' + M3 + '/g-4');
  const c = canvas();
  ok('选中它：画布只画场景（「因此要求」后面的几条单列）、目的、出处，写一句只列了；没有图、没有三张卡片', c.includes('<h2 class="ttl">业务事项：服务投诉的受理</h2>') && c.includes('<p class="meta">事项四 · 只列了</p>') && c.includes('<p class="lead listed">这个业务事项只列了，还没有往下写。</p>') && c.includes('<li>每一次投诉都记下来</li><li>三天之内有人回电话</li>') && c.includes('原料《服务协议》第九条') && c.includes('class="decbar"') && !c.includes('class="fg"') && !c.includes('<details class="dt more"') && !c.includes('class="pml"') && !c.includes('<h3 class="msh">业务数据落点') && !BAD.test(c + fnCol() + memCol()), c.slice(0, 600));
  const W = { ...LISTED, work: { lines: [{ id: 'ln-1', kind: '主线', roles: ['家属', '照护伙伴'], from: '家属来投诉', to: '家属得到回音', made: '推出来的', flows: [{ id: 'rf-1', who: '照护伙伴', trigger: '家属打电话来', handoff: '回电话给家属', actions: [{ id: 'ra-1', kind: '做', does: '把投诉记下来', why: '以后查得到' }] }] }] } };
  run('#' + CX + '/module/' + M3, { pre: "SAMPLE_DATA.BIZ['" + CX + "'].MODULES['" + M3 + "'].goals.push(" + JSON.stringify(W) + "); " });
  APP.select('item:' + CX + '/' + M3 + '/g-4');
  const cw = canvas();
  ok('只写了业务方案、树还没有往下写的业务事项：画出业务方案给人认，写明等人认过再往下写；照样没有图', cw.includes('这个业务事项只写了业务方案，等人认过再往下写。') && cw.includes('<div class="wk">') && count(cw, '<details class="wkl"><summary>') === 1 && cw.includes('把投诉记下来') && !cw.includes('class="fg"') && !BAD.test(cw), cw.slice(0, 600));
  run('#cxmap', { pre });
  ok('做不做和先后的表里那一行也标「只列了」，排在还没定的里', canvas().includes('>服务投诉的受理</a><small class="dli">只列了</small>') && decTbl().endsWith(M3 + '/g-4:un,' + M3 + '/g-2:re') && canvas().includes('还没定的 1 个'), decTbl());
});

// ---- 十三、「系统功能」「成员」两块的收起，记在浏览器里 ----
attempt('收起的栏', () => {
  run('#' + CX + '/module/' + M3);
  const st = () => els['col-fn'].className + '|' + els['col-mem'].className + '|' + els['col-side'].className, fold = (k) => fire(els.main.on.click, { target: at({ '[data-colfold]': { dataset: { colfold: k } } }) });
  const a = [st()]; fold('fn'); a.push(st()); fold('mem'); a.push(st()); fold('fn'); a.push(st()); fold('mem'); a.push(st());
  ok('两块各自能收起：点一块的标题行这一块收起、另一块不动；都收起时整条也收起；再点各自展开；默认都展开', a.join() === 'col|col|side2,col folded|col|side2,col folded|col folded|side2 folded,col|col folded|side2,col|col|side2' && fnCol().includes('<div class="ch" data-colfold="fn"') && memCol().includes('<div class="ch" data-colfold="mem"'), a.join());
  const saved = { '业务页-收起的栏': '["fn","mem"]' };
  global.localStorage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = String(v) } };
  run('#' + CX + '/module/' + M3);
  const b = [st()]; fold('fn'); b.push(st());
  delete global.localStorage;
  ok('收没收起记在这个浏览器里：记着两块都收起的，一打开整条就是收起的窄条；点开系统功能，记下的只剩成员', b.join() + '|' + saved['业务页-收起的栏'] === 'col folded|col folded|side2 folded,col|col folded|side2|["mem"]', b.join() + '|' + saved['业务页-收起的栏']);
  const m = els.main.innerHTML;
  ok('整页分两块：左边栏只放「业务」这一棵树，右侧左边一条上下叠着系统功能、成员，右边是画布', m.includes('<div class="cols"><div class="side2" id="col-side"><section class="col" id="col-fn"></section><section class="col" id="col-mem"></section></div><div id="canvas"></div></div>') && !m.includes('col-biz') && html.includes('<nav id="biznav" class="ml biznav"><section class="col" id="col-biz"></section></nav>') && count(html, '<nav') === 1 && !html.includes('id="nav"'), m.slice(0, 300));
  ok('上下叠着的这一条宽 235、竖着排，两块各占一半高、各自滚动', /\.ml \.side2\{[^}]*width:235px;display:flex;flex-direction:column/.test(html) && /\.ml \.side2 \.col\{flex:1 1 0;min-height:0;width:auto/.test(html) && /\.ml \.side2 \.col\+\.col\{border-top:1px solid/.test(html), (html.match(/\.ml \.side2[^\n]{0,200}/g) || []).join('\n'));
  ok('收起的一块只剩标题行；两块都收起时整条收成窄条', /\.ml \.side2 \.col\.folded\{flex:none/.test(html) && /\.ml \.side2 \.col\.folded \.cb\{display:none\}/.test(html) && /\.ml \.side2\.folded\{width:26px\}/.test(html) && /\.ml \.side2\.folded \.col \.ch\{[^}]*writing-mode:vertical-rl/.test(html), (html.match(/\.ml \.side2[^\n]{0,160}folded[^\n]{0,160}/g) || []).join('\n'));
});

// ---- 十四、事项和段的图上面的「甘特图」按钮（工作台里才有） ----
attempt('甘特图按钮', () => {
  run('#' + CX + '/module/' + M3 + '/g-1');
  ok('单开页面：事项的图上面没有「甘特图」的按钮', !canvas().includes('data-gantt-open') && canvas().includes('class="fg"'));
  run('#' + CX + '/module/' + M3 + '/g-1', { data: LIVE_DATA() });
  const src = (canvas().match(/data-gantt-open="([^"]+)"/) || [])[1] || '';
  ok('工作台里：事项的图上面有「甘特图」的按钮，地址带这个事项和 embed=1', canvas().includes('<button type="button" class="gopen" data-gantt-open="') && decodeURIComponent(src.replace(/&amp;/g, '&')).includes('item=' + M3 + '/g-1') && src.includes('embed=1') && decodeURIComponent(src).includes('cx=' + CX), src);
  APP.select('stage:' + CX + '/' + M3 + '/g-1.1');
  ok('工作台里：段的图上面也有，地址带这一段', decodeURIComponent(((canvas().match(/data-gantt-open="([^"]+)"/) || [])[1] || '').replace(/&amp;/g, '&')).includes('item=' + M3 + '/g-1.1'));
  APP.select('step:' + CX + '/' + M3 + '/g-1.3.1');
  ok('步骤那一级没有这个按钮', !canvas().includes('data-gantt-open'));
  run('#' + CX + '/module/' + M3 + '/g-1', { data: (() => { const d = LIVE_DATA(); delete d.WB; d.EXPORT = { at: '2026-12-01 09:30', project: 'p', context: CX, module: null, title: null }; return d })() });
  ok('导出的一份里没有这个按钮', !canvas().includes('data-gantt-open'));
  ok('甘特图那一页点一行的名字发回来的消息：关上窗口，照模块和号选中', html.includes("ganttShut(); pick(ev.data.go.cx, ev.data.go.module, ev.data.go.id)"));
});


// ---- 十五、地址和选中的那一样 ----
attempt('地址和选中', () => {
  run('#cxmap');
  ok('什么都没选：画布画上下文地图，标题下面一行说这一页怎么用，左边栏没有一行亮着，「系统功能」「成员」两块各说一句选中了才列', canvas().includes('<h2 class="ttl">上下文地图</h2>') && canvas().includes('<p class="howto">怎么用：左边栏的一棵树是业务本身') && canvas().includes('class="diagram cxmap"') && canvas().includes('听到她签了协议') && !biz().includes('class="tr on"') && !/class="tr off[^"]* on"/.test(biz()) && text(fnCol()).includes('选中一个系统、一个模块或者它下面的一级') && text(memCol()).includes('选中一个系统、一个模块或者它下面的一级'), text(fnCol()));
  ok('上下文地图画出来的框都在画布里，一个系统一个框，点得到', inBounds(canvas()) && ['chat', 'care', 'layout'].every((id) => canvas().includes('data-cx="' + id + '"')));
  ok('上下文地图上没有项目一层的「共享内核」', !text(canvas().replace(/<p class="lead">[\s\S]*?<\/p>/, '')).includes('共享内核') && !canvas().includes('class="kn"'));
  run('#' + CX + '/module/' + M3 + '/g-1.3.1');
  ok('地址里模块后面再写一个号：一打开就选中那一样', APP.state().SEL === 'step:' + CX + '/' + M3 + '/g-1.3.1' && canvas().includes('class="mcg"') && /<div class="mkl">.*?<span class="cma" data-cm="goal:g-1\.3\.1"/.test(canvas()));
  for (const [h, k] of [['c-3', 'fn:' + CX + '/' + M3 + '/c-3'], ['b-16', 'beh:' + CX + '/' + M3 + '/b-16'], ['申报行', 'mem:' + CX + '/' + M3 + '/申报行'], ['g-1.1', 'stage:' + CX + '/' + M3 + '/g-1.1'], ['g-1', 'item:' + CX + '/' + M3 + '/g-1']]) {
    run('#' + CX + '/module/' + M3 + '/' + h);
    ok('地址 …/' + h + '：选中 ' + k.split(':')[0], APP.state().SEL === k, APP.state().SEL);
  }
  run('#' + CX + '/module/' + M3 + '/g-99');
  ok('号在这个模块里没有：落到模块那一级，不抛错', APP.state().SEL === 'mod:' + CX + '/' + M3 && location.hash === CX + '/module/' + M3, APP.state().SEL + ' ' + location.hash);
  run('#' + CX + '/module/没有的模块');
  ok('地址里的模块这个系统没有：不抛错，画布上说这个系统里没有这个模块，地址不变', canvas().includes('这个系统里没有模块「没有的模块」') && !BAD.test(canvas()) && location.hash.replace(/^#/, '') === CX + '/module/没有的模块', location.hash);
  run('#cxmap', { tail: 'global.__P.fromHash = fromHash' });
  location.hash = '#' + CX + '/module/' + M1 + '/c-1'; P.fromHash();
  ok('地址变了（点了一个链接、前进后退）：选中它指着的那一样', APP.state().SEL === 'fn:' + CX + '/' + M1 + '/c-1' && canvas().includes('data-cm="host:c-1"'));
  run('#' + CX + '/module/' + M3 + '/c-7');
  hit('[data-go]', { go: 'fn:' + CX + '/' + M2 + '/c-4' });
  ok('点到另一个模块的一样：选中的换到那个模块，地址也换', location.hash === CX + '/module/' + M2 + '/c-4' && P.view() === 'module/' + M2 && APP.state().SEL === 'fn:' + CX + '/' + M2 + '/c-4' && canvas().includes('照申报行从基金账户扣款'), location.hash + ' ' + P.view());
  ok('画布画一条命令的时候，左边栏跟着到用它的那一步', APP.state().CTX === 'step:' + CX + '/' + M2 + '/g-2.1', APP.state().CTX);
  const act = (a) => fire(els.topbar.on.click, { target: at({ '[data-act]': { dataset: { act: a } } }) });
  run('#' + CX + '/module/' + M3);
  act('home');
  ok('点「全局上下文地图」：什么都不选，画布画上下文地图，左边栏没有一行亮着', canvas().includes('<h2 class="ttl">上下文地图</h2>') && location.hash === 'cxmap' && P.view() === 'cxmap' && APP.state().SEL === 'x:home' && !biz().includes('class="tr on"'), location.hash + '|' + P.view());
  hit('[data-go]', { go: 'sys:' + CX });
  ok('点系统那一行：画布画它的背景和全局图', canvas().includes('<h2 class="ttl">' + CX + '</h2>') && canvas().includes('<h3 class="msh">全局图') && location.hash === CX + '/map' && P.view() === 'map', location.hash);
  run('#' + CX + '/module/' + M3);
  const b0 = els.back.disabled;
  hit('[data-go]', { go: 'step:' + CX + '/' + M3 + '/g-1.2' }); hit('[data-go]', { go: 'fn:' + CX + '/' + M3 + '/c-6' });
  const b1 = els.back.disabled;
  ok('点系统功能里的命令：画布画命令，左边栏还在那一步', APP.state().SEL === 'fn:' + CX + '/' + M3 + '/c-6' && APP.state().CTX === 'step:' + CX + '/' + M3 + '/g-1.2');
  act('back');
  ok('后退：从一步点到一条命令，再后退回到那一步；刚进来时后退是灰的', b0 === true && b1 === false && APP.state().SEL === 'step:' + CX + '/' + M3 + '/g-1.2', b0 + '|' + b1 + '|' + APP.state().SEL);
  act('home'); act('back');
  ok('从什么都没选后退：回到刚才那一步', APP.state().SEL === 'step:' + CX + '/' + M3 + '/g-1.2');
  run('#cxmap');
  fire(els.biznav.on.click, { preventDefault() {}, target: at({ '.ml': {}, '[data-go]': { dataset: { go: 'mod:' + CX + '/' + M3 } } }) });
  ok('左边栏上点树上的一行：选中它（左边栏在主区外面，点击是它自己接的）', APP.state().SEL === 'mod:' + CX + '/' + M3 && location.hash === CX + '/module/' + M3 && biz().includes('<div class="tr on" style="--d:1"><span class="tri" data-tg="mod:' + CX + '/' + M3 + '"'));
  // 箭头只开合，名字才选中
  run('#' + CX + '/module/' + M1);
  const before = APP.state().SEL;
  ok('收起的模块，下面的事项不列', !biz().includes('服务的记录与申报'));
  APP.toggle('mod:' + CX + '/' + M3);
  ok('点模块前面的箭头：展开了，选中的没有变', APP.state().OPEN.includes('mod:' + CX + '/' + M3) && APP.state().SEL === before && biz().includes('服务的记录与申报'));
  APP.toggle('mod:' + CX + '/' + M3);
  ok('再点一下箭头：收起来，选中的还是没有变', !APP.state().OPEN.includes('mod:' + CX + '/' + M3) && !biz().includes('服务的记录与申报') && APP.state().SEL === before);
  APP.select('step:' + CX + '/' + M3 + '/g-1.3.1');
  ok('点步骤的名字：选中它，它上面几级都展开', APP.state().OPEN.includes('stage:' + CX + '/' + M3 + '/g-1.3') && APP.state().OPEN.includes('item:' + CX + '/' + M3 + '/g-1') && APP.state().OPEN.includes('mod:' + CX + '/' + M3), APP.state().OPEN.join());
  let thrown = false; try { APP.select('fn:' + CX + '/' + M3 + '/c-999') } catch { thrown = true }
  ok('选一样不存在的会报出来', thrown);
  // 点一句目的：选中它所在的那一级
  run('#' + CX + '/module/' + M1);
  const sel = []; for (const g of ['g-1.1', 'g-3', 'g-1.1.1', 'g-99']) { hit('[data-goal]', { goal: g }); sel.push(APP.state().SEL.split(':')[0] + ':' + APP.state().SEL.split('/').pop()) }
  ok('点一句目的：自己是步骤、业务事项的选中它；步骤下面的一句选中它所在的步骤；树上没有的号不动、不抛错', sel.join() === 'step:g-1.1,item:g-3,step:g-1.1,step:g-1.1', sel.join());
  // 几个系统
  const TWO = () => LIVE_DATA((d) => { const b = d.BIZ[CX]; d.BIZ['排版系统'] = { MAP: { background: '排版的背景', modules: [{ id: '版式', c: 1, x: 0, y: 0, does: ['排账单'], members: ['版式'], note: '还没有写' }], edges: [] }, ROUTES: [], KERNEL: [], ENDS: [], CARDS: { 版式: { ...JSON.parse(JSON.stringify(b.CARDS['系统名录'])), module: '版式', calledBy: [] } }, MODULES: {} }; d.OPEN = { [CX + '/module/' + M1]: 7, '排版系统/module/版式': 5 } });
  run('#map', { data: TWO() });
  ok('两个系统画了业务：左边栏两个系统都展开着，各列各的模块', biz().includes('data-tg="sys:' + CX + '" title="收起">▾</span>') && biz().includes('data-tg="sys:排版系统" title="收起">▾</span>') && biz().includes('data-go="x:box:排版系统/版式"'), text(biz()).slice(0, 300));
  ok('工作台给的没答条数：系统那一行后面是这个系统里一共几条', biz().includes('<i class="bdg" title="这个系统里还没答的待定 7 条">7</i>'), (biz().match(/<i class="bdg"[^>]*>/g) || []).join());
  run('#排版系统/map', { data: TWO() });
  ok('没有写了的模块的系统：系统那一级照旧画得出背景、全局图，左边栏它那一行亮', canvas().includes('<h2 class="ttl">排版系统</h2>') && canvas().includes('排版的背景') && canvas().includes('data-g="版式"') && biz().includes('<div class="tr on" style="--d:0"><span class="tri" data-tg="sys:排版系统"') && !BAD.test(canvas()), canvas().slice(0, 200));
  run('', { data: LIVE_DATA((d) => { d.CONTEXTS = [CX]; d.PROJECT.contexts = d.PROJECT.contexts.filter((c) => c.name === CX) }) });
  ok('只有一个系统的项目：空地址一打开直接落到那个系统', canvas().includes('<h2 class="ttl">' + CX + '</h2>') && canvas().includes('<h3 class="msh">全局图') && APP.state().SEL === 'sys:' + CX, APP.state().SEL);
  act('home');
  ok('只有一个系统的项目：顶栏的「全局上下文地图」照旧去得了地图', canvas().includes('<h2 class="ttl">上下文地图</h2>'));
  run('', { data: LIVE_DATA() });
  ok('几个系统的项目：空地址是什么都没选，画上下文地图', canvas().includes('<h2 class="ttl">上下文地图</h2>') && !biz().includes('class="tr on"'));
  // 文件都还空着的模块
  const EMPTY = () => LIVE_DATA((d) => { const m = d.BIZ[CX].MODULES[M1]; d.BIZ[CX].MODULES[M1] = { module: M1, title: M1, goals: [], commands: [], queries: [], handlers: [], 'scheduled-sys-jobs': [], events: [], members: [], services: [], mapping: { goals: [], constraints: [] }, asks: [], comments: [], perm: [] } });
  for (const q of ['?open=all', '?pop=concept:all']) { run('#' + CX + '/module/' + M1, { data: EMPTY(), search: q }); ok('文件都还空着的模块（' + q + '）：模块那一级和两块照样画得出，不抛错', canvas().includes('data-sec="asks"') && canvas().includes('<h2 class="ttl">' + M1 + '</h2>') && !BAD.test(canvas() + biz() + fnCol() + memCol())) }
  // 响应听的是别的模块发来的事件
  run('#' + CX + '/module/' + M1 + '/h-9', { data: LIVE_DATA((d) => { const m = d.BIZ[CX].MODULES[M1]; m.handlers.push({ id: 'h-9', name: '评估批下来以后提醒建档', listen: { module: '评估与分资金', title: '评估已批下来' }, steps: [] }) }) });
  ok('响应听的是别的模块发来的事件（listen 写成 { module, title }）：画得出这个响应，写出是哪个模块的哪个事件', APP.state().SEL === 'fn:' + CX + '/' + M1 + '/h-9' && canvas().includes('评估批下来以后提醒建档') && canvas().includes('评估与分资金') && canvas().includes('评估已批下来') && !BAD.test(canvas()), APP.state().SEL);
});

// ---- 十六、导出的一份、右上角的「导出」 ----
attempt('导出', () => {
  const EXP = (mod = null) => { const d = LIVE_DATA(); delete d.WB; d.CONTEXTS = [CX]; d.PROJECT.contexts = d.PROJECT.contexts.filter((c) => c.name === CX); d.EXPORT = { at: '2026-12-01 09:30', project: '一个项目', context: CX, module: mod, title: mod }; return d };
  const top = () => els.topbar.innerHTML, bar = () => els.expbar?.innerHTML ?? '';
  const act = (a) => fire(els.topbar.on.click, { target: at({ '[data-act]': { dataset: { act: a } } }) });
  run('#' + CX + '/map', { data: EXP() });
  ok('导出的一份：顶上一条写明什么时候导出的、导的是哪一块', bar().includes('<b>导出的一份快照</b>2026-12-01 09:30 导出　·　项目「一个项目」系统「' + CX + '」的整个业务　·　只能看，不能答'), bar());
  ok('导出的一份：顶栏只留业务，没有「导出」；左边栏只有导出的那个系统', top().includes('<span class="on">业务</span>') && !top().includes('>总览<') && !top().includes('<details class="acts"') && count(biz(), 'data-go="sys:') === 1 && !biz().includes('x:none:'), top().slice(0, 300));
  run('#' + CX + '/module/' + M1, { data: EXP() }); act('home');
  ok('导出的一份：「全局上下文地图」回到这个系统那一级（导出的一份里没有上下文地图）', APP.state().SEL === 'sys:' + CX && canvas().includes('<h2 class="ttl">' + CX + '</h2>'), APP.state().SEL);
  run('', { data: EXP(M1) });
  ok('只导一个模块的：一打开就选中这个模块，顶上写的是这个模块', canvas().includes('<h2 class="ttl">' + M1 + '</h2>') && bar().includes('系统「' + CX + '」的模块「' + M1 + '」'), bar());
  run('#cxmap', { data: EXP(M1) });
  ok('只导一个模块的：地址写上下文地图的落到同一处', canvas().includes('<h2 class="ttl">' + M1 + '</h2>') && !canvas().includes('上下文地图'));
  run('#' + CX + '/module/' + M1 + '/c-1', { data: EXP(M1) }); act('home');
  ok('只导一个模块的：「全局上下文地图」也回到这个模块', APP.state().SEL === 'mod:' + CX + '/' + M1, APP.state().SEL);
  const menu = () => els.expmenu?.innerHTML ?? '';
  run('#' + CX + '/module/' + M1, { data: LIVE_DATA() });
  const base = '/sample/' + encodeURIComponent('导出') + '/' + encodeURIComponent('业务') + '?cx=' + encodeURIComponent(CX);
  ok('工作台里右上角有「导出」：选中的在一个模块里时两条，只导这个模块、导这个系统的整个业务', top().includes('<details class="acts"><summary') && menu().includes('<a href="' + base + '&amp;module=' + encodeURIComponent(M1) + '" download>') && menu().includes('<a href="' + base + '" download>导「' + CX + '」的整个业务</a>') && count(menu(), 'download>') === 2 && bar() === '', menu());
  run('#' + CX + '/map', { data: LIVE_DATA() });
  ok('系统那一级只有「导整个业务」一条', count(menu(), 'download>') === 1 && menu().includes('导「' + CX + '」的整个业务'), menu());
  run('#' + CX + '/module/系统名录', { data: LIVE_DATA() });
  ok('只留了框的模块上也只有「导整个业务」一条', count(menu(), 'download>') === 1, menu());
  run('#' + CX + '/module/' + M1);
  ok('单开这份小样：没有「导出」；顶栏右上角有「后退」「全局上下文地图」和切明暗的按钮', !top().includes('<details class="acts"') && /<span class="acts"><button class="tact" type="button" id="back" data-act="back"[^>]* disabled>← 后退<\/button><button class="tact" type="button" data-act="home"[^>]*>全局上下文地图<\/button><\/span><button class="theme"/.test(top()), top());
  ok('顶栏是四页：总览、业务、界面、架构与代码', ['总览', '业务', '界面', '架构与代码'].every((t) => top().includes('>' + t + '<')) && !top().includes('项目管理') && html.includes("DATA.WB?.pages ?? ['总览', '业务', '界面', '架构与代码']"), top().slice(0, 300));
});

// ---- 十七、样式里的约定 ----
{
  ok('「系统功能」「成员」两块里的名字不截断，放不下就换行；左边栏的树照旧一行', /\.ml \.cols \.col \.fi,\.ml \.cols \.col \.bi,\.ml \.cols \.col \.mi\{white-space:normal;align-items:flex-start\}/.test(html) && /\.ml \.cols \.col \.fi \.nm,[^{]*\{overflow:visible;text-overflow:clip;overflow-wrap:anywhere;/.test(html) && /\.ml \.tr[^{]*\{[^}]*white-space:nowrap\}/.test(html));
  ok('收起一块时标题行前面的箭头从朝下转成朝右', /\.ml \.side2 \.col \.ch i\.cf::before\{[^}]*transform:rotate\(45deg\)\}/.test(html) && /\.ml \.side2 \.col\.folded \.ch i\.cf::before\{[^}]*transform:rotate\(-45deg\)\}/.test(html));
  ok('连线在排版定下来以后量：看着画布和每张图，对不上就重画；字体装好以后也重画', html.includes('WIRE_RO ??= new ResizeObserver(wiresLater)') && html.includes("if (g.dataset.wsig !== wireSig(g)) stale = true") && html.includes('document.fonts.ready.then('));
  ok('从左到右的图：画布窄的时候右边一列挪到图的下面，再窄两个框上下排', /\.ml \.cgw[^{]*\{container-type:inline-size;/.test(html) && /@container \(max-width:900px\)\{\s*\.ml \.mcg[^{]*\{flex-wrap:wrap;/.test(html) && /@container \(max-width:560px\)\{\s*\.ml \.cg-out[^{]*\{flex-direction:column;/.test(html));
  ok('「查看」的标签的颜色和创建、更新、删除都不一样', (() => { const m = html.match(/\.op\.new\{background:([^;}]+)\}\.op\.upd\{background:([^;}]+);[^}]*\}\.op\.del\{background:([^;}]+)\}\.op\.view\{background:([^;}]+)\}/); return !!m && new Set(m.slice(1)).size === 4 })());
  ok('明暗只有框架右上角那一个开关：页面里不另写切明暗的按钮，不另写一套 :root[data-theme="dark"]', !html.includes('data-act="theme"') && !html.includes('flipTheme') && !html.includes(':root[data-theme="dark"]'));
  ok('事项的图上的颜色都是 .ml 上的变量，亮、暗各一套', ['--lane1:', '--lane6:', '--lane-x:', '--opt:', '--alt:'].every((v) => count(html, v) >= 2));
  ok('页面只有一段脚本；顶掉的旧块的代码不留', count(html, '<script>') === 1 && ['function renderModule', 'function purposesView', 'function goalNodes', '目的.json', '流程.json', 'function introView', 'function toursView', 'function drawTour', 'function planView', 'function roleView', 'data-plan-tab', 'data-flow-stage', '事项视角', '角色视角', 'data-tour=', '主要流程速览', "sec('办法'", "sec('办完的样子'", '业务目的及模型', 'data-model-tab', 'goalTree'].every((t) => !html.includes(t)));
  ok('数据格式的注释里写着模块的摆法', ['业务/模块/', '问题空间解构.json', 'mapping.json', '待定.json', '应用层.json', '领域核心'].every((t) => html.includes(t)), ['业务/模块/', '问题空间解构.json', 'mapping.json', '待定.json', '应用层.json', '领域核心'].filter((t) => !html.includes(t)).join());
  ok('左边栏的样式在框架的样式里（lib/shell.css），页面里不另写', (() => { const css = fs.readFileSync(path.join(root, 'lib', 'shell.css'), 'utf8'); return /nav\.biznav\{[^}]*background:var\(--side\)/.test(css) && /nav\.biznav \.col \.tr\.on[^{]*\{background:var\(--side-on-bg\)/.test(css) && !html.includes('\nnav.biznav{') })());
}


// ---- 十八、分了段的事项、步骤、命令、行为、领域服务的细处（样板的「服务与申报」「她名下的钱」「参与者档案」） ----
attempt('事项、步骤、命令的细处', () => {
  run('#' + CX + '/map');
  const K = APP.K, T3 = APP.MODS[CX + '/' + M3], T2 = APP.MODS[CX + '/' + M2], T1 = APP.MODS[CX + '/' + M1];
  const want = (m) => ({ fns: modData(m).commands.length + modData(m).queries.length + (modData(m).handlers || []).length + (modData(m)['scheduled-sys-jobs'] || []).length });
  ok('每个模块的命令、查询、响应、定时任务都进了「系统功能」', [M1, M2, M3].every((m) => Object.keys(APP.MODS[CX + '/' + m].fns).length === want(m).fns), [M1, M2, M3].map((m) => Object.keys(APP.MODS[CX + '/' + m].fns).length + '/' + want(m).fns).join());
  ok('「服务与申报」第一个事项数出三段', T3.items[0].stages.map((S) => S.gid).join() === 'g-1.1,g-1.2,g-1.3');
  ok('其余的事项不分段', T3.items[1].stages.length === 0 && T3.items[2].stages.length === 0 && T2.items.every((it) => it.stages.length === 0) && T1.items.every((it) => it.stages.length === 0));
  APP.select(K.item(T3, 'g-1'));
  ok('分了段的事项：左边栏后面写「3 段」，三段都列出来，段那一行写段的名字', biz().includes('<small title="3 段">3 段</small>') && ['g-1.1', 'g-1.2', 'g-1.3'].every((g) => biz().includes('data-go="stage:' + CX + '/' + M3 + '/' + g + '"')) && biz().includes('>记录服务<span class="gap">') && biz().includes('>申报<span class="gap">') && biz().includes('>审核<span class="gap">'), (biz().match(/data-go="stage:[^>]*>.{0,80}/g) || []).join('|'));
  APP.select(K.item(T3, 'g-2'));
  ok('不分段的事项后面写「不分段 · 1 步」', biz().includes('不分段 · 1 步'));
  ok('各办各的两步不交给下一步', APP.nextOf(T2, T2.entryOf['g-2.1']) === null);
  const s1 = T3.stageOf['g-1.1'];
  ok('「记录服务」那一段分两路：自己的工作者 ①，外部服务方 ① ②', s1.entries.map((e) => e.num + e.fid).join() === '1c-1,1c-2,2c-3', s1.entries.map((e) => e.num + e.fid).join());
  APP.select(K.stage(T3, 'g-1.1'));
  ok('「记录服务」那一段展开以后左边栏有分路的标签', biz().includes('分路：服务由外部服务方提供'), text(biz()).slice(-400));
  ok('「记录服务」那一段的画布上，系统功能分「第 1 步」「第 2 步」', fnCol().includes('第 1 步') && fnCol().includes('第 2 步'));
  ok('段的画布：谁来办', canvas().includes('<p class="meta">谁来办：照护伙伴</p>'), (canvas().match(/<p class="meta">[^<]*/) || [''])[0]);
  // 步骤
  APP.select(K.step(T3, 'g-1.1.2.1.2'));
  let c = canvas();
  ok('一步：标题「② 照护伙伴：……」，面包屑到它所在的那一段', c.includes('<h2 class="ttl">② 照护伙伴：核对发票行并依据它记录服务</h2>') && c.includes('>记录服务<'));
  ok('一步：下面是这条命令的图，标题后面是命令的名字，图上面一行小字带着去命令页面的链接', c.includes('<h3 class="msh">这一步的命令<small>核对发票行并依据它记录服务</small></h3><p class="meta">c-3 · 命令 · <a data-go="fn:' + CX + '/' + M3 + '/c-3">每一步细说、测试点开看</a></p>'));
  ok('一步：不画一人一道的图', !c.includes('data-lane=') && !c.includes('class="lrow"'));
  ok('一步：「办完交给」一行写着下一段的那一步，点了去那一步', c.includes('<span class="tg">办完交给</span><div class="tv"><a class="ot2" data-go="step:' + CX + '/' + M3 + '/g-1.2">申报 ① 财务：将待申报的服务记录生成申报行并报送政府</a>'));
  ok('一步：另一路是「碰到这些情况」里的一条；这一步在分路上、推出来的都写出来', c.includes('<b>a</b> 分路 [服务由注册服务方自己的工作者提供]') && c.includes('<b>这一步在分路上</b>') && c.includes('<span class="mmk">推出来的</span>'));
  ok('一步：故事在标题下面、图前面', c.indexOf('<p class="lead">') > c.indexOf('<h2') && c.indexOf('<p class="lead">') < c.indexOf('class="mcg"'));
  ok('一步：系统功能那一栏有「这一步」一组，里面有它的那一条', fnCol().includes('（这一步）') && fnCol().includes('data-go="fn:' + CX + '/' + M3 + '/c-3"'));
  APP.select(K.step(T3, 'g-1.3.1'));
  c = canvas();
  ok('登记审核结果那一步：发出事件的那一格带着条件，写着没有响应在听', c.includes('<div class="when">只在政府返回的是通过时</div>') && c.includes('没有响应在听') && !c.includes('接着办：'));
  ok('登记审核结果那一步：可选的查询是「碰到这些情况」里的 a，写着它在 ① 以后，点了去那一步', c.includes('<b>a</b> 可选的一步 · 在 ① 登记政府对申报行的审核结果 以后：') && c.includes('data-go="step:' + CX + '/' + M3 + '/g-1.3.3"'));
  ok('登记审核结果那一步：没有返回的写「空结果（无返回）」', c.includes('空结果（无返回）'));
  ok('登记审核结果那一步：系统功能那一栏有「碰到的情况 a」和那条查询；成员那一栏有申报行和它被调用的行为', fnCol().includes('碰到的情况 a') && fnCol().includes('/' + M3 + '/q-6"') && memCol().includes('mem:' + CX + '/' + M3 + '/申报行') && memCol().includes('beh:' + CX + '/' + M3 + '/b-16'));
  ok('系统功能一栏顶上的标题条写着个数，每一项前面一个圆点：命令、查询各一种', /<div class="ch" data-colfold="fn"[^>]*><i class="cf"><\/i><b>系统功能<\/b>2<\/div>/.test(fnCol()) && fnCol().includes('<i class="dot cmd"></i>') && fnCol().includes('<i class="dot qry"></i>') && /\.dot\.hdl|\.ml \.dot\.hdl|i\.dot\.hdl/.test(html), fnCol().slice(0, 200));
  ok('成员一栏顶上写着被调用到的成员和行为的个数', /<div class="ch" data-colfold="mem"[^>]*><i class="cf"><\/i><b>成员<\/b>/.test(memCol()) && /被调用到的成员和行为 \d+/.test(text(memCol())), memCol().slice(0, 300));
  const fkey = 'fg|step:' + CX + '/' + M3 + '/g-1.3.1|碰到的情况 a';
  APP.toggle(fkey);
  ok('系统功能一栏「碰到的情况 a」点一下收起来，里面的查询不列了', APP.state().FOLD.includes(fkey) && !fnCol().includes('/' + M3 + '/q-6"') && fnCol().includes('碰到的情况 a'));
  APP.toggle(fkey);
  ok('再点一下展开', fnCol().includes('/' + M3 + '/q-6"'));
  const mkey = (memCol().match(/data-tg="([^"]*申报行[^"]*)"/) || [])[1];
  if (mkey) { APP.toggle(mkey); ok('成员一栏点成员前面的三角收起它的行为', !memCol().includes('beh:' + CX + '/' + M3 + '/b-16'), mkey); APP.toggle(mkey) } else ok('成员一栏的成员前面有能点的三角', false, memCol().slice(0, 600));
  // 向别的模块查
  APP.select(K.step(T2, 'g-2.1'));
  c = canvas();
  ok('扣款那一步：图上第 1 格是向「服务与申报」查它的查询，点了去那边那一条', c.includes('<div class="sb qry" data-n="1"><div class="st"><span>向「服务与申报」查</span></div><div class="sx"><a data-go="fn:' + CX + '/' + M3 + '/q-3"><b>查一行申报行是否已通过政府审核</b></a>'), (c.match(/向「[^<]{0,60}/g) || []).join());
  APP.select(K.fn(T2, 'c-4'));
  c = canvas();
  ok('扣款的命令：约束的为什么写在守着它的那一步细说里', c.includes('同一行申报扣两次，老人名下的资金就为一次服务付了两次。'));
  ok('扣款的命令：每一步细说里向别的模块查的那一步标「外部查询」，写出是哪个模块的哪一条', c.includes('<b>「服务与申报」查一行申报行是否已通过政府审核</b><span class="dk">外部查询</span>') && c.includes('<span class="dk">用查询</span>') && c.includes('<span class="dk">调用行为</span>'));
  ok('扣款的命令：调用领域服务的那一步「里面」列出它的每一步，检查写整句、拦下时发出的错误、为了什么', c.includes('ds-2 里面') && text(c).includes('拦下时发出的错误') && text(c).includes('为了什么') && text(c).includes('整句'));
  ok('扣款的命令：右边有返回结果和副作用汇总', c.includes('<b>返回结果</b>') && c.includes('<b>副作用汇总</b>'));
  // 给别的模块调用的命令
  APP.select(K.item(T2, 'g-4'));
  ok('别的模块来调用的那一步：图上画在「别的模块 · 由它来调用」那一行', canvas().includes('data-lane="mod:' + M1 + '"') && text(canvas()).includes('由它来调用'), (canvas().match(/data-lane="[^"]+"[^>]*>.{0,80}/g) || []).join('|'));
  APP.select(K.fn(T2, 'c-5'));
  ok('给别的模块调用的命令：「被谁调用」写出是哪个模块的哪条命令的第几步，点了去那一条', canvas().includes('<span class="tg">被谁调用</span><div class="tv"><a class="ot2" data-go="fn:' + CX + '/' + M1 + '/c-3">「参与者档案」c-3 记下分到资金并开出她名下的基金 第 4 步</a>'));
  // 命令的图
  APP.select(K.fn(T3, 'c-3'));
  c = canvas();
  ok('一条命令：有从左到右的图（输入框、容器、返回结果、副作用汇总）、每一步细说、测试、谁能做', c.includes('class="mcg"') && c.includes('<div class="cg-in">') && c.includes('<div class="cg-box">') && c.includes('<div class="cg-out">') && c.includes('每一步细说') && c.includes('<summary>测试<small>') && c.includes('<span class="tg">谁能做</span>'));
  ok('一条命令：写着回答树上的哪一句、用在哪一步', c.includes('g-1.1.2.1.2</a>') && c.includes('记录服务 › ② 照护伙伴'), (text(c).match(/用在.{0,80}/) || [''])[0]);
  ok('一条命令：副作用挂在引起它的那一步下面（状态改变、事件）', c.includes('<i>状态改变</i></span><span>发票行：待核对 → 已核对') && c.includes('<i>事件</i>'), (c.match(/<i>状态改变<\/i><\/span><span>[^<]*/g) || []).join());
  APP.select(K.fn(T1, 'c-1'));
  c = canvas();
  ok('建档的命令：调用行为是一格，标题是「某成员的行为」，右上角行为号', /<div class="sb beh" data-n="\d"><div class="st"><span>参与者档案的行为<\/span>/.test(c) && c.includes('b-1'), (c.match(/<div class="sb [^>]*>.{0,80}/g) || []).join('|').slice(0, 600));
  ok('建档的命令：输入各一个框，返回结果写着新建的参与者档案', count(c, '<div class="ib">') >= 1 && /<b>返回结果<\/b>[\s\S]{0,200}参与者档案/.test(c));
  APP.select(K.fn(T3, 'c-6'));
  ok('五步的命令：五格放在一个框里，大框的标题自己占一行', count(canvas(), '<div class="cg-cell">') === modData(M3).commands.find((x) => x.id === 'c-6').steps.length && canvas().includes('<div class="cg-cap">'), count(canvas(), '<div class="cg-cell">'));
  // 查询
  APP.select(K.fn(T3, 'q-1'));
  ok('只给命令当一步用的查询：写着树上没有对着它的目的、被哪条命令的第几步调用', canvas().includes('树上没有对着它的目的') && /c-6 将待申报的服务记录生成申报行并报送政府 第 \d 步/.test(text(canvas())), (text(canvas()).match(/被谁调用.{0,100}/) || [''])[0]);
  APP.select(K.fn(T3, 'q-6'));
  ok('人自己查的查询：回答树上的那一句', canvas().includes('g-1.3.3</a>'));
  // 行为、领域服务
  APP.select(K.beh(T2, 'b-6'));
  c = canvas();
  const cells = c.split('<div class="cg-cell">').slice(1);
  ok('行为的一步写了它自己改哪几栏的：这几栏挂在这一步下面；每一步细说里写着改了哪几栏', cells.length === 2 && cells[0].includes('基金账户：哪位老人名下的、她名下的基金、服务类型') && cells[1].split('<div class="cg-out">')[0].includes('基金账户：余额') && !cells[1].split('<div class="cg-out">')[0].includes('哪位老人名下的') && count(c, '<span class="dl">改了哪几栏</span>') === 2 && c.includes('<b>副作用汇总</b>'), cells.map((x) => text(x).slice(0, 80)).join('|'));
  APP.select(K.beh(T2, 'b-7'));
  ok('有检查的行为：规则的检查是一格，下面「不满足」指向错误框；两步检查各有一个', count(canvas(), '<div class="eb">') === 2 && /<div class="sb chk" data-n="1"><div class="st"><span>规则的检查<\/span><\/div><div class="sx">[^<]*<\/div><\/div><div class="miss">不满足<\/div><div class="eb">错误：服务类型不是这个基金账户的<\/div>/.test(canvas()), count(canvas(), '<div class="eb">'));
  APP.select(K.beh(T2, 'ds-1'));
  ok('领域服务：写着回答树上的哪一句、被哪条命令的第几步调用', canvas().includes('ds-1 · 领域服务') && canvas().includes('<span class="tg">被谁调用</span><div class="tv"><a class="ot2" data-go="fn:' + CX + '/' + M2 + '/c-5">c-5 把分到的钱落到她名下的基金账户上 第 2 步</a>'));
  APP.select(K.beh(T1, 'b-5'));
  c = canvas();
  ok('查询的行为：写着是查询的行为、被谁调用', c.includes('b-5 · 查询的行为') && c.includes('<span class="tg">被谁调用</span>'), (c.match(/<p class="meta">[^<]*/) || [''])[0]);
  APP.select(K.fn(T1, 'c-3'));
  ok('成员那一栏：查询的行为后面标「查询」，修改的行为不标', /data-go="beh:[^"]*\/b-[45]"[^>]*><span class="nm">[^<]*<\/span><small>查询<\/small>/.test(memCol()) && !/data-go="beh:[^"]*\/b-3"[^>]*><span class="nm">[^<]*<\/span><small>查询<\/small>/.test(memCol()), memCol().slice(0, 800));
  // 事项的图
  APP.select(K.item(T3, 'g-1'));
  const ci = canvas(), foKey = 'fo|item:' + CX + '/' + M3 + '/g-1|g-1.3.3';
  ok('分了段的事项的图：最上面一条色带三格，每格是段名，点了去那一段；框的颜色跟着它所在的段', count(ci, '<div class="fg-band"') === 3 && ['g-1.1', 'g-1.2', 'g-1.3'].every((g, i) => new RegExp('<div class="fg-band" data-lc="' + (i + 1) + '"[^>]*><a data-go="stage:' + CX + '/' + M3 + '/' + g + '">').test(ci)) && /class="fgb"[^>]*data-gid="g-1\.2"[^>]*data-lc="2"/.test(ci) && ci.includes('data-lane="role:照护伙伴"') && ci.includes('data-lane="role:财务"'));
  ok('分了段的事项的图：可选的一步先折成窄窄的一列，写着「可选的 1 步」，鼠标停上去列出是哪一条，不画它的框', ci.includes('class="fg-fold" data-tg="' + foKey + '"') && ci.includes('<span class="vt">可选的 1 步</span>') && ci.includes('title="可选的 1 步：查一行申报行走到了哪一步') && !ci.includes('data-gid="g-1.3.3"'));
  APP.toggle(foKey);
  ok('点开以后：可选的那一步是虚线框里的一列，框上标 opt，前面有收回去的 ▾', canvas().includes('class="fg-fr opt"') && canvas().includes('data-gid="g-1.3.3"') && canvas().includes('class="fg-shut" data-tg="' + foKey + '"') && APP.state().OPTOPEN.includes(foKey), APP.state().OPTOPEN.join());
  APP.toggle(foKey);
  ok('再点收回去，和原来一样', canvas() === ci && APP.state().OPTOPEN.length === 0);
  ok('分路的两路各框一个框，框上标 alt、写 [条件]', count(ci, 'class="fg-fr alt"') === 2 && ci.includes('<span class="ot">alt</span>[服务由注册服务方自己的工作者提供]') && ci.includes('<span class="ot">alt</span>[服务由外部服务方提供]'));
  const colOf = (gid) => { const m = ci.match(new RegExp('<a class="fgb" style="grid-row:(\\d+);grid-column:(\\d+)" data-go="[^"]*" data-gid="' + gid.replace(/\./g, '\\.') + '"')); return m ? { r: +m[1], c: +m[2] } : {} };
  ok('框落在谁那一行；从左到右就是先后', colOf('g-1.1.1').r === colOf('g-1.1.2.1.1').r && colOf('g-1.2').r === colOf('g-1.3.1').r && colOf('g-1.2').r !== colOf('g-1.1.1').r && colOf('g-1.1.1').c < colOf('g-1.2').c && colOf('g-1.2').c < colOf('g-1.3.1').c && colOf('g-1.1.2.1.1').c < colOf('g-1.1.2.1.2').c, JSON.stringify(['g-1.1.1', 'g-1.1.2.1.1', 'g-1.1.2.1.2', 'g-1.2', 'g-1.3.1'].map(colOf)));
  ok('图下面一行图例，只列这张图上真有的', ci.includes('class="mleg"') && text(ci.slice(ci.indexOf('class="mleg"'))).includes('可选的一步') && text(ci.slice(ci.indexOf('class="mleg"'))).includes('分路'));
  APP.select(K.item(T2, 'g-2'));
  ok('各办各的事项：不分段 · 2 步，图顶上写一句各办各的，框的颜色跟着来办的人，没有色带', canvas().includes('不分段 · 2 步') && canvas().includes('<p class="fg-par">各办各的：碰到哪一样办哪一样，不分先后。</p>') && /class="fgb"[^>]*data-lc="1"/.test(canvas()) && !canvas().includes('class="fg-band"'));
  APP.select(K.item(T3, 'g-1'));
  c = canvas();
  const g = modData(M3).goals[0], order = [c.indexOf('<p class="lead">' + g.scene.slice(0, 30)), c.indexOf('<div class="pml">'), c.indexOf('<h3 class="msh">业务目的</h3><p class="story">' + g.desc), c.indexOf('<h3 class="msh">系统状态转移'), c.indexOf(g.plan.route), c.indexOf('<h3 class="msh">业务数据落点'), c.indexOf(g.plan.end), c.indexOf('<h3 class="msh">业务方案'), c.indexOf('分 3 段，从左到右')];
  ok('事项的画布从上到下：故事；收着的一块里三张卡片「业务目的」「系统状态转移」「业务数据落点」，中间用「》」连着；业务方案；分段的图', order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])) && count(c, '<i class="pma">》</i>') === 2 && c.includes('<details class="dt more"><summary>') && !('tours' in g), order.join());
  { const acts = g.work.lines.flatMap((l) => l.flows.flatMap((f) => f.actions));
    ok('业务方案那一块：一条线一块、收着、点开才看得到里面，一个单角色操作流一张卡、一个动作一行，行里是种类、做什么、为了什么和去向', count(c, '<details class="wkl"><summary>') + count(c, '<details class="wkl wke"><summary>') === g.work.lines.length && count(c, '<details class="wkl wke"><summary>') === g.work.lines.filter((l) => l.kind === '出错处理').length && c.indexOf('<details class="wkl"><summary>') < c.indexOf('<details class="wkl wke"><summary>') && !c.includes(' open><summary><h4 class="wkh">') && c.includes(g.work.lines[0].flows.length + ' 个单角色操作流 · ') && count(c, '<div class="wkf">') === g.work.lines.reduce((s, l) => s + l.flows.length, 0) && count(c, '<span class="wkk"') === acts.length && acts.every((a) => c.includes(a.does)) && c.includes('主线') && c.includes('出错处理：' + g.work.lines[1].case), count(c, '<span class="wkk"') + '/' + acts.length);
    ok('业务方案的去向五种写法都认得：在系统里做、系统替他判、系统替他办了、仍在系统外面办；没有去向的写明等的是哪一条待定', c.includes('在系统里做：') && c.includes('系统替他判：') && c.includes('系统替他办了：') && c.includes('仍在系统外面办：') && c.includes('暂定，等 ask-6 答了再定') && c.includes('暂定，等 ask-23 答了再定') && !c.includes('还没有去向') && count(c, 'class="wkto') === acts.length);
    APP.select(K.item(T2, 'g-2')); ok('没有写业务方案的事项不画那一块', !canvas().includes('<div class="wk">')); APP.select(K.item(T3, 'g-1')); c = canvas(); }
  APP.select(K.mod(T3));
  ok('模块那一级中间的框里：分了段的事项把三段连成一串，没有分段的列步骤', /data-tf="it:g-1"[^>]*>.*?<span class="tch">(<a data-go="stage:[^"]*">[^<]*<\/a>(<em>→<\/em>)?){3}<\/span>/.test(canvas()) && /data-tf="it:g-2"[^>]*>.*?<span class="tch"><a data-go="step:/.test(canvas()), (canvas().match(/data-tf="it:g-1"[^>]*>.{0,500}/) || [''])[0]);
});

// ---- 十九、树上一步的 who 写成一列（同一步照规矩有几个角色各办各的） ----
attempt('who 写成一列', () => {
  // 画第一遍之前临时改页面里那份样例：核对发票行那一步写成 [照护伙伴, 财务]，它的下一步（申报那一段的 ①）写成 [财务, 照护伙伴]。sample/ 不动
  const pre = "{ const M = SAMPLE_DATA.BIZ['" + CX + "'].MODULES['" + M3 + "']; const walk = (n, f) => { f(n); for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach((x) => x && typeof x === 'object' && walk(x, f)) } }; M.goals.forEach((g0) => walk(g0, (n) => { if (n.id === 'g-1.1.2.1.2') n.who = ['照护伙伴', '财务']; if (n.id === 'g-1.2') n.who = ['财务', '照护伙伴'] })); for (const id of ['c-3', 'c-6']) { const r = M.perm.find((x) => x.id === id); if (r) r.roles = ['照护伙伴', '财务'] } } ";
  const lanesOf = () => [...canvas().matchAll(/class="fg-l" data-lane="([^"]+)"/g)].map((m) => m[1]).join();
  const rowOfBox = (gid) => (canvas().match(new RegExp('<a class="fgb" style="grid-row:(\\d+);grid-column:(\\d+)" data-go="[^"]*" data-gid="' + gid.replace(/\./g, '\\.') + '"')) || [])[1];
  run('#' + CX + '/module/' + M3 + '/g-1');
  const baseLanes = lanesOf(), baseRow = rowOfBox('g-1.1.2.1.2');
  run('#' + CX + '/module/' + M3 + '/g-1', { pre });
  const T = APP.MODS[CX + '/' + M3], e3 = T.entryOf['g-1.1.2.1.2'], e6 = T.entryOf['g-1.2'];
  ok('那一步记着两个角色，图上的那一行是第一个角色的', e3.roles.join() === '照护伙伴,财务' && e3.lane.key === 'role:照护伙伴' && e6.roles.join() === '财务,照护伙伴' && e6.lane.key === 'role:财务', e3.roles + ' ' + e3.lane.key);
  ok('事项的图还是原来那几行，框落在第一个角色那一行', lanesOf() === baseLanes && baseRow != null && rowOfBox('g-1.1.2.1.2') === baseRow, lanesOf() + ' ' + baseLanes);
  APP.select(APP.K.step(T, 'g-1.1.2.1.2'));
  const c = canvas();
  ok('步骤的标题里几个角色用顿号连', c.includes('② 照护伙伴、财务：核对发票行并依据它记录服务'));
  ok('「能办的人」里两个角色都标着照规矩来办', /<span class="pill main">照护伙伴<\/span><span class="pill main">财务<\/span>/.test(c), (c.match(/能办的人.{0,400}/) || [''])[0]);
  ok('下一步有两个角色时，「办完交给」那一行写全几个角色', c.includes('">申报 ① 财务、照护伙伴：将待申报的服务记录生成申报行并报送政府</a>'));
  ok('左边栏树上那一步后面的灰字写全几个角色', biz().split('<div class="tr').some((r) => r.includes('data-go="step:' + CX + '/' + M3 + '/g-1.1.2.1.2"') && r.includes('照护伙伴、财务')));
  APP.select(APP.K.stage(T, 'g-1.1'));
  ok('段的「谁来办」里每个角色只列一次', canvas().includes('<p class="meta">谁来办：照护伙伴、财务</p>'), (canvas().match(/<p class="meta">[^<]*/) || [''])[0]);
  ok('页面上没有把一列直接印成「照护伙伴,财务」', !(canvas() + biz() + fnCol() + memCol()).includes('照护伙伴,财务') && !(canvas() + biz()).includes('财务,照护伙伴'));
});

// ---- 二十、权限表（各个模块的 答案/权限.json 合成一张）：系统那一级一行一个功能、一列一个角色；步骤页、功能页照它 ----
attempt('权限表', () => {
  const tbl = () => canvas().slice(canvas().indexOf('<h3 class="msh">权限表'));
  const row = (id, m) => { const t = tbl(), i = t.indexOf('data-go="fn:' + CX + '/' + m + '/' + id + '"'); if (i < 0) return ''; const a = t.lastIndexOf('<tr>', i); return t.slice(a, t.indexOf('</tr>', i)) };
  run('#' + CX + '/map');
  ok('权限表在全局图、共享内核后面；一列一个角色，第一列是功能', tbl().includes('<tr><th>功能</th><th class="pc">照护伙伴</th><th class="pc">财务</th></tr>') && canvas().indexOf('<h3 class="msh">权限表') > canvas().indexOf('<h3 class="msh">共享内核'));
  ok('权限表照模块分组，每组头上是模块的名字、点了去模块', [M1, M2, M3].every((m) => tbl().includes('<tr class="pgh"><td colspan="3"><a data-go="mod:' + CX + '/' + m + '">' + m + '</a>')));
  ok('一行一个功能，写名字和号，许的角色那一格打勾（扣款只许财务）', row('c-4', M2).includes('<b>照申报行从基金账户扣款</b>') && row('c-4', M2).includes('c-4 · 命令') && row('c-4', M2).endsWith('<td class="pc"></td><td class="pc">✓</td>'), row('c-4', M2));
  ok('查询也列（查看一位老人的档案许照护伙伴）', row('q-2', M1).endsWith('<td class="pc">✓</td><td class="pc"></td>'), row('q-2', M1));
  ok('没有人直接查的查询、只给别的模块调用的不列，表下面说一句各有几条', row('q-1', M3) === '' && row('c-5', M2) === '' && /另有 \d+ 条查询没有人直接查、只给别的动作当一步用，\d+ 条只给别的模块调用，不进这张表。/.test(tbl()), text(tbl()).slice(-120));
  const P2 = "SAMPLE_DATA.BIZ['" + CX + "'].MODULES['" + M2 + "']";
  run('#' + CX + '/map', { pre: P2 + ".commands.forEach((x) => { if (x.id === 'c-4') x.who = ['财务'] }); " + P2 + ".perm = " + P2 + ".perm.filter((r) => r.id !== 'c-4'); " });
  ok('过渡期：权限表里没有、命令上写着 who 的，照命令上的打勾，名字后面标一句还写在命令上', row('c-4', M2).includes('（还写在命令上，没挪进权限表）') && row('c-4', M2).endsWith('<td class="pc"></td><td class="pc">✓</td>'), row('c-4', M2));
  APP.select('step:' + CX + '/' + M2 + '/g-2.1');
  ok('过渡期：步骤页「能办的人」照命令上写着的 who，后面标一句', canvas().includes('<span class="pill main">财务</span> <span class="mut">照规矩由财务来办</span> <span class="mut">（还写在命令上，没挪进权限表）</span>'), (canvas().match(/能办的人.{0,300}/) || [''])[0]);
  run('#' + CX + '/map', { pre: P2 + ".perm.find((r) => r.id === 'c-4').roles = ['财务', '照护伙伴']; " });
  APP.select('step:' + CX + '/' + M2 + '/g-2.1');
  ok('多许一个角色只改权限表：步骤的标题还是树上那个人，「能办的人」里两个角色，树上那个标成照规矩来办', canvas().includes('财务：照申报行从基金账户扣款</h2>') && canvas().includes('<span class="pill main">财务</span><span class="pill">照护伙伴</span> <span class="mut">照规矩由财务来办</span>'), (canvas().match(/能办的人.{0,300}/) || [''])[0]);
  APP.select('fn:' + CX + '/' + M2 + '/c-4');
  ok('多许一个角色：功能页的「谁能做」照权限表列两个角色', canvas().includes('<span class="pill">财务</span><span class="pill">照护伙伴</span>'));
  run('#' + CX + '/map', { pre: P2 + ".perm.find((r) => r.id === 'c-4').note = '推的：原料只说财务扣款'; " });
  ok('一行写了 note 的，名字下面一行小字写出来', tbl().includes('c-4 · 命令</span><br><small class="mut">推的：原料只说财务扣款</small></td>'), row('c-4', M2));
});


// ---- 二十一、图的排版 ----
attempt('图的排版', () => {
  const AVAIL = 1240 - 76;   // 主区宽 1240 时图框能用的宽
  const svgOf = (s) => { const m = s.match(/<svg width="([\d.]+)" height="([\d.]+)"[^>]*>/); return m ? { w: +m[1], vb: /viewBox=/.test(m[0]) } : { w: Infinity } };
  const wide = (n, rows) => LIVE_DATA((d) => { const b = d.BIZ[CX]; b.MAP = { background: '背景', modules: Array.from({ length: n }, (_, i) => ({ id: '模块' + (i + 1), c: (i % 5) + 1, x: rows ? i % Math.ceil(n / rows) : i, y: rows ? Math.floor(i / Math.ceil(n / rows)) : 0, does: ['做一件事，写得长一点好把框撑开'], members: ['成员' + i] })), edges: [{ from: '模块1', to: '模块2', label: '问一句' }] }; b.MODULES = {}; b.CARDS = {}; d.OPEN = {}; d.OPENC = {} });
  for (const [n, rows, what] of [[3, 0, '一排三个模块'], [5, 0, '一排五个模块'], [8, 2, '两排各四个模块']]) {
    run('#' + CX + '/map', { data: wide(n, rows) });
    const map = canvas().slice(canvas().indexOf('<h3 class="msh">全局图'), canvas().indexOf('<h3 class="msh">共享内核')), g = svgOf(map);
    ok('全局图 ' + what + '：' + n + ' 个框都画出来，都在画布里，画布不比主区宽（放不下就折行或者整张缩）', count(map, '<g class="tp') === n && inBounds(map) && (g.w <= AVAIL || g.vb), g.w + ' ' + g.vb);
  }
  run('#' + CX + '/map');
  const exMap = canvas().slice(canvas().indexOf('<h3 class="msh">全局图'), canvas().indexOf('<h3 class="msh">共享内核')), exs = WRITTEN.BIZ[CX].MAP.externals || [];
  ok('全局图：外面的系统一个一个框，和模块的框分得开（带 ext、不带模块的号），样板里至少有一个', exs.length > 0 && count(exMap, '<g class="tp ext') === exs.length && exs.every((x) => exMap.includes('data-ext="' + x.id + '"')) && !/data-ext="[^"]*" data-g/.test(exMap), count(exMap, '<g class="tp ext') + '/' + exs.length);
  run('#cxmap');
  const c = canvas(), cs = [...c.matchAll(/<g class="use"><title>/g)];
  ok('上下文地图：照全局图算出来的一条来往一张小卡，样板里至少有一条', cs.length === WRITTEN.EDGES.length && cs.length > 0, cs.length + '/' + WRITTEN.EDGES.length);
  run('#' + CX + '/module/' + M3, { search: '?pop=concept:all' });
  const ds = [...popup().matchAll(/<g class="ed[^"]*" data-e="\d+"><path class="vis" d="([^"]+)"/g)].map((m) => m[1]);
  ok('概念图上的线全是曲线：没有折线', ds.length > 0 && ds.every((d) => !/L [-\d.]+ [-\d.]+ L /.test(d)), ds.length);
});

console.log(pass + fail, '条，', fail ? fail + ' 条不过' : '全过');
process.exit(fail ? 1 : 0);
