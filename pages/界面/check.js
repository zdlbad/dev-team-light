// 给 document、location、window 装个假的，把页面脚本跑一遍；换地址、切视角、小样里跳屏（交棒、跳到别的小样、走到完）、按定下、答问题、折左边栏各 render 一次；报错就说明页面会白板
const fs = require('fs');
const html = fs.readFileSync(`${__dirname}/小样.html`, 'utf8');
const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const els = {};
const el = (id) => (els[id] ??= { innerHTML: '', srcdoc: '', handlers: {}, dataset: {}, className: '', addEventListener(k, f) { this.handlers[k] = f } });
global.Shell = require('../../lib/shell.js').Shell;   // 框架：顶栏、左边栏
global.document = { getElementById: el, querySelector: el, addEventListener(k, f) { (global.docH[k] ??= []).push(f) } };   // click 存下来，左边栏点三角用
global.window = { handlers: {}, addEventListener(k, f) { this.handlers[k] = f } };   // hashchange / message 存下来，tail 里能叫
global.location = { reload() {}, _h: '', get hash() { return this._h }, set hash(v) { this._h = v && !String(v).startsWith('#') ? '#' + v : v } };   // 真浏览器赋 hash 会补上 #
// tail：跑完页面脚本再接着跑的一句，比如 go('费用报销/g-1.1/sent') 再触发 hashchange
const run = (hash, tail = '', data) => { global.location.hash = hash; els.main = undefined; els.nav = undefined; els.topbar = undefined; global.window.handlers = {}; global.window.DATA = data; global.docH = {}; global.snap = []; global.posted = []; global.prompt = () => '另一个说法'; eval(script + '\n' + tail + '\n'); return { main: els.main.innerHTML, nav: els.nav.innerHTML, top: els.topbar.innerHTML, snap: global.snap } };
const count = (s, re) => (s.match(re) || []).length;
global.fetch = (url, opt) => { global.posted.push({ url, body: JSON.parse(opt.body) }); return Promise.resolve({ json: () => ({ ok: true }) }) };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 左边栏点一下：tg 是点到的折/展开关的 dataset（key、open），没给就不是开关；href 是点到的链接
const navClick = (tg, href) => { const ev = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true }, target: { closest: (q) => (q === '[data-tg]' && tg ? { dataset: tg } : q === 'a[href^="#"]' && href ? { getAttribute: () => href } : null) } }; for (const fn of global.docH.click ?? []) fn(ev) }
// 左边栏的三角，和页面里同一个样子
const TRI = (key, open) => '<span class="tri" data-tg="1" data-key="' + key + '" data-open="' + (open ? 1 : 0) + '" title="' + (open ? '收起' : '展开') + '">' + (open ? '▾' : '▸') + '</span>'
// 第几层缩进多少，和页面里同一个算法：照 lib/shell.css 里 nav 上的 --nr-base、--nr-step
const PAD = (d, extra = 0) => 'calc(var(--nr-base) + var(--nr-step) * ' + (d + 1) + (extra ? ' + ' + extra + 'px' : '') + ')'
const DOT = (n) => `<i class="open" title="${n} 条没答">${n}</i>`
// 模块、事项、段那一行：d 是第几层；on 是正在看的这一份，at 是正在看的那一串上别的行，这两种整行也是开关
// 段那一行 dc 写「已定/一共」：没定全的自己带 nd；模块、事项折着的那一行给 nd（没定的屏数）
const UND = (dc) => { const [x, y] = String(dc).split('/').map(Number); return x < y }
const ROW = ({ href, d, key, on, at, open, text, n, dc, nd }) => '<a href="#' + href + '" class="sub tr' + (on ? ' on' : at ? ' at' : '') + '" style="padding-left:' + PAD(d) + '"' + (on || at ? ' data-tg="1" data-key="' + key + '" data-open="' + (open ? 1 : 0) + '"' : '') + '>' + TRI(key, open) + '<span class="t">' + text + '</span>' + (n ? DOT(n) : '') + (dc ? '<span class="dc' + (UND(dc) ? ' nd' : '') + '" title="已定几屏">' + dc + '</span>' : nd ? '<span class="dc nd" title="里面有 ' + nd + ' 屏还没定下">' + nd + ' 屏未定</span>' : '') + '</a>'
const SCR = (href, d, on, i, title, rest = '') => '<a href="#' + href + '" class="sub2 scr' + (on ? ' on' : '') + '" style="padding-left:' + PAD(d, 4) + '"><small>' + '①②③④'[i] + '</small>' + title + rest + '</a>'
const R1 = '报销系统/费用报销', ITEM1 = '费用报销的提交与支付'
const GATE = '<span class="badge">未定</span><button class="act">定下</button>';
// 主区里点一下：sel 是 closest 要命中的选择器，go 是那个元素的 data-go
// 点问题卡上的按钮：d 是那个按钮的 dataset（screen、ask，加 opt 或 other）
const clickOpt = (d) => `els.main.handlers.click({ target: { closest: (s) => s === '.ask button.opt' ? { dataset: ${JSON.stringify(d)} } : null } })`;
const click = (sel, go) => `els.main.handlers.click({ target: { closest: (s) => s === ${JSON.stringify(sel)} ? { dataset: { go: ${JSON.stringify(go ?? '')} } } : null } })`;
// 工作台注入的数据：一个派活的单位一份小样，带工作台加的那几栏
const WB = { base: '/demo', project: '报销', pages: ['总览', '业务', '界面', '架构与代码'] }
const UNIT = (key, kind, name, item, itemName, unitIndex, more = {}) => { const [context, topic, goal] = key.split('/'); return { context, topic, topicTitle: topic, item, itemName, goal, kind, name, ...(more.whole ? { whole: true } : {}), label: '…', itemIndex: 0, unitIndex } }
const MU = (u, views, more = {}) => { const { context, ...x } = u; return { module: u.topic, goal: u.goal, views, key: context + '/' + u.topic + '/' + u.goal, mockup: u.topic + '/' + u.goal, ...x, ...more } }
const U12 = UNIT('报销系统/费用报销/g-1.2', '段', '审核', 'g-1', ITEM1, 1), U13 = UNIT('报销系统/费用报销/g-1.3', '段', '付款', 'g-1', ITEM1, 2)
// 屏带 step 和工作台推出来的那几栏；问题在屏自己的 asks 上，一条没答、一条答了；open 是 DATA.OPEN
const WBDATA = (open, more = {}) => ({ CONTEXTS: ['报销系统'], MOCKS: {}, WB, ...(open ? { OPEN: open } : {}), UNITS: { '报销系统/费用报销/g-1.2': U12, '报销系统/费用报销/g-1.3': U13 },
  MOCKUPS: { '报销系统': [MU(U12, [{ who: '部门经理', screens: [
    { id: 'approve', title: '审一张报销单', file: 'approve.html', step: 'g-1.2.2', stepKind: '步', stepItem: ITEM1, stepTitle: '经理逐张对过发票，通过或者退回', sig: 's-1', shows: ['每一行费用'], does: [{ act: '通过', to: '报销系统/费用报销/g-1.3' }, { act: '退回', to: '完' }],
      asks: [{ id: 'a-1', q: '退回要写原因吗？', lean: '要写', options: ['要写', '不用写'] },
        { id: 'a-2', q: '能只退一行吗？', lean: '整张', options: ['整张', '一行'], answer: '整张退回', answeredAt: '2026-12-08' }] },
    { id: 'list', title: '审过的单子', file: 'list.html', step: 'q-1', stepKind: '查询', stepTitle: '查我审过的报销单', shows: [], does: [{ act: '回去', to: 'approve' }] }] }], more)] } })
// 钉问题用的工作台数据：一屏四条问题，a-1、a-3 标在同一个下拉上，a-4 没标，a-2 答过了（页面当没有）；输入框标的 a-9 不是这一屏的问题
const WBPIN = () => ({ CONTEXTS: ['报销系统'], WB, UNITS: { '报销系统/费用报销/g-1.2': U12 },
  MOCKS: { '报销系统/费用报销/g-1.2/approve': '<h1>审一张</h1><select data-ask="a-1 a-3"><option>通过</option></select><input data-ask="a-9"><a href="#go:完">退回</a>' },
  MOCKUPS: { '报销系统': [MU(U12, [{ who: '部门经理', screens: [
    { id: 'approve', title: '审一张报销单', file: 'approve.html', shows: ['每一行费用'], does: [{ act: '退回', to: '完' }],
      asks: [{ id: 'a-1', q: '退回要写原因吗？', lean: '要写', options: ['要写', '不用写'] },
        { id: 'a-2', q: '能只退一行吗？', lean: '整张', options: ['整张', '一行'], answer: '整张退回', answeredAt: '2026-12-08' },
        { id: 'a-3', q: '通过要不要再确认一次？', lean: '要确认' },
        { id: 'a-4', q: '这一屏算不算单独一屏？', lean: '算', options: ['算', '不算'] }] }] }])] } })
// 两个上下文：报销系统的一段走完，下一步在差旅预订办；差旅预订里还有一个没有分段的事项。另带一份树上找不到的、一份角色正在改的
const WBTWO = () => {
  const UT = UNIT('差旅预订/订票/g-1', '事项', '订一张机票', 'g-1', '订一张机票', 0, { whole: true })
  const d = WBDATA(null, { locked: { role: 'UI 设计', step: '改审核那一段的小样' } })
  d.CONTEXTS = ['报销系统', '差旅预订']; d.UNITS['差旅预订/订票/g-1'] = UT
  d.MOCKUPS['报销系统'][0].views[0].screens[0].does = [{ act: '去订票', to: '差旅预订/订票/g-1/book', note: '下一步在差旅预订办' }, { act: '看付款', to: '报销系统/费用报销/g-1.3' }]
  d.MOCKUPS['报销系统'].push({ module: '费用报销', topic: '费用报销', goal: 'g-9', views: [{ who: '出纳', screens: [{ id: 'x', title: '不知道哪一段的', shows: [], does: [] }] }], key: '报销系统/费用报销/g-9', mockup: '费用报销/g-9', topicTitle: '费用报销', name: 'g-9', label: '费用报销 › g-9', unknown: true })
  d.MOCKUPS['差旅预订'] = [MU(UT, [{ who: '申请人', screens: [{ id: 'pick', title: '挑航班', shows: [], does: [{ act: '下一步', to: 'book' }] }, { id: 'book', title: '订一张机票', shows: [], does: [{ act: '订', to: '完' }] }] }])]
  return d
}
// 一个系统两个端（网页、手机）：审核那一段部门经理三屏，两屏在网页上、一屏在手机上；付款那一段出纳一屏在网页上、一屏没有写在哪个端上。
// 差旅预订只有一个端，它的屏上写不写 on 页面都不显示端
const WBENDS = () => {
  const d = WBDATA({ '报销系统/费用报销/g-1.2/scan': 2 })
  d.CONTEXTS = ['报销系统', '差旅预订']; d.ENDS = { '报销系统': ['网页', '手机'], '差旅预订': ['网页'] }
  const scs = d.MOCKUPS['报销系统'][0].views[0].screens
  scs[0].on = '网页'; scs[1].on = '网页'; scs[1].decidedAt = '2026-12-20'
  scs.push({ id: 'scan', on: '手机', title: '在手机上审一张', shows: [], does: [{ act: '通过', to: '完' }] })
  d.MOCKUPS['报销系统'].push(MU(U13, [{ who: '出纳', screens: [{ id: 'pay', on: '网页', title: '付一笔', shows: [], does: [{ act: '付', to: 'slip' }] }, { id: 'slip', title: '回单', shows: [], does: [{ act: '完成', to: '完' }] }] }]))
  const UT = UNIT('差旅预订/订票/g-1', '事项', '订一张机票', 'g-1', '订一张机票', 0, { whole: true })
  d.UNITS['差旅预订/订票/g-1'] = UT
  d.MOCKUPS['差旅预订'] = [MU(UT, [{ who: '申请人', screens: [{ id: 'pick', on: '网页', title: '挑航班', shows: [], does: [{ act: '订', to: '完' }] }] }])]
  return d
}
// 左边栏「只看」那一行，和页面里同一个样子：at 是现在只看的那个端，空的是全部的端
const ENDBAR = (cx, ends, at = '') => '<div class="ends" style="padding-left:' + PAD(0) + '"><span class="lbl">只看</span>' + ['', ...ends].map((e) => '<span class="ep' + (at === e ? ' on' : '') + '" data-end="' + e + '" data-end-cx="' + cx + '" title="' + (e ? '左边栏里只列「' + e + '」这个端上的屏' : '左边栏里列所有的端上的屏') + '">' + (e || '全部的端') + '</span>').join('') + '</div>'
const EM = (e) => '<em class="end" title="这一屏在「' + e + '」这个端上">' + e + '</em>'
const UNDEC = '<i class="nd" title="还没定下：照着小样按一遍，按得通就按「定下」">未定</i>'
// 点左边栏「只看」里的一个端：写成接在页面脚本后面跑的一句
const endClick = (cx, end) => 'for (const fn of global.docH.click) fn({ defaultPrevented: false, preventDefault() { this.defaultPrevented = true }, target: { closest: (q) => (q === "[data-end]" ? { dataset: { end: ' + JSON.stringify(end) + ', endCx: ' + JSON.stringify(cx) + ' } } : null) } })'
// 小样里那段钉问题的脚本：从主区 srcdoc 里取出来，装个假的小样文档跑。带 data-ask 的元素从小样 html 里扫出来，位置照 rects（键是 data-ask 原文）；小样宽 W
const unesc = (x) => x.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
function pins(main, rects = {}, W = 600) {
  const src = unesc(main.match(/srcdoc="([^"]*)"/)[1])
  const mock = src.slice(0, src.indexOf('<script>'))
  if (src.split('<script>').length < 3) return null   // 只有跳屏那段，没钉问题
  const code = src.slice(src.lastIndexOf('<script>') + 8, src.lastIndexOf('</script>'))
  const tagged = [...mock.matchAll(/data-ask="([^"]+)"/g)].map((m) => ({ getAttribute: () => m[1], getBoundingClientRect: () => rects[m[1]] ?? { top: 100, right: 300 } }))
  const layer = { innerHTML: '' }, on = [], msgs = []
  const doc = { createElement: () => layer, body: { appendChild() {} }, documentElement: { clientWidth: W }, querySelectorAll: () => tagged, addEventListener: (k, fn) => { if (k === 'click') on.push(fn) } }
  new Function('document', 'window', 'parent', code)(doc, { pageXOffset: 0, pageYOffset: 0, addEventListener() {} }, { postMessage: (m) => msgs.push(m) })
  // 点小样里的东西：sel 是 closest 要命中的选择器，attrs 是那个元素的属性；sel 空就是点在别处
  const click = (sel, attrs = {}) => on.forEach((fn) => fn({ target: { closest: (q) => (sel && q === sel ? { getAttribute: (k) => attrs[k] ?? null } : null) }, preventDefault() {} }))
  // 圆点：{ id: { cls, at, left, top, n } }
  const list = () => Object.fromEntries([...layer.innerHTML.matchAll(/<span class="__pin([^"]*)" data-id="([^"]+)" data-at="(el|corner)" title="[^"]*" style="left:(\d+)px;top:(\d+)px">(\d+)<\/span>/g)].map((m) => [m[2], { cls: m[1], at: m[3], left: +m[4], top: +m[5], n: +m[6] }]))
  return { layer, click, msgs, list }
}
const clickMain = (sel, dataset) => els.main.handlers.click({ target: { closest: (q) => (q === sel ? { dataset } : null) } })
// 右边一栏一张问题卡的开头：pin 是 <屏 id>/<问题 id>，n 是它在那一屏没答的问题里的编号
const CARD = (pin, n) => '<div class="ask" data-pin="' + pin + '" title="点一下，在小样上找到它"><span class="no">' + n + '</span>'
// 左边栏：报销系统展开、正在看 费用报销 的填单提交那一段时，模块、事项两行
const T1 = (open = 1) => ROW({ href: '费用报销/g-1.1/fill', d: 0, key: 'M:' + R1, at: 1, open, text: '费用报销' })
const I1 = (open = 1, href = '费用报销/g-1.1/fill') => ROW({ href, d: 1, key: 'I:' + R1 + '/g-1', at: 1, open, text: ITEM1 })
const cases = [
  // ---- 单开：照报销编的样例 ----
  ['首页：进报销系统第一份小样（费用报销 › 费用报销的提交与支付 › 填单提交）的第一屏；页头念模块、事项、段名，键小字；一句说明；没有「发现了什么」', '', ({ main }) => main.includes('<iframe class="mock" title="填一张报销单" srcdoc="') && main.includes('申请人&lt;/i&gt;填一张报销单') && main.includes('parent.postMessage')
    && main.includes('<h1><span class="up">费用报销</span><span class="sep">›</span><span class="up">' + ITEM1 + '</span><span class="sep">›</span>填单提交 <span class="key">报销系统/费用报销/g-1.1</span><span class="cnt">已定 2/2 屏</span></h1>')
    && main.includes('一段是一个业务事项里办成一个阶段性目的的那几步。照着小样把操作按一遍') && main.includes('在右边一栏最下面的「留言」里写，或者在对话里说给指挥记下')
    && !main.includes(GATE) && main.includes('<div class="scrhead"><span class="n">①</span>填一张报销单<span class="stp">对着 g-1.1.1</span><span class="gate"><span class="badge ok">已定 2026-12-08</span></span></div>')
    && main.includes('class="vw on" data-go="fill">申请人<small>2/2</small>') && count(main, /class="vw( on)?" data-go=/g) === 1
    && !main.includes('发现了什么') && !main.includes('需求') && main.includes('<span class="none">没有要问的</span>') && main.includes('disabled>‹ 上一屏</button>') && main.includes('data-go="sent">下一屏 交上去了 ›')],
  ['顶栏单开时写死四页：总览、业务、界面、架构与代码，没有项目管理', '', ({ top }) => count(top, /<span( class="on")?>(总览|业务|界面|架构与代码)<\/span>/g) === 4 && top.includes('<span>总览</span><span>业务</span><span class="on">界面</span><span>架构与代码</span>') && !top.includes('项目管理')],
  ['左边栏：模块 › 业务事项 › 段三层，正在看的那一串展开；别的段收起，带红点和已定几屏；部门预算收起带红点；没有「旧写法」那一组；上下文小字是几份小样', '', ({ nav }) => nav.includes('报销系统<small>4 份小样<span class="wn"> · 5 屏未定</span></small>')
    && nav.includes(T1() + I1() + ROW({ href: '费用报销/g-1.1/fill', d: 2, key: 'U:' + R1 + '/g-1.1', on: 1, open: 1, text: '填单提交', dc: '2/2' })
      + SCR('费用报销/g-1.1/fill', 3, 1, 0, '填一张报销单', '<i title="已定 2026-12-08">✓ 12-08</i>') + SCR('费用报销/g-1.1/sent', 3, 0, 1, '交上去了', '<i title="已定 2026-12-08">✓ 12-08</i>')
      + ROW({ href: '费用报销/g-1.2/todo', d: 2, key: 'U:' + R1 + '/g-1.2', open: 0, text: '审核', n: 3, dc: '1/2' })
      + ROW({ href: '费用报销/g-1/mine', d: 2, key: 'U:' + R1 + '/g-1', open: 0, text: '不在哪一段里的几步', dc: '0/2' })
      + ROW({ href: '部门预算/g-1/set', d: 0, key: 'M:报销系统/部门预算', open: 0, text: '部门预算', n: 1, nd: 2 }))
    && !nav.includes('付款') && !nav.includes('旧写法') && !nav.includes('N-01')],
  ['切到第二屏（go 再 hashchange），地址是一屏的全称', '', ({ main }) => global.location.hash === '#报销系统/费用报销/g-1.1/sent' && main.includes('class="step on" data-go="sent">② 交上去了') && main.includes('title="交上去了" srcdoc="') && main.includes('data-go="fill">‹ 上一屏 填一张报销单') && main.includes('disabled>下一屏 ›'),
    "go('费用报销/g-1.1/sent'); window.handlers.hashchange()"],
  ['能按什么：指着别的小样的按钮念出是哪一段，那一份有了就能点过去，标「另一段」，note 照写', '#报销系统/费用报销/g-1.1/sent', ({ main }) => main.includes('<li>等经理审 <span class="to">→ <a href="#报销系统/费用报销/g-1.2/todo"><b>审核</b></a></span> <span class="hand">另一段</span> <span class="badge nt">这一段走完，交给部门经理审核</span></li>')],
  ['小样里按到指着别的小样开头的按钮：换到那一份的第一屏，地址跟着换', '#报销系统/费用报销/g-1.1/sent', ({ main, nav }) => global.location.hash === '#报销系统/费用报销/g-1.2/todo' && main.includes('<span class="up">' + ITEM1 + '</span><span class="sep">›</span>审核 <span class="key">报销系统/费用报销/g-1.2</span>') && main.includes('class="step on" data-go="todo">① 我名下待审的报销单')
    && nav.includes(ROW({ href: '费用报销/g-1.2/todo', d: 2, key: 'U:' + R1 + '/g-1.2', on: 1, open: 1, text: '审核', n: 3, dc: '1/2' })) && nav.includes(ROW({ href: '费用报销/g-1.1/fill', d: 2, key: 'U:' + R1 + '/g-1.1', open: 0, text: '填单提交', dc: '2/2' })),
    "window.handlers.message({ data: { go: '报销系统/费用报销/g-1.2' } }); window.handlers.hashchange()"],
  ['小样里按到指着别的小样里一屏的按钮：换到那一屏', '#报销系统/费用报销/g-1.1/sent', ({ main }) => global.location.hash === '#报销系统/费用报销/g-1.2/approve' && main.includes('class="step on" data-go="approve">② 审一张报销单'),
    "window.handlers.message({ data: { go: '报销系统/费用报销/g-1.2/approve' } }); window.handlers.hashchange()"],
  ['审一张报销单：未定、有定下；通过指着付款那一段，那一段的小样还没有出（不能点、标灰）；退回到完；问了什么三条，待审那屏的那条标屏号', '#报销系统/费用报销/g-1.2/approve', ({ main }) => main.includes(GATE) && main.includes('<span class="n">②</span>审一张报销单<span class="stp">对着 g-1.2.2</span><span class="gate">')
    && main.includes('<li>通过 <span class="to">→ <b>付款</b></span> <span class="hand miss">那一段的小样还没有出</span> <span class="badge nt">这一段走完，交给出纳付款</span></li>') && main.includes('<li>退回 <span class="to">→ <b>完</b></span> <span class="badge nt">申请人改好重新交，从填单提交那一段重新走</span></li>')
    && count(main, /class="ask"/g) === 3 && main.includes(CARD('approve/a-1', 1) + '<div class="q">退回的时候一定要写原因吗？') && main.includes(CARD('todo/a-3', 1) + '<span class="scr">① 我名下待审的报销单</span><div class="q">待审的单子按交上来的先后排吗？') && main.includes('3 条，带着偏向')
    && main.includes('<div class="pinbar">问题钉在小样上：2 条要问；没标位置的在右上角，点圆点答</div>')],
  ['小样里按「通过」：付款那一段的小样还没有出，不换地址，提示一句；再按别的就不提示了', '#报销系统/费用报销/g-1.2/approve', ({ main, snap }) => snap[0] === '#报销系统/费用报销/g-1.2/approve' && snap[1].includes('<p class="lock miss">按「通过」要到「付款」，那一段的小样还没有出。</p>') && snap[1].includes('class="step on" data-go="approve"')
    && !main.includes('class="lock miss"') && main.includes('class="step on" data-go="todo"'),
    "window.handlers.message({ data: { go: '报销系统/费用报销/g-1.3' } }); snap.push(location.hash, els.main.innerHTML); window.handlers.message({ data: { go: 'todo' } }); window.handlers.hashchange()"],
  ['小样里按到「完」：这一段走完了，念出按的是哪一个和它的 note，带回第一屏的链接', '#报销系统/费用报销/g-1.2/approve', ({ main }) => main.includes('class="step end on">完') && main.includes('<div class="done">这一段走完了：部门经理按到「退回」，申请人改好重新交，从填单提交那一段重新走。<a href="#费用报销/g-1.2/todo">回第一屏 ›</a></div>') && !main.includes('class="step on"'),
    "window.handlers.message({ data: { go: '完' } })"],
  ['地址只写到一段（三截）：进那一份的第一屏', '#报销系统/费用报销/g-1.2', ({ main }) => main.includes('class="step on" data-go="todo">① 我名下待审的报销单') && main.includes('>审核 <span class="key">')],
  ['不在哪一段里的几步：页头第三截念「不在哪一段里的几步」，说明里讲它是什么；左边栏段那一层那一行亮着', '#报销系统/费用报销/g-1/mine', ({ main, nav }) => main.includes('<span class="up">' + ITEM1 + '</span><span class="sep">›</span>不在哪一段里的几步 <span class="key">报销系统/费用报销/g-1</span>')
    && main.includes('；这几步不在哪一段里，多半是随时都可能进来的可选的一步，合起来出一份小样。') && main.includes('<li>撤回 <span class="to">→ <b>撤回一张报销单</b></span></li>')
    && nav.includes(ROW({ href: '费用报销/g-1/mine', d: 2, key: 'U:' + R1 + '/g-1', on: 1, open: 1, text: '不在哪一段里的几步', dc: '0/2' })) && nav.includes(I1(1, '费用报销/g-1.1/fill'))],
  ['没有分段的业务事项：页头到事项名为止；说明里讲整个当一段；左边栏不出段那一层，事项那一行就是这一份；两个视角', '#报销系统/部门预算/g-1/set', ({ main, nav }) => main.includes('<h1><span class="up">部门预算</span><span class="sep">›</span>部门预算的设立与占用 <span class="key">报销系统/部门预算/g-1</span><span class="cnt">已定 1/3 屏</span></h1>')
    && main.includes('；这个业务事项没有分段，整个当一段。') && main.includes('class="vw on" data-go="set">财务<small>1/2</small>') && main.includes('class="vw" data-go="budget">部门经理<small>0/1</small>')
    && nav.includes(ROW({ href: '部门预算/g-1/set', d: 0, key: 'M:报销系统/部门预算', at: 1, open: 1, text: '部门预算' }) + ROW({ href: '部门预算/g-1/set', d: 1, key: 'I:报销系统/部门预算/g-1', on: 1, open: 1, text: '部门预算的设立与占用', n: 1, dc: '1/3' })
      + '<a href="#部门预算/g-1/set" class="sub2 vw on" style="padding-left:' + PAD(2, 14) + '">' + TRI('V:报销系统/部门预算/g-1/财务', 1) + '财务</a>' + SCR('部门预算/g-1/set', 3, 1, 0, '设一个部门的年度预算', '<i title="已定 2026-12-07">✓ 12-07</i>'))
    && nav.includes('<a href="#部门预算/g-1/budget" class="sub2 vw" style="padding-left:' + PAD(2, 14) + '">' + TRI('V:报销系统/部门预算/g-1/部门经理', 1) + '部门经理</a>' + SCR('部门预算/g-1/budget', 3, 0, 0, '我部门的预算还剩多少', DOT(1) + '<i class="nd" title="还没定下：照着小样按一遍，按得通就按「定下」">未定</i>'))
    && nav.includes(ROW({ href: '费用报销/g-1.1/fill', d: 0, key: 'M:' + R1, open: 0, text: '费用报销', n: 3, nd: 3 }))],
  ['视角切换：按「部门经理」进那个视角第一屏', '#报销系统/部门预算/g-1/list', ({ main }) => global.location.hash === '#报销系统/部门预算/g-1/budget' && main.includes('class="vw on" data-go="budget">部门经理') && main.includes('<h3>谁在用</h3><span class="who">部门经理</span>') && main.includes('class="step end">完') && count(main, /class="step( on)?" data-go=/g) === 1,
    click('[data-go]', 'budget') + '; window.handlers.hashchange()'],
  ['交棒：各部门的预算那一屏「给部门经理看」标「→ 部门经理」；小样里按了切到部门经理视角', '#报销系统/部门预算/g-1/list', ({ main, snap }) => snap[0].includes('<li>给部门经理看 <span class="to">→ <b>我部门的预算还剩多少</b></span> <span class="hand">→ 部门经理</span> <span class="badge nt">交给部门经理</span></li>') && snap[0].includes('<li>再设一个 <span class="to">→ <b>设一个部门的年度预算</b></span></li>')
    && global.location.hash === '#报销系统/部门预算/g-1/budget' && main.includes('class="vw on" data-go="budget">部门经理') && main.includes('class="step on" data-go="budget">① 我部门的预算还剩多少'),
    "snap.push(els.main.innerHTML); window.handlers.message({ data: { go: 'budget' } }); window.handlers.hashchange()"],
  ['本视角的上一屏 / 下一屏：从各部门的预算按上一屏回设预算', '#报销系统/部门预算/g-1/list', ({ main }) => global.location.hash === '#报销系统/部门预算/g-1/set' && main.includes('class="step on" data-go="set">① 设一个部门的年度预算') && main.includes('data-go="list">下一屏 各部门的预算 ›'),
    click('[data-go]', 'set') + '; window.handlers.hashchange()'],
  ['单开按定下：只定当前这一屏，计数加一，左边栏那一屏标上日期', '#报销系统/费用报销/g-1.2/approve', ({ main, nav }) => !main.includes(GATE) && /<span class="n">②<\/span>审一张报销单<span class="stp">对着 g-1.2.2<\/span><span class="gate"><span class="badge ok">已定 \d{4}-\d\d-\d\d<\/span>/.test(main) && main.includes('<span class="cnt">已定 2/2 屏</span>')
    && /href="#费用报销\/g-1.2\/approve" class="sub2 scr on"[^>]*><small>②<\/small>审一张报销单<i class="open" title="2 条没答">2<\/i><i title="已定 \d{4}-\d\d-\d\d">✓ \d\d-\d\d<\/i>/.test(nav) && nav.includes('<span class="t">审核</span>' + DOT(3) + '<span class="dc" title="已定几屏">2/2</span>'),
    click('.gate button.act')],
  ['单开点选项：不发 post，本地记成答了，那条挪到「答过的」里，红点条数跟着少', '#报销系统/费用报销/g-1.2/approve', ({ main, nav }) => global.posted.length === 0
    && main.includes('答的 <b>一定要写</b>') && count(main, /class="ask done"/g) === 1 && count(main, /class="ask"/g) === 2 && main.includes('2 条，带着偏向') && main.includes(CARD('approve/a-2', 1))
    && nav.includes('<span class="t">审核</span>' + DOT(2)) && nav.includes('<small>②</small>审一张报销单' + DOT(1) + '<i class="nd" title="还没定下：照着小样按一遍，按得通就按「定下」">未定</i></a>'),
    clickOpt({ screen: 'approve', ask: 'a-1', opt: '一定要写' })],
  ['单开在审一张报销单那屏答别的屏（待审）的问题：那条挪到「答过的」里，那一屏的红点没了', '#报销系统/费用报销/g-1.2/approve', ({ main, nav }) => count(main, /class="ask done"/g) === 1 && count(main, /class="ask"/g) === 2
    && nav.includes('<small>①</small>我名下待审的报销单<i title="已定 2026-12-08">') && nav.includes('<span class="t">审核</span>' + DOT(2)),
    clickOpt({ screen: 'todo', ask: 'a-3', other: '1' })],
  ['没有小样的上下文：说 UI 设计照段出小样，左边栏没有小字', '#差旅预订', ({ main, nav }) => main.includes('还没有小样。UI 设计照段出小样，一段一份，放在 上下文/差旅预订/界面/&lt;模块&gt;/ 下。') && !main.includes('<iframe') && nav.includes('class="cx on" data-cx="差旅预订"') && !nav.includes('差旅预订<small>')],
  // ---- 左边栏折叠 ----
  ['点模块的三角收起：事项、段、屏都不见，模块那行带它下面没答的红点；再点展开回来', '', ({ snap, nav }) => snap[0].includes(ROW({ href: '费用报销/g-1.1/fill', d: 0, key: 'M:' + R1, at: 1, open: 0, text: '费用报销', n: 3, nd: 3 })) && !snap[0].includes('填单提交') && !snap[0].includes('class="sub2')
    && nav.includes(T1() + I1()) && count(nav, /class="sub2 scr( on)?"/g) === 2,
    "navClick({ key: 'M:" + R1 + "', open: '1' }); snap.push(els.nav.innerHTML); navClick({ key: 'M:" + R1 + "', open: '0' })"],
  ['点没在看的段的三角：只展开它，不切过去，正在看的照旧展开', '', ({ nav }) => global.location.hash === '' && nav.includes(ROW({ href: '费用报销/g-1.2/todo', d: 2, key: 'U:' + R1 + '/g-1.2', open: 1, text: '审核', n: 3, dc: '1/2' }) + SCR('费用报销/g-1.2/todo', 3, 0, 0, '我名下待审的报销单', DOT(1) + '<i title="已定 2026-12-08">✓ 12-08</i>'))
    && count(nav, /class="sub2 scr( on)?"/g) === 4,
    "navClick({ key: 'U:" + R1 + "/g-1.2', open: '0' })"],
  ['视角那层也能折：折起财务，它的两屏不见，那行带它们没答的红点（没有就不带）；部门经理照旧', '#报销系统/部门预算/g-1/budget', ({ nav }) => nav.includes('<a href="#部门预算/g-1/set" class="sub2 vw" style="padding-left:' + PAD(2, 14) + '">' + TRI('V:报销系统/部门预算/g-1/财务', 0) + '财务</a><a href="#部门预算/g-1/budget" class="sub2 vw on"')
    && !nav.includes('设一个部门的年度预算') && nav.includes('我部门的预算还剩多少'),
    "navClick({ key: 'V:报销系统/部门预算/g-1/财务', open: '1' })"],
  ['切段：点审核那行切过去，它自动展开，没动过的填单提交收起；手动开过的保持开', '', ({ nav, snap }) =>
    snap[0].includes(ROW({ href: '费用报销/g-1.2/todo', d: 2, key: 'U:' + R1 + '/g-1.2', on: 1, open: 1, text: '审核', n: 3, dc: '1/2' })) && snap[0].includes(ROW({ href: '费用报销/g-1.1/fill', d: 2, key: 'U:' + R1 + '/g-1.1', open: 0, text: '填单提交', dc: '2/2' }))
    && global.location.hash === '#报销系统/费用报销/g-1/mine' && nav.includes(ROW({ href: '费用报销/g-1.1/fill', d: 2, key: 'U:' + R1 + '/g-1.1', open: 1, text: '填单提交', dc: '2/2' })) && nav.includes(ROW({ href: '费用报销/g-1/mine', d: 2, key: 'U:' + R1 + '/g-1', on: 1, open: 1, text: '不在哪一段里的几步', dc: '0/2' })),
    "navClick(null, '#费用报销/g-1.2/todo'); window.handlers.hashchange(); snap.push(els.nav.innerHTML); navClick({ key: 'U:" + R1 + "/g-1.1', open: '0' }); go('费用报销/g-1/mine'); window.handlers.hashchange()"],
  ['正在看的段点那行本身也是折/展；手动折起后切走再切回来，又自动展开', '', ({ snap, nav }) => snap[0].includes(ROW({ href: '费用报销/g-1.1/fill', d: 2, key: 'U:' + R1 + '/g-1.1', on: 1, open: 0, text: '填单提交', dc: '2/2' })) && !snap[0].includes('class="sub2')
    && nav.includes(ROW({ href: '费用报销/g-1.1/fill', d: 2, key: 'U:' + R1 + '/g-1.1', on: 1, open: 1, text: '填单提交', dc: '2/2' })),
    "navClick({ key: 'U:" + R1 + "/g-1.1', open: '1' }); snap.push(els.nav.innerHTML); go('部门预算/g-1/set'); window.handlers.hashchange(); go('费用报销/g-1.1/fill'); window.handlers.hashchange()"],
  // ---- 认不出的地址 ----
  ['地址里上下文后面只有一截（不是「<模块>/<号>」）：认不出，进这个上下文的第一份小样的第一屏', '#报销系统/N-01/done', ({ main, nav }) => main.includes('>填单提交 <span class="key">报销系统/费用报销/g-1.1</span>') && main.includes('class="step on" data-go="fill">① 填一张报销单')
    && !main.includes('旧写法') && !main.includes('N-01') && nav.includes(ROW({ href: '费用报销/g-1.1/fill', d: 2, key: 'U:' + R1 + '/g-1.1', on: 1, open: 1, text: '填单提交', dc: '2/2' }))],
  // ---- 工作台：问题在这一屏旁边答，按定下 ----
  ['工作台：屏上方「对着事项「名」里的这一步：那一句目的」；对着查询的写查询的名字；没答的红框带选项；答过的（带 answer）另列在「答过的」里，写着答的是什么', '', ({ main, snap }) => main.includes('<span class="stp">对着事项「' + ITEM1 + '」里的这一步：经理逐张对过发票，通过或者退回</span>')
    && count(main, /class="ask"/g) === 1 && main.includes('<div class="q">退回要写原因吗？</div><div class="lean">偏向 <b>要写</b></div><div class="opts"><button class="opt b" data-screen="approve" data-ask="a-1" data-opt="要写">要写</button><button class="opt" data-screen="approve" data-ask="a-1" data-opt="不用写">不用写</button><button class="opt other" data-screen="approve" data-ask="a-1" data-other="1">另说</button></div>')
    && main.includes('能只退一行吗') && main.includes('答的 <b>') && count(main, /class="ask done"/g) === 1 && main.includes('1 条，带着偏向') && main.includes('这一屏还没有小样文件（费用报销/g-1.2/approve.html）')
    && snap[0].includes('<span class="stp">对着查询「查我审过的报销单」，树上没有对着它的一步</span>'),
    "go('费用报销/g-1.2/list'); window.handlers.hashchange(); snap.push(els.main.innerHTML); go('费用报销/g-1.2/approve'); window.handlers.hashchange()", WBDATA()],
  ['工作台按定下：post 定下，带「模块/号」、屏、上下文、记号；不整页重载', '', () => global.posted.length === 1 && global.posted[0].url === 'api/定下' && same(global.posted[0].body, { mockup: '费用报销/g-1.2', screen: 'approve', context: '报销系统', sig: 's-1' }) && !global.reloaded,
    'location.reload = () => { global.reloaded = true }; ' + click('.gate button.act'), WBDATA()],
  ['工作台点一个选项：post 答，带「模块/号」、屏、问题、上下文、选的那句和记号', '', () => global.posted.length === 1 && global.posted[0].url === 'api/答'
    && same(global.posted[0].body, { mockup: '费用报销/g-1.2', screen: 'approve', ask: 'a-1', context: '报销系统', text: '不用写', sig: 's-1' }),
    clickOpt({ screen: 'approve', ask: 'a-1', opt: '不用写' }), WBDATA()],
  ['工作台按另说：prompt 里写的那句发出去；prompt 取消就不发', '', () => global.posted.length === 1 && global.posted[0].body.text === '另一个说法' && global.posted[0].body.mockup === '费用报销/g-1.2',
    clickOpt({ screen: 'approve', ask: 'a-1', other: '1' }) + '; prompt = () => null; ' + clickOpt({ screen: 'approve', ask: 'a-1', other: '1' }), WBDATA()],
  ['工作台左边栏红点照 OPEN（键是一屏的全称）；只有一个视角的不出视角那一层；顶栏照工作台给的四页', '', ({ nav, top }) => nav.includes(ROW({ href: '费用报销/g-1.2/approve', d: 2, key: 'U:' + R1 + '/g-1.2', on: 1, open: 1, text: '审核', n: 1, dc: '0/2' })) && nav.includes('<small>①</small>审一张报销单' + DOT(1) + '<i class="nd" title="还没定下：照着小样按一遍，按得通就按「定下」">未定</i></a>') && !nav.includes('sub2 vw')
    && top.includes('<a href="/demo/' + encodeURIComponent('界面') + '" class="on">界面</a>') && !top.includes('项目管理'), '', WBDATA({ '报销系统/费用报销/g-1.2/approve': 1 })],
  ['工作台 OPEN 里没有的屏不标红点（不再从小样里数）', '', ({ nav }) => count(nav, /class="open"/g) === 0 && nav.includes('<small>①</small>审一张报销单<i class="nd" title="还没定下：照着小样按一遍，按得通就按「定下」">未定</i></a>'), '', WBDATA({})],
  ['左边栏没定的屏行尾标「未定」，定过的标 ✓ 和日期，不两样都标', '', ({ nav }) => count(nav, /class="nd"/g) === 2 && nav.includes('<small>①</small>审一张报销单<i class="nd" title="还没定下：照着小样按一遍，按得通就按「定下」">未定</i></a>') && !/✓[^<]*<\/i><i class="nd"/.test(nav), '', WBDATA({})],
  ['折着也看得到有屏等人定：上下文小字带「N 屏未定」；折着的模块带「N 屏未定」，展开的不带；段那一行没定全的「已定几屏」带 nd，定全的不带', '', ({ nav }) => nav.includes('报销系统<small>4 份小样<span class="wn"> · 5 屏未定</span></small>')
    && nav.includes('<span class="t">部门预算</span>' + DOT(1) + '<span class="dc nd" title="里面有 2 屏还没定下">2 屏未定</span></a>') && !nav.includes('<span class="t">费用报销</span><span class="dc nd"')
    && nav.includes('<span class="dc" title="已定几屏">2/2</span>') && nav.includes('<span class="dc nd" title="已定几屏">1/2</span>')],
  ['角色正在改这一份：页头下面一句，定下按不了', '', ({ main }) => main.includes('<p class="lock">UI 设计正在改这一段的小样（改审核那一段的小样）。等它交回再按「定下」、再答问题') && main.includes('<span class="badge">UI 设计正在改，先按不了</span>') && !main.includes(GATE), '', WBTWO()],
  ['指到另一个上下文的小样：念出上下文、模块和事项，能点过去；小样里按了换到那个上下文的那一屏', '', ({ main, snap, nav }) => snap[0].includes('<li>去订票 <span class="to">→ <a href="#差旅预订/订票/g-1/book"><b>差旅预订 › 订票 › 订一张机票</b>「订一张机票」</a></span> <span class="hand">另一段</span> <span class="badge nt">下一步在差旅预订办</span></li>')
    && snap[0].includes('<li>看付款 <span class="to">→ <b>付款</b></span> <span class="hand miss">那一段的小样还没有出</span></li>')
    && global.location.hash === '#差旅预订/订票/g-1/book' && main.includes('<h1><span class="up">订票</span><span class="sep">›</span>订一张机票 <span class="key">差旅预订/订票/g-1</span>') && main.includes('class="step on" data-go="book">② 订一张机票') && nav.includes('class="cx on" data-cx="差旅预订"'),
    "snap.push(els.main.innerHTML); window.handlers.message({ data: { go: '差旅预订/订票/g-1/book' } }); window.handlers.hashchange()", WBTWO()],
  ['树上找不到的那一份：排在模块最后，左边栏和页头都标出来', '#报销系统/费用报销/g-9/x', ({ main, nav }) => main.includes('<h1><span class="up">费用报销</span><span class="sep">›</span>g-9 <span class="key">报销系统/费用报销/g-9</span><span class="badge">树上找不到这一段</span>')
    && nav.includes(ROW({ href: '费用报销/g-9/x', d: 1, key: 'I:' + R1 + '/?g-9', on: 1, open: 1, text: 'g-9 <span class="mk">树上找不到这一段</span>', dc: '0/1' })) && nav.indexOf('g-9') > nav.indexOf('审核'), '', WBTWO()],
  // ---- 端 ----
  ['只有一个端的系统不显示端：左边栏没有「只看」那一行，屏那一行、屏的标题、序列、说明句里都没有端', '', ({ main, nav }) => !nav.includes('class="ends"') && !nav.includes('<em class="end"') && !main.includes('class="end"') && !main.includes('个端') && !/class="step[^"]*" data-go="[^"]*">[^<]*<small>/.test(main)],
  ['几个端的系统：左边栏这个系统下面第一行是「只看」，全部的端亮着；屏那一行名字后面标它在哪个端上，没有写的不标；红点和已定几屏数全部的屏', '', ({ nav }) =>
    nav.includes(ENDBAR('报销系统', ['网页', '手机']) + ROW({ href: '费用报销/g-1.2/approve', d: 0, key: 'M:' + R1, at: 1, open: 1, text: '费用报销' }))
    && nav.includes(ROW({ href: '费用报销/g-1.2/approve', d: 2, key: 'U:' + R1 + '/g-1.2', on: 1, open: 1, text: '审核', n: 2, dc: '1/3' })
      + SCR('费用报销/g-1.2/approve', 3, 1, 0, '审一张报销单', EM('网页') + UNDEC) + SCR('费用报销/g-1.2/list', 3, 0, 1, '审过的单子', EM('网页') + '<i title="已定 2026-12-20">✓ 12-20</i>') + SCR('费用报销/g-1.2/scan', 3, 0, 2, '在手机上审一张', EM('手机') + DOT(2) + UNDEC)
      + ROW({ href: '费用报销/g-1.3/pay', d: 2, key: 'U:' + R1 + '/g-1.3', open: 0, text: '付款', dc: '0/2' }))
    && nav.includes('报销系统<small>2 份小样<span class="wn"> · 4 屏未定</span></small>'), '', WBENDS()],
  ['几个端的系统：屏的标题后面标它在哪个端上，序列里每一屏后面小字标端，说明句里讲有哪几个端；没有写端的屏照实说，序列里不标', '', ({ main, snap }) =>
    main.includes('<span class="n">①</span>审一张报销单<span class="end" title="这一屏在「网页」这个端上">网页</span><span class="stp">')
    && main.includes('data-go="approve">① 审一张报销单<small>网页</small></span>') && main.includes('data-go="scan">③ 在手机上审一张<small>手机</small></span>')
    && main.includes('记下。这个系统有网页、手机这 2 个端，每一屏标着它在哪个端上，左边栏里可以只看一个端上的屏。</p>')
    && snap[0].includes('<span class="n">②</span>回单<span class="badge">这一屏没有写它在哪个端上</span><span class="gate">') && snap[0].includes('data-go="pay">① 付一笔<small>网页</small></span>') && snap[0].includes('data-go="slip">② 回单</span>'),
    "go('费用报销/g-1.3/slip'); window.handlers.hashchange(); snap.push(els.main.innerHTML); go('费用报销/g-1.2/approve'); window.handlers.hashchange()", WBENDS()],
  ['只看一个端，正在看的那一屏就在这个端上：不换地址；左边栏只列这个端的屏（序号照旧是它在视角里的第几屏），屏那一行不再标端；红点和已定几屏只数这个端的屏；系统那一行的小字照旧数全部', '', ({ main, nav }) => global.location.hash === ''
    && nav.includes(ENDBAR('报销系统', ['网页', '手机'], '网页')) && !nav.includes('<em class="end"') && !nav.includes('在手机上审一张') && !nav.includes('回单')
    && nav.includes(ROW({ href: '费用报销/g-1.2/approve', d: 2, key: 'U:' + R1 + '/g-1.2', on: 1, open: 1, text: '审核', dc: '1/2' }) + SCR('费用报销/g-1.2/approve', 3, 1, 0, '审一张报销单', UNDEC) + SCR('费用报销/g-1.2/list', 3, 0, 1, '审过的单子', '<i title="已定 2026-12-20">✓ 12-20</i>')
      + ROW({ href: '费用报销/g-1.3/pay', d: 2, key: 'U:' + R1 + '/g-1.3', open: 0, text: '付款', dc: '0/1' }))
    && nav.includes('报销系统<small>2 份小样<span class="wn"> · 4 屏未定</span></small>') && main.includes('在手机上审一张<small>手机</small>'),
    endClick('报销系统', '网页'), WBENDS()],
  ['只看另一个端，正在看的那一屏不在这个端上：换到这一份小样里那个端上的第一屏；没有那个端的屏的小样不列；这一行的链接指着那个端上的第一屏', '', ({ main, nav }) => global.location.hash === '#报销系统/费用报销/g-1.2/scan'
    && main.includes('<span class="n">③</span>在手机上审一张<span class="end" title="这一屏在「手机」这个端上">手机</span>')
    && nav.includes(ENDBAR('报销系统', ['网页', '手机'], '手机') + ROW({ href: '费用报销/g-1.2/scan', d: 0, key: 'M:' + R1, at: 1, open: 1, text: '费用报销' }) + ROW({ href: '费用报销/g-1.2/scan', d: 1, key: 'I:' + R1 + '/g-1', at: 1, open: 1, text: ITEM1 })
      + ROW({ href: '费用报销/g-1.2/scan', d: 2, key: 'U:' + R1 + '/g-1.2', on: 1, open: 1, text: '审核', n: 2, dc: '0/1' }) + SCR('费用报销/g-1.2/scan', 3, 1, 2, '在手机上审一张', DOT(2) + UNDEC))
    && !nav.includes('付款') && !nav.includes('审过的单子'),
    endClick('报销系统', '手机') + '; window.handlers.hashchange()', WBENDS()],
  ['只看一个端的时候照地址去了不在这个端上的屏：回到看全部的端，左边栏里找得到它；再点「全部的端」也是这样', '', ({ nav, snap }) => global.location.hash === '#报销系统/费用报销/g-1.2/list'
    && nav.includes(ENDBAR('报销系统', ['网页', '手机'])) && nav.includes(SCR('费用报销/g-1.2/list', 3, 1, 1, '审过的单子', EM('网页') + '<i title="已定 2026-12-20">✓ 12-20</i>')) && nav.includes('在手机上审一张')
    && snap[0].includes(ENDBAR('报销系统', ['网页', '手机'])) && snap[0].includes('付款'),
    endClick('报销系统', '手机') + "; window.handlers.hashchange(); " + endClick('报销系统', '') + "; snap.push(els.nav.innerHTML); " + endClick('报销系统', '手机') + "; go('费用报销/g-1.2/list'); window.handlers.hashchange()", WBENDS()],
  ['只看的那个端上一屏都没有：左边栏说一句，不换地址；只有一个端的系统，屏上写了 on 也不显示端', '', ({ nav, snap }) => snap[0] === '' && snap[1].includes(ENDBAR('报销系统', ['网页', '平板'], '平板') + '<div class="tn none">这个端上还没有屏</div>')
    && global.location.hash === '#差旅预订/订票/g-1/pick' && nav.includes('data-cx="差旅预订"') && !nav.slice(nav.indexOf('data-cx="差旅预订"')).includes('class="ends"') && !nav.includes('<em class="end"') && !els.main.innerHTML.includes('class="end"'),
    endClick('报销系统', '平板') + "; snap.push(location.hash, els.nav.innerHTML); location.hash = '差旅预订/订票/g-1/pick'; window.handlers.hashchange()", (() => { const d = WBENDS(); d.ENDS['报销系统'] = ['网页', '平板']; return d })()],
  // ---- 问题钉在小样上 ----
  ['钉问题：标了 data-ask 的元素右上角一个带编号的红点；同一处两条错开；没标的、指不到元素的摞在右上角；答过的不钉', '', () => {
    const p = pins(els.main.innerHTML, { 'a-1 a-3': { top: 200, right: 400 } }), L = p.list()
    return same(Object.keys(L), ['a-1', 'a-3', 'a-4']) && same(L['a-1'], { cls: '', at: 'el', left: 391, top: 191, n: 1 }) && same(L['a-3'], { cls: '', at: 'el', left: 369, top: 191, n: 2 })
      && same(L['a-4'], { cls: '', at: 'corner', left: 572, top: 6, n: 3 }) && !p.layer.innerHTML.includes('__bub')
  }, '', WBPIN()],
  ['样例：审一张报销单那屏两条钉在原因输入框和费用表上；待审那屏一条钉在表上；交上去了那屏没问题，不注钉问题那段', '#报销系统/费用报销/g-1.2/approve', ({ main, snap }) => {
    const L = pins(main, { 'a-1': { top: 200, right: 400 }, 'a-2': { top: 60, right: 380 } }).list()
    const R = pins(snap[0], { 'a-3': { top: 40, right: 500 } }).list()
    return same(L['a-1'], { cls: '', at: 'el', left: 391, top: 191, n: 1 }) && same(L['a-2'], { cls: '', at: 'el', left: 371, top: 51, n: 2 }) && Object.keys(L).length === 2
      && same(R, { 'a-3': { cls: '', at: 'el', left: 491, top: 31, n: 1 } }) && pins(snap[1]) === null && !snap[1].includes('__asks')
  }, "go('费用报销/g-1.2/todo'); window.handlers.hashchange(); snap.push(els.main.innerHTML); go('费用报销/g-1.1/sent'); window.handlers.hashchange(); snap.push(els.main.innerHTML); go('费用报销/g-1.2/approve'); window.handlers.hashchange()"],
  ['点圆点出气泡：问题、偏向、选项（第一个加粗）、另说；点气泡里不收，点外面收起，再点圆点也收起', '', () => {
    const p = pins(els.main.innerHTML)
    p.click('#__asks .__pin', { 'data-id': 'a-1' })
    const open1 = p.layer.innerHTML, on1 = p.list()['a-1'].cls
    p.click('#__asks .__bub'); const still = p.layer.innerHTML.includes('class="__bub"')
    p.click(''); const closed = !p.layer.innerHTML.includes('__bub')
    p.click('#__asks .__pin', { 'data-id': 'a-3' }); p.click('#__asks .__pin', { 'data-id': 'a-3' }); const toggled = !p.layer.innerHTML.includes('__bub')
    return open1.includes('<div class="__bub" data-id="a-1" style="left:') && open1.includes('<div class="__q">1. 退回要写原因吗？</div><div class="__lean">偏向 <b>要写</b></div><button class="__opt b" data-id="a-1" data-opt="要写">要写</button><button class="__opt" data-id="a-1" data-opt="不用写">不用写</button><button class="__opt" data-id="a-1" data-other="1">另说</button></div>')
      && on1 === ' on' && still && closed && toggled && (open1.match(/__bub/g) || []).length === 1
  }, '', WBPIN()],
  ['气泡里点选项：告诉外面，外面 post 答（「模块/号」、屏、问题、上下文、那句）；点另说走 prompt', '', () => {
    const p = pins(els.main.innerHTML)
    p.click('#__asks .__pin', { 'data-id': 'a-1' }); p.click('#__asks .__opt', { 'data-id': 'a-1', 'data-opt': '不用写' })
    p.click('#__asks .__pin', { 'data-id': 'a-3' }); p.click('#__asks .__opt', { 'data-id': 'a-3', 'data-other': '1' })
    const ok1 = same(p.msgs, [{ answer: { screen: 'approve', ask: 'a-1', opt: '不用写' } }, { answer: { screen: 'approve', ask: 'a-3', other: '1' } }])
    p.msgs.forEach((m) => window.handlers.message({ data: m }))
    return ok1 && same(global.posted.map((x) => [x.url, x.body]), [['api/答', { mockup: '费用报销/g-1.2', screen: 'approve', ask: 'a-1', context: '报销系统', text: '不用写' }], ['api/答', { mockup: '费用报销/g-1.2', screen: 'approve', ask: 'a-3', context: '报销系统', text: '另一个说法' }]])
  }, '', WBPIN()],
  ['单开在气泡里答：本地记上，重画后那个圆点不钉了、旁边一栏挪到「答过的」里，剩下的重新编号', '#报销系统/费用报销/g-1.2/approve', ({ main }) => {
    const p = pins(main); p.click('#__asks .__pin', { 'data-id': 'a-1' }); p.click('#__asks .__opt', { 'data-id': 'a-1', 'data-opt': '可以不写' })
    window.handlers.message({ data: p.msgs[0] })
    const after = els.main.innerHTML, L = pins(after).list()
    return global.posted.length === 0 && same(Object.keys(L), ['a-2']) && L['a-2'].n === 1 && after.includes('答的 <b>可以不写</b>') && count(after, /class="ask"/g) === 2 && after.includes(CARD('approve/a-2', 1))
  }],
  ['改答案：按「改答案」摆出选项，再按一个，工作台上发的「答」带 change；按「不改了」收回', '#报销系统/费用报销/g-1.2/approve', ({ main, snap }) => {
    const p = global.posted[global.posted.length - 1]
    return snap[0].includes('不改了</button>') && /class="ask done">[\s\S]*?data-change="1" data-ask="a-2"/.test(snap[0]) && !snap[1].includes('data-change="1"') && p && p.body && p.body.change === true && p.body.ask === 'a-2' && p.body.text === '换一个'
  }, "const re = () => els.main.handlers.click({ target: { closest: (s) => s === 'button[data-re]' ? { dataset: { re: 'approve/a-2' } } : null } }); re(); snap.push(els.main.innerHTML); re(); snap.push(els.main.innerHTML); " + clickOpt({ screen: 'approve', ask: 'a-2', opt: '换一个', change: '1' }), WBDATA()],
  ['答过的：带 answer 的不钉、不占编号，在「问了什么」底下另列一组，写着答的是什么，带「改答案」', '', ({ main }) => {
    const L = pins(main).list()
    return main.includes('<div class="pinbar">问题钉在小样上：3 条要问；没标位置的在右上角，点圆点答</div>') && main.includes('<h4 class="doneh">答过的 <small>1 条</small></h4>') && count(main, /class="ask done"/g) === 1 && main.includes('data-re="approve/a-2">改答案</button>')
      && !L['a-2'] && main.includes('能只退一行吗') && !main.includes('data-pin="approve/a-2"') && count(main, /class="ask"/g) === 3 && main.includes('3 条，带着偏向')
      && main.includes(CARD('approve/a-1', 1)) && main.includes(CARD('approve/a-3', 2)) && main.includes(CARD('approve/a-4', 3)) && L['a-3'].n === 2 && L['a-4'].n === 3
  }, '', WBPIN()],
  ['一条要问的都没有：「问了什么」写「没有要问的」，小样上方不出那一行', '', ({ main }) => main.includes('<h3>问了什么 <small></small></h3><span class="none">没有要问的</span>') && !main.includes('class="ask"') && !main.includes('pinbar'),
    '', (() => { const d = WBPIN(); for (const a of d.MOCKUPS['报销系统'][0].views[0].screens[0].asks) a.answer ??= '答了'; return d })()],
  ['旁边一栏点一条：那个圆点闪一下、弹出气泡；下一次重画不再闪也不弹', '', () => {
    clickMain('.ask[data-pin]', { pin: 'approve/a-3' })
    const p1 = pins(els.main.innerHTML), L1 = p1.list()
    clickMain('[data-go]', { go: 'approve' })   // 按序列里这一屏：原地重画
    const L2 = pins(els.main.innerHTML).list()
    return L1['a-3'].cls === ' on flash' && p1.layer.innerHTML.includes('<div class="__bub" data-id="a-3"') && p1.layer.innerHTML.includes('data-opt="要确认">照偏向</button>') && L2['a-3'].cls === ''
  }, '', WBPIN()],
  ['样例：在审一张报销单那屏点待审那屏的那条，切过去、那个圆点闪', '#报销系统/费用报销/g-1.2/approve', () => {
    clickMain('.ask[data-pin]', { pin: 'todo/a-3' }); window.handlers.hashchange()
    const L = pins(els.main.innerHTML).list()
    return global.location.hash === '#报销系统/费用报销/g-1.2/todo' && L['a-3'].cls === ' on flash' && L['a-3'].at === 'el'
  }],
];
// 工作台照项目里的文件算界面页的数据：一个临时项目，系统「报销系统」有网页、手机两个端，模块「费用报销」的事项 g-1 分两段、另有一步不在段里，事项 g-2 只列了；
// 界面/费用报销/ 下两份小样和一份号对不上的，界面/ 下面另有一份直接放着的 json（不是一份小样，不读）。算出来以后照它把页面跑一遍
{
  const os = require('os'), path = require('path'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-page-'))
  const put = (rel, data) => { const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data)) }
  put('项目.json', { name: '临时', contexts: [{ id: 'bx', name: '报销系统', ends: ['网页', '手机'] }] })
  const B = '上下文/报销系统/业务/'
  put(B + '全局图.json', { modules: [{ id: '费用报销', does: ['定下一笔垫付的钱该不该付'], members: [] }], edges: [] })
  const Q = B + '模块/费用报销/问题/'
  put(Q + '模块.json', { title: '费用报销' })
  put(Q + '问题空间解构.json', { goals: [
    { id: 'g-1', name: ITEM1, desc: '员工垫付的每一笔钱，交得上来、审得清楚、付得出去。', addressed: 'flow', 'sub-goals': [
      { id: 'g-1.1', name: '填单提交', stage: true, desc: '报销单交得上来。', 'sub-goals': [{ id: 'g-1.1.1', desc: '申请人填好报销单交上来。', who: '申请人' }] },
      { id: 'g-1.2', name: '审核', stage: true, desc: '交上来的都有人审。', 'sub-goals': [{ id: 'g-1.2.1', desc: '经理看得到自己名下还没审的报销单。', who: '部门经理' }] },
      { id: 'g-1.3', desc: '还没付的报销单，申请人收得回来。', optional: true, who: '申请人' }] },
    { id: 'g-2', name: '出差借款的冲销', desc: '借的备用金都冲销清楚。', scene: '小王出差前借了五千元备用金。' }] })
  put(B + '模块/费用报销/答案/应用层.json', { commands: [{ id: 'c-1', name: '提交报销单' }], queries: [{ id: 'q-1', name: '查我名下待审的报销单' }] })
  put(Q + 'mapping.json', { mapping: { goals: [], constraints: [] } }); put(Q + '待定.json', { asks: [] })
  const U = '上下文/报销系统/界面/'
  put(U + '费用报销/g-1.1.json', { module: '费用报销', goal: 'g-1.1', views: [{ who: '申请人', screens: [
    { id: 'fill', on: '网页', title: '填一张报销单', file: 'fill.html', step: 'g-1.1.1', shows: [], does: [{ act: '提交', to: '报销系统/费用报销/g-1.2' }], decidedAt: '2026-12-08' },
    { id: 'cmd', on: '手机', title: '只对着命令的一屏', step: 'c-1', shows: [], does: [{ act: '交', to: '完' }] }] }] })
  put(U + '费用报销/g-1.1/fill.html', '<p>填单</p>')
  put(U + '费用报销/g-1.2.json', { module: '费用报销', goal: 'g-1.2', views: [{ who: '部门经理', screens: [
    { id: 'todo', on: '网页', title: '我名下待审的报销单', step: 'g-1.2.1', shows: [], does: [{ act: '审', to: '完' }], asks: [{ id: 'a-1', q: '要不要排序？', lean: '要' }] }] }] })
  put(U + '费用报销/g-9.json', { module: '费用报销', goal: 'g-9', views: [{ who: '出纳', screens: [{ id: 'x', on: '网页', title: '号对不上的一屏', shows: [], does: [] }] }] })
  put(U + 'N-01.json', { req: 'N-01', title: '老的一条', views: [{ who: '申请人', screens: [{ id: 'z', title: '老的一屏', shows: [], does: [] }] }] })
  let D = null, err = null
  try { D = require('../../lib/project.js').pageData(dir, '界面') } catch (e) { err = e }
  fs.rmSync(dir, { recursive: true, force: true })
  const M = D?.MOCKUPS?.['报销系统'] ?? [], m11 = M.find((m) => m.goal === 'g-1.1'), m12 = M.find((m) => m.goal === 'g-1.2'), m9 = M.find((m) => m.goal === 'g-9')
  const sc = (m, id) => m?.views[0].screens.find((s) => s.id === id)
  cases.push(['工作台算出来的界面数据：小样带键、模块的名字、念出来的名字、树上的先后；系统的端和屏上的 on 照原样带出来；屏的 step 推出事项、命令；全称当键的 html、红点；没有小样的派活的单位也在 UNITS 里；号对不上的带 unknown；直接放在 界面/ 下面的 json 不读', '', () => !err && M.length === 3
    && m11.key === '报销系统/费用报销/g-1.1' && m11.mockup === '费用报销/g-1.1' && m11.topic === '费用报销' && m11.module === '费用报销' && same(D.ENDS, { '报销系统': ['网页', '手机'] }) && sc(m11, 'fill').on === '网页' && sc(m11, 'cmd').on === '手机' && same(D.CONTEXTS, ['报销系统']) && m11.kind === '段' && m11.name === '填单提交' && m11.itemName === ITEM1 && m11.topicTitle === '费用报销' && m11.unitIndex === 0 && m12.unitIndex === 1 && m11.total === 2 && m11.decided === 1
    && sc(m11, 'fill').stepKind === '步' && sc(m11, 'fill').stepItem === ITEM1 && sc(m11, 'fill').stepTitle === '申请人填好报销单交上来。' && sc(m11, 'cmd').stepKind === '命令' && sc(m11, 'cmd').stepTitle === '提交报销单' && typeof sc(m11, 'fill').sig === 'string'
    && D.MOCKS['报销系统/费用报销/g-1.1/fill'] === '<p>填单</p>' && same(D.OPEN, { '报销系统/费用报销/g-1.2/todo': 1 })
    && D.UNITS['报销系统/费用报销/g-1'].name === '不在哪一段里的几步' && D.UNITS['报销系统/费用报销/g-1'].kind === '事项' && !D.UNITS['报销系统/费用报销/g-2'] && m9.unknown === true
    && !('OLD' in D) && !('OLD_MOCKS' in D) && !M.some((m) => m.req)])
  if (D) {
    D.WB = WB
    cases.push(['照工作台算出来的数据把页面跑一遍：页头、对着的那一步、指到下一段的按钮、左边栏排法、两个端的「只看」和屏上标的端', '#报销系统/费用报销/g-1.1/fill', ({ main, nav }) => main.includes('<h1><span class="up">费用报销</span><span class="sep">›</span><span class="up">' + ITEM1 + '</span><span class="sep">›</span>填单提交 <span class="key">报销系统/费用报销/g-1.1</span><span class="cnt">已定 1/2 屏</span></h1>')
      && main.includes('<span class="stp">对着事项「' + ITEM1 + '」里的这一步：申请人填好报销单交上来。</span>') && main.includes('<li>提交 <span class="to">→ <a href="#报销系统/费用报销/g-1.2/todo"><b>审核</b></a></span> <span class="hand">另一段</span></li>')
      && main.includes('title="填一张报销单" srcdoc="&lt;p&gt;填单&lt;/p&gt;') && nav.indexOf('>填单提交<') < nav.indexOf('>审核<') && nav.indexOf('>审核<') < nav.indexOf('g-9') && nav.includes('<span class="t">审核</span>' + DOT(1)) && !nav.includes('旧写法')
      && nav.includes('报销系统<small>3 份小样<span class="wn"> · 3 屏未定</span></small>')
      && nav.includes(ENDBAR('报销系统', ['网页', '手机'])) && nav.includes(SCR('费用报销/g-1.1/cmd', 3, 0, 1, '只对着命令的一屏', EM('手机') + UNDEC)) && main.includes('<span class="n">①</span>填一张报销单<span class="end" title="这一屏在「网页」这个端上">网页</span>'), '', D])
  }
}
let bad = 0;
for (const [name, hash, ok, tail, data] of cases) {
  let out;
  try { out = run(hash, tail, data) } catch (e) { console.log(name, 'ERROR', e.message); bad++; continue }
  const pass = out.main.length > 0 && ok(out);
  console.log(name, out.main.length, pass ? 'ok' : 'FAIL');
  if (!pass) bad++;
}
console.log(bad ? `${bad} 条不过` : `${cases.length} 条，全过`)
process.exit(bad ? 1 : 0);
