// 给 document、location 装个假的，把页面脚本跑一遍，各视图各 render 一次；报错就说明页面会白板。
// 页面挂在 main、窗口那一层（#pop）、document 上的处理函数都记下来，断言里能模拟点一下、按一下键、拖一下
const fs = require('fs');
const html = fs.readFileSync(`${__dirname}/小样.html`, 'utf8');
const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const els = {}, docOn = {};
const el = (id) => (els[id] ??= { innerHTML: '', hidden: false, disabled: false, scrollTop: 0, remove() {}, on: {}, addEventListener(k, f) { (this.on[k] ??= []).push(f) }, dataset: {}, className: '', style: {} });
global.Shell = require('../../lib/shell.js').Shell;   // 框架：顶栏（这一页没有框架的左边栏）
global.document = { getElementById: el, querySelector: el, querySelectorAll: () => [], addEventListener(k, f) { (docOn[k] ??= []).push(f) } };
global.window = { addEventListener() {} };
global.location = { hash: '', search: '' };
global.innerWidth = 1200; global.innerHeight = 800;
// tail：跑完页面脚本再接着跑的一句，用来模拟点了一个概念、答了一条问题；pre：页面画第一遍之前先跑的一句，用来换掉写死的样例。交回的一串分五截：画布、左边栏里「业务」那一棵树、开着的窗口（一个都没开就是空的）、「系统功能」「成员」两块、整页的骨架。
// 一条断言六栏：地址、看画出来的东西对不对的函数、tail、注入的数据（不给就用页面里写死的样例）、地址「?」后面的参数（主题页认 open=all、pop=… 这些）、pre（只在看新写法的那一段里用，比如放进一个旧写法的主题）
const FIRST_DRAW = ";({ cx: context, v: view } = parseHash('map'))"
if (script.split(FIRST_DRAW).length !== 2) throw new Error('页面脚本里找不到画第一遍的那一句')
const run = (hash, tail = '', pre = '') => { global.location.hash = hash; for (const k of Object.keys(els)) delete els[k]; for (const k of Object.keys(docOn)) delete docOn[k]; eval(script.replace(FIRST_DRAW, () => pre + FIRST_DRAW) + '\n' + tail + '\n'); return (els.canvas?.innerHTML ?? '') + '\n<!--biz-->\n' + (els['col-biz']?.innerHTML ?? '') + '\n<!--pop-->\n' + (els.pop && !els.pop.hidden ? els.pop.innerHTML : '') + '\n<!--ml-->\n' + ['col-fn', 'col-mem'].map((k) => '<!--' + k + '-->' + (els[k]?.innerHTML ?? '')).join('\n') + '\n<!--shell-->\n' + els.main.innerHTML; };
// 画出来的每个矩形都得在画布里（translate 算进去）：没有遮挡裁掉的底线
const inBounds = (s) => {
  const m = s.match(/<svg width="([\d.]+)" height="([\d.]+)"[^>]*>/); if (!m) return false
  const svg = s.slice(m.index, s.indexOf('</svg>', m.index))
  const t = svg.match(/translate\(([-\d.]+) ([-\d.]+)\)/), dx = t ? +t[1] : 0, dy = t ? +t[2] : 0
  // 有 viewBox 的（整张缩过、或流程图裁掉顶上一截）按 viewBox 的坐标量
  const vb = m[0].match(/viewBox="[-\d.]+ ([-\d.]+) ([\d.]+) ([\d.]+)"/), oy = vb ? +vb[1] : 0
  const W = vb ? +vb[2] : +m[1], H = vb ? +vb[3] : +m[2]
  let n = 0
  for (const r of svg.matchAll(/<rect[^>]*? x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)) {
    const x = +r[1] + dx, y = +r[2] + dy - oy; n++
    if (x < 0 || y < 0 || x + +r[3] > W + 0.5 || y + +r[4] > H + 0.5) { console.log('   出界', r[0].slice(0, 80), { x, y, W, H }); return false }
  }
  return n > 0
}
// 排版：主区宽 1240 时图框能用 1164；画布的 width 不许超过它（超了就该整张缩、带 viewBox）
const AVAIL = 1240 - 76
const svgW = (s) => { const m = s.match(/<svg width="([\d.]+)"/); return m ? +m[1] : Infinity }
// 主题框（全局图）、虚框（概念图）、主题框外框的位置
const topics = (s) => [...s.matchAll(/<g class="tp" data-g="([^"]+)"><rect x="([-\d.]+)" y="([-\d.]+)"/g)].map((m) => ({ id: m[1], x: +m[2], y: +m[3] }))
const stubs = (s) => Object.fromEntries([...s.matchAll(/<g class="stub"[^>]*data-n="([^"]+)"><rect x="([-\d.]+)" y="([-\d.]+)"/g)].map((m) => [m[1], { x: +m[2], y: +m[3] }]))
const grp = (s) => { const m = s.match(/<g class="grp"><rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/); return { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } }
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
// sample-care 现在的 g6（照原样：标题、角色、线上的字、tree；定义换成占位）：主区 1172 宽时「报销 → 服务记录」那张卡曾压在「报销」上
const G6NOW = {"CONTEXTS":["样例系统"],"OPEN":{},"BIZ":{"样例系统":{"MAP":{"topics":[{"id":"g2","title":"建档与服务协议","c":2,"x":2,"y":0,"does":["d"],"concepts":["c"]},{"id":"g4","title":"老人名下的基金","c":4,"x":3,"y":0,"does":["d"],"concepts":["c"]},{"id":"g3","title":"服务清单与价目表","c":3,"x":1,"y":1,"does":["d"],"concepts":["c"]},{"id":"g6","title":"服务发生与扣费","c":2,"x":2,"y":1,"does":["d"],"concepts":["c"]},{"id":"g7","title":"月结单","c":3,"x":3,"y":1,"does":["d"],"concepts":["c"]},{"id":"g8","title":"申报与付款对账","c":4,"x":4,"y":1,"does":["d"],"concepts":["c"]}],"edges":[]},"CONCEPTS":{"g6":{"topic":"g6","title":"服务发生与扣费","summary":"s","concepts":[{"id":"rec","title":"服务记录","by":["照护伙伴"],"order":1,"definition":"d","source":"x"},{"id":"proof","title":"凭据","by":["支持工作者"],"order":2,"definition":"d","source":"x"},{"id":"gc","title":"政府补贴与共付","by":["照护伙伴"],"order":3,"definition":"d","source":"x"},{"id":"inv","title":"外部发票","by":["照护伙伴"],"order":4,"definition":"d","source":"x"},{"id":"reimb","title":"报销","by":["老人","照护伙伴"],"order":5,"definition":"d","source":"x"},{"id":"flow","title":"流转记录","by":["照护伙伴","财务"],"order":6,"definition":"d","source":"x"},{"id":"cm","title":"护理管理记录","by":["照护伙伴"],"order":7,"definition":"d","source":"x"}],"external":[{"id":"svc","title":"服务","topic":"g3"},{"id":"price","title":"协议价","topic":"g2"},{"id":"rate","title":"共付比例","topic":"g2"},{"id":"fund","title":"基金","topic":"g4"},{"id":"cma","title":"护理管理账户","topic":"g4"},{"id":"detail","title":"明细行","topic":"g7"},{"id":"claim","title":"申报行","topic":"g8"},{"id":"agree","title":"服务协议","topic":"g2"}],"edges":[{"id":"1","from":"svc","to":"rec","label":"选清单上她批了的一项","by":["照护伙伴"]},{"id":"2","from":"price","to":"rec","label":"单价照她的协议价取、不加附加费，附加费申报时定"},{"id":"3","from":"proof","to":"rec","label":"一条记录一份凭据","by":["支持工作者"]},{"id":"4","from":"rec","to":"gc","label":"按类别和她的比例拆成政府补的和她出的","by":["照护伙伴"]},{"id":"5","from":"rate","to":"gc","label":"她这类服务的比例"},{"id":"6","from":"rec","to":"fund","label":"写从哪笔扣，挂待申报","by":["照护伙伴"]},{"id":"7","from":"inv","to":"rec","label":"一行一项服务就是一条服务记录，标第三方做的","by":["照护伙伴"],"tree":true},{"id":"8","from":"inv","to":"flow","label":"收到、附件、改、批、付每一步留一条","by":["财务"],"tree":true},{"id":"15","from":"reimb","to":"flow","label":"收到、附件、改、批、付每一步留一条","by":["财务"],"tree":true},{"id":"9","from":"cm","to":"cma","label":"按小时从护理管理账户申报"},{"id":"10","from":"rec","to":"detail","label":"月结单一行一次"},{"id":"11","from":"rec","to":"claim","label":"没申报的一条写成一行","by":["财务"]},{"id":"12","from":"reimb","to":"rec","label":"一行一项服务就是一条服务记录，标第三方做的","by":["照护伙伴"],"tree":true},{"id":"14","from":"agree","to":"reimb","label":"哪些可以她先付再报、她的共付怎么付，照协议上写的"}]}},"FLOWS":[]}}}
// 两样并列的单据是上一层（tree），下一层两样；左边虚框只连第二样单据，主题框里第二样单据右边还连着自己的一样（照 sample-care 的 g6 搭的）；
// 再加一条：左边虚框连同一层右边那个（照 a1 的「照护伙伴 → 群」），排序挪不开，得绕
// 分了子主题：把 G6NOW 里的 g6 拆成两个子主题；g2 有一个虚框指进 g6、没写 sub
const SPLIT = (() => {
  const d = JSON.parse(JSON.stringify(G6NOW)), b = d.BIZ['样例系统'], g = b.CONCEPTS.g6
  const parts = { 'g6-1': ['rec', 'proof', 'gc', 'inv'], 'g6-2': ['reimb', 'flow', 'cm'] }
  const subOfId = (id) => Object.keys(parts).find((k) => parts[k].includes(id))
  for (const [k, ids] of Object.entries(parts)) {
    const edges = g.edges.filter((e) => ids.includes(e.from) || ids.includes(e.to)), ext = []
    for (const e of edges) for (const id of [e.from, e.to]) if (!ids.includes(id) && !ext.some((x) => x.id === id)) {
      const o = subOfId(id)
      ext.push(o ? { id, title: g.concepts.find((n) => n.id === id).title, topic: 'g6', sub: o } : g.external.find((n) => n.id === id))
    }
    b.CONCEPTS['g6/' + k] = { topic: 'g6', sub: k, title: k, summary: '子主题 ' + k, concepts: g.concepts.filter((n) => ids.includes(n.id)), external: ext, edges }
  }
  b.CONCEPTS.g6 = { topic: 'g6', title: g.title, summary: '拆成两段', subs: [{ id: 'g6-1', title: '服务发生', x: 0, y: 0, does: ['记下做了的服务'], concepts: ['服务记录'] }, { id: 'g6-2', title: '报销', x: 1, y: 0, does: ['她先付再报'], concepts: ['报销'] }], edges: [{ from: 'g6-2', to: 'g6-1', label: '报销的一行就是一条服务记录' }] }
  b.CONCEPTS.g2 = { topic: 'g2', title: '建档与服务协议', summary: 's', concepts: [{ id: 'agree', title: '服务协议', by: [], order: 1, definition: 'd', source: 'x' }], external: [{ id: 'reimb', title: '报销', topic: 'g6' }], edges: [{ id: '1', from: 'agree', to: 'reimb', label: '照协议上写的' }] }
  return d
})()
// 工作区里还留着三份旧写法的流程文件（业务页不画它们，收在「业务」一栏最下面「旧写法」那一组里，点了在浏览器新开一页打开旧写法的只读页面）；数据「报销」在 g6、「服务协议」在 g2
const STAGES = (() => {
  const d = JSON.parse(JSON.stringify(G6NOW)), b = d.BIZ['样例系统']
  const parties = [{ id: 'cp', title: '照护伙伴' }, { id: 'old', title: '老人' }]
  b.FLOWS = [
    { file: 'g6-01-报销', title: '报销', topic: 'g6', summary: 's', parties, exits: [{ text: '交上去了等核', step: 2, flow: 'g6-02-核报销' }],
      steps: [{ id: 1, from: 'old', to: 'cp', title: '她先付了钱', data: ['报销', '服务协议'] }, { id: 2, from: 'cp', to: 'cp', title: '照护伙伴交上去' }] },
    { file: 'g6-02-核报销', title: '核报销', topic: 'g6', summary: 's', parties, entries: [{ text: '交上来了', step: 1, flow: 'g6-01-报销' }], exits: [{ text: '核完了', step: 3 }],
      steps: [{ id: 1, from: 'cp', to: 'cp', title: '核一遍', opt: '票据看不清' }, { id: '1a', from: 'cp', to: 'old', title: '请她重拍', opt: '票据看不清' },
        { id: '2a', from: 'cp', to: 'old', title: '告诉她批了', alt: '批不批', case: '批了' }, { id: '2b', from: 'cp', to: 'old', title: '告诉她不批、为什么', alt: '批不批', case: '不批' },
        { id: 3, from: 'cp', to: 'cp', title: '记下核完' }] },
    { file: '99-旧的', title: '旧的', summary: 's', parties, steps: [{ id: 1, from: 'cp', to: 'old', title: 'x' }] }]
  b.MODULES = { g6: { topic: 'g6', title: '服务发生与扣费', summary: '模块',
    groups: [{ title: '报销', functions: [
      { id: 'f-1', title: '登记老人先付的报销', called: '报销', intent: '她先垫了钱，记下来等核', subject: { title: '报销', to: '待核' }, in: ['外部发票'], out: [], uses: [{ flow: 'g6-01-报销', step: 2 }] },
      { id: 'f-2', title: '核准报销并记成服务记录', intent: '核过了，这一笔算一条服务', subject: { title: '报销', from: '待核', to: '已核' }, in: [], out: [{ kind: '新记录', title: '服务记录', when: '一行一条' }], rules: ['只核她签了协议的服务'] }] },
      { title: '服务记录', functions: [{ id: 'f-3', title: '作废服务记录', intent: '记错了', subject: { title: '服务记录', from: '记下', to: '作废' }, in: [], out: [] }] }],
    chains: [{ id: 'c-1', title: '报销核过以后', after: { title: '报销', from: '待核', to: '已核' }, then: [{ kind: '新记录', title: '服务记录', when: '一行一条' }, { kind: '状态改变', title: '基金', from: '余额', to: '扣过' }] }],
    workflows: [{ id: 'w-1', title: '报销', states: [{ id: 'a', title: '待核' }, { id: 'b', title: '已核' }, { id: 'c', title: '已扣款', called: '完成' }], moves: [{ from: 'a', to: 'b', label: '核过' }, { from: 'b', to: 'c', label: '扣了款' }, { from: 'a', to: 'c', label: '小额直接扣' }, { from: 'b', to: 'a', label: '退回重核' }] }],
    asks: [{ id: 'q-1', q: '报销要不要她签字？', lean: '要', options: ['要', '不要'], sig: 'abc' }, { id: 'q-2', q: '多久内交？', answer: '一个月', answeredAt: '2026-11-18' }] } }
  // 同样两样数据之间两条线（一来一回）：画成一条，两句话接起来
  b.CONCEPTS.g2 = { topic: 'g2', title: '建档与服务协议', summary: 's', concepts: [{ id: 'agree', title: '服务协议', by: [], order: 1, definition: 'd', source: 'x' }, { id: 'file', title: '档案', by: [], order: 2, definition: 'd', source: 'x' }],
    external: [], edges: [{ id: '1', from: 'agree', to: 'file', label: '签了记进档案', by: ['照护伙伴'] }, { id: '2', from: 'file', to: 'agree', label: '档案上写着协议号', by: ['老人'] }] }
  d.OPEN = { '样例系统/module/g6': 1 }
  return d
})()
const DOCS = { CONTEXTS: ['样例系统'], OPEN: {}, BIZ: { '样例系统': {
  MAP: { topics: [{ id: 'g6', title: '服务发生与扣费', c: 2, x: 0, y: 0, does: ['录'], concepts: ['外部发票'] }, { id: 'g2', title: '建档与服务协议', c: 1, x: 1, y: 0, does: ['签'], concepts: ['服务协议'] }], edges: [] },
  CONCEPTS: { g6: { topic: 'g6', title: '服务发生与扣费', summary: 's',
    concepts: [['inv', '外部发票'], ['reimb', '报销'], ['exp', 'Expense'], ['flow', '流转记录'], ['rec', '服务记录'], ['one', '一对一'], ['grp', '群']].map(([id, title], i) => ({ id, title, by: ['照护伙伴'], order: i + 1, definition: 'd', source: 'x' })),
    external: [{ id: 'agree', title: '服务协议', topic: 'g2' }, { id: 'carer', title: '照护伙伴', topic: '共享内核' }],
    edges: [['inv', 'exp', 1], ['reimb', 'exp', 1], ['inv', 'flow', 1], ['reimb', 'flow', 1], ['exp', 'rec'], ['agree', 'reimb'], ['carer', 'one'], ['carer', 'grp'], ['one', 'grp']]
      .map(([from, to, tree], i) => ({ id: String(i + 1), from, to, label: '线' + (i + 1), ...(tree ? { tree: true } : { by: ['照护伙伴'] }) })) } },
  FLOWS: [] } } }
// 答的时候 post 出去的 body 记下来看（不真发）
global.fetch = (u, o) => { global.__posted = JSON.parse(o.body); return new Promise(() => {}) }
// 一排三个主题（主区放不下）；一个主题只有一个自己的概念、虚框大多只连虚框（照沟通 app 的 a2 搭的）
const ROW3 = { CONTEXTS: ['沟通 app', '共享内核'], OPEN: {}, BIZ: { '沟通 app': {
  MAP: { topics: ['聊天与群', '看她的档案、计划、钱和月结单', '传收据、审收据'].map((title, i) => ({ id: 'a' + (i + 1), title, c: 3 + i, x: i, y: 0, does: ['老人和家属在 app 里看她批了哪一级哪些服务，照护伙伴看到的是同一份', '月结单出了收到一条通知，点开看'], concepts: ['一', '二'] })),
    edges: [{ from: 'a1', to: 'a2', label: '开进 app 的老人和她点头的家属才看得到' }, { from: 'a3', to: 'a2', label: '批了的收据进样例系统' }] },
  CONCEPTS: { a2: { topic: 'a2', title: '看她的档案', summary: 's', concepts: [{ id: 'notice', title: '月结单通知', by: ['老人'], order: 1, definition: 'd', source: 'x' }],
    external: [['file', 'g2'], ['notice-doc', 'g1'], ['plan', 'g1'], ['careplan', 'g5'], ['fund', 'g4'], ['bal', 'g4'], ['stmt', 'g7'], ['detail', 'g7']].map(([id, topic]) => ({ id, title: id, topic, context: '样例系统' }))
      .concat([{ id: 'old', title: '老人', topic: '共享内核' }, { id: 'fam', title: '家属', topic: '共享内核' }]),
    edges: [['old', 'file'], ['file', 'notice-doc'], ['file', 'plan'], ['old', 'careplan'], ['fund', 'bal', 1], ['old', 'bal'], ['stmt', 'notice'], ['notice', 'fam'], ['stmt', 'detail', 1], ['old', 'fam']]
      .map(([from, to, tree], i) => ({ id: String(i + 1), from, to, label: '线' + (i + 1) + '的说明', ...(tree ? { tree: true } : { by: ['老人'] }) })) } },
  FLOWS: [] } } }
// 上下文地图：两个上下文之间 8 条来往（照 sample-care 搭的），样例系统「管什么」一长句
const CX8 = { CONTEXTS: ['样例系统', '沟通 app', '共享内核'], OPEN: {}, BIZ: {}, USES: { c1: ['老人', '家属', '照护伙伴'], c2: ['老人', '家属', '照护伙伴'] }, PROGRESS: {},
  PROJECT: { name: 'AgedCareProvider', kernel: { concepts: ['老人', '家属', '照护伙伴'] }, contexts: [
    { id: 'c1', name: '样例系统', c: 2, role: '管一位老人从评估批下来到月结与申报的全程：建档签协议、记名下的基金、排照护计划与预算、录每一笔服务并算政府补贴与共付、出月结单、向 Services Australia 申报并对付款单' },
    { id: 'c2', name: '沟通 app', c: 3, role: '老人/家属和照护伙伴在手机上聊天、看余额和计划、做简单操作' }] },
  EDGES: [['c1', 'c2', '事件', '服务协议签了'], ['c2', 'c1', '查询', '她的照护伙伴是谁、照护伙伴名下有哪几位老人'], ['c2', 'c1', '查询', '她的档案'], ['c2', 'c1', '查询', '她现在的照护计划'],
    ['c2', 'c1', '查询', '她名下每笔基金的余额'], ['c2', 'c1', '事件', '收据批了'], ['c1', 'c2', '事件', '月结单出了'], ['c2', 'c1', '查询', '她的一份月结单']].map(([from, to, kind, name]) => ({ from, to, kind, name })) }
const NUM = '([0-9.-]+)'
const cxCards = (s) => [...s.matchAll(new RegExp('<g class="(?:evt|qry)"><rect x="' + NUM + '" y="' + NUM + '" width="' + NUM + '" height="' + NUM + '"', 'g'))].map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] }))
const cxLines = (s) => [...s.matchAll(new RegExp('<g class="ed"><path d="M ' + NUM + ' ' + NUM + ' L ' + NUM + ' ' + NUM + '"', 'g'))].map((m) => ({ x1: Math.min(+m[1], +m[3]), x2: Math.max(+m[1], +m[3]), y: +m[2] }))
// 卡两两不重叠、上下至少隔 8；每张卡不压别的线（别的线的高度不落在卡的上下边之间）
const cardsClear = (s) => { const c = cxCards(s), l = cxLines(s)
  const apart = c.every((a, i) => c.every((b, j) => i === j || a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h + 8 <= b.y || b.y + b.h + 8 <= a.y))
  const offLines = c.every((a) => l.filter((x) => x.y >= a.y - 1 && x.y <= a.y + a.h + 1 && x.x1 < a.x + a.w && x.x2 > a.x).length === 1)
  return c.length === 8 && apart && offLines }
// 框里的字不截：「管什么」那几行连起来就是整句，最后一行在框里
const cxBox = (s, id) => { const m = s.match(new RegExp('<g class="sp[^"]*" data-cx="' + id + '"><rect x="' + NUM + '" y="' + NUM + '" width="' + NUM + '" height="' + NUM + '"[^]*?</g>')); return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4], html: m[0] } }
const boxText = (s, id, role) => { const b = cxBox(s, id); if (!b) return false
  const lines = [...b.html.matchAll(new RegExp('<text class="d" x="' + NUM + '" y="' + NUM + '">([^<]*)</text>', 'g'))]
  const bare = (t) => t.split(' ').join('')   // 折行处的空格会被去掉，比的时候都不算空格
  return bare(lines.map((m) => m[3]).join('')) === bare(role) &&lines.every((m) => +m[2] + 4 <= b.y + b.h) }
// 工作台注入的两个上下文：样例系统、沟通 app；沟通 app 的概念图连着样例系统的主题、共享内核，还有一个主题号跟本上下文撞上的；沟通 app 里还留着一份旧写法的流程文件
const TWO = { CONTEXTS: ['样例系统', '沟通 app', '共享内核'], OPEN: {},
  WB: { base: '/sample-care', project: '养老', pages: ['业务', '界面'] },
  BIZ: {
    '样例系统': { MAP: { topics: [{ id: 'g1', title: '评估与通知书', c: 2, x: 0, y: 0, does: ['评估批下来'], concepts: ['通知书'] }], edges: [] },
      CONCEPTS: { g1: { topic: 'g1', title: '评估与通知书', summary: 's', concepts: [{ id: 'n', title: '通知书', order: 1, definition: 'd', source: 'x' }], external: [], edges: [] } }, FLOWS: [] },
    '沟通 app': { MAP: { topics: [{ id: 'a1', title: '聊天与群', c: 3, x: 0, y: 0, does: ['一对一聊'], concepts: ['消息'] }], edges: [] },
      CONCEPTS: { a1: { topic: 'a1', title: '聊天与群', summary: 's', concepts: [{ id: 'msg', title: '消息', order: 1, definition: 'd', source: 'x' }],
        external: [{ id: 'notice', title: '通知书', topic: 'g1', context: '样例系统' }, { id: 'old', title: '老人', topic: '共享内核' }, { id: 'x', title: '撞号的', topic: 'a1', context: '样例系统' }],
        edges: [{ id: '1', from: 'notice', to: 'msg', label: '通知书到了发一条' }, { id: '2', from: 'old', to: 'msg', label: '她发的' }, { id: '3', from: 'msg', to: 'x', label: '撞号' }] } },
      FLOWS: [{ file: '01-x', title: '聊一句：老人发一句', summary: 's', parties: [{ id: 'o', title: '老人' }, { id: 'c', title: '照护伙伴' }],
        steps: [{ id: '1', from: 'o', to: 'c', title: '发一句', asks: [
          { id: 'a-1', q: '能发语音吗？', lean: '能', options: ['能', '不能'], by: 'UI 设计', screen: 'N-01/notice' },
          { id: 'a-2', q: '能撤回吗？', by: 'UI 设计', screen: 'N-02/zz' }] }] }] } } }
// ---- 主题页（一个主题的「业务」那一页）用的 ----
// 主区、开着的窗口各自的内容；主题页的某一块（从它的开头到下一块之前）
const mainHtml = (s) => s.split('\n<!--biz-->\n')[0]
const shell = (s) => s.split('\n<!--shell-->\n')[1] ?? ''
const popup = (s) => (s.split('<!--pop-->\n')[1] ?? '').split('\n<!--ml-->\n')[0]
// 多级页面的三栏和画布：业务、系统功能、成员、画布
const mlPart = (s, k) => ((s.split('\n<!--ml-->\n')[1] ?? '').split('<!--' + k + '-->')[1] ?? '').split('\n<!--')[0]
const mlBiz = (s) => s.split('\n<!--biz-->\n')[1].split('\n<!--pop-->\n')[0], mlFn = (s) => mlPart(s, 'col-fn'), mlMem = (s) => mlPart(s, 'col-mem'), mlCanvas = mainHtml
const secOf = (s, k) => { const m = mainHtml(s), a = m.indexOf('<div class="sec', Math.max(0, m.indexOf('data-sec="' + k + '"') - 40)), b = m.indexOf('<div class="sec', a + 10); return m.indexOf('data-sec="' + k + '"') < 0 ? '' : m.slice(a, b < 0 ? undefined : b) }
const count = (s, t) => s.split(t).length - 1
// 断言要改动注入的数据时，给它一份抄出来的，改动不带到后面的断言里
const fresh = (d) => JSON.parse(JSON.stringify(d))
// 模拟点一下、按一下键：页面挂在 main、窗口、document 上的处理函数照样跑；at 造一个「点中了什么」的目标
const fire = (list, ev) => (list ?? []).forEach((f) => f(ev))
const at = (map) => ({ closest: (q) => map[q] ?? null })
// 概念图那些条目用的两份概念文件（旧写法主题的概念文件，一个主题一份）：样例里 g2、g5 现在都是新写法的主题、没有概念文件，这两份只放在这里。
// 看概念图画法的条目，页面画第一遍之前先把这两份放进去，并把 g2、g5 换成旧写法的主题（只留主题号和名字），这样 #concepts/g2 画的是概念文件
const G2PURC = {"topic":"g2","title":"参与者档案与她名下的钱","summary":"这一块管两件事：注册服务方替老人留的档案，和政府开在她名下、替她保管的钱。评估批了什么、她跟哪家签了协议、共付比例多少，都记在档案上；后面每一笔钱怎么花、怎么报都照着来。","concepts":[{"id":"file","title":"参与者档案","by":["注册服务方"],"order":1,"fields":[{"title":"My Aged Care 编号","note":"政府给每位老人编的号，申报和扣款都按它认人。","for":"p-1.1","why":"申报和扣款都按这个编号找到她名下的账户。"},{"title":"决定通知书","ref":"决定通知书","topic":"评估与分资金","note":"这份档案是照哪一份决定通知书建立的。","for":"p-2.1","why":"她批到了什么以这一份为准，要查得到照的是哪一份。"},{"title":"批到的分级和路径","ref":"批到的分级和路径"},"签了的服务协议",{"title":"批了的服务类型","ref":"服务类型","topic":"服务清单","note":"支持计划批给她的那几类服务，基金只能买这几类。","for":"p-2.1","why":"开哪几个账户、能扣哪一类服务的钱，都照它。"},"共付比例",{"title":"分到的资金","note":"哪天分到资金，分到的是全额还是一部分。","for":"p-1.1","why":"分到多少钱、从哪天起可以用，要查得到。"},"建档日期",{"title":"她在哪一段","note":"档案走到了哪一步，见它的状态转换。","for":"p-2.2","why":"看一眼档案就知道她签没签协议、分没分到资金。"}],"definition":"注册服务方从老人第一次联系起替她留的一份记录：批了哪一级、哪条路径、允许的服务类型、共付比例、她在哪一段。","source":"手册 v4.4 §3 Participant；§6.6 行 562–568"},{"id":"level","title":"批到的分级和路径","order":1,"fields":[{"title":"分级","for":"p-2.1","why":"分到多少钱照这一级算。"},{"title":"路径","for":"p-2.1","why":"批了哪条路径，就多开哪一个账户。"}],"definition":"决定通知书上批给她的那一级和那条路径。建档时照通知书记进档案，以后每季分多少钱照这一级算。","source":"§6.6 行 562–568"},{"id":"signed","title":"签了的服务协议","order":2,"fields":[{"title":"签的协议","ref":"服务协议","topic":"服务方与协议","note":"她签的是哪一份服务协议。","for":"p-2.2","why":"看档案就知道她签的是哪一份。"},{"title":"签约日期","for":"p-2.2","why":"看档案就知道她是哪天签的。"}],"definition":"档案上记着的一笔：她跟注册服务方签的是哪一份服务协议、哪天签的。","source":"§7.1 行 676"},{"id":"fund","title":"她名下的基金","by":["Services Australia"],"order":2,"definition":"政府开在老人名下、替她保管的钱。持续服务按分级每季一笔；批了辅助技术、家居改造、复健、临终的各多一笔。","source":"§9.2 行 1290"},{"id":"acct","title":"基金账户","order":3,"fields":[{"title":"她名下的基金","ref":"她名下的基金","note":"这个账户是从哪一笔基金里分出来的。","for":"p-1.1","why":"账户上的钱查得到是哪一笔基金分来的。"},{"title":"服务类型","ref":"服务类型","topic":"服务清单","note":"这个账户只能买这一类服务。","for":"p-1.2","why":"扣款时照它找到该扣的那一个账户。"},{"title":"余额","ref":"余额"}],"definition":"一笔基金一个账户，只能买她批了的服务类型；申报行按她的编号从对应的账户扣。","source":"§9.2 行 1290；申报格式 v1.14 第 4 节第 9 项"},{"id":"bal","title":"余额","order":3,"definition":"基金账户里还剩多少钱（澳元）。分到资金时记上，每扣一笔就减一笔。","source":"§9.2 行 1290"}],"external":[{"id":"notice","title":"决定通知书","topic":"g1"},{"id":"plan","title":"支持计划","topic":"g1"},{"id":"letter","title":"分资金的信","topic":"g1"},{"id":"agree","title":"服务协议","topic":"g3"},{"id":"cp","title":"照护计划与预算","topic":"g3"},{"id":"claim","title":"申报行","topic":"g5"}],"edges":[{"id":"1","from":"notice","to":"file","label":"写着她批了哪一级、哪条路径","by":["照护伙伴"],"source":"§6.6 行 563–568"},{"id":"2","from":"plan","to":"file","label":"批了她能用的服务类型","source":"§6.5 行 549–556"},{"id":"3","from":"letter","to":"fund","label":"分到资金那天起，钱开在她名下","source":"§6.8.1 行 597–624"},{"id":"4","from":"agree","to":"file","label":"签了协议、报了入场记进档案","by":["注册服务方"],"source":"§7.1 行 676"},{"id":"5","from":"file","to":"fund","label":"名下有几笔，通知书定的","by":["Services Australia"],"source":"§9.2 行 1290"},{"id":"6","from":"fund","to":"acct","label":"一笔一个账户","tree":true},{"id":"7","from":"file","to":"cp","label":"照护伙伴照档案替她排","by":["照护伙伴"],"source":"§8.5 行 992"},{"id":"8","from":"claim","to":"acct","label":"写她的编号，从账户扣","source":"申报格式 v1.14 第 4 节第 9 项"},{"id":"9","from":"file","to":"level","label":"记着她批到哪一级、哪条路径","tree":true},{"id":"10","from":"file","to":"signed","label":"记着她签了哪一份","tree":true},{"id":"11","from":"acct","to":"bal","label":"账户里还剩多少","tree":true}]}
const G5PURC = {"topic":"g5","title":"服务发生与申报","summary":"这一块管做了的服务怎么留下记录、怎么报给政府：每一次服务记成一条服务记录，外面开来的发票先登记、核对；照服务记录写申报行，月底汇总成月结单发给老人。","concepts":[{"id":"inv","title":"发票行","by":["照护伙伴"],"order":1,"fields":[{"title":"发票号","note":"这一行在哪一张发票上。","for":"p-2.2","why":"查的时候找得到这一行是外部服务方开来的哪一张发票上的。"},{"title":"服务项","for":"p-1.2","why":"核对的时候照它看这项服务在不在老人签的服务协议里。"},{"title":"数量","for":"p-2.1","why":"核对无误以后照它记下做了多少。"},{"title":"金额","for":"p-2.1","why":"核对无误以后照它记下这一次服务多少钱。"},{"title":"状态","note":"等着核对，或者核对过了，见它的状态转换。","for":"p-2.2","why":"核对过的发票行才算数，核对没核对要看得出。"}],"definition":"外部服务方开来的发票上的一行，对着一次服务。先登记下来，核对无误才记成服务记录。","source":"手册 v4.4 §10.3 行 1512"},{"id":"rec","title":"服务记录","by":["照护伙伴"],"order":1,"fields":[{"title":"老人","ref":"参与者档案","topic":"参与者档案与她名下的钱","note":"这一次服务是给哪一位老人做的。","for":"p-2.1","why":"每一次服务都说得清是给哪一位老人做的。"},{"title":"日期","note":"这一次服务是哪天做的。","for":"p-2.1","why":"每一次服务都说得清是哪天做的，月结单也照它算这一条属于哪个月。"},{"title":"服务项","ref":"服务","topic":"服务清单","note":"做的是服务清单上的哪一项。","for":"p-1.2","why":"照它看这项服务在不在她签的服务协议里，申报时照它定服务类型。"},{"title":"数量","for":"p-2.1","why":"这一次服务做了多少要留下来。"},{"title":"金额","for":"p-1.1","why":"申报的金额照它写。"},{"title":"做服务的人","note":"自己的工作者，或者外部服务方。"},{"title":"凭据","ref":"凭据"},{"title":"状态","note":"等着申报，或者已申报，见它的状态转换。","for":"p-1.1","why":"一条服务记录只写成一行申报行，报过没报过要看得出。"}],"definition":"做了一次服务记一条：哪天、哪项服务、做了多少、多少钱。申报、扣款和月结单都从它开始。","source":"手册 v4.4 §10.1 行 1466"},{"id":"proof","title":"凭据","order":2,"fields":[{"title":"凭据的种类","note":"发票上的一行，或者老人交来的收据。","for":"p-2.2","why":"查的时候先知道该去找发票还是找收据。"},{"title":"发票行","ref":"发票行","note":"照发票记下的，写它对着发票上的哪一行。","for":"p-2.2","why":"外部服务方做的服务，指得出它的依据是哪一行。"},{"title":"收据","note":"照收据记下的，写它对着老人交来的哪一张收据。","for":"p-2.2","why":"老人先付的服务，指得出它的依据是哪一张收据。"}],"definition":"一条服务记录是照什么记下的：发票上的哪一行，或者老人交来的哪一张收据。自己的工作者做的服务没有凭据。","source":"手册 v4.4 §10.3 行 1520"},{"id":"cm","title":"照护管理记录","by":["照护伙伴"],"order":2,"fields":[{"title":"老人","ref":"参与者档案","topic":"参与者档案与她名下的钱","note":"这一次照护管理是替哪一位老人做的。","for":"p-2.3","why":"查得到替每一位老人做了哪几次照护管理。"},{"title":"日期","for":"p-2.3","why":"看得出这个月做没做。"},{"title":"做了多久","note":"这一次花的时间，按分钟记。","for":"p-2.3","why":"看得出这个月一共做了多久。"},{"title":"做了什么","for":"p-2.3","why":"查的时候说得清这一次替她办了什么。"}],"definition":"照护伙伴替老人做一次照护管理记一条：哪天、做了多久、做了什么。","source":"手册 v4.4 §8.4 行 960"},{"id":"claim","title":"申报行","by":["财务"],"order":1,"fields":[{"title":"服务记录","ref":"服务记录","note":"这一行申报的是哪一条服务记录。","for":"p-1.1","why":"报上去的每一行都对得上一次真做了的服务。"},{"title":"老人的编号","note":"她的 My Aged Care 编号，政府按它从她名下扣款。","for":"p-1.3","why":"审核通过以后按这个编号找到她名下的账户扣款。"},{"title":"服务类型","for":"p-1.3","why":"审核通过以后从对着这一类服务的账户扣款。"},{"title":"申报的金额","for":"p-1.1","why":"报的钱数和那一条服务记录上的一样。"},{"title":"状态","for":"p-1.3","why":"看得出这一行是通过了、被退回了，还是已经扣了款。"},{"title":"退回的原因","note":"被政府退回的申报行才有。","for":"p-1.3","why":"被退回的要看得到原因，才能改了重新报。"}],"definition":"向政府申报的一行，对着一条服务记录。报上去以后政府审核，通过了才从老人名下的基金账户扣款，被退回的改了重新报。","source":"申报格式 v1.14 第 4 节"},{"id":"stmt","title":"月结单","by":["财务"],"order":2,"fields":[{"title":"老人","ref":"参与者档案","topic":"参与者档案与她名下的钱","note":"这一份月结单是出给哪一位老人的。","for":"p-3.1","why":"每位老人看到的是她自己的那一份。"},{"title":"月份","for":"p-3.1","why":"一个月出一份，看得出是哪一个月的。"},"合计"],"definition":"每月给老人的一份清单，列着这个月的服务和花的钱。出了以后留着，老人照它付自己该付的钱。","source":"手册 v4.4 §11.2 行 1630"},{"id":"line","title":"月结单明细","order":3,"fields":[{"title":"对着哪一条记录","note":"这一行列的是哪一条服务记录，或者哪一条照护管理记录。","for":"p-3.1","why":"老人看得到这一行是哪一次服务。"},{"title":"金额","for":"p-3.1","why":"老人看得到这一项花了多少钱。"}],"definition":"月结单上的一行：这个月的一条服务记录，或者一条照护管理记录，带着金额。","source":"手册 v4.4 §11.2 行 1634"}],"external":[{"id":"list","title":"服务清单","topic":"g4"},{"id":"agree","title":"服务协议","topic":"g3"},{"id":"acct","title":"基金账户","topic":"g2"}],"edges":[{"id":"1","from":"rec","to":"proof","label":"照哪一份凭据记下的","tree":true},{"id":"2","from":"stmt","to":"line","label":"一条记录列一行","tree":true},{"id":"3","from":"inv","to":"rec","label":"核对无误的一行记成一条","by":["照护伙伴"]},{"id":"4","from":"rec","to":"claim","label":"一条写成一行，报给政府","by":["财务"]},{"id":"5","from":"rec","to":"stmt","label":"按月汇总"},{"id":"6","from":"cm","to":"stmt","label":"这个月的照护管理也列上"},{"id":"7","from":"list","to":"rec","label":"做的是清单上的哪一项，照它查"},{"id":"8","from":"agree","to":"inv","label":"核对这项服务在不在她签的协议里"},{"id":"9","from":"claim","to":"acct","label":"审核通过的一行，从她的账户扣"}]}
const PRE = "SAMPLE_MODULES.g2 = { topic: 'g2', title: '参与者档案与她名下的钱' }; SAMPLE_MODULES.g5 = { topic: 'g5', title: '服务发生与申报' }; SAMPLE_CONCEPTS.g2 = fresh(G2PURC); SAMPLE_CONCEPTS.g5 = fresh(G5PURC); "
const NEW = '以下的断言看新写法的主题：样例照页面里写死的，不换'
// ---- 新写法的主题用的 ----
// 开着的窗口，从下到上
const winKeys = (p) => [...p.matchAll(/<div class="wn" data-win="([^"]+)"/g)].map((m) => m[1]).join()
// sample/ 里样板主题合成的一份：和工作台合的一样（lib/project.js 的 themes()：问题/<主题>/ 的几个文件、答案/应用层/<主题>.json 顶层的键并在一起，
// 待定放在 asks 里，成员、领域服务只放这个主题用到的，带 folder: true）；人留的留言不放进写死的样例
const themeOf = (t) => { const o = { ...require('../../lib/project.js').themes(`${__dirname}/../../sample/上下文/样例系统/业务`).find((x) => x.topic === t).data }; delete o.comments; return o }
const G2NEW = themeOf('g2'), G5NEW = themeOf('g5')
// g2 没答的待定有几条；带着两条留言的一份（一条没处理、一条处理过带着角色回的话）
const G2ASKS = G2NEW.asks.filter((a) => !a.answer).length
const CMS = () => LIVE2((d) => { d.BIZ['样例系统'].MODULES.g2.comments = [{ id: 'cm-1', about: { goal: 'g-1' }, text: '这一句太口语', at: '2026-12-02 10:00' }, { id: 'cm-2', about: { topic: true }, text: '主题的名字要改', at: '2026-12-02 10:05', done: { at: '2026-12-02 11:00', say: '改成了正式的说法' } }] })
// 旧写法的主题在这一页上只用得到主题号和名字。样例里没有旧写法的主题了，要看它的条目用这一份小的：单开时画第一遍之前放进写死的样例（OLDPRE），像工作台注入时放进 LIVE2
const OLDSTUB = { topic: 'g8', title: '旧写法的一个主题' }
const OLDTOPIC = { id: 'g8', title: '旧写法的一个主题', c: 3, x: 2, y: 1, does: ['还是一个主题一个文件', '等照新结构改写'], concepts: [] }
const OLDPRE = 'SAMPLE_MODULES.g8 = ' + JSON.stringify(OLDSTUB) + '; SAMPLE_MAP.topics.push(' + JSON.stringify(OLDTOPIC) + '); '
// 像工作台那样注入的一份：g2 是新写法的（每条没答的待定带着记号 s1、s2……），g8 是旧写法的；edit 可以再改一处
const LIVE2 = (edit) => { const d = { CONTEXTS: ['样例系统'], OPEN: { '样例系统/module/g2': 3 }, BIZ: { '样例系统': {
  MAP: { background: '背景', topics: [{ id: 'g2', title: '参与者档案与她名下的钱', c: 2, x: 0, y: 0, does: [], concepts: [] }, { id: 'g8', title: '旧写法的一个主题', c: 5, x: 1, y: 0, does: [], concepts: [] }], edges: [] },
  CONCEPTS: {}, FLOWS: [], MODULES: { g2: fresh(G2NEW), g8: fresh(OLDSTUB) } } } }
  d.BIZ['样例系统'].MODULES.g2.asks.forEach((a, i) => { a.sig = 's' + (i + 1) }); if (edit) edit(d); return d }
// 导出的一份（lib/export-page.js 给的数据带 EXPORT）：topic 给了就是只导一个主题的。WB2 是工作台里的：带 WB，右上角有「导出」
const EXP = (topic = null) => LIVE2((d) => { d.EXPORT = { at: '2026-12-01 09:30', project: '一个项目', context: '样例系统', topic, title: topic ? '参与者档案与她名下的钱' : null } })
const WB2 = () => LIVE2((d) => { d.WB = { project: '一个项目', pages: ['总览', '业务'], current: '业务', base: '/p', protos: [] } })
// 左边栏的样式所有页面用同一份，在 lib/shell.css 里；页面里不再有 nav.biznav 的规则
const SHELL_CSS = fs.readFileSync(require('path').join(__dirname, '..', '..', 'lib', 'shell.css'), 'utf8')
const TOPBAR = "els.canvas.innerHTML += '<!--top:' + els.topbar.innerHTML + '--><!--bar:' + (els.expbar ? els.expbar.innerHTML : '') + '-->'"
// 文件都还空着的主题：工作台把没写的键都补成空的
const EMPTY = { CONTEXTS: ['样例系统'], OPEN: {}, BIZ: { '样例系统': { MAP: { topics: [{ id: 'g2', title: '空的主题', c: 1, x: 0, y: 0, does: [], concepts: [] }], edges: [] }, CONCEPTS: {}, FLOWS: [],
  MODULES: { g2: { topic: 'g2', folder: true, title: '空的主题', goals: [], flows: [], commands: [], queries: [], handlers: [], 'scheduled-sys-jobs': [], events: [], members: [], services: [], mapping: { goals: [], constraints: [] }, asks: [] } } } } }
// 旁边旧写法的只读页面：把它的脚本照样跑一遍，交回主区和左边栏
const OLDHTML = fs.readFileSync(`${__dirname}/旧写法.html`, 'utf8')
const OLDSCRIPT = OLDHTML.slice(OLDHTML.indexOf('<script>') + 8, OLDHTML.lastIndexOf('</script>'))
const runOld = (hash, data, tail = '') => { const w = global.window, h = global.location.hash
  global.window = { addEventListener() {}, DATA: data }; global.location.hash = hash
  for (const k of Object.keys(els)) delete els[k]; for (const k of Object.keys(docOn)) delete docOn[k]
  try { eval(OLDSCRIPT + '\n' + tail + '\n'); return { main: els.main.innerHTML, nav: els.nav.innerHTML } } finally { global.window = w; global.location.hash = h } }
// ---- 做不做和先后用的 ----
// 单开时页面上这一份（DEC.items）、表里一行一行的键和样子（do 做、un 还没定、re 再看、no 不做）、事项画布最上面那一行
const DECOUT = "els.canvas.innerHTML += '<!--dec:' + JSON.stringify(DEC ? DEC.items : null) + '-->'"
const decItems = (s) => JSON.parse((mainHtml(s).match(/<!--dec:(.*?)-->/) ?? [])[1] ?? 'null')
const decTbl = (s) => [...mainHtml(s).matchAll(/<tr class="(\w+)" data-dec-row="([^"]+)">/g)].map((m) => m[2] + ':' + m[1]).join()
const decBarOf = (s) => (mainHtml(s).match(/<div class="decbar"[\s\S]*?<\/div>/) ?? [''])[0]
// 按做不做的三个按钮、上移下移；改先后的数、为什么那一格
const DECBTN = (key, ds) => "fire(els.main.on.click, { target: at({ 'button[data-dec-key]': { dataset: " + JSON.stringify({ decKey: key, ...ds }) + " } }) });"
const DECIN = (key, ds, value) => "fire(els.main.on.change, { target: at({ 'input[data-dec-key]': { dataset: " + JSON.stringify({ decKey: key, ...ds }) + ", value: " + JSON.stringify(value) + " } }) });"
// 工作台上：按了以后发 做不做 出去，后端回 resp；记下发出去的几次。假的 fetch 当场就回（不等下一轮），断言里看得到回来以后画的
const DECFETCH = (resp) => "global.__decPosts = []; { const sync = (v) => ({ then: (f) => sync(f(v)) }); global.fetch = (u, o) => { global.__decPosts.push({ u, body: JSON.parse(o.body) }); return sync({ json: () => (" + JSON.stringify(resp) + ") }) } };"
const FETCH0 = global.fetch
// 样板 sample/ 那一份做不做和先后
const DECFILE = JSON.parse(fs.readFileSync(`${__dirname}/../../sample/做不做和先后.json`, 'utf8'))
// 往写死的 g5 里放一个只列了的业务事项：只写了 name、desc、scene、source
const LISTED = { id: 'g-4', name: '服务投诉的受理', desc: '老人和家属对服务的每一次投诉，都有人接住、有回音', scene: '李桂芳女士的女儿打电话来说，周二的上门洗澡没人来，也没人通知。因此要求：每一次投诉都记下来；三天之内有人回电话', source: '原料《服务协议》第九条' }
const LISTEDPRE = 'SAMPLE_MODULES.g5.goals.push(' + JSON.stringify(LISTED) + '); '
const cases = [
  ['#map', (s) => s.includes('<svg') && s.includes('参与者档案与她名下的钱')],
  ['#concepts/g2', (s) => s.includes('<svg') && s.includes('class="stub"') && s.includes('class="nd"')],
  ['#concepts/g2', (s) => s.includes('class="side"') && s.includes('出处：'), "selected = 'file'; render()"],
  ['#concepts/g1', (s) => s.includes('还没写')],
  ['#聊天 app/map', (s) => s.includes('还没整理') && mlBiz(s).includes('<div class="tr off on" style="--d:0"><span class="tri"></span><a class="nm" data-go="x:none:聊天 app"><b>聊天 app</b></a><small>这个业务模块的业务还没有画</small></div>')],
  // 共享内核：「业务」一栏里排在各系统后面的一行，点了画布上列出共用的概念、哪个上下文用了哪几个
  ['#共享内核/kernel', (s) => s.includes('只在这里写一遍') && s.includes('<h3 class="msh">共用的概念<small>4 个</small></h3>') && s.includes('照护伙伴') && s.includes('哪个上下文用了哪几个') && mlBiz(s).includes('<div class="tr on" style="--d:0"><span class="tri"></span><a class="nm" data-go="x:kernel"><b>共享内核</b></a>')],
  // 「业务」一栏的树根：一个上下文一行系统，一打开都展开着；共享内核排在各系统后面，「旧写法」那一组在最下面
  ['#map', (s) => { const b = mlBiz(s); return b.includes('data-tg="sys:样例系统" title="收起">▾</span>') && b.includes('data-tg="sys:排版系统" title="收起">▾</span>') && b.lastIndexOf('data-go="sys:') < b.indexOf('data-go="x:kernel"') && b.indexOf('data-go="x:kernel"') < b.indexOf('data-tg="x:oldg"') && !b.includes('上下文地图') && !b.includes('全局图') }],
  // 什么都没选：画布画上下文地图，标题下面一行灰字说这一页怎么用（只有这一屏上写），「业务」一栏没有一行亮着，「系统功能」「成员」两块说一句选中了才列
  ['#cxmap', (s) => s.includes('<h2 class="ttl">上下文地图</h2>') && s.includes('<p class="howto">怎么用：左边栏的一棵树是业务本身') && s.includes('class="diagram cxmap"') && s.includes('class="kn"') && s.includes('协议已签') && s.includes('<td class="n">共享内核</td>') && !mlBiz(s).includes('class="tr on"') && !/class="tr off[^"]* on"/.test(mlBiz(s)) && mlFn(s).includes('选中一个业务模块、一个业务主题或者它下面的一级') && mlMem(s).includes('选中一个业务模块、一个业务主题或者它下面的一级')],
  ['#cxmap', (s) => s.includes('class="sp sel"') && s.includes('<tr class="sel" data-cx="care">'), "selected = 'care'; render()"],
  // 排版：画出来的矩形不出画布
  ['#map', inBounds],
  ['#concepts/g2', inBounds],
  // 没答的条数标在「业务」一栏那一行后面：只数新写法主题的待定。单开的样例里（这一段把 g2 换成了旧写法的主题）一条都没有；工作台注入 DATA.OPEN 时系统那一行照它算
  ['#map', (s) => !mlBiz(s).includes('<i class="bdg"')],
  ['#map', (s) => mlBiz(s).includes('<i class="bdg" title="这个业务模块里还没答的待定 7 条">7</i>'), '', { OPEN: { '样例系统/module/g2': 7, '聊天 app/module/y': 5 } }],
  // 「旧写法」那一组：只有旧写法才有的概念图（概念文件）、流程文件收在这里，默认收起，写着各有几份；选中的在它里面时展开着、那一行亮
  ['#map', (s) => mlBiz(s).includes('<span class="tri" data-tg="x:oldg" title="展开">▸</span><span class="nm" data-tg="x:oldg"><b>旧写法</b></span><small>概念图 3 份</small>') && !mlBiz(s).includes('x:concepts:') && !mlBiz(s).includes('流程文件') && !mlBiz(s).includes('x:old:样例系统/flow/')],
  // 地址直接指着一份概念图：画布上照旧画它；「旧写法」那一组里的行是新开一页的链接，不会亮，那一组也不自己展开
  ['#concepts/g2', (s) => mlBiz(s).includes('data-tg="x:oldg" title="展开">▸</span>') && !mlBiz(s).includes('class="tr on"') && !mlBiz(s).includes('x:concepts:') && mainHtml(s).includes('<span>概念</span>')],
  // 点「旧写法」那一行：展开，列出每个上下文的概念图
  ['#map', (s) => mlBiz(s).includes('<div class="tr" style="--d:2"><span class="tri"></span><a class="nm" href="旧写法.html#样例系统/concepts/g2" target="_blank" rel="noopener" title="旧写法：点了在浏览器新开一页，打开只读的旧页面">参与者档案与她名下的钱</a>') && mlBiz(s).includes('<a class="nm" href="旧写法.html#排版系统/concepts/p1" target="_blank" rel="noopener" title="旧写法：点了在浏览器新开一页，打开只读的旧页面">') && mlBiz(s).includes('<span class="nm">排版系统 · 概念 · 按主题</span>') && !mlBiz(s).includes('/flow/') && !mlBiz(s).includes('x:concepts:') && !mlBiz(s).includes('x:old:'), "fire(els.main.on.click, { target: at({ '.ml': {}, '[data-tg]': { dataset: { tg: 'x:oldg' } } }) })"],
  // ---- 多个上下文 ----
  // 单开的样例有两个上下文画了业务：两个系统同时展开着，各列各的主题
  ['#map', (s) => mlBiz(s).includes('<a class="nm" href="旧写法.html#样例系统/module/g2" target="_blank" rel="noopener" title="旧写法：点了在浏览器新开一页，打开只读的旧页面">') && mlBiz(s).includes('<a class="nm" data-go="sys:排版系统"><b>排版系统</b></a>') && mlBiz(s).includes('<span class="nm">申报表排版</span>')],
  // 地址带上下文：画布画排版系统那一级（背景、主题的卡片、全局图），「业务」一栏它那一行亮
  ['#排版系统/map', (s) => s.includes('<h2 class="ttl">排版系统</h2>') && s.includes('<h3 class="msh">全局图') && s.includes('申报表排版') && !mainHtml(s).includes('参与者档案与她名下的钱') && mlBiz(s).includes('<div class="tr on" style="--d:0"><span class="tri" data-tg="sys:排版系统" title="收起">▾</span>')],
  ['#排版系统/map', inBounds],
  // 跨上下文的虚框：标题照自己的，小字标出处；不抛错
  ['#排版系统/concepts/p1', (s) => s.includes('>申报行</text>') && s.includes('样例系统 · g5 ›') && s.includes('共享内核 ›') && s.includes('data-cx="样例系统"') && s.includes('data-cx="共享内核"')],
  ['#排版系统/concepts/p1', inBounds],
  // 点虚框：别的上下文的跳到那边那张概念图，共享内核的跳共享内核那页，本上下文的照旧
  ['#排版系统/concepts/p1', (s) => s.includes('<!--h1:样例系统/concepts/g5-->') && s.includes('<!--h2:共享内核/kernel-->') && s.includes('<!--h3:排版系统/concepts/p1-->'),
    "openStub({ cx: '样例系统', g: 'g5' }); els.canvas.innerHTML += '<!--h1:' + location.hash + '-->'; openStub({ cx: '共享内核', g: '共享内核' }); els.canvas.innerHTML += '<!--h2:' + location.hash + '-->'; openStub({ g: 'p1' }); els.canvas.innerHTML += '<!--h3:' + location.hash + '-->'"],
  // 没画业务的上下文：还没画
  ['#聊天 app/map', (s) => s.includes('还没画') && mlBiz(s).includes('这个业务模块的业务还没有画')],
  // 地址里的主题号这个上下文没有：说一句，不抛错；旧的流程页的地址：说这一页不再画流程文件，不抛错
  ['#排版系统/concepts/g2', (s) => s.includes('排版系统 里没有主题 g2')],
  ['#排版系统/flow/01-老人注册', (s) => mainHtml(s).includes('流程文件（业务/流程/）是旧写法，这一页不再画它') && mainHtml(s).includes('排版系统 里没有流程文件 01-老人注册') && !mainHtml(s).includes('<iframe') && !mainHtml(s).includes('<svg')],
  // 工作台注入 BIZ：没写上下文的旧地址落到第一个上下文；空地址是什么都没选，画上下文地图
  ['#map', (s) => s.includes('评估与通知书') && !mainHtml(s).includes('聊天与群') && mlBiz(s).includes('<div class="tr on" style="--d:0"><span class="tri" data-tg="sys:样例系统"'), '', TWO],
  ['#concepts/g1', (s) => s.includes('评估与通知书') && s.includes('class="nd"') && !mlBiz(s).includes('class="tr on"'), '', TWO],
  ['', (s) => s.includes('<h2 class="ttl">上下文地图</h2>') && !mlBiz(s).includes('class="tr on"') && s.includes('<!--at:cxmap-->'), "els.canvas.innerHTML += '<!--at:' + view + '-->'", TWO],
  // 只有一个上下文的工作区（共享内核不算）：空地址一打开直接落到那个系统，画它的背景、主题的卡片和全局图；顶栏的「全局上下文地图」照旧去得了地图
  ['', (s) => mlCanvas(s).includes('<div class="cv"><h2 class="ttl">样例系统</h2>') && mlCanvas(s).includes('<div class="cards">') && mlCanvas(s).includes('<h3 class="msh">全局图') && !mlCanvas(s).includes('上下文地图</h2>') && mlBiz(s).includes('<div class="tr on" style="--d:0"><span class="tri" data-tg="sys:样例系统"') && s.includes('<!--at:样例系统/map-->'), "els.canvas.innerHTML += '<!--at:' + context + '/' + view + '-->'", LIVE2()],
  ['', (s) => mlCanvas(s).includes('<h2 class="ttl">上下文地图</h2>') && !mlBiz(s).includes('class="tr on"'), "fire(els.topbar.on.click, { target: at({ '[data-act]': { dataset: { act: 'home' } } }) })", LIVE2()],
  ['', (s) => mlCanvas(s).includes('<h2 class="ttl">样例系统</h2>') && !mlCanvas(s).includes('上下文地图</h2>'), '', LIVE2((d) => { d.CONTEXTS.push('共享内核') })],
  // 全局图上点一个旧写法的主题的框：在浏览器新开一页打开旧写法的只读页面，这一页选中的不动
  ['#样例系统/map', (s) => mainHtml(s).includes('<!--open:旧写法.html#样例系统/module/g2|_blank|sys:样例系统-->'), "{ let o = ''; window.open = (u, t) => { o = u + '|' + t }; fire(els.main.on.click, { target: at({ '.tp': { dataset: { g: 'g2' } } }) }); els.canvas.innerHTML += '<!--open:' + o + '|' + ML().state().SEL + '-->' }"],
  // 「系统功能」「成员」上下叠在画布左边的同一条里：这一条宽 235，竖着排，两块各占一半高（flex:1 1 0）、各自滚动，下面一块顶上一条分隔线；两块各自不再有自己的宽度
  ['#样例系统/map', () => /\.ml \.side2\{flex:none;width:235px;display:flex;flex-direction:column;min-height:0;/.test(html) && html.includes('.ml .side2 .col{flex:1 1 0;min-height:0;width:auto;border-right:0}') && html.includes('.ml .side2 .col+.col{border-top:')
    && !html.includes('#col-fn{width') && !html.includes('#col-mem{width') && !html.includes('.ml .cols .col.folded{width')],
  // 收起一块：这一块不再占一半（flex:none），里面的内容不显示，只剩标题行，标题行前面的箭头从朝下转成朝右；另一块照旧 flex:1，占满剩下的高度
  ['#样例系统/map', () => html.includes('.ml .side2 .col.folded{flex:none;overflow:hidden}') && html.includes('.ml .side2 .col.folded .cb{display:none}') && /\.ml \.side2 \.col \.ch i\.cf::before\{[^}]*transform:rotate\(45deg\)\}/.test(html) && /\.ml \.side2 \.col\.folded \.ch i\.cf::before\{[^}]*transform:rotate\(-45deg\)\}/.test(html)],
  // 两块都收起：整条收成 26 宽的窄条，两块的标题行竖着写名字（个数那些小字不显示），名字前面一个「›」，点名字展开那一块
  ['#样例系统/map', () => html.includes('.ml .side2.folded{width:26px}') && /\.ml \.side2\.folded \.col \.ch\{[^}]*font-size:0;writing-mode:vertical-rl;/.test(html) && html.includes('.ml .side2.folded .col .ch b{font-size:12px;') && html.includes('.ml .side2.folded .col .ch i.cf::before{content:"›";')],
  // 「系统功能」「成员」两块里的名字不截断，放不下就换行；左边栏的树照旧一行
  ['#样例系统/map', () => /\.ml \.cols \.col \.fi,\.ml \.cols \.col \.bi,\.ml \.cols \.col \.mi\{white-space:normal;align-items:flex-start\}/.test(html) && /\.ml \.cols \.col \.fi \.nm,[^{]*\{overflow:visible;text-overflow:clip;overflow-wrap:anywhere;/.test(html) && /\.ml \.tr[^{]*\{[^}]*white-space:nowrap\}/.test(html)],
  // 连线在排版定下来以后量：画完记下每张图的大小和格子的位置，看着画布和每张图（ResizeObserver），对不上就重画；「系统功能」「成员」收起、展开，画布出滚动条，字体后来才装好都走这一条
  ['#样例系统/map', () => html.includes('WIRE_RO ??= new ResizeObserver(wiresLater)') && html.includes("document.querySelectorAll('.mcg, .fl').forEach((g) => { g.dataset.wsig = wireSig(g); });\n  watchWires();") && html.includes("if (g.dataset.wsig !== wireSig(g)) stale = true") && html.includes('document.fonts.ready.then(')],
  // 从左到右的图：画布窄到中间的大框一行只排得下一格时（装图的那一层不到 900 宽），右边一列挪到图的下面、两个框并排，连线从大框的底边连下去；再窄（不到 560 宽）两个框上下排
  ['#样例系统/module/g5/c-3', () => /\.ml \.cgw[^{]*\{container-type:inline-size;/.test(html) && /@container \(max-width:900px\)\{\s*\.ml \.mcg[^{]*\{flex-wrap:wrap;[^}]*\}\s*\.ml \.cg-out[^{]*\{flex:1 1 100%;width:auto;flex-direction:row;[^}]*margin-left:198px\}\s*\.ml \.cg-out \.ob2[^{]*\{flex:1;min-width:0\}\s*\}/.test(html) && html.includes('if (outs.length && outs[0].t >= box.b - 2) outs.forEach((a, i) => {') && /@container \(max-width:560px\)\{\s*\.ml \.cg-out[^{]*\{flex-direction:column;[^}]*margin-left:0\}/.test(html)],
  // 注入的沟通 app：跨上下文虚框用那边主题的颜色、标出处；主题号撞上本上下文的不当成自己的、那边找不到主题就灰框；共享内核灰框
  ['#沟通 app/concepts/a1', (s) => s.includes('样例系统 · g1 ›') && s.includes('共享内核 ›') && s.includes('样例系统 · a1 ›') && s.includes('fill:var(--c2)') && (s.match(/class="nd/g) ?? []).length === 1 && (s.match(/class="stub"/g) ?? []).length === 3 && !mlBiz(s).includes('x:concepts:') && !mlBiz(s).includes('x:old:'), '', TWO],
  ['#沟通 app/concepts/a1', inBounds, '', TWO],
  // 工作区里还留着旧写法的流程文件：收在「旧写法」那一组里，一份一行，不带条数；点了在浏览器新开一页打开旁边旧写法的只读页面（工作台里是 <项目>/业务-旧写法，单开是旁边的 旧写法.html），上面说一句
  ['#沟通 app/map', (s) => mlBiz(s).includes('流程文件 1 份</small>') && !mlBiz(s).includes('<i class="bdg"'), '', TWO],
  ['#沟通 app/flow/01-x', (s) => mainHtml(s).includes('这一页不再画它') && mainHtml(s).includes('<a href="/sample-care/' + encodeURIComponent('业务-旧写法') + '#沟通 app/flow/01-x" target="_blank" rel="noopener">在浏览器新开一页，打开旧写法的只读页面</a>') && !mainHtml(s).includes('<iframe') && !mainHtml(s).includes('<svg') && !mlBiz(s).includes('class="tr on"'), '', TWO],
  ['#沟通 app/map', (s) => mlBiz(s).includes('<a class="nm" href="/sample-care/' + encodeURIComponent('业务-旧写法') + '#沟通 app/flow/01-x" target="_blank" rel="noopener" title="旧写法：点了在浏览器新开一页，打开只读的旧页面">'), "fire(els.main.on.click, { target: at({ '.ml': {}, '[data-tg]': { dataset: { tg: 'x:oldg' } } }) })", TWO],
  ['#样例系统/map', (s) => mlBiz(s).includes('流程文件 3 份</small>') && mlBiz(s).includes('<span class="nm">流程文件</span>') && mlBiz(s).includes('<a class="nm" href="旧写法.html#样例系统/flow/g6-01-报销" target="_blank" rel="noopener" title="旧写法：点了在浏览器新开一页，打开只读的旧页面">报销</a>') && mainHtml(s).includes('<h2 class="ttl">样例系统</h2>'), "fire(els.main.on.click, { target: at({ '.ml': {}, '[data-tg]': { dataset: { tg: 'x:oldg' } } }) })", STAGES],
  // ---- 排版：不截、不横着滚 ----
  // 全局图：一排三个主题放不下，蛇形折成两行（第三个在第二个正下方），画布不比主区宽
  ['#沟通 app/map', (s) => { const t = topics(s), by = Object.fromEntries(t.map((x) => [x.id, x])); return t.length === 3 && by.a1.y === by.a2.y && by.a3.y > by.a2.y && by.a3.x === by.a2.x && svgW(s) <= AVAIL && !/<svg[^>]*viewBox/.test(s) }, '', ROW3],
  ['#沟通 app/map', inBounds, '', ROW3],
  // 人排了好几排、又比主区宽的（样例三列两排）：整张等比缩到主区宽，带 viewBox
  ['#map', (s) => svgW(s) <= AVAIL && /<svg width="\d+" height="\d+" viewBox="0 0 \d+ \d+">/.test(s)],
  // 概念图：只连虚框的虚框挨着它连的那一头、同一侧。月结单（连进主题框）在左、明细行（它的下一层）紧贴在它正下方；
  // 老人只连别的虚框，放右边；它连的档案、计划、余额在它右边一列；档案连的两份文件再往右一列；基金和余额（上下层）同一列、余额在下；
  // 共享内核的老人、家属同一出处，同一列上下挨着；右边整片往上收，老人跟主题框齐平，不吊在下面
  ['#沟通 app/concepts/a2', (s) => { const p = stubs(s), f = grp(s), right = f.x + f.w
    return p.stmt.x < f.x && p.detail.x === p.stmt.x && p.detail.y > p.stmt.y && p.old.x > right && p.file.x > p.old.x && p.careplan.x === p.file.x && p.bal.x === p.file.x
      && p['notice-doc'].x > p.file.x && p.plan.x === p['notice-doc'].x && p.fund.x === p.bal.x && p.bal.y > p.fund.y && p.fam.x === p.old.x && p.fam.y > p.old.y && p.old.y < f.y + f.h && svgW(s) <= AVAIL }, '', ROW3],
  ['#沟通 app/concepts/a2', inBounds, '', ROW3],
  // ---- 线不穿过两端以外的框 ----
  // 两样单据并列在上、下一层两样在下；左边虚框连的那样单据排到左边，线直接进、不横穿另一样；同一层右边那个绕开左边那个
  ['#concepts/g6', (s) => { const n = Object.fromEntries([...s.matchAll(/<g class="nd[^"]*" data-n="([^"]+)"><rect x="([-\d.]+)" y="([-\d.]+)"/g)].map((m) => [m[1], { x: +m[2], y: +m[3] }]))
    return through(s) && n.inv.y === n.reimb.y && n.exp.y > n.inv.y && n.flow.y === n.exp.y && n.reimb.x < n.inv.x }, '', DOCS],
  ['#concepts/g6', inBounds, '', DOCS],
  ['#concepts/g2', through],
  ['#沟通 app/concepts/a1', through, '', TWO],
  ['#沟通 app/concepts/a2', through, '', ROW3],
  ['#排版系统/concepts/p1', through],
  // ---- 说明卡、角色标签不压框，也不叠别的卡 ----
  ['#concepts/g6', (s) => covers(s) && through(s), "document.getElementById('main').clientWidth = 1172; render()", G6NOW],
  ['#concepts/g6', (s) => covers(s) && through(s), '', G6NOW],
  ['#concepts/g6', covers, '', DOCS],
  ['#concepts/g2', covers],
  // 概念带对照表：图下面一张表，列名一行、一行一个 tr，缺的格补空、字照样转义；没带表的概念不画
  ['#concepts/g2', (s) => { const t = s.slice(s.indexOf('<div class="ctbl"'))
    return (s.match(/class="ctbl"/g) ?? []).length === 1 && t.includes('data-n="file"') && (t.match(/<th>/g) ?? []).length === 3 && (t.match(/<tr>/g) ?? []).length === 3 && t.includes('<td>a&lt;b</td>') && t.includes('<td></td>') && s.indexOf('class="legend"') < s.indexOf('class="ctbl"') },
    "CONCEPTS.g2.concepts[0].table = { columns: ['角色', '登进来先到', '做得了的事'], rows: [['照护伙伴', '首页', 'a<b'], ['老人', '我的群']] }; render()"],
  ['#沟通 app/concepts/a1', covers, '', TWO],
  ['#沟通 app/concepts/a2', covers, '', ROW3],
  ['#排版系统/concepts/p1', covers],
  // ---- 上下文地图：线按条数撑开，卡不重叠、不压别的线，框里的字不截，不出画布 ----
  ['#cxmap', (s) => cardsClear(s) && cxLines(s).length === 8 && svgW(s) <= AVAIL, '', CX8],
  ['#cxmap', inBounds, '', CX8],
  ['#cxmap', (s) => boxText(s, 'c1', CX8.PROJECT.contexts[0].role) && boxText(s, 'c2', CX8.PROJECT.contexts[1].role), '', CX8],
  // 框高盖住所有线的出入点；事件在上、查询在下
  ['#cxmap', (s) => { const b = cxBox(s, 'c1'), l = cxLines(s), cs = [...s.matchAll(/<g class="(evt|qry)"><rect x="[^"]+" y="([^"]+)"/g)].map((x) => [x[1], +x[2]])
    return l.length === 8 && l.every((x) => x.y > b.y && x.y < b.y + b.h) && Math.max(...cs.filter((x) => x[0] === 'evt').map((x) => x[1])) < Math.min(...cs.filter((x) => x[0] === 'qry').map((x) => x[1])) }, '', CX8],
  // 子主题：分了子主题的主题先画子主题图（画法同全局图），两个子主题框、一条线，不出画布
  ['#样例系统/concepts/g6', (s) => topics(s).map((t) => t.id).join() === 'g6-1,g6-2' && s.includes('2 个子主题') && s.includes('报销的一行') && inBounds(s), '', SPLIT],
  // 「旧写法」那一组里：子主题缩进列在主题下面
  ['#样例系统/concepts/g6', (s) => { const b = mlBiz(s), i = b.indexOf('style="--d:2"><span class="tri"></span><a class="nm" href="旧写法.html#样例系统/concepts/g6" target="_blank"'), j = b.indexOf('style="--d:3"><span class="tri"></span><a class="nm" href="旧写法.html#样例系统/concepts/g6/g6-1" target="_blank"'), k = b.indexOf('style="--d:3"><span class="tri"></span><a class="nm" href="旧写法.html#样例系统/concepts/g6/g6-2" target="_blank"'); return i > 0 && i < j && j < k && b.includes('>服务发生</a>') && b.includes('>报销</a>') }, "fire(els.main.on.click, { target: at({ '.ml': {}, '[data-tg]': { dataset: { tg: 'x:oldg' } } }) })", SPLIT],
  // 子主题的概念图：最上面一行写 系统 › 概念 › 主题，点主题回它的子主题图；自己的数据是实框，另一个子主题的是虚框，小字写「主题 · 子主题」，点了进那个子主题
  ['#样例系统/concepts/g6/g6-1', (s) => s.includes('<a data-go="sys:样例系统">样例系统</a><span class="sep">›</span><span>概念</span><span class="sep">›</span><a data-go="x:concepts:样例系统/g6">服务发生与扣费</a></div><h2 class="ttl">服务发生</h2>') && s.includes('data-n="rec"') && Object.keys(stubs(s)).includes('reimb') && s.includes('data-s="g6-2"') && s.includes('服务发生与扣费 · 报销 ›') && inBounds(s), '', SPLIT],
  ['#样例系统/concepts/g6/g6-1', (s) => s.includes('concepts/g6/g6-2-->'), "openStub({ g: 'g6', s: 'g6-2' }); els.canvas.innerHTML += '<!--h:' + location.hash + '-->'", SPLIT],
  // 别的主题指进来、没写 sub：照数据在哪一份找到子主题
  ['#样例系统/concepts/g2', (s) => s.includes('data-s="g6-2"') && s.includes('服务发生与扣费 · 报销 ›'), '', SPLIT],
  // 子主题图上指着线：底下那几条从两份子主题概念图里找
  ['#样例系统/concepts/g6', (s) => s.includes('<!--fine:2-->'), "els.canvas.innerHTML += '<!--fine:' + fineSubEdges('g6', 'g6-1', 'g6-2').length + '-->'", SPLIT],
  // 地址里的子主题没有：说一句，不抛错
  ['#样例系统/concepts/g6/g6-9', (s) => s.includes('里没有子主题 g6-9'), '', SPLIT],
  // 「查看」的标签的颜色和创建、更新、删除都不一样
  ['#map', () => { const m = html.match(/\.op\.new\{background:([^;}]+)\}\.op\.upd\{background:([^;}]+);[^}]*\}\.op\.del\{background:([^;}]+)\}\.op\.view\{background:([^;}]+)\}/); return !!m && new Set(m.slice(1)).size === 4 }],
  // ---- 概念图 ----
  // 同样两样数据之间一来一回两条线：只画一条，两句话接起来，做事的角色并在一起
  ['#样例系统/concepts/g2', (s) => (s.match(/<g class="ed/g) ?? []).length === 1 && s.includes('签了记进档案；') && s.includes('协议号') && s.includes('data-r="照护伙伴"') && s.includes('data-r="老人"'), '', STAGES],
  // 两侧虚框：每一列上下居中，对着主题框的正中
  ['#concepts/g6', (s) => { const f = grp(s), mid = f.y + f.h / 2, cols = {}
    for (const m of s.matchAll(/<g class="stub"[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="[\d.]+" height="([\d.]+)"/g)) (cols[m[1]] ??= []).push({ y: +m[2], h: +m[3] })
    const off = Object.values(cols).map((c) => Math.abs((Math.min(...c.map((b) => b.y)) + Math.max(...c.map((b) => b.y + b.h))) / 2 - mid))
    return off.length >= 2 && off.every((d) => d < 1) }, '', G6NOW],
  // 线全是曲线：画出来的线里没有折线（L 后面接 L）
  ['#concepts/g6', (s) => { const ds = [...s.matchAll(/<g class="ed[^"]*" data-e="\d+"><path class="vis" d="([^"]+)"/g)].map((m) => m[1]); return ds.length > 0 && ds.every((d) => !/L [-\d.]+ [-\d.]+ L /.test(d)) && ds.some((d) => d.includes('Q')) }, '', G6NOW],
  // 小卡的虚线：从文字框的边上出发（不在角上），微微弯
  ['#concepts/g6', (s) => { const ls = [...s.matchAll(/<g class="lb"><path d="M ([-\d.]+) ([-\d.]+) Q [^"]+"[^>]*\/><rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)]
    return ls.length > 0 && ls.every((m) => { const [x, y, rx, ry, w, h] = m.slice(1).map(Number), onV = (Math.abs(x - rx) < 0.5 || Math.abs(x - rx - w) < 0.5) && y > ry + 1 && y < ry + h - 1, onH = (Math.abs(y - ry) < 0.5 || Math.abs(y - ry - h) < 0.5) && x > rx + 1 && x < rx + w - 1; return onV || onH }) }, '', G6NOW],
  NEW,
  // ---- 新写法的主题（问题/<主题>/、答案/应用层/<主题>.json 和用到的领域核心，工作台合成一份、带 folder: true）：样例里的 g2、g5 ----
  // 页面里写死的 g2、g5 就是工作台照 sample/ 合成的那一份
  ['#map', (s) => mainHtml(s).includes('<!--same:true-->'), "els.canvas.innerHTML += '<!--same:' + (JSON.stringify(SAMPLE_MODULES.g2) === JSON.stringify(G2NEW) && JSON.stringify(SAMPLE_MODULES.g5) === JSON.stringify(G5NEW)) + '-->'"],
  // 整页分两块：左边栏（页面里写死的 #biznav）只放「业务」这一棵树，不是框架画的那个 #nav；右侧展示区域左边一条竖条上下叠着系统功能、成员两块，右边是画布，顶上没有深蓝的那一条，没有「全局图 › 主题 · 业务」那一行标题；「后退」「全局上下文地图」在顶栏右上角，样子是顶栏已有的按钮样子（刚进来时后退是灰的）
  // 主题那一级的画布：「每个人来这里做什么」后面接着两块（待定、留言），默认都收着；「业务目的及模型」（目的的树、约束一览）、事项视角、角色视角、主要流程速览、业务概述那几块没有了，它们的画法、地址参数也不留
  ['#样例系统/module/g2', (s) => { const m = shell(s), c = mlCanvas(s)
    return m.startsWith('<div class="ml" id="ml"><div class="cols">') && m.includes('<div class="cols"><div class="side2" id="col-side"><section class="col" id="col-fn"></section><section class="col" id="col-mem"></section></div><div id="canvas"></div></div>') && !m.includes('col-biz')
      && html.includes('<div class="wrap">\n  <nav id="biznav" class="ml biznav"><section class="col" id="col-biz"></section></nav>\n  <main id="main"></main>') && /nav\.biznav\{[^}]*background:var\(--side\)/.test(SHELL_CSS) && /nav\.biznav \.col \.tr\.on[^{]*\{background:var\(--side-on-bg\)/.test(SHELL_CSS) && !/nav\.biznav\{[^}]*;width:/.test(SHELL_CSS) && /nav\.biznav\{[^}]*overflow-x:hidden/.test(SHELL_CSS) && !html.includes('\nnav.biznav{')
      && !m.includes('<button') && !m.includes('class="top"') && !html.includes('.ml .top') && !html.includes('mact') && !m.includes('<h1') && !c.includes('<h1') && !c.includes('怎么用：')
      && s.includes('<!--top:<b title=') && /<span class="acts"><button class="tact" type="button" id="back" data-act="back"[^>]* disabled>← 后退<\/button><button class="tact" type="button" data-act="home"[^>]*>全局上下文地图<\/button><\/span><button class="theme"/.test(s)
      && count(html, '<nav') === 1 && !html.includes('id="nav"') && !html.includes('Shell.nav(') && !html.includes('function navGroup')
      && ['asks', 'cms'].every((k) => c.includes('data-sec="' + k + '"')) && ['model', 'intro', 'tours', 'plan'].every((k) => !c.includes('data-sec="' + k + '"')) && count(c, 'class="sec open') === 0
      && c.indexOf('<h3 class="msh">主题职责') < c.indexOf('<h3 class="msh">每个人来这里做什么') && c.includes('<aside class="thd"><div class="pg"><div class="bk red"><div class="tab" data-sec-toggle="asks" title="点了展开"><b>待定</b><i class="bn">' + G2ASKS + '</i></div><div class="sec red" data-sec="asks"') && c.includes('<div class="bk"><div class="tab" data-sec-toggle="cms" title="点了展开"><b>留言</b></div>') && c.indexOf('<aside class="thd">') < c.indexOf('<h2 class="ttl">') && c.indexOf('data-sec="cms"') < c.indexOf('<h2 class="ttl">') && !c.includes('<h3 class="msh">主要业务事项')
      && c.includes('<span class="hint">' + G2ASKS + ' 条没答；核对的提醒 0 处</span>') && popup(s) === ''
      && ['业务目的及模型', '业务目的拆解', '约束一览', 'data-model-tab', 'data-goals-all', 'data-goal-fold', 'data-goal-node', 'modelView', 'goalTree', 'consView', 'goalOpen', "Q.get('mt')", "Q.get('goals')", "qList('root')"].every((t) => !html.includes(t)) }, TOPBAR],
  // 一进主题页，多级页面选中的就是这个主题：业务一栏这个主题那一行亮着、下面列出三个业务事项，画布画主题那一级（负责的业务场景、主题职责、主要业务事项、每个人来这里做什么），标题下面有「＋留言」
  ['#样例系统/module/g2', (s) => mlBiz(s).includes('<div class="tr on" style="--d:1"><span class="tri" data-tg="theme:样例系统/g2" title="收起">▾</span><a class="nm" data-go="theme:样例系统/g2">参与者档案与她名下的钱</a>') && count(mlBiz(s), 'data-go="item:样例系统/g2/') === 3
    && mlCanvas(s).includes('<h2 class="ttl">参与者档案与她名下的钱在做什么</h2><div class="mkl"><span class="cma" data-cm="topic"') && ['负责的业务场景', '输入和数据落点', '主题职责', '每个人来这里做什么'].every((t) => mlCanvas(s).includes('<h3 class="msh">' + t)) && mlCanvas(s).includes(G2NEW.intro.scene) && !/undefined|NaN|\[object Object\]/.test(mlCanvas(s) + mlBiz(s) + mlFn(s) + mlMem(s))],
  // 业务一栏里，全局图上有、业务还没写的主题灰着写一句；旧写法的主题灰着、能点，点了在浏览器新开一页打开旧写法的只读页面
  ['#样例系统/module/g2', (s) => mlBiz(s).includes('<div class="tr off" style="--d:1"><span class="tri"></span><span class="nm">评估与分资金</span><small>这个主题的业务还没有写</small></div>') && mlBiz(s).includes('<div class="tr off" style="--d:1"><span class="tri"></span><a class="nm" href="旧写法.html#样例系统/module/g8" target="_blank" rel="noopener" title="旧写法：点了在浏览器新开一页，打开只读的旧页面">旧写法的一个主题</a><small>旧写法</small></div>'), '', undefined, undefined, OLDPRE],
  // 业务一栏：新写法的主题那一行后面带没答的条数；系统那一行后面是这个系统里没答的一共几条，只数新写法的主题；小字写全局图上有几个主题、写了几个
  ['#样例系统/module/g2', (s) => mlBiz(s).includes('data-go="theme:样例系统/g2">参与者档案与她名下的钱</a><small title="3 个业务事项 · 6 步">3 个业务事项 · 6 步</small><i class="bdg" title="还没答的待定 ' + G2ASKS + ' 条">' + G2ASKS + '</i>') && mlBiz(s).includes('<i class="bdg" title="还没答的待定 ' + G5NEW.asks.length + ' 条">' + G5NEW.asks.length + '</i>')
    && mlBiz(s).includes('<small title="6 个业务主题 · 写了 2 个">6 个业务主题 · 写了 2 个</small><i class="bdg" title="这个业务模块里还没答的待定 ' + (G2ASKS + G5NEW.asks.length) + ' 条">' + (G2ASKS + G5NEW.asks.length) + '</i>'), '', undefined, undefined, OLDPRE],
  // 两块都展开：待定一条一行，没答的各有按钮
  ['#样例系统/module/g2', (s) => { const m = mainHtml(s)
    return count(m, 'class="sec open') === 2 && count(secOf(s, 'asks'), 'data-ask-row=') === G2NEW.asks.length && count(secOf(s, 'asks'), 'class="akr akb"') === G2ASKS && !/undefined|\[object Object\]/.test(m) }, '', undefined, '?open=all'],
  // 业务事项自己写的几样在事项那一级的画布上，从上到下：故事；一排三张卡片「业务目的」「业务方案」（方案的路线）「业务数据落点」（方案的终态）；分段的图。没有「办法」「办完的样子」「主要流程速览」，树上也不再写 tours
  ['#样例系统/module/g5/g-1', (s) => { const c = mlCanvas(s), g = G5NEW.goals[0]
    const at = [c.indexOf('<p class="lead">' + g.scene.slice(0, 40)), c.indexOf('<div class="pml">'), c.indexOf('<h3 class="msh">业务目的</h3><p class="story">' + g.desc), c.indexOf('<h3 class="msh">业务方案'), c.indexOf(g.plan.route), c.indexOf('<h3 class="msh">业务数据落点'), c.indexOf(g.plan.end), c.indexOf('分 3 段，从左到右')]
    return at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])) && count(c, '<i class="pma">》</i>') === 2 && count(c, '<span class="tg">目的</span>') === 0 && ['办法', '办完的样子', '主要流程速览', '业务目的及方案'].every((t) => !c.includes('<h3 class="msh">' + t)) && !c.includes('class="tour"') && !('tours' in g) && !('tours' in G2NEW.goals[0]) }, '', undefined],
  // 树上一句写的只在哪种情形下、可选的一步、made（推出来的、设计的），在那一步的画布上
  ['#样例系统/module/g5/g-1.3.3', (s) => { const c = mlCanvas(s); return c.includes('<b>可选的一步</b>') && c.includes('<span class="mmk">推出来的</span>') }, '', undefined],
  ['#样例系统/module/g5/g-1.1.2.1.1', (s) => mlCanvas(s).includes('服务由外部服务方提供') && mlCanvas(s).includes('<span class="mmk">推出来的</span>'), '', undefined],
  // 约束的为什么：写在守着它的那条命令每一步细说里拦下的那一步
  ['#样例系统/module/g2/c-4', (s) => mlCanvas(s).includes('同一行申报扣两次，老人名下的资金就为一次服务付了两次。'), '', undefined],
  // 点一块的标题行展开，再点一下收起
  ['#样例系统/module/g2', (s) => { const [a, b] = mainHtml(s).split('<!--2-->'); return a.includes('<div class="sec open red" data-sec="asks">') && b.includes('<div class="sec red" data-sec="asks">') },
    "const a = () => fire(els.main.on.click, { target: at({ '[data-sec-toggle]': { dataset: { secToggle: 'asks' } } }) }); a(); const h = els.canvas.innerHTML; a(); els.canvas.innerHTML = h + '<!--2-->' + els.canvas.innerHTML"],
  // 窗口只剩三种：成员的看板、状态怎么走、概念图，各开得出来，图不出界
  ...['wf:0', 'concept:all', 'concept:0', 'concept:1']
    .map((k) => ['#样例系统/module/g2', (s) => winKeys(popup(s)) === k && popup(s).includes('<svg') && inBounds(popup(s)) && popup(s).includes('data-pop-close="1"'), '', undefined, '?pop=' + k]),
  ...['mem:0', 'mem:1'].map((k) => ['#样例系统/module/g2', (s) => winKeys(popup(s)) === k && popup(s).includes('data-pop-close="1"') && popup(s).includes('核心数据的看板') && popup(s).length > 1500, '', undefined, '?pop=' + k]),
  // 命令、查询、响应、行为、领域服务不再开窗口：点它的标签，在上面的多级页面上画出它，开着的窗口都关掉
  ...[['feat:c-1', 'fn:样例系统/g2/c-1', '照决定通知书建立参与者档案'], ['feat:q-5', 'fn:样例系统/g2/q-5', ''], ['beh:b-3', 'beh:样例系统/g2/b-3', '记分到资金'], ['svc:ds-1', 'beh:样例系统/g2/ds-1', '']]
    .map(([k, sel, t]) => ['#样例系统/module/g2', (s) => popup(s) === '' && mainHtml(s).includes('<!--sel:' + sel + '-->') && mlCanvas(s).includes('<h2 class="ttl">') && mlCanvas(s).includes(t) && mlCanvas(s).includes('每一步细说') && !/undefined|\[object Object\]/.test(mlCanvas(s)),
      "els.canvas.innerHTML += '<!--sel:' + ML().state().SEL + '-->'", undefined, '?pop=mem:0,' + k]),
  // 数据里没有的号开不出窗口，不抛错，多级页面留在主题那一级；没有状态那一栏的成员（基金账户）没有「状态怎么走」的窗口
  ['#样例系统/module/g2', (s) => popup(s) === '' && mainHtml(s).includes('<!--sel:theme:样例系统/g2-->'), "els.canvas.innerHTML += '<!--sel:' + ML().state().SEL + '-->'", undefined, '?pop=feat:c-99,beh:b-99,svc:ds-9,mem:7,wf:1'],
  // 响应听的是别的主题发来的事件（事件的 by 写成 { topic, title }）：多级页面画得出这个响应，不把它当成这边的一条命令去找
  ['#样例系统/module/g2/h-9', (s) => { const c = mlCanvas(s); return c.includes('评估批下来以后提醒建档') && c.includes('评估与分资金') && c.includes('评估已批下来') && !c.includes('[object Object]') && !c.includes('undefined') }, '',
    LIVE2((d) => { const m = d.BIZ['样例系统'].MODULES.g2; m.events.push({ id: 'e-9', name: '评估已批下来', by: { topic: '评估与分资金', title: '评估已批下来' }, carries: ['My Aged Care 编号'] }); m.handlers.push({ id: 'h-9', name: '评估批下来以后提醒建档', listen: 'e-9', steps: [] }) })],
  // 成员的画布上「看图」一行：看板、状态转换、概念图的入口；点了开窗口。没有状态那一栏的成员没有状态转换的入口
  ['#样例系统/module/g2/参与者档案', (s) => { const c = mlCanvas(s); return c.includes('<span class="tg">看图</span>') && c.includes('<span class="chip core" data-pop="mem:0">看板：它从哪里来、到哪里去</span>') && c.includes('<span class="chip wf" data-pop="wf:0">状态转换 · 4 个状态</span>') && c.includes('data-pop="concept:0">概念图</span>') && c.includes('data-pop="concept:all">整个主题的概念图</span>') && winKeys(popup(s)) === 'wf:0' },
    "fire(els.main.on.click, { target: at({ '.ml': {}, '[data-pop]': { dataset: { pop: 'wf:0' } } }) })", undefined],
  ['#样例系统/module/g2/基金账户', (s) => mlCanvas(s).includes('data-pop="mem:1"') && !mlCanvas(s).includes('data-pop="wf:1"'), '', undefined],
  // 看板窗口里点一条命令：窗口关掉，多级页面画那条命令
  ['#样例系统/module/g2', (s) => popup(s) === '' && mainHtml(s).includes('<!--sel:fn:样例系统/g2/c-1-->'), "fire(els.pop.on.click, { target: at({ '[data-pop]': { dataset: { pop: 'fn:c-1' } } }) }); els.canvas.innerHTML += '<!--sel:' + ML().state().SEL + '-->'", undefined, '?pop=mem:0'],
  // 主区里点一个标签开一个窗口；窗口里再点一个标签再开一个，叠在上面；开着两个以上有「全部关闭」
  ['#样例系统/module/g2', (s) => winKeys(popup(s)) === 'mem:0,wf:0' && popup(s).includes('data-pop-close-all="1">全部关闭（2 个）'),
    "fire(els.main.on.click, { target: at({ '[data-pop]': { dataset: { pop: 'mem:0' } } }) }); fire(els.pop.on.click, { target: at({ '[data-pop]': { dataset: { pop: 'wf:0' } } }) })"],
  // 点下面的窗口把它拿到最上面；右上角「关闭」只关那一个；Esc 关最上面的；「全部关闭」都关掉；点窗口外面的空白关最上面的
  ['#样例系统/module/g2', (s) => winKeys(popup(s)) === 'wf:0,mem:0', "fire(els.pop.on.mousedown, { target: { closest: (q) => (q === '.wn[data-win]' ? { dataset: { win: 'mem:0' } } : null) } })", undefined, '?pop=mem:0,wf:0'],
  ['#样例系统/module/g2', (s) => winKeys(popup(s)) === 'wf:0', "fire(els.pop.on.click, { target: at({ '[data-pop-close]': { closest: () => ({ dataset: { win: 'mem:0' } }) } }) })", undefined, '?pop=mem:0,wf:0'],
  ['#样例系统/module/g2', (s) => winKeys(popup(s)) === 'mem:0', "fire(docOn.keydown, { key: 'Escape' })", undefined, '?pop=mem:0,wf:0'],
  ['#样例系统/module/g2', (s) => popup(s) === '', "fire(els.pop.on.click, { target: at({ '[data-pop-close-all]': {} }) })", undefined, '?pop=mem:0,wf:0'],
  ['#样例系统/module/g2', (s) => winKeys(popup(s)) === 'mem:0', "fire(els.pop.on.click, { target: { id: 'pop', closest: () => null } })", undefined, '?pop=mem:0,wf:0'],
  // 选中了别的系统、别的主题，窗口都关掉；回到这个主题那一级，哪几块展开着还记得
  ['#样例系统/module/g2', (s) => popup(s) === '' && mainHtml(s).includes('<h2 class="ttl">样例系统</h2>') && mainHtml(s).includes('<!--at:样例系统/map-->'), "ML().select('sys:样例系统'); els.canvas.innerHTML += '<!--at:' + location.hash + '-->'", undefined, '?pop=mem:0'],
  ['#样例系统/module/g2', (s) => mainHtml(s).includes('<div class="sec open red" data-sec="asks">'), "ML().select('sys:样例系统'); ML().select('theme:样例系统/g2')", undefined, '?open=asks'],
  // 窗口开着时在主题里面换一级（点一个业务事项）：窗口不关
  ['#样例系统/module/g2', (s) => winKeys(popup(s)) === 'mem:0' && mainHtml(s).includes('<!--at:样例系统/module/g2/g-1-->'), "ML().select('item:样例系统/g2/g-1'); els.canvas.innerHTML += '<!--at:' + location.hash + '-->'", undefined, '?pop=mem:0'],
  // 点一句目的（窗口里的、待定和留言指着的都一样）：窗口都关掉，在画布上选中它所在的那一级。g-1.2.2 由领域服务回答，往上最近的是步骤 g-1.2
  ['#样例系统/module/g2', (s) => popup(s) === '' && mainHtml(s).includes('<!--sel:step:样例系统/g2/g-1.2|样例系统/module/g2/g-1.2-->') && mlCanvas(s).includes('<h2 class="ttl">'),
    "fire(els.pop.on.click, { target: at({ '[data-goal]': { dataset: { goal: 'g-1.2.2' } } }) }); els.canvas.innerHTML += '<!--sel:' + ML().state().SEL + '|' + location.hash + '-->'", undefined, '?pop=mem:0'],
  // 自己是步骤、业务事项的选中它自己；还要往下拆、又不是步骤的一句（g-2.2）选中它所在的业务事项；约束照它挂着的那一句选（ask-1 问的约束挂在 g-1.1.1 上，往上是步骤 g-1.1）；树上没有的号不动、不抛错
  ['#样例系统/module/g2', (s) => mainHtml(s).includes('<!--sel:step:样例系统/g2/g-1.1,item:样例系统/g2/g-3,item:样例系统/g2/g-2,step:样例系统/g2/g-1.1,step:样例系统/g2/g-1.1-->'),
    "const sel = []; for (const g of ['g-1.1', 'g-3', 'g-2.2', 'g-1.1.1']) { fire(els.main.on.click, { target: at({ '.ml': {}, '[data-goal]': { dataset: { goal: g } } }) }); sel.push(ML().state().SEL) } fire(els.main.on.click, { target: at({ '.ml': {}, '[data-goal]': { dataset: { goal: 'g-99' } } }) }); sel.push(ML().state().SEL); els.canvas.innerHTML += '<!--sel:' + sel.join() + '-->'"],
  ['#样例系统/module/g2', (s) => secOf(s, 'asks').includes('<span class="acl">约束</span><span class="ga" data-goal="g-1.1.1">') && secOf(s, 'asks').includes('<span class="acl">目的</span><span class="ga" data-goal="g-2.2">'), '', undefined, '?open=asks'],
  // 点「待定」的小记号（树上的、多级页面画布上的都一样）：到「待定」那一块，那一条标出来
  ['#样例系统/module/g2', (s) => mainHtml(s).includes('<div class="sec open red" data-sec="asks">') && mainHtml(s).includes('<div class="ak hi" data-ask-row="ask-3">'), "fire(els.main.on.click, { target: at({ '.ml': {}, '[data-ask]': { dataset: { ask: 'ask-3' } } }) })"],
  // 画布上有待定问着的那一处带「待定」的小记号：成员的一栏（共付比例那一栏有 ask-4）
  ['#样例系统/module/g2/参与者档案', (s) => /<b>共付比例<\/b><span class="akm" data-ask="ask-4"/.test(mlCanvas(s)), '', undefined],
  // 从一条待定点它问的那一步：多级页面画那个行为，每一步细说里那一步标出来
  ['#样例系统/module/g2', (s) => popup(s) === '' && mainHtml(s).includes('<!--sel:beh:样例系统/g2/b-3-->') && mlCanvas(s).includes('<div class="dr hi"><div class="dh"><span class="dn">第 1 步</span>'), "els.canvas.innerHTML += '<!--sel:' + ML().state().SEL + '-->'", undefined, '?asked=beh:b-3%231'],
  // 答待定：单开时点一个选项就记下，那一条不再出按钮，业务一栏主题那一行后面少一条；点的是按钮，不当成「待定」的小记号跳走
  ['#样例系统/module/g2', (s) => { const m = secOf(s, 'asks'); return m.includes('<span class="hint">' + (G2ASKS - 1) + ' 条没答') && count(m, 'class="akr akb"') === G2ASKS - 1 && m.includes('<i>答了</i><span><b>不让建</b>') && mlBiz(s).includes('<i class="bdg" title="还没答的待定 ' + (G2ASKS - 1) + ' 条">' + (G2ASKS - 1) + '</i>') },
    "fire(els.main.on.click, { target: at({ '.mbtn': { dataset: { module: 'g2', ask: 'ask-1', opt: '不让建' } }, '[data-ask]': { dataset: { ask: 'ask-1' } } }) })", undefined, '?open=asks'],
  // ---- 地址和选中的那一样 ----
  // 地址里主题后面再写一个号：一打开就选中那一样（树上的号、功能的号、行为的号、成员的名字）
  ['#样例系统/module/g5/g-1.3.1', (s) => mainHtml(s).includes('<!--sel:step:样例系统/g5/g-1.3.1-->') && mlCanvas(s).includes('class="mcg"') && /<div class="mkl">.*?<span class="cma" data-cm="goal:g-1\.3\.1"/.test(mlCanvas(s)), "els.canvas.innerHTML += '<!--sel:' + ML().state().SEL + '-->'", undefined],
  // 号在这个主题里没有：落到主题那一级，不抛错
  ['#样例系统/module/g5/g-99', (s) => mainHtml(s).includes('<!--sel:theme:样例系统/g5|样例系统/module/g5-->'), "els.canvas.innerHTML += '<!--sel:' + ML().state().SEL + '|' + location.hash + '-->'"],
  // 选中哪一样，地址跟着变：步骤、命令、成员、另一个系统、共享内核、概念图，每一个地址再打开都回到同一样
  ['#cxmap', (s) => mainHtml(s).includes('<!--hs:样例系统/module/g5/g-1.3.1,样例系统/module/g5/c-3,样例系统/module/g5/申报行,排版系统/map,共享内核/kernel,样例系统/concepts/g2,cxmap-->'),
    "{ const hs = []; for (const k of ['step:样例系统/g5/g-1.3.1', 'fn:样例系统/g5/c-3', 'mem:样例系统/g5/申报行', 'sys:排版系统', 'x:kernel', 'x:concepts:样例系统/g2', 'x:home']) { ML().select(k); const h = location.hash; location.hash = '#' + h; const { cx, v } = parseHash('cxmap'); location.hash = h; hs.push(h + (keyOf(cx, v) === k ? '' : '（回不到 ' + k + '）')) } els.canvas.innerHTML += '<!--hs:' + hs.join() + '-->' }"],
  // 地址变了（点了一个链接、前进后退）：选中它指着的那一样
  ['#cxmap', (s) => mainHtml(s).includes('<!--sel:fn:样例系统/g2/c-1-->') && mlCanvas(s).includes('data-cm="host:c-1"'), "location.hash = '#样例系统/module/g2/c-1'; fromHash(); els.canvas.innerHTML += '<!--sel:' + ML().state().SEL + '-->'"],
  // 点到另一个主题的一样（从 g5 的一步点到 g2 的扣款命令）：选中的换到那个主题，地址也换，窗口、点击归那个主题管
  ['#样例系统/module/g5/c-7', (s) => mainHtml(s).includes('<!--at:样例系统/module/g2/c-4|module/g2|fn:样例系统/g2/c-4|g2-->') && mlCanvas(s).includes('照申报行从基金账户扣款'),
    "fire(els.main.on.click, { target: at({ '.ml': {}, '[data-go]': { dataset: { go: 'fn:样例系统/g2/c-4' } } }) }); els.canvas.innerHTML += '<!--at:' + location.hash + '|' + view + '|' + ML().state().SEL + '|' + CUR.J.topic + '-->'", undefined],
  // 点「全局上下文地图」：什么都不选，画布画上下文地图；点业务一栏的系统那一行：画布画它的背景、主题的卡片和全局图
  ['#样例系统/module/g5', (s) => mainHtml(s).includes('<h2 class="ttl">上下文地图</h2>') && mainHtml(s).includes('<!--at:cxmap|cxmap|x:home-->') && !mlBiz(s).includes('class="tr on"'), "fire(els.topbar.on.click, { target: at({ '[data-act]': { dataset: { act: 'home' } } }) }); els.canvas.innerHTML += '<!--at:' + location.hash + '|' + view + '|' + ML().state().SEL + '-->'"],
  ['#样例系统/module/g5', (s) => mainHtml(s).includes('<div class="cv"><h2 class="ttl">样例系统</h2>') && mainHtml(s).includes('<h3 class="msh">全局图') && mainHtml(s).includes('<!--at:样例系统/map|map-->'), "fire(els.main.on.click, { target: at({ '.ml': {}, '[data-go]': { dataset: { go: 'sys:样例系统' } } }) }); els.canvas.innerHTML += '<!--at:' + location.hash + '|' + view + '-->'"],
  // 系统那一级上点一张主题的卡片、点全局图上的一个主题框：选中那个主题
  ['#样例系统/map', (s) => mainHtml(s).includes('<!--at:样例系统/module/g5|module/g5-->') && mlCanvas(s).includes('服务发生与申报在做什么'), "fire(els.main.on.click, { target: at({ '.ml': {}, '[data-go]': { dataset: { go: 'theme:样例系统/g5' } } }) }); els.canvas.innerHTML += '<!--at:' + location.hash + '|' + view + '-->'"],
  ['#样例系统/map', (s) => mainHtml(s).includes('<!--at:样例系统/module/g2|theme:样例系统/g2-->') && mlCanvas(s).includes('参与者档案与她名下的钱在做什么'), "fire(els.main.on.click, { target: at({ '.tp': { dataset: { g: 'g2' } } }) }); els.canvas.innerHTML += '<!--at:' + location.hash + '|' + ML().state().SEL + '-->'"],
  // 上下文地图上点一个上下文的框：选中那个系统
  ['#cxmap', (s) => mainHtml(s).includes('<!--cx:') && !mainHtml(s).includes('<!--cx:-->'), "els.canvas.innerHTML += '<!--cx:' + (els.canvas.innerHTML.match(/data-cx=\"([^\"]+)\"/) ?? [])[1] + '-->'"],
  // 后退：从一步点到一条命令，再后退回到那一步；刚进来时后退是灰的
  ['#样例系统/module/g5', (s) => mainHtml(s).includes('<!--b:true|false|step:样例系统/g5/g-1.2-->'),
    "const b0 = els.back.disabled; fire(els.main.on.click, { target: at({ '.ml': {}, '[data-go]': { dataset: { go: 'step:样例系统/g5/g-1.2' } } }) }); fire(els.main.on.click, { target: at({ '.ml': {}, '[data-go]': { dataset: { go: 'fn:样例系统/g5/c-6' } } }) }); const b1 = els.back.disabled; fire(els.topbar.on.click, { target: at({ '[data-act]': { dataset: { act: 'back' } } }) }); els.canvas.innerHTML += '<!--b:' + b0 + '|' + b1 + '|' + ML().state().SEL + '-->'"],
  // 左边栏上点树上的一行：选中它（左边栏在主区外面，点击是它自己接的）
  ['#cxmap', (s) => mainHtml(s).includes('<!--sel:theme:样例系统/g5|样例系统/module/g5-->') && mlBiz(s).includes('<div class="tr on" style="--d:1"><span class="tri" data-tg="theme:样例系统/g5"'), "fire(els.biznav.on.click, { target: at({ '.ml': {}, '[data-go]': { dataset: { go: 'theme:样例系统/g5' } } }) }); els.canvas.innerHTML += '<!--sel:' + ML().state().SEL + '|' + location.hash + '-->'"],
  // 「系统功能」「成员」两块各自能收起：点一块的标题行，这一块收起（只剩标题行），另一块不动；两块都收起时整条也收起（side2 folded）；
  // 都收起时点竖条上「系统功能」的名字，只展开系统功能，成员还收着，整条展开；再点成员，回到都展开。默认都展开
  ['#样例系统/module/g5', (s) => mainHtml(s).includes('<!--fold:col|col|side2,col folded|col|side2,col folded|col folded|side2 folded,col|col folded|side2,col|col|side2-->') && mlFn(s).includes('<div class="ch" data-colfold="fn"') && mlMem(s).includes('<div class="ch" data-colfold="mem"'),
    "{ const st = () => els['col-fn'].className + '|' + els['col-mem'].className + '|' + els['col-side'].className, hit = (k) => fire(els.main.on.click, { target: at({ '[data-colfold]': { dataset: { colfold: k } } }) }), a = [st()]; hit('fn'); a.push(st()); hit('mem'); a.push(st()); hit('fn'); a.push(st()); hit('mem'); a.push(st()); els.canvas.innerHTML += '<!--fold:' + a.join() + '-->' }"],
  // 明暗：只有框架右上角那一个开关；多级页面那一条上没有切明暗的按钮，页面里不另存一份、不另写一套 :root[data-theme="dark"]
  ['#样例系统/module/g2', (s) => !shell(s).includes('data-act="theme"') && !html.includes('data-act="theme"') && !html.includes('flipTheme') && !html.includes(':root[data-theme="dark"]') && !html.includes('多级页面-明暗')],
  // 事项的图上的颜色：分了段的，色带和框跟着它所在的段；不分段的，框跟着来办的人那一行。颜色都是 .ml 上的变量，亮、暗各一套。步骤页画的是那条命令的图，不画泳道
  ['#样例系统/module/g5/g-1', (s) => { const c = mlCanvas(s); return c.includes('data-lane="role:照护伙伴"') && c.includes('class="fg-band" data-lc="1"') && c.includes('class="fg-band" data-lc="3"') && /class="fgb"[^>]*data-lc="2"/.test(c)
    && ['--lane1:', '--lane6:', '--lane-x:', '--opt:', '--alt:'].every((v) => count(html, v) >= 2) }, '', undefined],
  ['#样例系统/module/g2/g-2', (s) => /class="fgb"[^>]*data-lc="1"/.test(mlCanvas(s)) && !mlCanvas(s).includes('class="fg-band"'), '', undefined],
  ['#样例系统/module/g5/g-1.1.2.1.2', (s) => { const c = mlCanvas(s); return c.includes('class="mcg"') && c.includes('<h3 class="msh">这一步的命令') && !c.includes('data-lane=') }, '', undefined],
  // ---- 导出的一份 ----
  // 顶上一条写明什么时候导出的、导的是哪一块；顶栏只留业务，没有「导出」；「业务」一栏只有导出的那个系统，没有共享内核、没有「旧写法」那一组；「全局上下文地图」回到这个系统那一级（导出的一份里没有上下文地图）
  ['#样例系统/map', (s) => s.includes('<!--bar:<b>导出的一份快照</b>2026-12-01 09:30 导出　·　项目「一个项目」上下文「样例系统」的整个业务　·　只能看，不能答') && s.includes('<!--top:<b title="一个项目">Next</b><span class="on">业务</span><span class="acts"><button class="tact" type="button" id="back"') && !s.includes('<details class="acts"') && count(mlBiz(s), 'data-go="sys:') === 1 && !mlBiz(s).includes('x:kernel') && !mlBiz(s).includes('x:oldg'), TOPBAR, EXP()],
  ['#样例系统/module/g2', (s) => mainHtml(s).includes('<div class="cv"><h2 class="ttl">样例系统</h2>') && mainHtml(s).includes('<!--sel:sys:样例系统-->'), "fire(els.topbar.on.click, { target: at({ '[data-act]': { dataset: { act: 'home' } } }) }); els.canvas.innerHTML += '<!--sel:' + ML().state().SEL + '-->'", EXP()],
  // 待定看得到、不能答：没有答的按钮，写一句在这里答了不会存下来；硬调答的函数也不发给后端、不改数据；多级页面照样画
  ['#样例系统/module/g2', (s) => { const m = secOf(s, 'asks'); return m.includes('data-ask-row="ask-1"') && !s.includes('class="mbtn') && !m.includes('class="akr akb"') && m.includes('<p class="lock">这是导出的一份，只能看，不能在这里答：在这里答了不会存下来。') && !m.includes('点一个就是答了') && s.includes('<!--posted:null:0-->') && mlCanvas(s).includes('在做什么</h2>') && !mlCanvas(s).includes('class="cma"') },
    "__posted = null; answerModule({ module: 'g2', ask: 'ask-2', opt: '是这个目的' }); els.canvas.innerHTML += '<!--posted:' + JSON.stringify(__posted) + ':' + MODULES.g2.asks.filter((a) => a.answer).length + '-->'", EXP(), '?open=all'],
  // 旧写法的主题只列一句，不指到旧写法的只读页面
  ['#样例系统/module/g8', (s) => mainHtml(s).includes('这个主题还是旧写法，没有导出。') && mlBiz(s).includes('<span class="nm">旧写法的一个主题</span><small>旧写法，没有导出</small>') && !s.includes('旧写法.html') && !s.includes('业务-旧写法') && !s.includes('<iframe'), '', EXP()],
  // 只导一个主题的：一打开就选中这个主题，顶上写的是这个主题；地址写上下文地图的落到同一处，「全局上下文地图」也回到这个主题
  ['', (s) => mlCanvas(s).includes('<h2 class="ttl">参与者档案与她名下的钱在做什么</h2>') && s.includes('上下文「样例系统」的主题「参与者档案与她名下的钱」'), TOPBAR, EXP('g2')],
  ['#cxmap', (s) => mlCanvas(s).includes('<h2 class="ttl">参与者档案与她名下的钱在做什么</h2>') && !mainHtml(s).includes('上下文地图'), '', EXP('g2')],
  ['#样例系统/module/g2/c-1', (s) => mainHtml(s).includes('<!--sel:theme:样例系统/g2-->'), "fire(els.topbar.on.click, { target: at({ '[data-act]': { dataset: { act: 'home' } } }) }); els.canvas.innerHTML += '<!--sel:' + ML().state().SEL + '-->'", EXP('g2')],
  // ---- 右上角的「导出」----
  // 工作台里才有，在顶栏右上角。选中的在一个新写法的主题里时两条：只导这个主题、导这个上下文的整个业务；别处（系统那一级、旧写法的主题）只有后一条
  ['#样例系统/module/g2', (s) => s.includes('<details class="acts"><summary') && s.includes('<a href="/p/%E5%AF%BC%E5%87%BA/%E4%B8%9A%E5%8A%A1?cx=%E6%A0%B7%E4%BE%8B%E7%B3%BB%E7%BB%9F&amp;topic=g2" download>只导这个主题：参与者档案与她名下的钱</a><a href="/p/%E5%AF%BC%E5%87%BA/%E4%B8%9A%E5%8A%A1?cx=%E6%A0%B7%E4%BE%8B%E7%B3%BB%E7%BB%9F" download>导「样例系统」的整个业务</a>') && !s.includes('<!--bar:<b>'),
    "els.canvas.innerHTML += '<!--top:' + els.topbar.innerHTML + '--><!--menu:' + els.expmenu.innerHTML + '--><!--bar:' + (els.expbar?.innerHTML ?? '') + '-->'", WB2()],
  ['#样例系统/map', (s) => count(s.split('<!--menu:')[1], 'download>') === 1 && s.split('<!--menu:')[1].includes('导「样例系统」的整个业务'), "els.canvas.innerHTML += '<!--menu:' + els.expmenu.innerHTML + '-->'", WB2()],
  ['#样例系统/module/g8', (s) => count(s.split('<!--menu:')[1], 'download>') === 1, "els.canvas.innerHTML += '<!--menu:' + els.expmenu.innerHTML + '-->'", WB2()],
  // 单开这份小样（没有工作台）、已经是导出的一份：都没有「导出」
  ['#样例系统/module/g2', (s) => !s.includes('<details class="acts"') && s.includes('<!--top:<b title='), TOPBAR],
  ['#样例系统/module/g2', (s) => !s.includes('<details class="acts"') && s.includes('<!--top:<b title='), TOPBAR, EXP()],
  // 工作台上答：发给后端的是主题号、上下文、待定号、答的话、这一版的记号
  ['#样例系统/module/g2', (s) => mainHtml(s).includes('<!--posted:{"module":"g2","context":"样例系统","ask":"ask-2","text":"是这个目的","sig":"s2"}-->'),
    "answerModule({ module: 'g2', ask: 'ask-2', opt: '是这个目的' }); els.canvas.innerHTML += '<!--posted:' + JSON.stringify(__posted) + '-->'", LIVE2()],
  // 工作台给的没答条数照它算；角色正在改这个主题的，主题那一级的画布上说一句
  ['#样例系统/module/g2', (s) => mlBiz(s).includes('<i class="bdg" title="还没答的待定 3 条">3</i>') && mainHtml(s).includes('<p class="lock">业务建模正在改这个主题（补约束）。等它交回再答待定'), '', LIVE2((d) => { d.BIZ['样例系统'].MODULES.g2.locked = { role: '业务建模', step: '补约束' } })],
  // 文件都还空着的主题：各级和主题那一级的两块照样画得出，不抛错；概念图的窗口也一样
  ...['?open=all', '?pop=concept:all'].map((q) => ['#样例系统/module/g2', (s) => mainHtml(s).includes('data-sec="asks"') && mlCanvas(s).includes('<h2 class="ttl">空的主题在做什么</h2>') && !/undefined|NaN|\[object Object\]/.test(mainHtml(s) + mlBiz(s) + mlFn(s) + mlMem(s)), '', EMPTY, q]),
  // ---- 留言 ----
  // 指着一处留的话。那一处旁边有记号（没处理的实心）：画布上那一级的标题下面；主题那一级最下面一块「留言」列出来，角色回的话写在那一条下面，业务一栏主题那一行后面数没处理的；每一处有「＋留言」
  ['#样例系统/module/g2', (s) => { const c = mlCanvas(s); return c.includes('<span class="cmm" data-cm="topic"') && c.includes('<span class="cma" data-cm="topic"') && secOf(s, 'cms').includes('1 条没处理') && secOf(s, 'cms').includes('这一句太口语') && secOf(s, 'cms').includes('<i>角色回的</i><span>改成了正式的说法') && secOf(s, 'cms').includes('<span class="ga" data-goal="g-1">') && mlBiz(s).includes('<i class="cmn" title="还没处理的留言 1 条">1</i>') }, '', CMS(), '?open=all'],
  // 「＋留言」显得出来：画布每一级标题下面那一行里的一直显出来；一步、成员的一栏、守着的一条约束，鼠标移到那一行才显出来
  ['#map', () => /\.cma\{[^}]*display:none/.test(html) && /\.ml \.mkl \.cma,\.ml \.dh:hover \.cma,\.ml tr:hover \.cma,\.ml \.tv>div:hover \.cma\{display:inline\}/.test(html)],
  // 画布上业务事项那一级的标题下面：这一句目的上没处理的留言的记号
  ['#样例系统/module/g2/g-1', (s) => /<div class="mkl">.*?<span class="cmm on" data-cm="goal:g-1"/.test(mlCanvas(s)) && mlCanvas(s).includes('<span class="cma" data-cm="goal:g-1"'), '', CMS()],
  // 画布上每一级都能留言：成员、成员的一栏、命令和它守着的约束、其中的一步、行为、树上的一句（业务事项、段、步骤），指着的写法和原来一样
  ['#样例系统/module/g2/参与者档案', (s) => mlCanvas(s).includes('data-cm="mem:参与者档案"') && mlCanvas(s).includes('data-cm="attr:参与者档案-共付比例"'), '', LIVE2()],
  ['#样例系统/module/g2/c-1', (s) => mlCanvas(s).includes('data-cm="host:c-1"') && mlCanvas(s).includes('data-cm="step:c-1#2"') && mlCanvas(s).includes('data-cm="cons:g-1.1/c1"'), '', LIVE2()],
  ['#样例系统/module/g2/b-3', (s) => mlCanvas(s).includes('data-cm="host:b-3"') && mlCanvas(s).includes('data-cm="step:b-3#1"'), '', LIVE2()],
  ['#样例系统/module/g2/g-1.1', (s) => mlCanvas(s).includes('data-cm="goal:g-1.1"'), '', LIVE2()],
  // 导出的一份：记号看得到，不能留言
  ['#样例系统/module/g2', (s) => { const m = mainHtml(s); return !m.includes('class="cma"') && !m.includes('data-cm-edit') && secOf(s, 'cms').includes('只能看，不能在这里留言') }, '',
    (() => { const d = EXP('g2'); d.BIZ['样例系统'].MODULES.g2.comments = [{ id: 'cm-1', about: { goal: 'g-1' }, text: '这一句太口语', at: '2026-12-02 10:00' }]; return d })(), '?open=all'],
  ['#样例系统/module/g2/g-1', (s) => { const c = mlCanvas(s); return c.includes('<span class="cmm on" data-cm="goal:g-1"') && !c.includes('class="cma"') }, '',
    (() => { const d = EXP('g2'); d.BIZ['样例系统'].MODULES.g2.comments = [{ id: 'cm-1', about: { goal: 'g-1' }, text: '这一句太口语', at: '2026-12-02 10:00' }]; return d })()],
  // ---- 样例里的 g5 ----
  // 状态转换：行为「记下审核结果」的 to 是一列，状态图上画两条线，下面列两行
  ['#样例系统/module/g5', (s) => { const w = popup(s); return w.includes('<span>已报送 → 审核通过</span><span class="chip bh" data-pop="beh:b-16">') && w.includes('<span>已报送 → 已退回</span><span class="chip bh" data-pop="beh:b-16">') && !w.includes('审核通过,已退回') }, '', undefined, '?pop=wf:5'],
  // 概念那一页照成员算：五个根成员都在
  ['#样例系统/concepts/g5', (s) => mainHtml(s).includes('data-computed="1"') && ['服务记录', '发票行', '照护管理记录', '申报行', '月结单'].every((t) => mainHtml(s).includes('>' + t + '</text>'))],
  ['#样例系统/concepts/g5', inBounds],
  // ---- 旧写法的主题（模块业务是一个主题一个文件）：这一页不读它的内容，在浏览器新开一页打开旁边旧写法的只读页面，上面说一句 ----
  ['#样例系统/module/g8', (s) => mainHtml(s).includes('<div class="cv">') && mainHtml(s).includes('这个主题还是旧写法') && mainHtml(s).includes('<a href="旧写法.html#样例系统/module/g8" target="_blank" rel="noopener">在浏览器新开一页，打开旧写法的只读页面</a>') && !mainHtml(s).includes('<iframe') && !html.includes('iframe') && !html.includes('oldFrame') && !mainHtml(s).includes('data-sec=') && popup(s) === ''
    && mlBiz(s).includes('<div class="tr off" style="--d:1"><span class="tri"></span><a class="nm" href="旧写法.html#样例系统/module/g8" target="_blank" rel="noopener" title="旧写法：点了在浏览器新开一页，打开只读的旧页面">旧写法的一个主题</a><small>旧写法</small></div>') && mlFn(s).includes('选中一个业务模块、一个业务主题或者它下面的一级'), '', undefined, undefined, OLDPRE],
  // 工作台里旧写法那一页的地址是 <项目>/业务-旧写法
  ['#样例系统/module/g8', (s) => { const u = '/proj/' + encodeURIComponent('业务-旧写法') + '#样例系统/module/g8'; return mainHtml(s).includes('<a href="' + u + '" target="_blank"') && mlBiz(s).includes('<a class="nm" href="' + u + '" target="_blank" rel="noopener" title="旧写法：点了在浏览器新开一页，打开只读的旧页面">旧写法的一个主题</a>') },
    '', LIVE2((d) => { d.WB = { base: '/proj', project: '样板', pages: ['总览', '业务'] }; d.BIZ['样例系统'].MODULES.g8 = { topic: 'g8', title: '旧写法的一个主题', asks: [{ id: 'q-1', q: '旧的一条？' }] }; d.BIZ['样例系统'].MAP.topics.push({ id: 'g8', title: '旧写法的一个主题', c: 3, x: 2, y: 1, does: [], concepts: [] }) })],
  // 旧写法主题上的待定不算进没答的条数（页面上答不了）
  ['#map', (s) => mlBiz(s).includes('<a class="nm" href="旧写法.html#样例系统/module/g8" target="_blank" rel="noopener" title="旧写法：点了在浏览器新开一页，打开只读的旧页面">旧写法的一个主题</a><small>旧写法</small></div>') && mlBiz(s).includes('<i class="bdg" title="这个业务模块里还没答的待定 ' + (G2ASKS + G5NEW.asks.length) + ' 条">'), "MODULES.g8.asks = [{ id: 'q-1', q: '旧的一条？' }]; render()", undefined, undefined, OLDPRE],
  // 主题在全局图上、还没写业务；地址里的主题号这个上下文没有：各说一句
  ['#样例系统/module/g1', (s) => mainHtml(s).includes('这个主题的业务还没写')],
  ['#样例系统/module/g9', (s) => mainHtml(s).includes('样例系统 里没有主题 g9')],
  // ---- 系统那一级 ----
  // 画布上先是系统的背景一段，主题一个一张卡片，后面是全局图。新写法的主题列出它的业务事项（名字和那一句目的）、点了选中它；旧写法的灰着、点了在浏览器新开一页打开旧写法的只读页面；没写的灰着说还没写
  ['#样例系统/map', (s) => { const m = mainHtml(s)
    return m.includes('<div class="cv"><h2 class="ttl">样例系统</h2>') && !m.includes('class="crumb"') && m.includes('<div class="mcard go" data-go="theme:样例系统/g2"><b>参与者档案与她名下的钱</b><div class="cs">3 个业务事项 · ')
      && G2NEW.goals.length === 3 && G2NEW.goals.every((g) => m.includes('<li><b>' + g.name + '</b>　' + g.desc + '</li>')) && G5NEW.goals.length === 3 && G5NEW.goals.every((g) => m.includes('<li><b>' + g.name + '</b>　' + g.desc + '</li>'))
      && m.includes('<a class="mcard off go" href="旧写法.html#样例系统/module/g8" target="_blank" rel="noopener" title="旧写法：点了在浏览器新开一页，打开只读的旧页面"><b>旧写法的一个主题</b><div class="cs">旧写法</div>') && /\.ml a\.mcard[^{]*\{display:block;color:inherit;text-decoration:none\}/.test(html) && count(m, '<div class="cs">这个主题的业务还没有写</div>') === 3 && !m.includes('每个主题的业务目的')
      && m.indexOf('<div class="cards">') < m.indexOf('<h3 class="msh">全局图') && m.indexOf('<h3 class="msh">全局图') < m.indexOf('<div class="pg" style="margin-top:0"><div class="diagram"><svg') && count(m, '<g class="tp"') === 6 }, '', undefined, undefined, OLDPRE],
  // 没有新写法主题的上下文：系统那一级照旧画得出，不抛错
  ['#排版系统/map', (s) => mainHtml(s).includes('<h2 class="ttl">排版系统</h2>') && mainHtml(s).includes('<div class="mcard off"><b>申报表排版</b>') && !/undefined|NaN|\[object Object\]/.test(mainHtml(s) + mlBiz(s))],
  // 概念那一页：新写法的主题没有概念文件，概念图照成员文件算；图不出界，线不穿框
  ['#样例系统/concepts/g2', (s) => mainHtml(s).includes('<div class="diagram" data-computed="1"><svg') && mainHtml(s).includes('这张图是页面照这个主题的成员文件算出来的') && mainHtml(s).includes('>参与者档案</text>') && mainHtml(s).includes('>基金账户</text>') && !mainHtml(s).includes('class="side"')],
  ['#样例系统/concepts/g2', inBounds],
  ['#样例系统/concepts/g2', through],
  // 点图上一个框：右边出它的说明；点照成员算出来的图上的虚框不去别的页
  ['#样例系统/concepts/g2', (s) => mainHtml(s).includes('<div class="side"><b>参与者档案</b>根成员'), "fire(els.main.on.click, { target: at({ '.nd': { dataset: { n: 'm0' } } }) })"],
  ['#样例系统/concepts/g2', (s) => mainHtml(s).includes('<!--h:样例系统/concepts/g2-->'), "location.hash = '样例系统/concepts/g2'; fire(els.main.on.click, { target: at({ '.stub': { dataset: { g: '服务发生与申报' } }, '[data-computed]': {} }) }); els.canvas.innerHTML += '<!--h:' + location.hash + '-->'"],
  // 数据格式的注释里写着新写法：问题/<主题>/ 和 答案/ 分开放；旧写法的画法、旧的键，和顶掉的三块（事项视角、角色视角、主要流程速览）的代码不再留在这一页里；事项、段的画布上不再有「办法」「办完的样子」两个小标题
  ['#map', () => ['// 4. 主题（页面上叫「业务」）', '问题/<主题>/', '主题.json', '问题空间解构.json', '答案/应用层/<主题>.json', '答案/领域核心/', '领域服务.json', 'mapping.json', '待定.json', 'node tools/check-theme.js --list', 'folder: true'].every((t) => html.includes(t))
    && ['function renderModule', 'function purposesView', 'purposes: [{', 'jobs: [{', 'function goalNodes', 'const isSplit', '目的.json', '流程.json', '七个文件', 'function introView', 'function toursView', 'function drawTour', 'function drawSteps', 'function planView', 'function roleView', 'data-plan-tab', 'data-flow-stage', '事项视角', '角色视角', 'data-tour=', 'tourSteps', '主要流程速览', '.ml .tour', "sec('办法'", "sec('办完的样子'"].every((t) => !html.includes(t))
    && count(html, '<script>') === 1],
  // ---- 旁边旧写法的只读页面（旧写法.html）：原样留着的旧页面，只多四样 ----
  // 顶上一条「旧写法，等改写」；页面上不能答；工作台给的新写法的主题它不列
  ['#map', () => OLDHTML.includes('<div class="oldbar"><b>旧写法，等改写</b>') && OLDHTML.includes('<title>工作台 · 业务（旧写法，只读）</title>') && OLDHTML.includes("const post = () => { if (typeof alert === 'function') alert(READONLY) }") && OLDHTML.includes('if (b.MODULES[k]?.folder) delete b.MODULES[k]')],
  // 旧页面照样画得出旧写法的主题（它自己写死的样例还是旧写法的 g2、g5）；工作台给的数据里新写法的 g2 不出现在它的左边栏，旧写法的 g8 在
  ['#map', () => { const o = runOld('#样例系统/module/g5'); return o.main.includes('服务发生与申报 <span class="kind">· 业务</span>') && o.main.includes('data-sec="plan"') }],
  ['#map', () => { const d = LIVE2(), o = runOld('#样例系统/map', d); return !o.nav.includes('#样例系统/module/g2') && o.nav.includes('#样例系统/module/g8') }],
  // 旧页面上按答的按钮：只说一句，不改数据
  ['#map', () => { let said = ''; global.alert = (t) => { said = t }; const o = runOld('#样例系统/module/g5', undefined, "{ const n = () => (MODULES.g5.asks ?? []).filter((a) => a.answer).length, n0 = n(), q = (MODULES.g5.asks ?? []).find((a) => !a.answer); answerModule({ module: 'g5', ask: q?.id, opt: '好' }); els.main.innerHTML += '<!--a:' + (q ? 1 : 0) + ':' + (n() === n0) + '-->' }"); delete global.alert; return said.includes('只读') && o.main.includes('<!--a:1:true-->') }],
  // ---- 做不做和先后（页面里写死的样例照 sample/ 的那一份；单开时按了只改页面上这一份） ----
  // 写死的那一份和 sample/做不做和先后.json 一样
  ['#cxmap', (s) => JSON.stringify(decItems(s)) === JSON.stringify(DECFILE.items), DECOUT],
  // 上下文地图下面一张「做不做和先后」的表：所有上下文、所有主题的业务事项一行一个；「做」的照先后在最上面，后面是再看的；栏是上下文、主题、业务事项（名字，底下小字是那一句目的）、做不做、先后、为什么
  ['#cxmap', (s) => { const m = mainHtml(s)
    return decTbl(s) === '样例系统/g2/g-1:do,样例系统/g2/g-2:do,样例系统/g5/g-1:do,样例系统/g2/g-3:do,样例系统/g5/g-3:do,样例系统/g5/g-2:re'
      && m.includes('<div class="cap">做不做和先后 · 一个业务事项一行，你在这里填，角色只读</div>') && m.includes('<tr class="hd"><td>上下文</td><td>主题</td><td>业务事项</td><td>做不做</td><td>先后</td><td>为什么</td></tr>')
      && m.includes('定了做的 5 个，一共 6 个业务事项') && m.indexOf('class="diagram cxmap"') < m.indexOf('<div class="cap">做不做和先后')
      && m.includes('<a class="dnm" data-go="item:样例系统/g5/g-1" title="样例系统/g5/g-1">服务的记录、申报与扣款</a><div class="dds">' + G5NEW.goals[0].desc + '</div>')
      && m.includes('<button type="button" class="dbtn on" data-dec-key="样例系统/g5/g-1" data-dec="做" aria-pressed="true">做</button><button type="button" class="dbtn" data-dec-key="样例系统/g5/g-1" data-dec="不做">不做</button>')
      && m.includes('<input class="dnum" type="number" min="1" max="5" step="1" value="3" data-dec-key="样例系统/g5/g-1" data-dec-order="1"')
      && /data-dec-key="样例系统\/g2\/g-1" data-dec-move="-1" title="往前挪一个" disabled>/.test(m) && /data-dec-key="样例系统\/g5\/g-3" data-dec-move="1" title="往后挪一个" disabled>/.test(m) && !/data-dec-key="样例系统\/g5\/g-1" data-dec-move="-1"[^>]*disabled/.test(m)
      && m.includes('value="月结单上要不要列照护管理还没想好，先把服务的记录、申报和扣款做顺" data-dec-key="样例系统/g5/g-2" data-dec-why="1" placeholder="可以写一句为什么"')
      && !m.includes('data-dec-key="样例系统/g5/g-2" data-dec-order') && !/undefined|NaN|\[object Object\]/.test(m) }],
  // 上下文地图下面那张「各上下文到哪一步」的表：「功能」改叫「事项」，写做完的 / 定了做的业务事项；一个定了做的都没有的写「—」
  ['#cxmap', (s) => { const m = mainHtml(s); return m.includes('<td title="做完的业务事项 / 定了做的业务事项">事项</td>') && !m.includes('<td>功能</td>') && m.includes('<td class="n">样例系统</td><td class="x role">老人从注册到服务到申报的全流程；档案、基金、服务记录都在它这</td><td><span class="st ">0 / 5</span></td>') && m.includes('<td class="n">聊天 app</td><td class="x role">照护伙伴和老人、家属在手机上说话；知道她签了协议、开始服务，不管钱</td><td><span class="st none">—</span></td>') }],
  ['#cxmap', (s) => { const m = mainHtml(s); return m.includes('<td><span class="st s1">1 / 2</span></td>') && m.includes('<td><span class="st s3">3 / 3</span></td>') }, '', (() => { const d = fresh(CX8); d.PROGRESS = { c1: { 事项: { total: 2, done: 1 } }, c2: { 事项: { total: 3, done: 3 } } }; return d })()],
  // 左边栏「业务」树：业务事项那一行后面标做不做和先后（「做」的写第几，「再看」的标再看）；还没定的标「还没定」；不做的整行灰掉、标「不做」
  ['#样例系统/module/g5', (s) => { const b = mlBiz(s)
    return b.includes('<b>服务的记录、申报与扣款</b></a><small title="3 段">3 段</small><i class="dcs do" title="做不做和先后：做，排第 3">第 3</i></div>')
      && b.includes('<i class="dcs re" title="做不做和先后：再看：月结单上要不要列照护管理还没想好，先把服务的记录、申报和扣款做顺">再看</i>') && b.includes('<i class="dcs do" title="做不做和先后：做，排第 5">第 5</i>') && !b.includes('class="tr no') }],
  ['#样例系统/module/g5', (s) => { const b = mlBiz(s)
    return b.includes('<div class="tr no" style="--d:2">') && b.includes('<i class="dcs no" title="做不做和先后：不做：第一期用不上">不做</i>') && b.includes('<i class="dcs un" title="做不做和先后：还没定做不做">还没定</i>') }, '', undefined, undefined,
    "DEC.items = DEC.items.filter((x) => !(x.topic === 'g5' && x.goal === 'g-2')).map((x) => x.topic === 'g5' && x.goal === 'g-3' ? { ...x, decision: '不做', why: '第一期用不上', order: undefined } : x); "],
  // 表里按「不做」：这一行排到最后、灰掉，拿掉它的先后，后面的往前补；为什么那一格标出来要写一句；左边栏跟着变
  ['#cxmap', (s) => { const it = decItems(s), g = (t, x) => it.find((r) => r.topic === t && r.goal === x)
    return g('g2', 'g-1').decision === '不做' && g('g2', 'g-1').order === undefined && /^\d{4}-\d\d-\d\d$/.test(g('g2', 'g-1').at) && g('g2', 'g-2').order === 1 && g('g5', 'g-1').order === 2 && g('g2', 'g-3').order === 3 && g('g5', 'g-3').order === 4
      && decTbl(s).endsWith('样例系统/g5/g-2:re,样例系统/g2/g-1:no') && mainHtml(s).includes('<input class="dwhy need" type="text" value="" data-dec-key="样例系统/g2/g-1" data-dec-why="1" placeholder="写一句为什么不做：以后有人再提同一件事，看得到当时为什么不做">')
      && mainHtml(s).includes('定了做的 4 个，一共 6 个业务事项') }, DECBTN('样例系统/g2/g-1', { dec: '不做' }) + DECOUT],
  // 按「做」：还没定的、再看的排到「做」的最后一个；已经是「做」的再按一次不动
  ['#cxmap', (s) => { const it = decItems(s), g = (t, x) => it.find((r) => r.topic === t && r.goal === x)
    return g('g5', 'g-2').decision === '做' && g('g5', 'g-2').order === 6 && g('g5', 'g-2').why === DECFILE.items[5].why && decTbl(s).endsWith('样例系统/g5/g-3:do,样例系统/g5/g-2:do') && JSON.stringify(it.filter((r) => r.goal !== 'g-2' || r.topic !== 'g5')) === JSON.stringify(DECFILE.items.slice(0, 5)) }, DECBTN('样例系统/g5/g-2', { dec: '做' }) + DECBTN('样例系统/g2/g-1', { dec: '做' }) + DECOUT],
  // 上移、下移：和前一个、后一个换位，整列照旧是 1、2、3…
  ['#cxmap', (s) => decTbl(s).startsWith('样例系统/g2/g-1:do,样例系统/g5/g-1:do,样例系统/g2/g-2:do,样例系统/g5/g-3:do,样例系统/g2/g-3:do') && decItems(s).filter((r) => r.decision === '做').map((r) => r.order).sort().join() === '1,2,3,4,5',
    DECBTN('样例系统/g5/g-1', { decMove: '-1' }) + DECBTN('样例系统/g5/g-3', { decMove: '-1' }) + DECOUT],
  // 改数：排到第几就是第几，比「做」的个数还大的排到最后；不是正整数的不改、说一句
  ['#cxmap', (s) => decTbl(s).startsWith('样例系统/g2/g-2:do,样例系统/g5/g-1:do,样例系统/g2/g-3:do,样例系统/g5/g-3:do,样例系统/g2/g-1:do') && mainHtml(s).includes('<!--said:先后要写一个正整数，1 最先做-->'),
    "global.alert = (t) => { global.__said = t }; " + DECIN('样例系统/g2/g-1', { decOrder: '1' }, '9') + DECIN('样例系统/g5/g-1', { decOrder: '1' }, '0') + "els.canvas.innerHTML += '<!--said:' + global.__said + '-->'; delete global.alert; delete global.__said;"],
  // 为什么那一格：写了就记下，写空的拿掉；还没定的那一格不能写
  ['#cxmap', (s) => { const it = decItems(s); return it.find((r) => r.topic === 'g2' && r.goal === 'g-3').why === '签协议以后才有服务' && !('why' in it.find((r) => r.topic === 'g5' && r.goal === 'g-2')) && mainHtml(s).includes('data-dec-key="样例系统/g5/g-1" data-dec-why="1" disabled placeholder="先选做、不做还是再看">') },
    DECIN('样例系统/g2/g-3', { decWhy: '1' }, ' 签协议以后才有服务 ') + DECIN('样例系统/g5/g-2', { decWhy: '1' }, '') + DECOUT, undefined, undefined, "DEC.items = DEC.items.filter((x) => !(x.topic === 'g5' && x.goal === 'g-1')); "],
  // 选中一个业务事项：画布最上面一行（面包屑下面、标题上面）写着它的做不做和先后，能在这里改
  ['#样例系统/module/g5/g-1', (s) => { const c = mlCanvas(s), bar = decBarOf(s)
    return c.indexOf('<div class="crumb">') < c.indexOf('<div class="decbar"') && c.indexOf('<div class="decbar"') < c.indexOf('<h2 class="ttl">业务事项：服务的记录、申报与扣款</h2>')
      && bar.startsWith('<div class="decbar" data-dec-row="样例系统/g5/g-1"><span class="dl">做不做和先后</span><button type="button" class="dbtn on" data-dec-key="样例系统/g5/g-1" data-dec="做" aria-pressed="true">做</button>') && bar.includes('value="3" data-dec-key="样例系统/g5/g-1" data-dec-order="1"') && bar.includes('<span class="dat">2026-11-01 定的</span>') }],
  ['#样例系统/module/g5/g-1', (s) => { const bar = decBarOf(s); return bar.includes('class="dbtn on" data-dec-key="样例系统/g5/g-1" data-dec="再看"') && !bar.includes('data-dec-order') && mlBiz(s).includes('<i class="dcs re" title="做不做和先后：再看">再看</i>') && mlCanvas(s).includes('<h2 class="ttl">业务事项：服务的记录、申报与扣款</h2>') }, DECBTN('样例系统/g5/g-1', { dec: '再看' })],
  // 段那一级、步骤那一级没有这一行
  ['#样例系统/module/g5/g-1.3', (s) => !mlCanvas(s).includes('class="decbar"') && mlCanvas(s).includes('<h2 class="ttl">审核：')],
  ['#样例系统/module/g5/g-1.2', (s) => !mlCanvas(s).includes('class="decbar"') && mlCanvas(s).includes('申报</a>')],
  // 工作台上：按了发「做不做」出去，带着上下文、主题、业务事项、这一版的记号；回来的整份换掉页面上这一份、重画，不刷新页面，下一次带新的记号
  ['#cxmap', (s) => { const ps = global.__decPosts ?? []
    return ps.length === 2 && ps[0].u === 'api/' + encodeURIComponent('做不做') && JSON.stringify(ps[0].body) === JSON.stringify({ context: '样例系统', topic: 'g2', goal: 'g-3', decision: '做', sig: 'v1' }) && ps[1].body.sig === 'v2' && ps[1].body.order === 2
      && decTbl(s) === '样例系统/g2/g-3:do,样例系统/g2/g-1:un,样例系统/g2/g-2:un' && mainHtml(s).includes('<!--sig:v2-->') }, DECFETCH({ ok: true, sig: 'v2', items: [{ context: '样例系统', topic: 'g2', goal: 'g-3', decision: '做', order: 1, at: '2026-12-08' }] }) + DECBTN('样例系统/g2/g-3', { dec: '做' }) + DECBTN('样例系统/g2/g-3', { decMove: '-1' }) + DECIN('样例系统/g2/g-3', { decOrder: '1' }, '1') + DECIN('样例系统/g2/g-3', { decOrder: '1' }, '2') + "global.fetch = FETCH0; els.canvas.innerHTML += '<!--sig:' + DEC.sig + '-->'",
    LIVE2((d) => { d.CONTEXTS.push('共享内核'); d.DECISIONS = { sig: 'v1', rows: [] }; d.PROJECT = { name: 'p', contexts: [{ id: 'c', name: '样例系统', role: 'r', c: 1 }], kernel: { concepts: [] } } })],
  // 后端说不行（页面打开以后文件被改过）：照原样说给人看，页面上这一份不动
  ['#cxmap', (s) => mainHtml(s).includes('<!--said:这一处在你打开页面以后改过了：刷新页面，看一遍现在的再按-->') && decTbl(s).startsWith('样例系统/g2/g-1:do'),
    "global.alert = (t) => { global.__said = t }; " + DECFETCH({ ok: false, error: '这一处在你打开页面以后改过了：刷新页面，看一遍现在的再按' }) + DECBTN('样例系统/g2/g-1', { dec: '不做' }) + "global.fetch = FETCH0; els.canvas.innerHTML += '<!--said:' + global.__said + '-->'; delete global.alert; delete global.__said;",
    LIVE2((d) => { d.CONTEXTS.push('共享内核'); d.DECISIONS = { sig: 'v1', rows: [{ key: '样例系统/g2/g-1', context: '样例系统', topic: 'g2', topicTitle: 't', goal: 'g-1', name: 'n', desc: 'd', listed: false, decision: '做', order: 1, at: '2026-12-08' }] }; d.PROJECT = { name: 'p', contexts: [{ id: 'c', name: '样例系统', role: 'r', c: 1 }], kernel: { concepts: [] } } })],
  // 导出的一份没有做不做和先后：左边栏不标、事项画布上没有那一行
  ['#样例系统/module/g2/g-1', (s) => !mlBiz(s).includes('class="dcs') && !mlCanvas(s).includes('decbar') && mlCanvas(s).includes('<h2 class="ttl">业务事项：'), '', EXP()],
  // ---- 只列了的业务事项（开局业务建模只列了，还没有往下写） ----
  // 左边栏那一行小字写「只列了」、没有小三角；做不做和先后的表里那一行也标「只列了」
  ['#样例系统/module/g5', (s) => mlBiz(s).includes('<div class="tr" style="--d:2"><span class="tri"></span><a class="nm" data-go="item:样例系统/g5/g-4" title="' + LISTED.desc + '"><b>服务投诉的受理</b></a><small title="只列了">只列了</small><i class="dcs un"'), '', undefined, undefined, LISTEDPRE],
  ['#cxmap', (s) => mainHtml(s).includes('>服务投诉的受理</a><small class="dli">只列了</small>') && decTbl(s).endsWith('样例系统/g5/g-4:un,样例系统/g5/g-2:re') && mainHtml(s).includes('还没定的 1 个'), '', undefined, undefined, LISTEDPRE],
  // 选中它：画布只画场景（「因此要求：」后面的几条单列），写一句只列了、还没有往下写，没有泳道图、没有三张卡片
  ['#样例系统/module/g5/g-4', (s) => { const c = mlCanvas(s)
    return c.includes('<h2 class="ttl">业务事项：服务投诉的受理</h2>') && c.includes('<p class="meta">事项四 · 只列了</p>') && c.includes('<p class="lead listed">这个业务事项只列了，还没有往下写。</p>') && c.includes('<li>每一次投诉都记下来</li><li>三天之内有人回电话</li>')
      && c.includes('原料《服务协议》第九条') && c.includes('class="decbar"') && !c.includes('class="fg"') && !c.includes('<details class="dt more"') && !c.includes('class="pml"') && !c.includes('<h3 class="msh">业务数据落点') && !/undefined|NaN|\[object Object\]/.test(c + mlFn(s) + mlMem(s)) }, '', undefined, undefined, LISTEDPRE],
  // 主题那一级：主线里照样列它，两块都展开也画得出、不报缺
  ['#样例系统/module/g5', (s) => { const m = mainHtml(s); return m.includes('<span class="tn">服务投诉的受理</span><span class="tch"><em>只列了</em>') && !/undefined|\[object Object\]/.test(m) }, '', undefined, '?open=all', LISTEDPRE],
  ['#样例系统/map', (s) => mainHtml(s).includes('<li><b>服务投诉的受理</b>　' + LISTED.desc + '</li>'), '', undefined, undefined, LISTEDPRE],
  // ---- 段的名字：没写 name 的老树照旧写段一、段二 ----
  ['#样例系统/module/g5/g-1', (s) => mlBiz(s).includes('>段一<span class="gap">') && mlBiz(s).includes('>段三<span class="gap">') && mlCanvas(s).includes('>段二</a>'), '', undefined, undefined, "SAMPLE_MODULES.g5.goals[0]['sub-goals'].forEach((k) => { delete k.name }); "],
  // ---- 留言：指挥替人或者角色记的一条，时间旁边写是谁说的；人在页面上自己留的不写 ----
  ['#样例系统/module/g2', (s) => { const c = secOf(s, 'cms'); return c.includes('<i>留于</i><span>2026-12-08 10:12　<span class="cmfrom">指挥记，你 说的</span>') && c.includes('<i>留于</i><span>2026-12-08 10:20　<span class="cmfrom">指挥记，UI 设计 说的</span>') && c.includes('<i>留于</i><span>2026-12-02 10:00　<b class="cms on">') }, '',
    LIVE2((d) => { d.BIZ['样例系统'].MODULES.g2.comments = [{ id: 'cm-1', about: { goal: 'g-1' }, text: '这一句太口语', at: '2026-12-02 10:00' }, { id: 'cm-2', about: { goal: 'g-1' }, text: '经理出差的时候能不能转给别人', at: '2026-12-08 10:12', from: '你' }, { id: 'cm-3', about: { topic: true }, text: '这一屏放不下', at: '2026-12-08 10:20', from: 'UI 设计' }] }), '?open=cms'],
  // ---- 顶栏：单开时写死的四页；旁边旧写法的只读页面也是这四页 ----
  ['#cxmap', (s) => { const top = (s.match(/<!--top:([\s\S]*?)--><!--bar:/) ?? ['', ''])[1]
    return ['总览', '业务', '界面', '架构与代码'].every((t) => top.includes('>' + t + '<')) && !top.includes('项目管理') && !top.includes('>建模<') && !top.includes('>编码<') && !html.includes('项目管理')
      && html.includes("DATA.WB?.pages ?? ['总览', '业务', '界面', '架构与代码']") && OLDHTML.includes("DATA.WB?.pages ?? ['总览', '业务', '界面', '架构与代码']") && !OLDHTML.includes('项目管理') }, TOPBAR],
];
let bad = 0, isNew = false;
for (const c of cases) {
  if (c === NEW) { isNew = true; continue }
  const [h, ok, tail, data, search] = c;
  let out;
  global.window = { addEventListener() {}, DATA: data };
  global.location.search = search ?? '';
  try { out = run(h, tail, isNew ? (c[5] ?? '') : PRE) } catch (e) { console.log(h, 'ERROR', e.message, (e.stack ?? '').split('\n').slice(1, 3).join(' ')); bad++; continue }
  const pass = out.length > 0 && ok(out);
  console.log(process.env.SHOW ? '[' + cases.indexOf(c) + ']' : '', h, search ?? '', tail ? '(' + tail.slice(0, 24) + ')' : '', out.length, pass ? 'ok' : 'FAIL');
  if (!pass && process.env.SHOW) console.log('    ', String(ok).slice(0, +process.env.SHOW));
  if (!pass) bad++;
}

// 收没收起记在这个浏览器里（localStorage 的「业务页-收起的栏」）：记着两块都收起的，一打开整条就是收起的窄条；点开系统功能，记下的只剩成员
{
  const saved = { '业务页-收起的栏': '["fn","mem"]' }
  global.localStorage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = String(v) } }
  global.window = { addEventListener() {}, DATA: undefined }; global.location.search = ''
  let got = ''
  try { run('#样例系统/module/g5', "{ const st = () => els['col-fn'].className + '|' + els['col-mem'].className + '|' + els['col-side'].className, a = [st()]; fire(els.main.on.click, { target: at({ '[data-colfold]': { dataset: { colfold: 'fn' } } }) }); a.push(st()); global.__fold = a.join() }"); got = global.__fold + '|' + saved['业务页-收起的栏'] } catch (e) { got = 'ERROR ' + e.message }
  delete global.localStorage; delete global.__fold
  const pass = got === 'col folded|col folded|side2 folded,col|col folded|side2|["mem"]'
  console.log('', '收起的栏记在浏览器里，打开时照记下的收起', pass ? 'ok' : 'FAIL ' + got)
  if (!pass) bad++
}

// ---- 多级页面一级一级点开，看每一级画得出来、不报错、不空 ----
// 页面只跑一遍，多级页面是活的那一个；点击走主区的点击处理（和浏览器里一样）
let mlPass = 0, mlFail = 0;
(() => {
global.window = { addEventListener() {}, DATA: undefined }; global.location.search = '';
run('#样例系统/map', "global.__ML = { app: ML(), view: () => view }");
const APP = global.__ML.app, location = global.location;
const ok = (name, cond, more) => { if (cond) mlPass++; else { mlFail++; console.log('不过：' + name + (more ? '\n  ' + more : '')); } };
const canvas = () => els.canvas.innerHTML, biz = () => els['col-biz'].innerHTML, fn = () => els['col-fn'].innerHTML, mem = () => els['col-mem'].innerHTML;
const BAD = /undefined|NaN|\[object Object\]|null</;
function open(key, name) {
  let err = null;
  try { APP.select(key) } catch (e) { err = e }
  ok(name + '：点得开', !err, err && err.stack);
  if (err) return false;
  ok(name + '：画布不空', canvas().length > 200, canvas().slice(0, 200));
  const all = els.canvas.innerHTML + biz() + fn() + mem();
  const m = all.match(BAD);
  ok(name + '：四栏里没有 undefined、NaN、[object Object]', !m, m && all.slice(Math.max(0, m.index - 160), m.index + 40));
  return true;
}
const act = (a) => fire(els.topbar.on.click, { target: at({ '[data-act]': { dataset: { act: a } } }) });
const click = (sel, dataset) => fire(els.main.on.click, { preventDefault() {}, target: { closest: (q) => (q === sel ? { dataset } : q === '.ml' ? {} : null) } });

ok('多级页面拿到样板的两个主题', Object.keys(APP.TH).join() === '样例系统/g2,样例系统/g5');
ok('选中一个系统：画布上是它的背景、主题的卡片，后面是全局图', APP.state().SEL === 'sys:样例系统' && canvas().includes('政府出钱替老人买居家照护服务') && canvas().indexOf('<div class="cards">') < canvas().indexOf('<h3 class="msh">全局图') && canvas().includes('<g class="tp" data-g="g2">'));
APP.select(APP.K.theme(APP.TH['样例系统/g2']));
ok('进一个主题：业务那一栏主题后面写着几个业务事项、几步，段还没有展开', biz().includes('3 个业务事项 · ') && !biz().includes('data-go="stage:'));
ok('选中的换了主题，页面记着的那一页、地址跟着换', global.__ML.view() === 'module/g2' && location.hash === '样例系统/module/g2');

const ctx = '样例系统';
const T = (id) => APP.TH[ctx + '/' + id];
let nTheme = 0, nItem = 0, nStage = 0, nStep = 0, nFn = 0, nMem = 0, nBeh = 0;
for (const tid of ['g2', 'g5']) {
  const t = T(tid);
  if (open(APP.K.theme(t), '主题 ' + tid)) {
    nTheme++;
    const c = canvas(), intro = (t.raw.topic && t.raw.topic.intro) || {};
    ok('主题 ' + tid + '：标题「' + t.title + '在做什么」', c.includes('<h2 class="ttl">' + t.title + '在做什么</h2>'));
    { // 输入和数据落点：在主题职责和主要业务事项之间；右边一个成员一张卡，左边是从外面交东西进来的命令
      const io = c.indexOf('<h3 class="msh">输入和数据落点'), box = c.slice(io, c.indexOf('<h3 class="msh">主题职责'));
      const own = t.members.flatMap((m) => [m.name, ...(m.children || []).map((x) => x.name)]).filter(Boolean);
      const cmds = Object.values(t.fns).filter((x) => x.kind === '命令').map((x) => x.f);
      // 许哪几个角色照权限表里这个主题的那几行（t.perm），没有的照旧看命令上写着的 who
      const isIn = (f) => !((t.perm[f.id] ? t.perm[f.id].roles : f.who) || []).length || !(f.in || []).some((x) => own.some((nm) => String(x.name || '').includes(nm)));
      ok('主题 ' + tid + '：「输入和数据落点」在负责的业务场景下面，它下面是并排的主题职责和每个人来这里做什么', (() => { const at = ['负责的业务场景', '输入和数据落点', '主题职责', '每个人来这里做什么'].map((x) => c.indexOf('<h3 class="msh">' + x)); return at.every((x, i) => x > 0 && (!i || x > at[i - 1])) && c.slice(at[1], at[2]).includes('<div class="two"><div>'); })());
      ok('主题 ' + tid + '：数据落点一个成员一张卡，点了去成员', t.members.length > 0 && t.members.every((m) => box.includes('data-tf="mem:' + m.name + '"><a class="op" data-go="' + APP.K.mem(t, m.name) + '">打开</a><b>' + m.name + '</b>')));
      ok('主题 ' + tid + '：输入只列从外面交东西进来的命令', cmds.some(isIn) && cmds.every((f) => box.includes('data-go="' + APP.K.fn(t, f.id) + '"') === isIn(f)), cmds.filter(isIn).map((f) => f.id).join());
      ok('主题 ' + tid + '：中间的框写主题的名字', box.includes('<div class="tbox"><b>' + t.title + '</b>'));
      ok('主题 ' + tid + '：中间的框下方一个业务事项一行，分了段的列段、没有分段的列步骤', t.items.every((it) => box.includes('data-tf="it:' + it.gid + '"') && (it.stages.length ? it.stages.every((S) => box.includes('data-go="' + APP.K.stage(t, S.gid) + '">' + S.label + '</a>')) : it.all.every((e) => box.includes('data-go="' + APP.K.step(t, e.gid) + '"')))));
      ok('主题 ' + tid + '：每个输入记着它是哪几个业务事项的，有业务事项记着它落在哪几个成员上', cmds.filter(isIn).every((f) => box.includes('data-tf="in:' + f.id + '" data-its="' + t.items.filter((it) => it.all.some((e) => e.fid === f.id)).map((it) => it.gid).join(' ') + '"')) && t.items.some((it) => !box.includes('data-tf="it:' + it.gid + '" data-mems=""')));
    }
    ok('主题 ' + tid + '：负责的业务场景是 intro.scene；主要业务事项下面的那一段（intro.line）不画', c.includes(intro.scene) && !c.includes(intro.line));
    ok('主题 ' + tid + '：每个人来这里做什么不用表格，一个角色一个名字，says 照句号拆成一条条', (intro.roles || []).length > 0 && (intro.roles || []).every((r) => c.includes('<div class="rl"><b>' + r.who + '</b><ul><li>' + r.says.split('。')[0] + '。</li>')) && c.split('<div class="rl">').length - 1 === intro.roles.length && !c.includes('tbl roles'));
    ok('主题 ' + tid + '：主题职责一条一行', (intro.duty || []).every((d) => c.includes('<li>' + d + '</li>')) && c.indexOf(intro.duty[0]) > c.indexOf('<h3 class="msh">主题职责') && c.indexOf(intro.duty[0]) < c.indexOf('<h3 class="msh">每个人来这里做什么'));
  }
  for (const it of t.items) {
    if (open(APP.K.item(t, it.gid), '事项 ' + tid + ' ' + it.gid)) { nItem++; const c = canvas(); const story = c.indexOf('<p class="lead">'), lane = c.indexOf('class="fg"'), more = c.indexOf('<details class="dt more"><summary>' + ((it.node.scene || '').includes('因此要求：') ? '因此要求、' : '') + '业务目的、业务方案、业务数据落点</summary>');
      const pur = c.indexOf('<h3 class="msh">业务目的</h3>'), land = c.indexOf('<h3 class="msh">业务数据落点');
      ok('事项 ' + tid + ' ' + it.gid + '：标题「业务事项：名字」，讲出了什么事的那几段照旧摆着，「因此要求」和三张卡片收在一个折着的块里，都在图前面', c.includes('<h2 class="ttl">业务事项：' + it.node.name + '</h2>') && story > 0 && more > story && pur > more && land > pur && lane > land && c.indexOf('<h2') < story && !c.slice(0, more).includes('<b>因此要求</b>'));
      ok('事项 ' + tid + ' ' + it.gid + '：' + (it.stages.length ? '「分 n 段，从左到右」，最上面一条色带一段一格' : '「不分段 · n 步」，没有色带'), it.stages.length ? c.includes('分 ' + it.stages.length + ' 段，从左到右') && (c.match(/<div class="fg-band"/g) || []).length >= it.stages.length : c.includes('不分段 · ' + it.all.length + ' 步') && !c.includes('class="fg-band"') && c.includes('class="fgb"'));
      const shown = it.all.filter((e) => c.includes('data-gid="' + e.gid + '"')), hid = it.all.filter((e) => !shown.includes(e)), keys = [...c.matchAll(/class="fg-fold" data-tg="([^"]+)"/g)].map((m) => m[1]);
      ok('事项 ' + tid + ' ' + it.gid + '：一行一个来办的人，一步一个框，最下面一行一步一格；可选的一步先折成窄窄的一列，折着的不画框', shown.length > 0 && c.includes('class="fg-l" data-lane=') && shown.every((e) => c.includes('data-of="' + e.gid + '"')) && hid.every((e) => e.optional) && (hid.length > 0) === (keys.length > 0) && c.includes('这一步里系统办了什么'));
      keys.forEach((k) => APP.toggle(k)); const c2 = canvas(); keys.forEach((k) => APP.toggle(k));
      ok('事项 ' + tid + ' ' + it.gid + '：点开折着的，每一步都有一个框，头一列上有收回去的 ▾；再点收回去，和原来一样', it.all.every((e) => c2.includes('data-gid="' + e.gid + '"')) && !c2.includes('class="fg-fold"') && (keys.length ? c2.includes('class="fg-shut" data-tg="' + keys[0] + '"') && APP.state().OPTOPEN.length === 0 : c2 === c) && canvas() === c);
    }
    const stages = []; const go = (S) => { stages.push(S); S.sub.forEach(go) }; it.stages.forEach(go);
    for (const S of stages) if (open(APP.K.stage(t, S.gid), '段 ' + tid + ' ' + S.gid)) { nStage++; const c = canvas(); const story = c.indexOf('<p class="lead">'); const pur = c.indexOf('<h3 class="msh">业务目的</h3>'), lane = c.indexOf('这一段谁来做什么'), land = c.indexOf('<h3 class="msh">业务数据落点');
      ok('段 ' + tid + ' ' + S.gid + '：标题是段名，故事、「业务目的」「业务方案」两张卡片收在折着的块里、在「这一段谁来做什么」的图前面，' + (S.node.plan ? '业务数据落点在方案后面、图前面' : '只有一步的写方案就是这一步的那条命令、没有业务数据落点') + '，底下一行图例', c.includes('<h2 class="ttl">' + S.label + '：') && story > 0 && pur > story && c.indexOf('<h3 class="msh">业务方案', pur) > pur && c.indexOf('<h3 class="msh">业务方案', pur) < lane && lane > pur && c.indexOf('class="fg"') > lane && c.includes('<details class="dt more"><summary>' + ((S.node.scene || '').includes('因此要求：') ? '因此要求、' : '') + '业务目的、业务方案' + (S.node.plan ? '、业务数据落点' : '') + '</summary>')
        && (S.node.plan ? land > pur && land < lane && c.includes(S.node.plan.end) : land < 0 && c.indexOf('这一段只有一步，方案就是这一步的那条') > pur && c.indexOf('这一段只有一步，方案就是这一步的那条') < lane) && c.includes('class="mleg"')); }
    for (const e of it.all) if (open(APP.K.step(t, e.gid), '步骤 ' + tid + ' ' + e.gid)) {
      nStep++;
      ok('步骤 ' + tid + ' ' + e.gid + '：下面画的是这一步那条命令（或者查询、响应）的图，不画泳道；有能办的人、故事、碰到这些情况', canvas().includes('class="mcg"') && canvas().includes('<h3 class="msh">这一步的' + t.fns[e.fid].kind) && canvas().includes('data-go="fn:' + ctx + '/' + tid + '/' + e.fid + '">每一步细说、测试点开看</a>') && !canvas().includes('data-lane=') && canvas().includes('能办的人') && canvas().includes('<span class="tg">碰到这些情况</span>'));
      ok('步骤 ' + tid + ' ' + e.gid + '：故事在标题下面、图前面', canvas().indexOf('<p class="lead">') > canvas().indexOf('<h2') && canvas().indexOf('<p class="lead">') < canvas().indexOf('class="mcg"'));
      ok('步骤 ' + tid + ' ' + e.gid + '：系统功能那一栏有「这一步」一组，里面有它的那一条', fn().includes('（这一步）') && fn().includes('data-go="fn:' + ctx + '/' + tid + '/' + e.fid + '"'));
    }
  }
  for (const fid of Object.keys(t.fns)) if (open(APP.K.fn(t, fid), '系统功能 ' + tid + ' ' + fid)) {
    nFn++;
    ok('系统功能 ' + tid + ' ' + fid + '：有从左到右的图（输入框、容器、返回结果、副作用汇总）、每一步细说、测试、谁能做、输入', canvas().includes('class="mcg"') && canvas().includes('class="cg-in"') && canvas().includes('class="ib"') && canvas().includes('class="cg-box"') && canvas().includes('<b>返回结果</b>') && canvas().includes('<b>副作用汇总</b>') && canvas().includes('从左到右') && canvas().includes('每一步细说') && canvas().includes('测试') && canvas().includes('谁能做') && canvas().includes('回答树上的'));
  }
  for (const m of t.members) if (open(APP.K.mem(t, m.name), '成员 ' + tid + ' ' + m.name)) nMem++;
  for (const bid of Object.keys(t.behs)) if (open(APP.K.beh(t, bid), '行为 ' + tid + ' ' + bid)) nBeh++;
}
const want = (tid) => { const t = T(tid); return { items: t.items.length, steps: t.items.reduce((n, it) => n + it.all.length, 0), fns: Object.keys(t.fns).length } };
ok('点开的个数对得上：主题 2、事项 6', nTheme === 2 && nItem === 6, `主题 ${nTheme}、事项 ${nItem}`);
ok('每个步骤、每条系统功能都点开了', nStep === want('g2').steps + want('g5').steps && nFn === want('g2').fns + want('g5').fns, `步骤 ${nStep}、系统功能 ${nFn}`);
ok('命令、查询都在里面：g5 有 7 条命令、5 条查询，g2 有 4 条命令、6 条查询', ['c-1', 'c-2', 'c-3', 'c-5', 'c-6', 'c-7', 'c-9', 'q-1', 'q-2', 'q-3', 'q-4', 'q-5'].every((x) => T('g5').fns[x]) && !T('g5').fns['c-8'] && ['c-1', 'c-2', 'c-3', 'c-4', 'q-1', 'q-2', 'q-3', 'q-4', 'q-5', 'q-6'].every((x) => T('g2').fns[x]));
console.log(`点开了：主题 ${nTheme}、事项 ${nItem}、段 ${nStage}、步骤 ${nStep}、系统功能 ${nFn}、成员 ${nMem}、行为和领域服务 ${nBeh}`);

// g5 第一个事项：三段
const g5 = T('g5'), g2 = T('g2');
ok('g5 第一个事项数出三段', g5.items[0].stages.length === 3 && g5.items[0].stages.map((S) => S.gid).join() === 'g-1.1,g-1.2,g-1.3');
APP.select(APP.K.item(g5, 'g-1'));
ok('g5 第一个事项：业务那一栏后面写「3 段」，三段都列出来，段那一行写段的名字，后面写着谁来办', biz().includes('<small title="3 段">3 段</small>') && biz().includes('>记录服务<span class="gap">') && biz().includes('>申报<span class="gap">') && biz().includes('>审核<span class="gap">') && !biz().includes('段一') && /记录服务<span class="gap"><\/span>[^<]*<\/a><small title="照护伙伴">照护伙伴<\/small>/.test(biz()));
ok('g5 第一个事项：分 3 段的横带，没有速览', canvas().includes('分 3 段，从左到右') && !canvas().includes('从记录到扣款') && !canvas().includes('从发票到扣款') && !('tourSteps' in APP));
ok('g5 其余两个事项不分段，一步', g5.items[1].stages.length === 0 && g5.items[1].all.length === 1 && g5.items[2].all.length === 1);
APP.select(APP.K.item(g5, 'g-2'));
ok('不分段的事项后面写「不分段 · 1 步」', biz().includes('不分段 · 1 步'));
ok('g2 三个事项都不分段：g-1 两步、g-2 两步各办各的、g-3 一步加一个可选的查询', g2.items.map((it) => it.stages.length + ':' + it.all.map((e) => (e.optional ? '可选' : e.num) + e.fid).join('/')).join(' ') === '0:1c-1/2c-3 0:1c-4/2q-5 0:可选q-2/1c-2', g2.items.map((it) => it.all.map((e) => e.num + e.fid).join('/')).join(' '));
ok('g2 的 g-2 下面各办各的，不交给下一步', APP.nextOf(g2, g2.entryOf['g-2.1']) === null);

// 「记录服务」那一段（g-1.1）里的分路
const s1 = g5.items[0].stages[0];
ok('「记录服务」那一段分两路：自己的工作者 ①，外部服务方 ① ②', s1.entries.map((e) => e.num + e.fid).join() === '1c-1,1c-2,2c-3' && s1.entries[0].bwhen === '服务由注册服务方自己的工作者提供');
APP.select(APP.K.stage(g5, 'g-1.1'));
ok('「记录服务」那一段展开以后业务那一栏有分路的标签', biz().includes('分路：服务由外部服务方提供'));
ok('「记录服务」那一段的画布上，系统功能分「第 1 步」「第 2 步」', fn().includes('第 1 步') && fn().includes('第 2 步'));

// 步骤：画的是这一步那条命令的图
APP.select(APP.K.step(g5, 'g-1.1.2.1.2'));
const c3 = canvas();
ok('g5 c-3 那一步：标题「② 照护伙伴：核对发票行并依据它记录服务」，面包屑到「记录服务」那一段', c3.includes('② 照护伙伴：核对发票行并依据它记录服务') && c3.includes('>记录服务</a>'));
ok('g5 c-3 那一步：下面是 c-3 这条命令的图，标题后面是命令的名字，图上面一行小字带着去命令页面的链接', c3.includes('<h3 class="msh">这一步的命令<small>核对发票行并依据它记录服务</small>') && c3.includes('c-3 · 命令 · <a data-go="fn:样例系统/g5/c-3">每一步细说、测试点开看</a>') && c3.includes('class="cg-cell"'));
ok('g5 c-3 那一步：图上是用这个主题自己的查询 q-4 取服务协议的那一格，不再向「服务方与协议」查', c3.includes('查一位老人签的服务协议包含哪些服务项') && !c3.includes('向「服务方与协议」查'));
ok('g5 c-3 那一步：不画泳道，没有一人一道的摆法', !c3.includes('data-lane=') && !c3.includes('class="lrow"') && !c3.includes('class="capw"'));
ok('g5 c-3 那一步：「办完交给」一行写着「申报」那一段的 ①，点了去那一步', c3.includes('<span class="tg">办完交给</span>') && c3.includes('data-go="step:样例系统/g5/g-1.2">申报 ① 财务：将待申报的服务记录生成申报行并报送政府</a>'));
ok('g5 c-3 那一步：另一路是碰到的情况', c3.includes('分路 [服务由注册服务方自己的工作者提供]'));

APP.select(APP.K.step(g5, 'g-1.3.1'));
const c7 = canvas();
ok('g5 c-7 那一步：发出事件的那一格带着「只在政府返回的是通过时」，没有接着办的响应（扣款由 g2 的财务办）', c7.includes('只在政府返回的是通过时') && !c7.includes('接着办：') && !c7.includes('提请扣款'));
ok('g5 c-7 那一步：可选的查询 q-3 是「碰到这些情况」里的 a，写着它在 ① 以后，点了去那一步', c7.includes('<b>a</b> 可选的一步 · 在 ① 登记政府对申报行的审核结果 以后：') && c7.includes('data-go="step:样例系统/g5/g-1.3.3">查一行申报行是否已通过政府审核、是否已扣款</a>'));
ok('g5 c-7 那一步：系统功能那一栏有「碰到的情况 a」，有 q-3，没有 h-1', fn().includes('碰到的情况 a') && fn().includes('/g5/q-3"') && !fn().includes('/g5/h-1"'));
ok('g5 c-7 那一步：成员那一栏有申报行和它被调用的行为 b-16', mem().includes('mem:样例系统/g5/申报行') && mem().includes('beh:样例系统/g5/b-16'));

// 同一个上下文里，g2 的扣款直接调用 g5 用的成员 申报行 的行为（b-17），不再请 g5 的命令
APP.select(APP.K.step(g2, 'g-2.1'));
const c4s = canvas();
ok('g2 c-4 那一步：图上第 1 格是申报行的行为 b-17，没有外部查询、外部命令的格', /<div class="sb beh" data-n="1"><div class="st"><span>申报行的行为<\/span><i>b-17<\/i><\/div>/.test(c4s) && !c4s.includes('向「服务发生与申报」'));
ok('g2 c-4 那一步：成员那一栏有申报行和 b-17', mem().includes('mem:样例系统/g2/申报行') && mem().includes('beh:样例系统/g2/b-17'));

// 命令那一级
APP.select(APP.K.fn(g5, 'c-3'));
const f3 = canvas();
ok('g5 c-3 命令：回答树上 g-1.1.2.1.2，用在「记录服务」那一段的 ②', f3.includes('g-1.1.2.1.2</a>') && f3.includes('记录服务 › ② 照护伙伴'));
ok('g5 c-3 命令：每一步细说里规则的检查写整句、拦下时发出的错误、为了什么（守着约束）', f3.includes('<span class="dl">整句</span><span class="dv">只有处于「待核对」的发票行才能核对') && f3.includes('<span class="dl">拦下时发出的错误</span><span class="dv"><span class="errt">发票行不是待核对') && f3.includes('守着约束 g-1.1.2.1.2.1/c1「发票行上的一行只记成一次服务。」'.replace('发票行上的一行', '发票上的一行')));
ok('g5 c-3 命令：副作用挂在引起它的那一步下面（新建凭据、状态改变、事件），右边有汇总', f3.includes('<i>状态改变</i></span><span>发票行：待核对 → 已核对') && f3.includes('<i>新记录</i></span><span>新建一份凭据') && f3.includes('<span class="fl2 ev"><i>事件</i></span><span>服务已记录') && f3.includes('副作用汇总'));
ok('g5 c-3 命令：说明照 note 写', f3.includes('核对、记成凭据、留下记录在这一步里一起办成'));
// 行为的一步写了它自己改哪几栏的（{ say, attrs }）：这几栏挂在这一步下面，最后一步下面不再把整个行为改的栏列全
APP.select(APP.K.beh(g2, 'b-6'));
const b6 = canvas(), b6cells = b6.split('class="cg-cell"').slice(1).map((x) => x.split('class="cg-out"')[0]);
ok('g2 b-6 行为：两步各自改的栏挂在各自下面，新记录挂在最后一步下面；右边的副作用汇总是整个行为的；每一步细说里写着改了哪几栏', b6cells.length === 2
  && b6cells[0].includes('<i>记下</i></span><span>基金账户：哪位老人名下的、她名下的基金、服务类型</span>') && !b6cells[0].includes('余额</span>') && !b6cells[0].includes('新记录')
  && b6cells[1].includes('<i>记下</i></span><span>基金账户：余额</span>') && b6cells[1].includes('<i>新记录</i></span><span>新建一个基金账户') && !b6cells[1].includes('服务类型')
  && b6.split('class="cg-out"')[1].includes('基金账户：哪位老人名下的、她名下的基金、服务类型、余额</span>') && !b6.includes('没有写是哪一步改的')
  && b6.includes('<span class="dl">改了哪几栏</span><span class="dv">余额</span>'));
APP.select(APP.K.fn(g5, 'q-1'));
ok('g5 q-1 查询：树上没有对着它的目的，被 c-6 第 1 步调用', canvas().includes('树上没有对着它的目的') && canvas().includes('c-6 将待申报的服务记录生成申报行并报送政府 第 1 步'));
APP.select(APP.K.fn(g5, 'q-4'));
ok('g5 q-4 查询：只给命令用，树上没有对着它的目的，被 c-1 第 1 步、c-3 第 1 步调用', canvas().includes('树上没有对着它的目的') && canvas().includes('c-1 记录注册服务方自己的工作者提供的一次服务 第 1 步') && canvas().includes('c-3 核对发票行并依据它记录服务 第 1 步'));
APP.select(APP.K.fn(g5, 'q-3'));
ok('g5 q-3 查询：财务自己查，回答树上 g-1.3.3，不写给别的主题调用', canvas().includes('g-1.3.3</a>') && !canvas().includes('写着给它调用'));
APP.select(APP.K.fn(g2, 'c-4'));
ok('g2 c-4 命令：调用申报行的行为 b-17，没有谁叫它（只有财务自己办）', canvas().includes('b-17') && !canvas().includes('「服务发生与申报」h-1'));
ok('g2 c-4 命令：业务那一栏跟着到 g2 的 g-2.1 那一步', APP.state().CTX === 'step:样例系统/g2/g-2.1');
APP.select(APP.K.beh(g2, 'ds-1'));
ok('g2 ds-1 领域服务：被 c-3 第 3 步调用，步骤里带着条件', canvas().includes('c-3 记下分到资金并开出她名下的基金 第 3 步') && canvas().includes('只在她名下还没有开过基金账户时'));
// 查询的行为：领域服务的图上那一格标「某某的查询的行为」，下面不挂副作用；它自己的画布写着是查询的行为、回什么、没有副作用；成员那一栏它后面标「查询」
{
  const cv = canvas();
  ok('g2 ds-1 领域服务：调用 b-4、b-5 的两格标「参与者档案的查询的行为」，下面不挂副作用', cv.includes('<div class="sb beh" data-n="1"><div class="st"><span>参与者档案的查询的行为</span><i>b-4</i></div>') && cv.includes('<div class="sb beh" data-n="2"><div class="st"><span>参与者档案的查询的行为</span><i>b-5</i></div>')
    && !cv.split('data-n="1"')[1].split('data-n="2"')[0].includes('class="fxb"'));
  APP.select(APP.K.fn(g2, 'c-3'));
  ok('g2 c-3 命令：成员那一栏 b-4、b-5 后面标「查询」，修改的行为不标', /data-go="beh:样例系统\/g2\/b-4"[^>]*><span class="nm">[^<]*<\/span><small>查询<\/small>/.test(mem()) && /data-go="beh:样例系统\/g2\/b-5"[^>]*><span class="nm">[^<]*<\/span><small>查询<\/small>/.test(mem()) && /data-go="beh:样例系统\/g2\/b-6"[^>]*><span class="nm">[^<]*<\/span><\/a>/.test(mem()));
  APP.select(APP.K.beh(g2, 'b-5'));
  const b5 = canvas();
  ok('g2 b-5 查询的行为：写着是查询的行为，被 ds-1 第 2 步调用，右边写回什么、没有副作用', b5.includes('b-5 · 查询的行为 · ') && b5.includes('ds-1 照她的档案把分到的钱落到她名下的基金账户上 第 2 步') && b5.includes('这一次分到多少钱（澳元）。') && b5.includes('<div class="mut">没有副作用</div>'));
  APP.select(APP.K.beh(g2, 'ds-1'));
}
// 领域服务里的「计算」：照调用查询的行为那一格画（同一种框色），框里是算出的是什么，每一步细说里是怎么算；命令那一级「里面」也列出来。样例里没有，临时加一步，看完拿掉
{
  const ds1 = g2.behs['ds-1'].b;
  ds1.steps.push({ kind: '计算', short: '这一次要补多少', rule: '这一级一季的全额，减去这个账户先前已经分到的数。', from: [2] });
  APP.select(APP.K.beh(g2, 'ds-1'));
  const cv = canvas();
  ok('g2 ds-1 加一步计算：图上是一格「计算」，框色和调用查询的行为那一格一样，框里是算出的是什么', cv.includes('<div class="sb beh" data-n="5"><div class="st"><span>计算</span></div><div class="sx"><b>这一次要补多少</b>'));
  ok('g2 ds-1 加一步计算：每一步细说里写「怎么算」和用到第 2 步', cv.includes('<span class="dl">怎么算</span><span class="dv">这一级一季的全额，减去这个账户先前已经分到的数。</span>') && cv.includes('<span class="dk">计算</span>') && cv.includes('第 2 步取来的'));
  APP.select(APP.K.fn(g2, 'c-3'));
  ok('g2 c-3 命令：调用的领域服务「里面」列出计算那一步', canvas().includes('5. 计算 <b>这一次要补多少</b>：这一级一季的全额'));
  ds1.steps.pop();
}

// 点的方式：箭头只开合，名字才选中；后退、全局上下文地图
APP.select(APP.K.theme(g2));
const before = APP.state().SEL;
if (APP.state().OPEN.includes('theme:样例系统/g5')) APP.toggle('theme:样例系统/g5');   // 前面点开过，先收起来
ok('收起的主题，下面的事项不列', !biz().includes('服务的记录、申报与扣款'));
click('[data-tg]', { tg: 'theme:样例系统/g5' });
ok('点主题前面的箭头：展开了，选中的没有变', APP.state().OPEN.includes('theme:样例系统/g5') && APP.state().SEL === before && biz().includes('服务的记录、申报与扣款'));
click('[data-tg]', { tg: 'theme:样例系统/g5' });
ok('再点一下箭头：收起来，选中的还是没有变', !APP.state().OPEN.includes('theme:样例系统/g5') && !biz().includes('服务的记录、申报与扣款') && APP.state().SEL === before);
click('[data-go]', { go: 'step:样例系统/g5/g-1.2' });
ok('点步骤的名字：选中它，它上面几级都展开', APP.state().SEL === 'step:样例系统/g5/g-1.2' && APP.state().OPEN.includes('stage:样例系统/g5/g-1.2') && canvas().includes('① 财务：将待申报的服务记录生成申报行并报送政府'));
ok('只有一步的段：「申报」那一段下面那一步也是 ①', biz().includes('>申报<span class="gap">') && /stage:样例系统\/g5\/g-1\.2[\s\S]*step:样例系统\/g5\/g-1\.2/.test(biz()));
click('[data-go]', { go: 'fn:样例系统/g5/c-6' });
ok('点系统功能里的命令：画布画命令，业务那一栏还在那一步', APP.state().SEL === 'fn:样例系统/g5/c-6' && APP.state().CTX === 'step:样例系统/g5/g-1.2' && els.back.disabled === false);
act('back');
ok('后退：回到那一步', APP.state().SEL === 'step:样例系统/g5/g-1.2');
act('home');
ok('全局上下文地图：什么都不选，画布画上下文地图，业务一栏没有一行亮着，系统功能、成员两块空着说一句', APP.state().SEL === 'x:home' && canvas().includes('<h2 class="ttl">上下文地图</h2>') && canvas().includes('class="diagram cxmap"') && global.__ML.view() === 'cxmap' && location.hash === 'cxmap' && !biz().includes('class="tr on"') && fn().includes('选中一个业务模块、一个业务主题或者它下面的一级') && mem().includes('选中一个业务模块、一个业务主题或者它下面的一级'));
act('back');
ok('从什么都没选后退：回到刚才那一步', APP.state().SEL === 'step:样例系统/g5/g-1.2');
// 样子：页头、系统功能和成员两块的标题条、圆点、开合
ok('深蓝的那一条没有了：后退、全局上下文地图在顶栏右上角，样子在框架的样式里（lib/shell.css），不是实心橙色', !html.includes('class="top"') && !html.includes('.ml .top') && !html.includes('mact') && els.topbar.innerHTML.includes('<button class="tact" type="button" id="back" data-act="back"') && /\.topbar \.acts \.tact \{[^}]*background: transparent/.test(fs.readFileSync(`${__dirname}/../../lib/shell.css`, 'utf8')));
ok('页面自己没有切明暗的按钮，暗色只写在 @media 里那一份，由框架右上角的开关管', !html.includes('data-act="theme"') && !html.includes(':root[data-theme="dark"]') && html.includes(':root:not([data-theme="light"]) .ml{'));
APP.select(APP.K.step(g5, 'g-1.3.1'));
ok('系统功能一栏顶上的标题条写着个数，每一项前面一个圆点：命令蓝、查询绿、响应橙褐（样例里没有响应了，只看样式里有它的颜色）', /<div class="ch" data-colfold="fn"[^>]*><i class="cf"><\/i><b>系统功能<\/b>\d+<\/div>/.test(fn()) && fn().includes('<i class="dot cmd"></i>') && html.includes('.ml .dot.hdl:where(:not(.pg *)){background:var(--hdl)}') && fn().includes('<i class="dot qry"></i>'));
ok('成员一栏顶上写着被调用到的成员和行为的个数，成员后面写几个行为，行为不带圆点', /<div class="ch" data-colfold="mem"[^>]*><i class="cf"><\/i><b>成员<\/b>被调用到的成员和行为 \d+<\/div>/.test(mem()) && mem().includes('<small>1 个行为</small>') && !/class="bi[^"]*"[^>]*><i class="dot/.test(mem()));
const fkey = 'fg|step:样例系统/g5/g-1.3.1|碰到的情况 a';
click('[data-tg]', { tg: fkey });
ok('系统功能一栏「碰到的情况 a」点一下收起来，里面的 q-3 不列了', APP.state().FOLD.includes(fkey) && !fn().includes('/g5/q-3"') && fn().includes('<span class="tri">▸</span>碰到的情况 a'));
click('[data-tg]', { tg: fkey });
ok('再点一下展开', fn().includes('/g5/q-3"'));
const mkey = 'mf|样例系统/g5|申报行';
click('[data-tg]', { tg: mkey });
ok('成员一栏点成员前面的三角收起它的行为', !mem().includes('beh:样例系统/g5/b-16'));
click('[data-tg]', { tg: mkey });
APP.select(APP.K.fn(g2, 'c-1'));
ok('g2 c-1 命令：规则的检查是米黄的一格，下面「不满足」指向红色的错误框', /<div class="sb chk" data-n="2">[\s\S]*?<\/div><\/div><div class="miss">不满足<\/div><div class="eb">错误：这个编号已经有参与者档案<\/div>/.test(canvas()));
ok('g2 c-1 命令：调用行为是蓝的一格，标题是「某成员的行为」，右上角行为号，下面状态改变', /<div class="sb beh" data-n="3"><div class="st"><span>参与者档案的行为<\/span><i>b-1<\/i><\/div>/.test(canvas()) && canvas().includes('（新建） → 已建档'));
ok('g2 c-1 命令：输入是两个框，返回结果写着新建的参与者档案', (canvas().match(/<div class="ib">/g) || []).length === 2 && canvas().includes('<b>返回结果</b><div>新建的参与者档案</div>'));
APP.select(APP.K.fn(g5, 'c-7'));
ok('g5 c-7 命令：没有返回的写「空结果（无返回）」', canvas().includes('空结果（无返回）'));
APP.select(APP.K.beh(g2, 'b-7'));
ok('g2 b-7 行为：两步检查各有一个错误框，最后一步下面挂着它引起的变化', (canvas().match(/<div class="eb">/g) || []).length === 2 && /<div class="sb plain" data-n="3">[\s\S]*?<div class="fxb">[\s\S]*?修改/.test(canvas()));
APP.select(APP.K.fn(g5, 'c-6'));
ok('g5 c-6 命令：五步五格放在一个框里，一行放几格由宽度定（每格最窄 170），大框的标题自己占一行、不盖在格子上', (canvas().match(/<div class="cg-cell">/g) || []).length === 5 && canvas().includes('<div class="cg-cap">') && canvas().includes('</div><div class="cg-rows"><div class="cg-cell">') && /\.ml \.cg-rows[^{]*\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(170px,1fr\)\)/.test(html) && !/\.ml \.cg-cap[^{]*\{[^}]*position:absolute/.test(html) && /\.ml \.cg-box[^{]*\{flex:1/.test(html) && !html.includes('const PER = 3'));
APP.select(APP.K.item(g5, 'g-1'));
const ci = canvas();
ok('g5 第一个事项的图：最上面一条色带三格，每格是段名，点了去那一段', (ci.match(/<div class="fg-band" data-lc="\d"[^>]*><a data-go="stage:/g) || []).length === 3 && ci.includes('>记录服务</a>') && ci.includes('>审核</a>'));
const foKey = 'fo|item:样例系统/g5/g-1|g-1.3.3';
ok('g5 第一个事项的图：可选的 q-3 先折成窄窄的一列，写着「可选的 1 步」，鼠标停上去列出是哪一条，不画它的框', ci.includes('class="fg-fold" data-tg="' + foKey + '"') && ci.includes('title="可选的 1 步：查一行申报行是否已通过政府审核、是否已扣款。点了展开"') && ci.includes('<span class="vt">可选的 1 步</span>') && !ci.includes('data-gid="g-1.3.3"'));
APP.toggle(foKey);
ok('g5 第一个事项的图：点开以后 q-3 是虚线框里的一列，框上标 opt、写它在 ① 和 ② 之间，前面有收回去的 ▾', canvas().includes('class="fg-fr opt"') && canvas().includes('<span class="fg-shut" data-tg="' + foKey + '"') && canvas().includes('<span class="ot">opt</span>可选 · 在 ① 登记政府对申报行的审核结果 以后') && canvas().includes('data-gid="g-1.3.3"') && APP.state().OPTOPEN.join() === foKey);
APP.toggle(foKey);
ok('g5 第一个事项的图：再点收回去，和原来一样', canvas() === ci && APP.state().OPTOPEN.length === 0);
ok('g5 第一个事项的图：「记录服务」那一段的两路各框一个框，框上标 alt、写 [条件]', (ci.match(/class="fg-fr alt"/g) || []).length === 2 && ci.includes('<span class="ot">alt</span>[服务由注册服务方自己的工作者提供]') && ci.includes('<span class="ot">alt</span>[服务由外部服务方提供]'));
const colOf = (c, gid) => { const m = c.match(new RegExp('grid-row:(\\d+);grid-column:(\\d+)" data-go="step:样例系统/g5/' + gid.replace(/\./g, '\\.') + '"')); return m ? { r: +m[1], c: +m[2] } : { r: -1, c: -1 } };
ok('g5 第一个事项的图：框落在谁那一行（c-1 在照护伙伴那一行，c-6、c-7 在财务那一行）；没有别的主题那一行了', colOf(ci, 'g-1.1.1').r === 3 && colOf(ci, 'g-1.2').r === 4 && colOf(ci, 'g-1.3.1').r === 4 && ci.indexOf('data-lane="role:照护伙伴"') < ci.indexOf('data-lane="role:财务"') && !ci.includes('data-lane="topic:'));
ok('g5 第一个事项的图：从左到右就是先后（c-1、c-6、c-7 一列比一列靠右），不画交给下一个人的箭头；c-7 发出事件以后没有接着办的响应', colOf(ci, 'g-1.1.1').c === 2 && colOf(ci, 'g-1.1.1').c < colOf(ci, 'g-1.2').c && colOf(ci, 'g-1.2').c < colOf(ci, 'g-1.3.1').c && !ci.includes('data-nx=') && !ci.includes('接着办：'));
APP.select(APP.K.item(g2, 'g-2'));
ok('g2 各办各的事项：不分段 · 2 步，图顶上写一句各办各的，每一列各用一个虚线框框住', canvas().includes('不分段 · 2 步') && canvas().includes('各办各的：碰到哪一样办哪一样，不分先后') && (canvas().match(/class="fg-fr par"/g) || []).length === 2 && !canvas().includes('data-nx='));
APP.select(APP.K.theme(g5));
ok('g5 主题：中间的框里分了段的事项把三段连成一串，中间是箭头；没有分段的列步骤', /data-tf="it:g-1"[^>]*>.*?<span class="tch">(<a data-go="stage:样例系统\/g5\/g-1\.\d">[^<]+<\/a>(<em>→<\/em>)?){3}<\/span>/.test(canvas()) && /data-tf="it:g-2"[^>]*>.*?<span class="tch"><a data-go="step:/.test(canvas()));
APP.select(APP.K.theme(g2));
ok('g2 主题：三个事项都不分段，中间的框里三行，都列步骤', (canvas().match(/data-tf="it:[^"]+"[^>]*>.*?<span class="tch"><a data-go="step:/g) || []).length === 3 && !canvas().includes('<em>→</em>'));

// 地址里主题后面写一个号，一打开就选中那一样：在上面的断言里看过
let thrown = false; try { APP.select('step:样例系统/g5/g-9') } catch { thrown = true }
ok('选一样不存在的会报出来', thrown);
})();

// ---- 树上一步的 who 写成一列（同一步照规矩有几个角色各办各的）：事项的图里画在第一个角色那一行，别处写全几个角色 ----
// 画第一遍之前临时改页面里那份样板：g5 的 c-3 那一步写成 [照护伙伴, 财务]（命令也许这两个角色），它的下一步（「申报」那一段的 ① c-6）写成 [财务, 照护伙伴]。sample/ 不动
(() => {
const ok = (name, cond, more) => { if (cond) mlPass++; else { mlFail++; console.log('不过：' + name + (more ? '\n  ' + more : '')); } };
const canvas = () => els.canvas.innerHTML, biz = () => els['col-biz'].innerHTML;
const lanesOf = (c) => [...c.matchAll(/<div class="fg-l" data-lane="([^"]+)"/g)].map((m) => m[1]).join();
const boxCol = (c, gid) => { const m = c.match(new RegExp('grid-column:(\\d+)" data-go="step:样例系统/g5/' + gid.replace(/\./g, '\\.') + '"')); return m ? +m[1] : null };
global.window = { addEventListener() {}, DATA: undefined }; global.location.search = '';
run('#样例系统/map', "global.__ML = { app: ML() }");
let APP = global.__ML.app, g5 = APP.TH['样例系统/g5'];
APP.select(APP.K.item(g5, 'g-1'));
const baseLanes = lanesOf(canvas()), baseC3 = boxCol(canvas(), 'g-1.1.2.1.2'), baseC6 = boxCol(canvas(), 'g-1.2');
const PRE = "(function w(l) { for (const n of l) { if (n.id === 'g-1.1.2.1.2') n.who = ['照护伙伴', '财务']; if (n.id === 'g-1.2') n.who = ['财务', '照护伙伴']; w(n['sub-goals'] || []) } })(SAMPLE_MODULES.g5.goals); SAMPLE_MODULES.g5.perm.find((r) => r.id === 'c-3').roles = ['照护伙伴', '财务']; ";
run('#样例系统/map', "global.__ML = { app: ML() }", PRE);
APP = global.__ML.app; g5 = APP.TH['样例系统/g5'];
const e3 = g5.entryOf['g-1.1.2.1.2'], e6 = g5.entryOf['g-1.2'];
ok('who 写成一列：那一步记着两个角色，泳道是第一个角色的', e3.roles.join() === '照护伙伴,财务' && e3.lane.key === 'role:照护伙伴' && e6.roles.join() === '财务,照护伙伴' && e6.lane.key === 'role:财务');
APP.select(APP.K.item(g5, 'g-1'));
ok('who 写成一列：事项的图还是原来那几行，框落在第一个角色那一行', lanesOf(canvas()) === baseLanes && baseC3 !== null && boxCol(canvas(), 'g-1.1.2.1.2') === baseC3 && boxCol(canvas(), 'g-1.2') === baseC6, lanesOf(canvas()) + ' / ' + baseLanes);
APP.select(APP.K.step(g5, 'g-1.1.2.1.2'));
const c3 = canvas();
ok('who 写成一列：步骤的标题里几个角色用顿号连', c3.includes('② 照护伙伴、财务：核对发票行并依据它记录服务'));
ok('who 写成一列：步骤页画的是 c-3 这条命令的图，不画泳道', c3.includes('c-3 · 命令 · <a data-go="fn:样例系统/g5/c-3">') && !c3.includes('data-lane='));
ok('who 写成一列：「能办的人」里两个角色都标着照规矩来办，后面说事项的图里画在第一个角色那一行', c3.includes('<span class="pill main">照护伙伴</span><span class="pill main">财务</span> <span class="mut">照规矩由照护伙伴、财务各办各的，事项的图里画在照护伙伴那一行</span>'));
ok('who 写成一列：下一步有两个角色时，「办完交给」那一行写全几个角色', c3.includes('data-go="step:样例系统/g5/g-1.2">申报 ① 财务、照护伙伴：将待申报的服务记录生成申报行并报送政府</a>'));
ok('who 写成一列：左边栏树上那一步后面的灰字写全几个角色', biz().split('<div class="tr').some((r) => r.includes('data-go="step:样例系统/g5/g-1.1.2.1.2"') && r.includes('<small title="照护伙伴、财务">照护伙伴、财务</small>')), biz().slice(0, 600));
APP.select(APP.K.stage(g5, 'g-1.1'));
ok('who 写成一列：段的「谁来办」里每个角色只列一次', canvas().includes('<p class="meta">谁来办：照护伙伴、财务</p>'), (canvas().match(/<p class="meta">谁来办：[^<]*<\/p>/) || [''])[0]);
const all = canvas() + biz() + c3;
ok('who 写成一列：页面上没有把一列直接印成「照护伙伴,财务」', !all.includes('照护伙伴,财务') && !all.includes('财务,照护伙伴'));
})();
// ---- 权限表（答案/权限.json）：系统那一级一行一个功能、一列一个角色；步骤页、功能页的「能办的人」「谁能做」照它；过渡期权限表里没有的照命令上写着的 who ----
(function () {
const ok = (name, cond, more) => { if (cond) mlPass++; else { mlFail++; console.log('不过：' + name + (more ? '\n  ' + more : '')); } };
const canvas = () => els.canvas.innerHTML;
global.window = { addEventListener() {}, DATA: undefined }; global.location.search = '';
run('#样例系统/map', "global.__ML = { app: ML() }");
let APP = global.__ML.app; const S = APP.SYS['样例系统'];
APP.select(APP.K.sys(S));
const c = canvas(), at = c.indexOf('<h3 class="msh">权限表'), tb = c.slice(at), row = (id, topic) => { const k = tb.indexOf('data-go="fn:样例系统/' + topic + '/' + id + '"'); return k < 0 ? '' : tb.slice(tb.lastIndexOf('<tr>', k), tb.indexOf('</tr>', k)) };
const head = tb.slice(tb.indexOf('<tr>'), tb.indexOf('</tr>'));
ok('权限表：系统那一级有「权限表」一块，在全局图后面', at > 0 && at > c.indexOf('<h3 class="msh">全局图'));
ok('权限表：一列一个角色（照护伙伴、财务），第一列是功能', head.includes('<th>功能</th>') && head.includes('<th class="pc">照护伙伴</th>') && head.includes('<th class="pc">财务</th>') && (head.match(/<th class="pc">/g) || []).length === 2, head);
ok('权限表：照主题分组，每组头上是主题的名字、点了去主题', tb.includes('<tr class="pgh"><td colspan="3"><a data-go="theme:样例系统/g2">') && tb.includes('<tr class="pgh"><td colspan="3"><a data-go="theme:样例系统/g5">'));
const r4 = row('c-4', 'g2');
ok('权限表：一行一个功能，写名字和号，许的角色那一格打勾（g2 的扣款只许财务）', r4.includes('<b>照申报行从基金账户扣款</b>') && r4.includes('c-4 · 命令') && r4.endsWith('<td class="pc"></td><td class="pc">✓</td>'), r4);
ok('权限表：查询也列（g2 的 q-2 许照护伙伴）', row('q-2', 'g2').endsWith('<td class="pc">✓</td><td class="pc"></td>'), row('q-2', 'g2'));
ok('权限表：没有人直接查、只给别的动作当一步用的查询不列，表下面说一句', row('q-1', 'g2') === '' && /另有 \d+ 条查询没有人直接查、只给别的动作当一步用，不进这张表/.test(tb));
// 过渡期：g2 的权限表是空的、谁能做还写在命令上
run('#样例系统/map', "global.__ML = { app: ML() }", "SAMPLE_MODULES.g2.commands.forEach((x) => { x.who = [x.id === 'c-4' ? '财务' : '照护伙伴'] }); SAMPLE_MODULES.g2.perm = []; ");
APP = global.__ML.app; const g2 = APP.TH['样例系统/g2'];
APP.select(APP.K.sys(APP.SYS['样例系统']));
const c2 = canvas(), t2 = c2.slice(c2.indexOf('<h3 class="msh">权限表'));
ok('过渡期：权限表里没有、命令上写着 who 的，照命令上的打勾，名字后面标一句还写在命令上', t2.includes('（还写在命令上，没挪进权限表）') && t2.includes('data-go="fn:样例系统/g2/c-4"'));
APP.select(APP.K.step(g2, 'g-2.1'));
ok('过渡期：步骤页「能办的人」照命令上写着的 who，后面标一句', canvas().includes('<span class="pill main">财务</span> <span class="mut">照规矩由财务来办</span> <span class="mut">（还写在命令上，没挪进权限表）</span>'), (canvas().match(/能办的人.{0,400}/) || [''])[0]);
// 多许一个角色只改权限表：g2 的扣款再许照护伙伴，树、泳道、步骤的标题不变，「能办的人」多一个
run('#样例系统/map', "global.__ML = { app: ML() }", "SAMPLE_MODULES.g2.perm.find((r) => r.id === 'c-4').roles = ['财务', '照护伙伴']; ");
APP = global.__ML.app; const g2b = APP.TH['样例系统/g2'];
APP.select(APP.K.step(g2b, 'g-2.1'));
const c4 = canvas();
ok('多许一个角色：步骤的标题还是树上那个人，「能办的人」里两个角色，树上那个标成照规矩来办', c4.includes('财务：照申报行从基金账户扣款</h2>') && c4.includes('<span class="pill main">财务</span><span class="pill">照护伙伴</span> <span class="mut">照规矩由财务来办</span>'), (c4.match(/能办的人.{0,300}/) || [''])[0]);
APP.select(APP.K.fn(g2b, 'c-4'));
ok('多许一个角色：功能页的「谁能做」照权限表列两个角色', canvas().includes('<span class="pill">财务</span><span class="pill">照护伙伴</span>'));
// 一行写了 note 的（比如推的），名字下面一行小字写出来，人在表上一次看完哪几格是推的
run('#样例系统/map', "global.__ML = { app: ML() }", "SAMPLE_MODULES.g2.perm.find((r) => r.id === 'c-4').note = '推的：原料只说财务扣款'; ");
APP = global.__ML.app; APP.select(APP.K.sys(APP.SYS['样例系统']));
const t5 = canvas().slice(canvas().indexOf('<h3 class="msh">权限表'));
ok('权限表：一行写了 note 的，名字下面一行小字写出来', t5.includes('c-4 · 命令</span><br><small class="mut">推的：原料只说财务扣款</small></td>'), (t5.match(/c-4 · 命令.{0,120}/) || [''])[0]);
})();
console.log('多级页面：' + mlPass + ' 条过，' + mlFail + ' 条不过');
console.log(cases.length - 1 + mlPass + mlFail, '条，', bad + mlFail ? (bad + mlFail) + ' 条不过' : '全过');
process.exit(bad + mlFail ? 1 : 0);
