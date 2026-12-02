// 给 document、location 装个假的，把页面脚本跑一遍，各视图各 render 一次；报错就说明页面会白板。
// 页面挂在 main、窗口那一层（#pop）、document 上的处理函数都记下来，断言里能模拟点一下、按一下键、拖一下
const fs = require('fs');
const html = fs.readFileSync(`${__dirname}/小样.html`, 'utf8');
const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const els = {}, docOn = {};
const el = (id) => (els[id] ??= { innerHTML: '', hidden: false, on: {}, addEventListener(k, f) { (this.on[k] ??= []).push(f) }, dataset: {}, className: '', style: {} });
global.Shell = require('../../lib/shell.js').Shell;   // 框架：顶栏、左边栏
global.document = { getElementById: el, querySelector: el, addEventListener(k, f) { (docOn[k] ??= []).push(f) } };
global.window = { addEventListener() {} };
global.location = { hash: '', search: '' };
global.innerWidth = 1200; global.innerHeight = 800;
// tail：跑完页面脚本再接着跑的一句，用来模拟点了一个概念、答了一条问题；pre：页面画第一遍之前先跑的一句，用来换掉写死的样例。交回的一串分三截：主区、左边栏、开着的窗口（一个都没开就是空的）。
// 一条断言六栏：地址、看画出来的东西对不对的函数、tail、注入的数据（不给就用页面里写死的样例）、地址「?」后面的参数（主题页认 open=all、pop=… 这些）、pre（只在看新写法的那一段里用，比如放进一个旧写法的主题）
const FIRST_DRAW = ";({ cx: context, v: view } = parseHash('map'))"
if (script.split(FIRST_DRAW).length !== 2) throw new Error('页面脚本里找不到画第一遍的那一句')
const run = (hash, tail = '', pre = '') => { global.location.hash = hash; for (const k of Object.keys(els)) delete els[k]; for (const k of Object.keys(docOn)) delete docOn[k]; eval(script.replace(FIRST_DRAW, () => pre + FIRST_DRAW) + '\n' + tail + '\n'); return els.main.innerHTML + '\n<!--nav-->\n' + els.nav.innerHTML + '\n<!--pop-->\n' + (els.pop && !els.pop.hidden ? els.pop.innerHTML : ''); };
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
const nav = (s) => s.split('<!--nav-->')[1].split('<!--pop-->')[0]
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
// 工作区里还留着三份旧写法的流程文件（业务页不画它们，左边栏只留一行指到旧写法的只读页面）；数据「报销」在 g6、「服务协议」在 g2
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
const mainHtml = (s) => s.split('\n<!--nav-->\n')[0]
const popup = (s) => s.split('<!--pop-->\n')[1] ?? ''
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
// sample/ 里样板主题 g2 那个文件夹的七个文件合成的一份：和工作台合的一样（六个文件顶层的键并在一起，待定放在 asks 里，带 folder: true）
const themeOf = (t) => { const d = `${__dirname}/../../sample/上下文/样例系统/业务/模块业务/${t}/`, o = { topic: t, folder: true }
  for (const f of ['主题', '目的', '流程', '应用层', '成员', 'mapping']) Object.assign(o, JSON.parse(fs.readFileSync(d + f + '.json', 'utf8')))
  o.asks = JSON.parse(fs.readFileSync(d + '待定.json', 'utf8')).asks ?? []; return o }
const G2NEW = themeOf('g2'), G5NEW = themeOf('g5')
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
const TOPBAR = "els.main.innerHTML += '<!--top:' + els.topbar.innerHTML + '--><!--bar:' + (els.expbar ? els.expbar.innerHTML : '') + '-->'"
// 七个文件都还空着的主题：工作台把没写的键都补成空的
const EMPTY = { CONTEXTS: ['样例系统'], OPEN: {}, BIZ: { '样例系统': { MAP: { topics: [{ id: 'g2', title: '空的主题', c: 1, x: 0, y: 0, does: [], concepts: [] }], edges: [] }, CONCEPTS: {}, FLOWS: [],
  MODULES: { g2: { topic: 'g2', folder: true, title: '空的主题', goals: [], flows: [], tours: [], commands: [], queries: [], handlers: [], 'scheduled-sys-jobs': [], events: [], members: [], services: [], mapping: { goals: [], constraints: [] }, asks: [] } } } } }
// 旁边旧写法的只读页面：把它的脚本照样跑一遍，交回主区和左边栏
const OLDHTML = fs.readFileSync(`${__dirname}/旧写法.html`, 'utf8')
const OLDSCRIPT = OLDHTML.slice(OLDHTML.indexOf('<script>') + 8, OLDHTML.lastIndexOf('</script>'))
const runOld = (hash, data, tail = '') => { const w = global.window, h = global.location.hash
  global.window = { addEventListener() {}, DATA: data }; global.location.hash = hash
  for (const k of Object.keys(els)) delete els[k]; for (const k of Object.keys(docOn)) delete docOn[k]
  try { eval(OLDSCRIPT + '\n' + tail + '\n'); return { main: els.main.innerHTML, nav: els.nav.innerHTML } } finally { global.window = w; global.location.hash = h } }
const cases = [
  ['#map', (s) => s.includes('<svg') && s.includes('参与者档案与她名下的钱')],
  ['#concepts/g2', (s) => s.includes('<svg') && s.includes('class="stub"') && s.includes('class="nd"')],
  ['#concepts/g2', (s) => s.includes('class="side"') && s.includes('出处：'), "selected = 'file'; render()"],
  ['#concepts/g1', (s) => s.includes('还没写')],
  ['#聊天 app/map', (s) => s.includes('还没整理') && nav(s).includes('class="cx on" data-cx="聊天 app"')],
  ['#共享内核/kernel', (s) => s.includes('只在这里写一遍') && nav(s).includes('照护伙伴')],
  ['#map', (s) => nav(s).includes('▾</span>样例系统') && nav(s).includes('▸</span>共享内核')],
  ['#cxmap', (s) => s.includes('class="diagram cxmap"') && s.includes('class="kn"') && s.includes('协议已签') && s.includes('<td class="n">共享内核</td>') && nav(s).includes('class="cx proj on"')],
  ['#cxmap', (s) => s.includes('class="sp sel"') && s.includes('<tr class="sel" data-cx="care">'), "selected = 'care'; render()"],
  // 排版：画出来的矩形不出画布
  ['#map', inBounds],
  ['#concepts/g2', inBounds],
  // 左边栏没答的条数：只数新写法主题的待定。单开的样例里（这一段把 g2 换成了旧写法的主题）一条都没有；工作台注入 DATA.OPEN 时按它算
  ['#map', (s) => !nav(s).includes('条没答</small>') && !nav(s).includes('<i class="open">')],
  ['#map', (s) => nav(s).includes('样例系统<small>7 条没答</small>'), '', { OPEN: { '样例系统/module/g2': 7, '聊天 app/module/y': 5 } }],
  // 左边栏的组：默认折叠；当前这页所在的组展开；没有「流程」这一组
  ['#map', (s) => nav(s).includes('data-g="样例系统/map"><span class="tri">▾</span>全局</div><div class="gb">') && nav(s).includes('data-g="样例系统/concepts"><span class="tri">▸</span>概念 · 按主题</div><div class="gb" hidden>') && !nav(s).includes('/flows"') && !nav(s).includes('/flow/')],
  ['#concepts/g2', (s) => nav(s).includes('data-g="样例系统/concepts"><span class="tri">▾</span>概念 · 按主题</div><div class="gb">') && nav(s).includes('href="#样例系统/concepts/g2" class="sub on"')],
  ['#共享内核/kernel', (s) => nav(s).includes('data-g="共享内核/concepts"><span class="tri">▾</span>概念</div><div class="gb">')],
  // ---- 多个上下文 ----
  // 单开的样例有两个上下文画了业务：两段都展开时各列各的全局图、概念
  ['#map', (s) => nav(s).includes('href="#样例系统/concepts/g2"') && nav(s).includes('href="#排版系统/map"') && nav(s).includes('href="#排版系统/concepts/p1"') && !nav(s).includes('/flow/'), "Shell.show('排版系统'); render()"],
  // hash 带上下文切过去：主区画排版系统的全局图，左边栏它那一行亮、展开
  ['#排版系统/map', (s) => s.includes('申报表排版') && !s.includes('参与者档案与她名下的钱') && nav(s).includes('class="cx on" data-cx="排版系统"') && nav(s).includes('▾</span>排版系统') && nav(s).includes('href="#排版系统/map" class="sub on"')],
  ['#排版系统/map', inBounds],
  // 跨上下文的虚框：标题照自己的，小字标出处；不抛错
  ['#排版系统/concepts/p1', (s) => s.includes('>申报行</text>') && s.includes('样例系统 · g5 ›') && s.includes('共享内核 ›') && s.includes('data-cx="样例系统"') && s.includes('data-cx="共享内核"')],
  ['#排版系统/concepts/p1', inBounds],
  // 点虚框：别的上下文的跳到那边那张概念图，共享内核的跳共享内核那页，本上下文的照旧
  ['#排版系统/concepts/p1', (s) => s.includes('<!--h1:样例系统/concepts/g5-->') && s.includes('<!--h2:共享内核/kernel-->') && s.includes('<!--h3:排版系统/concepts/p1-->'),
    "openStub({ cx: '样例系统', g: 'g5' }); els.main.innerHTML += '<!--h1:' + location.hash + '-->'; openStub({ cx: '共享内核', g: '共享内核' }); els.main.innerHTML += '<!--h2:' + location.hash + '-->'; openStub({ g: 'p1' }); els.main.innerHTML += '<!--h3:' + location.hash + '-->'"],
  // 没画业务的上下文：还没画
  ['#聊天 app/map', (s) => s.includes('还没画') && nav(s).includes('业务还没画')],
  // 地址里的主题号这个上下文没有：说一句，不抛错；旧的流程页的地址：说这一页不再画流程文件，不抛错
  ['#排版系统/concepts/g2', (s) => s.includes('排版系统 里没有主题 g2')],
  ['#排版系统/flow/01-老人注册', (s) => mainHtml(s).includes('流程文件（业务/流程/）是旧写法，这一页不再画它') && !mainHtml(s).includes('打开旧写法的页面') && !mainHtml(s).includes('<svg')],
  // 工作台注入 BIZ：旧 hash 落到第一个上下文
  ['#map', (s) => s.includes('评估与通知书') && !s.includes('聊天与群') && nav(s).includes('class="cx on" data-cx="样例系统"'), '', TWO],
  ['#concepts/g1', (s) => s.includes('评估与通知书') && s.includes('class="nd"') && nav(s).includes('class="cx on" data-cx="样例系统"'), '', TWO],
  ['', (s) => s.includes('评估与通知书') && nav(s).includes('href="#样例系统/map" class="sub on"'), '', TWO],
  // 注入的沟通 app：跨上下文虚框用那边主题的颜色、标出处；主题号撞上本上下文的不当成自己的、那边找不到主题就灰框；共享内核灰框
  ['#沟通 app/concepts/a1', (s) => s.includes('样例系统 · g1 ›') && s.includes('共享内核 ›') && s.includes('样例系统 · a1 ›') && s.includes('fill:var(--c2)') && (s.match(/class="nd/g) ?? []).length === 1 && (s.match(/class="stub"/g) ?? []).length === 3 && nav(s).includes('class="cx on" data-cx="沟通 app"') && nav(s).includes('class="sub oldflows"'), '', TWO],
  ['#沟通 app/concepts/a1', inBounds, '', TWO],
  // 工作区里还留着旧写法的流程文件：左边栏留一行指到旁边旧写法的只读页面（工作台里是 <项目>/业务-旧写法），不带条数；这一页上打开它的旧地址，说一句、给同一个链接，不画图
  ['#沟通 app/map', (s) => nav(s).includes('<a href="/sample-care/' + encodeURIComponent('业务-旧写法') + '#沟通 app/flow/01-x" class="sub oldflows"') && nav(s).includes('流程文件 1 份<i class="oldtag">旧写法</i></a>') && !nav(s).includes('条没答'), '', TWO],
  ['#沟通 app/flow/01-x', (s) => mainHtml(s).includes('这一页不再画它') && mainHtml(s).includes('<a class="oldlink" href="/sample-care/' + encodeURIComponent('业务-旧写法') + '#沟通 app/flow/01-x">打开旧写法的页面</a>') && !mainHtml(s).includes('<svg'), '', TWO],
  // 单开：那一行指旁边的 旧写法.html，写着有几份
  ['#样例系统/map', (s) => nav(s).includes('<a href="旧写法.html#样例系统/flow/g6-01-报销" class="sub oldflows"') && nav(s).includes('流程文件 3 份<i class="oldtag">旧写法</i></a>') && !nav(s).includes('/flows"'), '', STAGES],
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
  // 左边栏：子主题缩进列在主题下面
  ['#样例系统/concepts/g6', (s) => /服务发生与扣费<\/a><a [^>]*class="sub2[^"]*"[^>]*>服务发生<\/a><a [^>]*class="sub2[^"]*"[^>]*>报销<\/a>/.test(nav(s)), '', SPLIT],
  // 子主题的概念图：路径写 全局图 › 主题 › 子主题；自己的数据是实框，另一个子主题的是虚框，小字写「主题 · 子主题」，点了进那个子主题
  ['#样例系统/concepts/g6/g6-1', (s) => s.includes('<a href="#concepts/g6">服务发生与扣费</a><span class="sep">›</span>服务发生</h1>') && s.includes('data-n="rec"') && Object.keys(stubs(s)).includes('reimb') && s.includes('data-s="g6-2"') && s.includes('服务发生与扣费 · 报销 ›') && inBounds(s), '', SPLIT],
  ['#样例系统/concepts/g6/g6-1', (s) => s.includes('concepts/g6/g6-2-->'), "openStub({ g: 'g6', s: 'g6-2' }); els.main.innerHTML += '<!--h:' + location.hash + '-->'", SPLIT],
  // 别的主题指进来、没写 sub：照数据在哪一份找到子主题
  ['#样例系统/concepts/g2', (s) => s.includes('data-s="g6-2"') && s.includes('服务发生与扣费 · 报销 ›'), '', SPLIT],
  // 子主题图上指着线：底下那几条从两份子主题概念图里找
  ['#样例系统/concepts/g6', (s) => s.includes('<!--fine:2-->'), "els.main.innerHTML += '<!--fine:' + fineSubEdges('g6', 'g6-1', 'g6-2').length + '-->'", SPLIT],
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
  // ---- 新写法的主题（一个文件夹七个文件，工作台合成一份、带 folder: true）：样例里的 g2、g5 ----
  // 页面里写死的 g2、g5 就是 sample/ 里各自那个文件夹的七个文件合成的一份
  ['#map', (s) => mainHtml(s).includes('<!--same:true-->'), "els.main.innerHTML += '<!--same:' + (JSON.stringify(SAMPLE_MODULES.g2) === JSON.stringify(G2NEW) && JSON.stringify(SAMPLE_MODULES.g5) === JSON.stringify(G5NEW)) + '-->'"],
  // 主题页五块，默认都收着：一行一个标题加一句提示
  ['#样例系统/module/g2', (s) => { const m = mainHtml(s)
    return ['intro', 'tours', 'model', 'plan', 'asks'].every((k) => m.includes('data-sec="' + k + '"')) && count(m, 'class="sec open') === 0 && m.includes('参与者档案与她名下的钱 <span class="kind">· 业务</span>')
      && m.includes('<span class="hint">目的的树 20 句；约束 6 句；2 个根成员；1 项领域服务</span>') && m.includes('命令 4 条、查询 5 条、响应 0 个、定时任务 0 个') && m.includes('<span class="hint">13 条没答；核对的提醒 0 处</span>') && popup(s) === '' }],
  // 左边栏：新写法的主题一行带没答的条数；旧写法的主题标「旧写法」，直接去旁边旧写法的只读页面；上下文那一行的条数只数新写法的主题
  ['#样例系统/module/g2', (s) => nav(s).includes('<a href="#样例系统/module/g2" class="sub on">参与者档案与她名下的钱<i class="open">13</i></a>') && nav(s).includes('服务发生与申报<i class="open">' + G5NEW.asks.length + '</i></a>') && nav(s).includes('<a href="旧写法.html#样例系统/module/g8" class="sub"') && nav(s).includes('旧写法的一个主题<i class="oldtag">旧写法</i></a>') && nav(s).includes('样例系统<small>' + (13 + G5NEW.asks.length) + ' 条没答</small>'), '', undefined, undefined, OLDPRE],
  // 五块都展开、树全展开：树上 20 句，四种标签都有；流程速览有图；事项视角列出流程和单独办的事；待定 13 条，没答的各有按钮
  ['#样例系统/module/g2', (s) => { const m = mainHtml(s)
    return count(m, 'class="sec open') === 6 && count(m, 'data-goal-node=') === 20 && m.includes('<i class="gk">跨成员的</i>') && m.includes('<i class="gk">最下面的</i>') && m.includes('<i class="gk">步骤</i>') && m.includes('<i class="gk root">目的</i>')
      && secOf(s, 'tours').includes('<div class="tf"><svg') && secOf(s, 'tours').includes('走的是这种情况：') && secOf(s, 'plan').includes('<b>参与者建档与资金分配登记</b>') && secOf(s, 'plan').includes('<b>来由</b>') && secOf(s, 'plan').includes('<b>办法</b>') && !secOf(s, 'plan').includes('还没有归到哪个事项的') && secOf(s, 'plan').includes('<span class="fkind seq">流程 · 2 步，按先后办</span>')
      && count(secOf(s, 'asks'), 'data-ask-row=') === 13 && count(secOf(s, 'asks'), 'class="akr akb"') === 13 && count(m, 'class="akm"') === 5 }, '', undefined, '?open=all&goals=all'],
  ['#样例系统/module/g2', (s) => inBounds(secOf(s, 'tours')), '', undefined, '?open=tours'],
  // 「业务目的及模型」的另两个页签：业务模型成员（两个根成员、一项领域服务）、约束一览
  ['#样例系统/module/g2', (s) => { const m = secOf(s, 'model'); return m.includes('<button data-model-tab="parts" class="on">业务模型成员</button>') && m.includes('参与者档案') && m.includes('基金账户') && m.includes('data-pop="svc:ds-1"') && m.includes('data-pop="mem:0"') }, '', undefined, '?open=model&mt=parts'],
  ['#样例系统/module/g2', (s) => { const m = secOf(s, 'model'); return m.includes('<button data-model-tab="cons" class="on">约束一览</button>') && m.includes('class="jtb cst"') && count(m, '<tr') >= 7 }, '', undefined, '?open=model&mt=cons'],
  // 约束下面写着为什么：约束一览在约束那一格的小字里，树上在约束那张卡里
  ['#样例系统/module/g2', (s) => { const m = secOf(s, 'model'); return m.includes('<div class="cwy">同一行申报扣两次，老人名下的资金就为一次服务付了两次。</div>') }, '', undefined, '?open=model&mt=cons'],
  ['#样例系统/module/g2', (s) => { const m = secOf(s, 'model'); return m.includes('<div class="csr"><i>为什么</i>同一行申报扣两次') }, '', undefined, '?open=model&goals=all'],
  // 「业务方案」的角色视角
  ['#样例系统/module/g2', (s) => { const m = secOf(s, 'plan'); return m.includes('<button data-plan-tab="role" class="on">角色视角</button>') && m.includes('照护伙伴') && m.includes('data-pop="feat:c-1"') }, '', undefined, '?open=plan&pt=role'],
  // 点一块的标题行展开；点页签换页签；点树上一行收起
  ['#样例系统/module/g2', (s) => mainHtml(s).includes('<div class="sec open" data-sec="model">') && secOf(s, 'model').includes('<button data-model-tab="parts" class="on">'),
    "fire(els.main.on.click, { target: at({ '[data-sec-toggle]': { dataset: { secToggle: 'model' } } }) }); fire(els.main.on.click, { target: at({ '[data-model-tab]': { dataset: { modelTab: 'parts' } } }) })"],
  ['#样例系统/module/g2', (s) => { const [a, b] = mainHtml(s).split('<!--2-->'); return count(a, 'data-goal-node=') === 20 && count(b, 'data-goal-node=') < 20 && b.includes('data-goal-fold="g-1" data-open="0"') },
    "const a = els.main.innerHTML; fire(els.main.on.click, { target: at({ '[data-goal-fold]': { dataset: { goalFold: 'g-1', open: '1' } } }) }); els.main.innerHTML = a + '<!--2-->' + els.main.innerHTML", undefined, '?open=model&goals=all'],
  // 窗口：命令、查询、行为、公式、领域服务、成员、状态怎么走、概念图，各开得出来，图不出界
  ...['feat:c-1', 'feat:c-2', 'feat:c-3', 'feat:c-4', 'feat:q-1', 'feat:q-2', 'feat:q-3', 'feat:q-4', 'feat:q-5', 'beh:b-1', 'beh:b-2', 'beh:b-3', 'beh:b-4', 'beh:b-5', 'beh:b-6', 'beh:b-7', 'beh:b-8', 'svc:ds-1', 'wf:0', 'concept:all', 'concept:0', 'concept:1']
    .map((k) => ['#样例系统/module/g2', (s) => winKeys(popup(s)) === k && popup(s).includes('<svg') && inBounds(popup(s)) && popup(s).includes('data-pop-close="1"'), '', undefined, '?fold=all&pop=' + k]),
  ...['mem:0', 'mem:1'].map((k) => ['#样例系统/module/g2', (s) => winKeys(popup(s)) === k && popup(s).includes('data-pop-close="1"') && popup(s).length > 2000, '', undefined, '?fold=all&pop=' + k]),
  // 数据里没有的号开不出窗口，不抛错；没有状态那一栏的成员（基金账户）没有「状态怎么走」的窗口
  ['#样例系统/module/g2', (s) => popup(s) === '', '', undefined, '?pop=feat:c-99,beh:b-99,svc:ds-9,mem:7,wf:1'],
  // 响应听的是别的主题发来的事件（事件的 by 写成 { topic, title }）：窗口里写明是哪个主题发来的，不把它当成这边的一条命令去找
  ['#样例系统/module/g2', (s) => { const w = popup(s); return w.includes('<span class="chip ext">别的主题「评估与分资金」发来的「评估已批下来」</span>') && !w.includes('[object Object]') && !w.includes('数据里没有这一个') }, '',
    LIVE2((d) => { const m = d.BIZ['样例系统'].MODULES.g2; m.events.push({ id: 'e-9', name: '评估已批下来', by: { topic: '评估与分资金', title: '评估已批下来' }, carries: ['My Aged Care 编号'] }); m.handlers.push({ id: 'h-9', name: '评估批下来以后提醒建档', listen: 'e-9', steps: [] }) }), '?pop=feat:h-9'],
  // 主区里点一个标签开一个窗口；窗口里再点一个标签再开一个，叠在上面；开着两个以上有「全部关闭」
  ['#样例系统/module/g2', (s) => winKeys(popup(s)) === 'feat:c-3,svc:ds-1' && popup(s).includes('data-pop-close-all="1">全部关闭（2 个）'),
    "fire(els.main.on.click, { target: at({ '[data-pop]': { dataset: { pop: 'feat:c-3' } } }) }); fire(els.pop.on.click, { target: at({ '[data-pop]': { dataset: { pop: 'svc:ds-1' } } }) })"],
  // 点下面的窗口把它拿到最上面；右上角「关闭」只关那一个；Esc 关最上面的；「全部关闭」都关掉；点窗口外面的空白关最上面的
  ['#样例系统/module/g2', (s) => winKeys(popup(s)) === 'beh:b-3,mem:0', "fire(els.pop.on.mousedown, { target: { closest: (q) => (q === '.wn[data-win]' ? { dataset: { win: 'mem:0' } } : null) } })", undefined, '?pop=mem:0,beh:b-3'],
  ['#样例系统/module/g2', (s) => winKeys(popup(s)) === 'beh:b-3', "fire(els.pop.on.click, { target: at({ '[data-pop-close]': { closest: () => ({ dataset: { win: 'mem:0' } }) } }) })", undefined, '?pop=mem:0,beh:b-3'],
  ['#样例系统/module/g2', (s) => winKeys(popup(s)) === 'mem:0', "fire(docOn.keydown, { key: 'Escape' })", undefined, '?pop=mem:0,beh:b-3'],
  ['#样例系统/module/g2', (s) => popup(s) === '', "fire(els.pop.on.click, { target: at({ '[data-pop-close-all]': {} }) })", undefined, '?pop=mem:0,beh:b-3'],
  ['#样例系统/module/g2', (s) => winKeys(popup(s)) === 'mem:0', "fire(els.pop.on.click, { target: { id: 'pop', closest: () => null } })", undefined, '?pop=mem:0,beh:b-3'],
  // 窗口下面能折叠的几块：点了展开
  ['#样例系统/module/g2', (s) => { const [a, b] = popup(s).split('<!--2-->'); return b.length > a.length },
    "const a = els.pop.innerHTML; fire(els.pop.on.click, { target: at({ '[data-pop-fold]': { dataset: { popFold: 'steps' }, closest: () => ({ dataset: { win: 'feat:c-3' } }) } }) }); els.pop.innerHTML = a + '<!--2-->' + els.pop.innerHTML", undefined, '?pop=feat:c-3'],
  // 换了页，窗口都关掉；回到主题页，哪几块展开着还记得
  ['#样例系统/module/g2', (s) => popup(s) === '' && mainHtml(s).includes('<h1>全局图'), "location.hash = '样例系统/map'; view = 'map'; render()", undefined, '?pop=mem:0'],
  ['#样例系统/module/g2', (s) => mainHtml(s).includes('<div class="sec open" data-sec="plan">'), "view = 'map'; render(); view = 'module/g2'; render()", undefined, '?open=plan'],
  // 窗口里点一句目的：窗口都关掉，跳到树上那一句（上面几层替人展开）并标出来
  ['#样例系统/module/g2', (s) => popup(s) === '' && mainHtml(s).includes('<div class="sec open" data-sec="model">') && /class="gd[^"]* hi[^"]*" data-goal-node="g-1\.2\.2"/.test(mainHtml(s)),
    "fire(els.pop.on.click, { target: at({ '[data-goal]': { dataset: { goal: 'g-1.2.2' } } }) })", undefined, '?pop=svc:ds-1'],
  // 点「待定」的小记号：到「待定」那一块，那一条标出来
  ['#样例系统/module/g2', (s) => mainHtml(s).includes('<div class="sec open red" data-sec="asks">') && mainHtml(s).includes('<div class="ak hi" data-ask-row="ask-3">'), "fire(els.main.on.click, { target: at({ '[data-ask]': { dataset: { ask: 'ask-3' } } }) })"],
  // 从一条待定点它问的那一步：开那个窗口，步骤展开
  ['#样例系统/module/g2', (s) => winKeys(popup(s)).startsWith('beh:') && popup(s).includes('class="rd hi"'), '', undefined, '?asked=beh:b-3%231'],
  // 从树上点一条流程：到「业务方案」的事项视角
  ['#样例系统/module/g2', (s) => mainHtml(s).includes('<div class="sec open" data-sec="plan">') && secOf(s, 'plan').includes('data-flow-hit'), '', undefined, '?flow=fl-1'],
  // 答待定：单开时点一个选项就记下，那一条不再出按钮，左边栏少一条；点的是按钮，不当成「待定」的小记号跳走
  ['#样例系统/module/g2', (s) => { const m = secOf(s, 'asks'); return m.includes('<span class="hint">12 条没答') && count(m, 'class="akr akb"') === 12 && m.includes('<i>答了</i><span><b>不让建</b>') && nav(s).includes('参与者档案与她名下的钱<i class="open">12</i>') },
    "fire(els.main.on.click, { target: at({ '.mbtn': { dataset: { module: 'g2', ask: 'ask-1', opt: '不让建' } }, '[data-ask]': { dataset: { ask: 'ask-1' } } }) })", undefined, '?open=asks'],
  // ---- 导出的一份 ----
  // 顶上一条写明什么时候导出的、导的是哪一块；顶栏只留业务，没有「导出」；左边栏没有上下文地图
  ['#样例系统/map', (s) => s.includes('<!--bar:<b>导出的一份快照</b>2026-12-01 09:30 导出　·　项目「一个项目」上下文「样例系统」的整个业务　·　只能看，不能答') && s.includes('<!--top:<b>一个项目</b><span class="on">业务</span><button class="theme"') && !nav(s).includes('上下文地图'), TOPBAR, EXP()],
  // 待定看得到、不能答：没有答的按钮，写一句在这里答了不会存下来；硬调答的函数也不发给后端、不改数据
  ['#样例系统/module/g2', (s) => { const m = secOf(s, 'asks'); return m.includes('data-ask-row="ask-1"') && !s.includes('class="mbtn') && !m.includes('class="akr akb"') && m.includes('<p class="lock">这是导出的一份，只能看，不能在这里答：在这里答了不会存下来。') && !m.includes('点一个就是答了') && s.includes('<!--posted:null:0-->') },
    "__posted = null; answerModule({ module: 'g2', ask: 'ask-2', opt: '是这个目的' }); els.main.innerHTML += '<!--posted:' + JSON.stringify(__posted) + ':' + MODULES.g2.asks.filter((a) => a.answer).length + '-->'", EXP(), '?open=all'],
  // 旧写法的主题只列一句，不指到旧写法的只读页面
  ['#样例系统/module/g8', (s) => mainHtml(s).includes('<p class="sub">这个主题还是旧写法，没有导出。</p>') && nav(s).includes('<div class="tn none">旧写法的一个主题<i class="oldtag">旧写法，没有导出</i></div>') && !s.includes('旧写法.html') && !s.includes('业务-旧写法'), '', EXP()],
  // 只导一个主题的：一打开就是这个主题的页，顶上写的是这个主题；地址写上下文地图的落到同一页
  ['', (s) => mainHtml(s).includes('参与者档案与她名下的钱 <span class="kind">· 业务</span>') && s.includes('上下文「样例系统」的主题「参与者档案与她名下的钱」'), TOPBAR, EXP('g2')],
  ['#cxmap', (s) => mainHtml(s).includes('参与者档案与她名下的钱 <span class="kind">· 业务</span>') && !mainHtml(s).includes('上下文地图'), '', EXP('g2')],
  // ---- 右上角的「导出」----
  // 工作台里才有。新写法的主题页上两条：只导这个主题、导这个上下文的整个业务；别处（全局图、旧写法的主题）只有后一条
  ['#样例系统/module/g2', (s) => s.includes('<details class="acts"><summary') && s.includes('<a href="/p/%E5%AF%BC%E5%87%BA/%E4%B8%9A%E5%8A%A1?cx=%E6%A0%B7%E4%BE%8B%E7%B3%BB%E7%BB%9F&amp;topic=g2" download>只导这个主题：参与者档案与她名下的钱</a><a href="/p/%E5%AF%BC%E5%87%BA/%E4%B8%9A%E5%8A%A1?cx=%E6%A0%B7%E4%BE%8B%E7%B3%BB%E7%BB%9F" download>导「样例系统」的整个业务</a>') && !s.includes('<!--bar:<b>'),
    "els.main.innerHTML += '<!--top:' + els.topbar.innerHTML + '--><!--menu:' + els.expmenu.innerHTML + '--><!--bar:' + (els.expbar?.innerHTML ?? '') + '-->'", WB2()],
  ['#样例系统/map', (s) => count(s.split('<!--menu:')[1], 'download>') === 1 && s.split('<!--menu:')[1].includes('导「样例系统」的整个业务'), "els.main.innerHTML += '<!--menu:' + els.expmenu.innerHTML + '-->'", WB2()],
  ['#样例系统/module/g8', (s) => count(s.split('<!--menu:')[1], 'download>') === 1, "els.main.innerHTML += '<!--menu:' + els.expmenu.innerHTML + '-->'", WB2()],
  // 单开这份小样（没有工作台）、已经是导出的一份：都没有「导出」
  ['#样例系统/module/g2', (s) => !s.includes('class="acts"') && s.includes('<!--top:<b>'), TOPBAR],
  ['#样例系统/module/g2', (s) => !s.includes('class="acts"') && s.includes('<!--top:<b>'), TOPBAR, EXP()],
  // 工作台上答：发给后端的是主题号、上下文、待定号、答的话、这一版的记号
  ['#样例系统/module/g2', (s) => mainHtml(s).includes('<!--posted:{"module":"g2","context":"样例系统","ask":"ask-2","text":"是这个目的","sig":"s2"}-->'),
    "answerModule({ module: 'g2', ask: 'ask-2', opt: '是这个目的' }); els.main.innerHTML += '<!--posted:' + JSON.stringify(__posted) + '-->'", LIVE2()],
  // 工作台给的没答条数照它算；角色正在改这个主题的，页上说一句
  ['#样例系统/module/g2', (s) => nav(s).includes('参与者档案与她名下的钱<i class="open">3</i>') && mainHtml(s).includes('<p class="lock">业务正在改这个主题（补约束）。等它交回再答待定'), '', LIVE2((d) => { d.BIZ['样例系统'].MODULES.g2.locked = { role: '业务', step: '补约束' } })],
  // 七个文件都还空着的主题：五块照样画得出，不抛错；几个页签、概念图的窗口也一样
  ...['?open=all', '?open=all&mt=parts', '?open=all&mt=cons', '?open=all&pt=role', '?pop=concept:all'].map((q) => ['#样例系统/module/g2', (s) => mainHtml(s).includes('空的主题 <span class="kind">· 业务</span>') && mainHtml(s).includes('data-sec="asks"'), '', EMPTY, q]),
  // ---- 样例里的 g5：分路里有一条路自己是一段流程；一个行为做完走到两个状态里的一个 ----
  // 五块都展开、树全展开：树上 32 句都画出来，没有指空的小块
  // 留言：指着一处留的话。那一处旁边有记号（没处理的实心），最下面多一块「留言」，左边栏数没处理的；工作台上每一处有「＋留言」，导出的一份没有
  ['#样例系统/module/g2', (s) => { const m = mainHtml(s); return m.includes('<span class="cmm on" data-cm="goal:g-1"') && m.includes('<span class="cmm" data-cm="topic"') && m.includes('<span class="cma" data-cm="goal:g-1"') && secOf(s, 'cms').includes('1 条没处理') && secOf(s, 'cms').includes('这一句太口语') && secOf(s, 'cms').includes('<i>角色回的</i><span>改成了正式的说法') && nav(s).includes('<i class="cmn" title="还没处理的留言">1</i>') }, '',
    LIVE2((d) => { d.BIZ['样例系统'].MODULES.g2.comments = [{ id: 'cm-1', about: { goal: 'g-1' }, text: '这一句太口语', at: '2026-12-02 10:00' }, { id: 'cm-2', about: { topic: true }, text: '主题的名字要改', at: '2026-12-02 10:05', done: { at: '2026-12-02 11:00', say: '改成了正式的说法' } }] }), '?open=all'],
  ['#样例系统/module/g2', (s) => { const m = mainHtml(s); return m.includes('<span class="cmm on" data-cm="goal:g-1"') && !m.includes('class="cma"') && !m.includes('data-cm-edit') && secOf(s, 'cms').includes('只能看，不能在这里留言') }, '',
    (() => { const d = EXP('g2'); d.BIZ['样例系统'].MODULES.g2.comments = [{ id: 'cm-1', about: { goal: 'g-1' }, text: '这一句太口语', at: '2026-12-02 10:00' }]; return d })(), '?open=all'],
  ['#样例系统/module/g5', (s) => { const m = mainHtml(s); return count(m, 'class="sec open') === 6 && count(m, 'data-goal-node=') === 28 && !m.includes('数据里没有这一个') && !m.includes('undefined') && !m.includes('没有写它用哪一个') }, '', undefined, '?open=all&goals=all'],
  // 事项视角，分段的事项（g5 的第一个事项列了三段）：一条主线 · 3 段；小页签一段一个加「随时会进来的」，+N 是会在这一段进来的旁边的事；
  // 头一段：主线那一句照常排，下面是落在这一段的那一步；分路的一条路一行，自己是一段流程的那条路下面接着排它的两步；只在这条路上进来的岔路排在那条路下面；别的段的步骤不排
  ['#样例系统/module/g5', (s) => { const m = secOf(s, 'plan')
    return m.includes('<span class="fkind seq">一条主线 · 3 段，按先后办</span>') && m.includes('<button data-flow-stage="st-1" class="on" title=') && m.includes('记录服务<small>+1</small>') && m.includes('审核与扣款<small>+2</small>') && m.includes('data-flow-stage="any"')
      && m.includes('<b>这一段</b>一次服务完成以后') && m.includes('主线：流程「服务的记录、申报与审核结果登记」') && m.includes('<i class="rn">服务由外部服务方提供</i>') && m.includes('data-pop="feat:c-2"') && m.includes('data-pop="feat:c-3"')
      && m.includes('会在这条路上进来的岔路') && m.includes('外部服务方提供的每一次服务，都指得出它依据的凭据是哪一份') && !m.includes('data-pop="feat:c-6"') && !m.includes('data-pop="feat:c-7"') && !m.includes('外部服务方发票的登记与核对</button>') }, '', undefined, '?open=plan'],
  // 第三段：上面一层（主线那一句）照常排，落在这一段的一步带着系统接着办的响应；会在这一段进来的两句排在虚线下面，不在流程里的小标签写「子目的 号 · 一条命令办成」
  ['#样例系统/module/g5', (s) => { const m = secOf(s, 'plan')
    return m.includes('<button data-flow-stage="st-3" class="on"') && m.includes('data-pop="feat:c-7"') && m.includes('data-pop="feat:h-1"') && !m.includes('data-pop="feat:c-1"') && m.includes('<tr class="fsep"><td colspan="2">会在这一段进来的，不在主线上</td></tr>')
      && m.includes('子目的 g-1.3 · 一条命令办成') && m.includes('子目的 g-1.4 · 一条查询办成') }, "fire(els.main.on.click, { target: at({ '[data-flow-stage]': { dataset: { flowStage: 'st-3' } } }) })", undefined, '?open=plan'],
  // 第二段：主线那一句下面只有落在这一段的「生成申报」一步，序号照它在原来那一串里的（2）
  ['#样例系统/module/g5', (s) => { const m = secOf(s, 'plan'); return m.includes('data-pop="feat:c-6"') && m.includes('<b><i>2</i>记下的每一次服务') && !m.includes('data-pop="feat:c-7"') && !m.includes('fsep') }, "fire(els.main.on.click, { target: at({ '[data-flow-stage]': { dataset: { flowStage: 'st-2' } } }) })", undefined, '?open=plan'],
  // 「随时会进来的」：这个事项里旁边的事都标了段，这一页没有
  ['#样例系统/module/g5', (s) => { const m = secOf(s, 'plan'); return m.includes('<button data-flow-stage="any" class="on"') && m.includes('<p class="none">没有。</p>') }, "fire(els.main.on.click, { target: at({ '[data-flow-stage]': { dataset: { flowStage: 'any' } } }) })", undefined, '?open=plan'],
  // 收起：全部收起以后只剩最上面那一行，它前面的小三角是 ▸；不分段的事项（g5 的第三个）照旧是一条流程
  ['#样例系统/module/g5', (s) => { const m = secOf(s, 'plan'); return count(m, '<tr') === 1 && m.includes('data-flow-fold="g-1.1" title="展开下面的行">▸') }, "fire(els.main.on.click, { target: at({ '[data-flow-all]': { dataset: { flowAll: '0' } } }) })", undefined, '?open=plan'],
  ['#样例系统/module/g5', (s) => { const m = secOf(s, 'plan'); return m.includes('<span class="fkind seq">流程 · 1 步，按先后办</span>') && !m.includes('data-flow-stage=') }, "fire(els.main.on.click, { target: at({ '[data-flow-tab]': { dataset: { flowTab: '2' } } }) })", undefined, '?open=plan'],
  // 从树上点一条命令跳过来：翻到它所在的那一段（c-8 是会在审核与扣款那一段进来的）
  ['#样例系统/module/g5', (s) => { const m = secOf(s, 'plan'); return m.includes('<button data-flow-stage="st-3" class="on"') && m.includes('子目的 g-1.3 · 一条命令办成') }, "fire(els.main.on.click, { target: at({ '[data-use]': { dataset: { use: 'c-8' } } }) })", undefined, ''],
  // 角色视角：主题里有分段的事项，照护伙伴的事落在「记录服务」那一段和「照护管理的记录」那个事项里，分两个小页签
  ['#样例系统/module/g5', (s) => { const m = secOf(s, 'plan'); return m.includes('data-role-group="g-1:st-1" class="on"') && m.includes('服务的记录、申报与扣款 · 记录服务<small>3</small>') && m.includes('data-role-group="g-2"') && count(m, '<tr class="j1">') === 3 }, '', undefined, '?open=plan&pt=role'],
  // 树：分段的事项下面主线那一句单独一行，下面一段一组（小标题、几句、跳到事项视角这一段的按钮），标了段的一句带「段 · 名字」，写了 route 的带「路 · 哪条路」
  ['#样例系统/module/g5', (s) => { const m = secOf(s, 'model')
    return m.includes('<i class="gk">主线</i>') && count(m, 'class="sgrp"') === 4 && m.includes('<b>段 · 记录服务</b>') && m.includes('data-flow-goto="0|st-3"') && m.includes('<b>随时会进来的</b>') && m.includes('<span class="sgt">段 · 申报</span>') && m.includes('<span class="sgt">路 · 服务由外部服务方提供</span>') && m.includes('4 个子目的，分 3 段') }, '', undefined, '?open=model&goals=all'],
  // 速览写了 flows：只走点名的那一条（和它里面套着的），照护管理、月结单那两条不画进来
  ['#样例系统/module/g5', (s) => { const m = secOf(s, 'tours'); return !m.includes('c-5 记录一次照护管理') && !m.includes('c-9 出具一位老人当月的月结单') && m.includes('c-1 记录注册服务方自己的工作者提供的一次服务') }, '', undefined, '?open=tours'],
  // 速览：选了这条路就顺着那一段走，那一段的步骤不在后面再排一遍
  ['#样例系统/module/g5', (s) => { const m = mainHtml(s); return count(m, 'c-2 登记外部服务方发票上的一行') === 1 && count(m, 'c-3 核对发票行并依据它记录服务') === 1 && m.includes('h-1 申报行审核通过以后提请扣款') }, '', undefined, '?open=tours&tour=1'],
  // 从树上点那一段流程跳到事项视角：标出装着它的那一步
  ['#样例系统/module/g5', (s) => count(mainHtml(s), 'data-flow-hit="1"') === 1 && /<tr class="hi" data-flow-hit="1"><td style="padding-left:86px">.*?<i class="rn">服务由外部服务方提供<\/i>/.test(mainHtml(s)) && mainHtml(s).includes('<button data-flow-stage="st-1" class="on"'), '', undefined, '?flow=fl-2'],
  // 状态转换：行为「记下审核结果」的 to 是一列，状态图上画两条线，下面列两行
  ['#样例系统/module/g5', (s) => { const w = popup(s); return w.includes('<span>已报送 → 审核通过</span><span class="chip bh" data-pop="beh:b-7">') && w.includes('<span>已报送 → 已退回</span><span class="chip bh" data-pop="beh:b-7">') && !w.includes('审核通过,已退回') }, '', undefined, '?pop=wf:4'],
  // 行为的窗口和成员那一行上，走到几个状态里的一个写成「或」
  ['#样例系统/module/g5', (s) => mainHtml(s).includes('已报送 → 审核通过 或 已退回') && !mainHtml(s).includes('审核通过,已退回'), '', undefined, '?open=model&mt=parts'],
  // 概念那一页照成员算：五个根成员都在
  ['#样例系统/concepts/g5', (s) => mainHtml(s).includes('data-computed="1"') && ['服务记录', '发票行', '照护管理记录', '申报行', '月结单'].every((t) => mainHtml(s).includes('>' + t + '</text>'))],
  ['#样例系统/concepts/g5', inBounds],
  // ---- 旧写法的主题（模块业务是一个主题一个文件）：这一页不读它的内容，指到旁边旧写法的只读页面 ----
  ['#样例系统/module/g8', (s) => mainHtml(s).includes('这个主题还是旧写法') && mainHtml(s).includes('<a class="oldlink" href="旧写法.html#样例系统/module/g8">打开旧写法的页面</a>') && !mainHtml(s).includes('data-sec=') && popup(s) === '', '', undefined, undefined, OLDPRE],
  // 工作台里旧写法那一页的地址是 <项目>/业务-旧写法；主区和左边栏都指过去
  ['#样例系统/module/g8', (s) => { const u = '/proj/' + encodeURIComponent('业务-旧写法') + '#样例系统/module/g8'; return mainHtml(s).includes('href="' + u + '">打开旧写法的页面') && nav(s).includes('<a href="' + u + '" class="sub on"') },
    '', LIVE2((d) => { d.WB = { base: '/proj', project: '样板', pages: ['总览', '业务'] }; d.BIZ['样例系统'].MODULES.g8 = { topic: 'g8', title: '旧写法的一个主题', asks: [{ id: 'q-1', q: '旧的一条？' }] } })],
  // 旧写法主题上的待定不算进没答的条数（页面上答不了）
  ['#map', (s) => nav(s).includes('旧写法的一个主题') && !nav(s).includes('旧写法的一个主题<i class="open">'), "MODULES.g8.asks = [{ id: 'q-1', q: '旧的一条？' }]; Shell.nav()", undefined, undefined, OLDPRE],
  // 主题在全局图上、还没写业务；地址里的主题号这个上下文没有：各说一句
  ['#样例系统/module/g1', (s) => mainHtml(s).includes('这个主题的业务还没写')],
  ['#样例系统/module/g9', (s) => mainHtml(s).includes('样例系统 里没有主题 g9')],
  // ---- 新写法的主题在别的页上 ----
  // 全局图上「每个主题的业务目的」：新写法的主题取目的的树每个根的那一句；旧写法的说一句等改写；没写的说还没写
  ['#样例系统/map', (s) => { const m = mainHtml(s)
    return m.includes('<td><a href="#module/g2">参与者档案与她名下的钱</a></td><td>' + G2NEW.goals.map((g) => '<div>' + g.desc + '</div>').join('') + '</td>') && G2NEW.goals.length === 3
      && m.includes('<td><a href="#module/g5">服务发生与申报</a></td><td>' + G5NEW.goals.map((g) => '<div>' + g.desc + '</div>').join('') + '</td>') && G5NEW.goals.length === 3
      && m.includes('<td><a href="#module/g8">旧写法的一个主题</a></td><td><span class="none">旧写法的主题，等改写</span></td>') && count(m, '<span class="none">业务目的还没写</span>') === 3 }, '', undefined, undefined, OLDPRE],
  // 概念那一页：新写法的主题没有概念文件，概念图照成员文件算；图不出界，线不穿框
  ['#样例系统/concepts/g2', (s) => mainHtml(s).includes('<div class="diagram" data-computed="1"><svg') && mainHtml(s).includes('这张图是页面照这个主题的成员文件算出来的') && mainHtml(s).includes('>参与者档案</text>') && mainHtml(s).includes('>基金账户</text>') && !mainHtml(s).includes('class="side"')],
  ['#样例系统/concepts/g2', inBounds],
  ['#样例系统/concepts/g2', through],
  // 点图上一个框：右边出它的说明；点照成员算出来的图上的虚框不去别的页
  ['#样例系统/concepts/g2', (s) => mainHtml(s).includes('<div class="side"><b>参与者档案</b>根成员'), "fire(els.main.on.click, { target: at({ '.nd': { dataset: { n: 'm0' } } }) })"],
  ['#样例系统/concepts/g2', (s) => mainHtml(s).includes('<!--h:样例系统/concepts/g2-->'), "location.hash = '样例系统/concepts/g2'; fire(els.main.on.click, { target: at({ '.stub': { dataset: { g: '服务发生与申报' } }, '[data-computed]': {} }) }); els.main.innerHTML += '<!--h:' + location.hash + '-->'"],
  // 数据格式的注释里写着新写法：一个文件夹七个文件；旧写法的画法、旧的键不再留在这一页里
  ['#map', () => ['// 4. 模块业务/<主题>/（一个主题一个文件夹', '主题.json', '目的.json', '流程.json', '应用层.json', '成员.json', 'mapping.json', '待定.json', 'node tools/check-theme.js --list', 'folder: true'].every((t) => html.includes(t))
    && ['function renderModule', 'function purposesView', 'purposes: [{', 'jobs: [{', 'function goalNodes', 'const isSplit'].every((t) => !html.includes(t))],
  // ---- 旁边旧写法的只读页面（旧写法.html）：原样留着的旧页面，只多四样 ----
  // 顶上一条「旧写法，等改写」；页面上不能答；工作台给的新写法的主题它不列
  ['#map', () => OLDHTML.includes('<div class="oldbar"><b>旧写法，等改写</b>') && OLDHTML.includes('<title>工作台 · 业务（旧写法，只读）</title>') && OLDHTML.includes("const post = () => { if (typeof alert === 'function') alert(READONLY) }") && OLDHTML.includes('if (b.MODULES[k]?.folder) delete b.MODULES[k]')],
  // 旧页面照样画得出旧写法的主题（它自己写死的样例还是旧写法的 g2、g5）；工作台给的数据里新写法的 g2 不出现在它的左边栏，旧写法的 g8 在
  ['#map', () => { const o = runOld('#样例系统/module/g5'); return o.main.includes('服务发生与申报 <span class="kind">· 业务</span>') && o.main.includes('data-sec="plan"') }],
  ['#map', () => { const d = LIVE2(), o = runOld('#样例系统/map', d); return !o.nav.includes('#样例系统/module/g2') && o.nav.includes('#样例系统/module/g8') }],
  // 旧页面上按答的按钮：只说一句，不改数据
  ['#map', () => { let said = ''; global.alert = (t) => { said = t }; const o = runOld('#样例系统/module/g5', undefined, "{ const n = () => (MODULES.g5.asks ?? []).filter((a) => a.answer).length, n0 = n(), q = (MODULES.g5.asks ?? []).find((a) => !a.answer); answerModule({ module: 'g5', ask: q?.id, opt: '好' }); els.main.innerHTML += '<!--a:' + (q ? 1 : 0) + ':' + (n() === n0) + '-->' }"); delete global.alert; return said.includes('只读') && o.main.includes('<!--a:1:true-->') }],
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
  console.log(h, search ?? '', tail ? '(' + tail.slice(0, 24) + ')' : '', out.length, pass ? 'ok' : 'FAIL');
  if (!pass && process.env.SHOW) console.log('    ', String(ok).slice(0, +process.env.SHOW));
  if (!pass) bad++;
}
console.log(cases.length - 1, '条，', bad ? bad + ' 条不过' : '全过');
process.exit(bad ? 1 : 0);
