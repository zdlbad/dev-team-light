// 路线甘特图：照一份路线文件，从树上摘出经过的事项、段、步骤，排出先后，写成一个自带全部内容的 html。
// tools/gantt.js（命令行）和工作台（业务页左边栏最下面「路线甘特图」一组点开的那一页）用的是这同一个函数，所以工作台上看到的总是照现在的树出的。
// 路线文件的样子写在 tools/gantt.js 的文件头和 roles/写的样子/业务建模-格式骨架.md 里。
// 一个上下文里面分模块：路线的一项写成 <模块>/<号>，可以跨模块。给页面（lib/gantt.html）的数据里，模块的名字还放在原来的键 topic、topicTitle、topics 上。
const fs = require('fs')
const path = require('path')
const layout = require('./layout.js')

/** 出图。写错的路线文件抛出一句说得清错在哪的话。回 { html, items, slots, edges } */
function ganttHtml(workspace, route) {
  const fail = m => { throw new Error(m) }
  if (!route || !route.title || !route.context || !Array.isArray(route.items) || !route.items.length) fail('路线文件要有 title、context 和至少一项 items')
  const biz = path.join(workspace, '上下文', route.context, '业务')
  if (layout.isThemed(biz)) fail('上下文「' + route.context + '」的业务还是照主题摆的（业务/问题、业务/答案 两个文件夹还在）。现在一个上下文里面分模块：这个工作区要先搬成模块的摆法，才出得了图')
  if (!layout.isModular(biz)) fail('找不到 ' + layout.at(biz).modules)
  // 一个模块问题这一边的文件在 业务/模块/<模块>/问题/，它的应用层在 答案/应用层.json
  const read = (m, f) => JSON.parse(fs.readFileSync(f === '应用层.json' ? layout.mod(biz, m).app : path.join(layout.mod(biz, m).q, f), 'utf8'))

  // 一、把这个上下文里的模块读进来
  const topics = {}
  function topic(t) {
    if (topics[t]) return topics[t]
    const tree = read(t, '问题空间解构.json'), app = read(t, '应用层.json'), map = read(t, 'mapping.json').mapping
    // 领域核心的事件（行为一做就有的）和应用层的事件合成一张表：这个模块的响应听它写号，别的模块的响应听它写 { module, title }
    const coreEvents = (() => { try { return JSON.parse(fs.readFileSync(layout.mod(biz, t).events, 'utf8')).events || [] } catch (e) { return [] } })()
    const T = { id: t, title: read(t, layout.MODULE_FILE).title || t, app, events: [].concat(app.events || [], coreEvents), featureOf: {}, goalOfFeature: {}, nodes: {}, parent: {} }
    for (const m of map.goals) if (m.feature) { T.featureOf[m.goal] = m.feature; T.goalOfFeature[m.feature] = m.goal }
    const walk = (g, p) => { T.nodes[g.id] = g; T.parent[g.id] = p; for (const s of g['sub-goals'] || []) walk(s, g.id) }
    tree.goals.forEach(g => walk(g, null))
    // 一步可以由命令、查询办，也可以由系统自己办：定时任务（到点办）、响应（听到事件办）
    T.feature = id => [].concat(T.app.commands || [], T.app.queries || [], T.app['scheduled-sys-jobs'] || [], T.app.handlers || []).find(c => c.id === id)
    return (topics[t] = T)
  }
  const allTopics = layout.modulesIn(biz, d => fs.readdirSync(d)).filter(n => fs.existsSync(path.join(layout.mod(biz, n).q, '问题空间解构.json')))
  allTopics.forEach(topic)

  // 二、从树上摘：事项、段、步骤
  const all = {} // key -> 节点
  function pick(T, g, inherited, inOpt) {
    const key = T.id + '/' + g.id
    const when = g.when || inherited
    const fid = T.featureOf[g.id]
    const n = { key, id: g.id, topic: T.id, topicTitle: T.title, desc: g.desc || '', scene: g.scene || '', when: when || '', ownWhen: !!g.when, optional: !!g.optional, opt: !!g.optional || !!inOpt, stageName: g.stage ? g.name : '', between: g.between || null, kids: [] }
    if (fid) {
      const f = T.feature(fid)
      if (!f) fail('「' + T.title + '」的 mapping 把 ' + g.id + ' 对到 ' + fid + '，应用层里没有这一样')
      n.kind = 'step'; n.name = f.name || g.desc || fid; n.fid = fid
      n.at = fid.startsWith('sj-') ? f.at || '到点' : ''   // 定时任务：系统到点自己办
      n.who = [].concat(g.who || [])
      n.exposed = f.exposed === true   // 只给别的模块调用的命令、查询标着它
      n.isQuery = fid.startsWith('q-')
    } else {
      const kids = (g['sub-goals'] || []).map(s => pick(T, s, g.stage || !T.parent[g.id] ? '' : when, n.opt)).filter(Boolean)
      if (!kids.length) return null
      n.kids = kids; n.addressed = g.addressed
      n.kind = !T.parent[g.id] ? 'item' : g.stage ? 'stage' : g.when ? 'branch' : 'group'   // branch：分路里下面还有几步的一路，自己占一行
      n.name = n.kind === 'branch' ? '如果' + g.when : g.name || ''
      n.route = (g.plan && g.plan.route) || ''
    }
    all[key] = n
    return n
  }
  const items = route.items.map(k => {
    const cutAt = String(k).indexOf('/'), t = String(k).slice(0, cutAt), id = String(k).slice(cutAt + 1)
    if (!allTopics.includes(t)) fail('路线里的 ' + k + '：没有「' + t + '」这个模块（路线的一项写成 <模块>/<号>；有：' + allTopics.join('、') + '）')
    const T = topic(t); const g = T.nodes[id]
    if (!g) fail('路线里的 ' + k + ' 树上没有')
    const n = pick(T, g, '')
    if (!n && !T.parent[id] && !(g['sub-goals'] || []).length) fail('路线上的业务事项「' + (g.name || k) + '」（' + k + '）还只列了名字，没有往下写步骤，所以这条路线现在画不出甘特图；等它经过的业务事项往下写了再来看。')
    if (!n) fail('路线里的 ' + k + ' 下面没有对到应用层的一步（命令、查询、定时任务、响应），画不出来')
    let top = id; while (T.parent[top]) top = T.parent[top]
    n.itemName = T.nodes[top].name; n.picked = true
    if (n.kind === 'group' || n.kind === 'branch') n.kind = 'stage'
    return n
  })

  // 三、依赖：树上记着的（一步里的外部命令、外部查询指着这个上下文里另一个模块的；一步发出事件以后，听它的响应里的外部命令、外部查询），和业务建模照场景判断的（路线文件里的 deps）
  const edges = []
  const outside = {} // key -> 用到的路线以外的东西
  const calledFirst = {} // 被调用的那一步 -> 路线上头一个调用它的
  const stepOfFeature = (T, fid) => { const g = T.goalOfFeature[fid]; return g && all[T.id + '/' + g] }
  function external(fromKey, T, s, via) {
    // ref 写成 { module, title }：module 是这个上下文里另一个模块的名字；指着别的上下文、外面的系统的，这里找不到，算路线以外的
    const to = (s.ref && s.ref.module) || '', title = (s.ref && s.ref.title) || ''
    const T2 = topics[to]
    const f2 = T2 && [].concat(T2.app.commands || [], T2.app.queries || []).find(c => c.name === title)
    const target = f2 && stepOfFeature(T2, f2.id)
    if (!target) { (outside[fromKey] = outside[fromKey] || []).push('「' + to + '」的' + title); return }
    const isCall = s.kind === '外部查询'
    // 同一步在路线上被调用不止一次（两件事各请它办一次）：图上它只有一格，只有头一次调用把它往后推；后面的照样画线，不推，不然前后互相等、排成一个圈
    const again = !isCall && calledFirst[target.key] !== undefined && calledFirst[target.key] !== fromKey
    if (!isCall && calledFirst[target.key] === undefined) calledFirst[target.key] = fromKey
    edges.push({ from: fromKey, to: target.key, kind: isCall ? 'call' : 'tree', again, why: via + (isCall ? '查询' : '调用') + '「' + T2.title + '」的' + f2.name + '。' + (again ? '路线上前面已经调用过一次，这里是再调用一次，图上不把它往后推。' : '') })
  }
  // 听一个事件的响应：这个模块里 listen 写它的号的，别的模块里 listen 写成 { module: 这个模块, title: 事件的名字 } 的
  const hearing = (T, e) => Object.values(topics).flatMap(T2 => (T2.app.handlers || []).filter(h => [].concat(h.listen || []).some(l => (T2 === T && l === e.id) || (l && typeof l === 'object' && l.module === T.id && l.title === e.name))).map(h => ({ T2, h })))
  for (const n of Object.values(all)) {
    if (n.kind !== 'step') continue
    const T = topics[n.topic], f = T.feature(n.fid)
    for (const s of f.steps || []) if (/^外部/.test(s.kind)) external(n.key, T, s, '这一步里')
    // 这一步发出的事件：步骤里写着发出的，和应用层的事件上 by 写着这一步的
    const sent = new Set((f.steps || []).filter(st => st && st.kind === '发出事件').map(st => st.ref))
    for (const e of T.events) if (sent.has(e.id) || [].concat(e.by || []).includes(n.fid))
      for (const { T2, h } of hearing(T, e))
        for (const s of h.steps || []) if (/^外部/.test(s.kind)) external(n.key, T2, s, '这一步发出「' + e.name + '」以后，系统接着')
  }
  // 路线上的先后：有先后的一层里，前一句的最后几步到后一句的头几步各连一条；分路的每一路都连；可选的一步不在先后里，不连
  const heads = n => n.kind === 'step' ? [n] : n.addressed === 'flow' ? (n.kids.filter(c => !c.optional).slice(0, 1).flatMap(heads)) : n.kids.filter(c => !c.optional).flatMap(heads)
  const tails = n => n.kind === 'step' ? [n] : n.addressed === 'flow' ? (n.kids.filter(c => !c.optional).slice(-1).flatMap(tails)) : n.kids.filter(c => !c.optional).flatMap(tails)
  for (const n of Object.values(all)) {
    if (n.kind === 'step' || n.addressed !== 'flow') continue
    const line = n.kids.filter(c => !c.optional)
    for (let i = 1; i < line.length; i++) for (const a of tails(line[i - 1])) for (const b of heads(line[i])) edges.push({ from: a.key, to: b.key, kind: 'seq', why: '路线上它排在后面。' })
  }
  for (const d of route.deps || []) {
    if (!all[d.from] || !all[d.to]) fail('依赖指着的 ' + d.from + ' 或者 ' + d.to + ' 不在路线里')
    if (!d.why) fail('依赖 ' + d.from + ' → ' + d.to + ' 没有写原因')
    edges.push({ from: d.from, to: d.to, kind: 'judged', why: d.why })
  }

  // 四、排先后：一步占一格；有先后的接着排，各办各的、分路的并排；依赖把后面的往后推
  const waits = {}; for (const w of route.waits || []) { if (!all[w.before] || all[w.before].kind !== 'step') fail('等的那一处 ' + w.before + ' 不是路线里的一步'); waits[w.before] = w.text }
  let min = {}
  function place(n, start) {
    start = Math.max(start, min[n.key] || 0)
    if (n.kind === 'step') { n.wait = waits[n.key] ? 1 : 0; n.s = start + n.wait; n.e = n.s + 1; return n.e }
    let t = start, end = start
    for (const c of n.kids) {
      if (n.addressed === 'flow' && !c.optional) { t = place(c, t); end = Math.max(end, t) }
      else if (n.addressed === 'flow') { const a = c.between && c.between[0] && all[n.topic + '/' + c.between[0]]; place(c, a ? a.e : c.between ? start : t) } // 可选的一步画在它可以办的那一格，不把后面的往后推
      else if (c.optional) place(c, start)
      else end = Math.max(end, place(c, start))
    }
    // 可选的一步不一定发生、也不卡主线，所以不算进这一层从哪一格到哪一格；下面全是可选的才照它们算
    const main = n.kids.filter(c => !c.optional), span = main.length ? main : n.kids
    n.s = Math.min(...span.map(c => c.s - (c.wait || 0))); n.e = main.length ? end : Math.max(...span.map(c => c.e))
    return n.e
  }
  // 推不推：去查的不推；再调用一次的不推；从可选的一步出去的不推主线上的步骤
  const pushes = e => e.kind !== 'call' && !e.again && !(all[e.from].opt && !all[e.to].opt)
  const most = Object.values(all).filter(n => n.kind === 'step').length + Object.keys(waits).length   // 一步一格、等一次一格，再长就是绕成圈了
  for (;;) {
    items.forEach(n => place(n, 0))
    const next = {}
    for (const e of edges) if (pushes(e)) next[e.to] = Math.max(next[e.to] || 0, all[e.from].e)
    if (JSON.stringify(next) === JSON.stringify(min)) break
    const round = Object.keys(next).filter(k => next[k] > most)
    if (round.length) fail('排不出先后：这几步的依赖前后互相等，绕成了一个圈：' + round.slice(0, 6).map(k => all[k].name + '（' + k + '）').join('、') + '。看一看路线文件里写的依赖，和它们调用的那几步')
    min = next
  }
  const slots = Math.max(...Object.values(all).map(n => n.e))

  // 五、写成页面
  for (const n of Object.values(all)) { n.outside = outside[n.key] || []; n.example = (route.example || {})[n.key] || ''; n.waitText = waits[n.key] || '' }
  // 经过的过程：人看一条路线先要知道它分成哪几个过程。只写一层；一个过程写名字、一句讲解、它包着路线上的哪几样，占哪几格由页面照包着的那几样算
  const phases = (route.phases || []).map((p, i) => {
    const what = '第 ' + (i + 1) + ' 个过程' + (p && p.name ? '「' + p.name + '」' : '')
    if (!p || !p.name) fail(what + '没有写名字（name）')
    if (!p.say) fail(what + '没有写讲解（say）')
    if (!Array.isArray(p.items) || !p.items.length) fail(what + '没有写它包着路线上的哪几样（items）')
    for (const k of p.items) if (!all[k]) fail(what + '包着的 ' + k + ' 不在路线里')
    return { name: p.name, say: p.say, items: p.items }
  })
  // 路线文件没有写过程、路线只有一项、这一项下面分了两段以上的：一段当一个过程，名字是段的名字，讲解是这一段的那一句目的
  if (!phases.length && items.length === 1) {
    const stages = items[0].kids.filter(n => n.kind === 'stage' || n.stageName)   // 只有一步的段也算
    if (stages.length >= 2) stages.forEach((n, i) => phases.push({ name: n.stageName || '段' + '一二三四五六七八九十'[i], say: n.desc, items: [n.key] }))
  }
  // 没有写名字的段叫段一、段二：它在上一层的几段里排第几
  const nthStage = n => { const T = topics[n.topic], up = T.nodes[T.parent[n.id]], i = up ? (up['sub-goals'] || []).filter(x => x.stage).findIndex(x => x.id === n.id) : -1; return i < 0 ? '' : '段' + '一二三四五六七八九十'[i] }
  // 还是没有过程的：画一个从头到尾的，顶上总有一处讲这一路在办什么
  if (!phases.length) {
    const n = items[0]
    if (items.length === 1) phases.push({ name: n.stageName || n.name || nthStage(n) || '这一段', say: n.route || n.desc, items: [n.key] })
    else phases.push({ name: route.title, say: route.say || '', items: items.map(x => x.key) })
  }
  const data = { title: route.title, say: route.say, dates: route.dates, phases, slots, items, edges, topics: [...new Set(items.map(n => n.topic))].map(t => ({ id: t, title: topics[t].title })) }
  const html = fs.readFileSync(path.join(__dirname, 'gantt.html'), 'utf8').replace('/*DATA*/null', () => JSON.stringify(data).replace(/</g, '\u003c'))
  return { html, items: items.length, slots, edges: edges.length }
}

/** 一个上下文存着的路线：业务/路线/<名字>.json，一份一行。读不出来的也列着，带 error */
function listRoutes(bizDir) {
  const d = layout.at(bizDir).routes
  if (!fs.existsSync(d)) return []
  return fs.readdirSync(d).filter(f => f.endsWith('.json')).sort().map(f => {
    try { const r = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); return { file: f.slice(0, -5), title: r.title || f.slice(0, -5), say: r.say || '', scene: typeof r.scene === 'string' ? r.scene : '', goal: typeof r.goal === 'string' ? r.goal : '', items: Array.isArray(r.items) ? r.items.filter(k => typeof k === 'string') : [] } } catch (e) { return { file: f.slice(0, -5), title: f.slice(0, -5), say: '', error: '这份路线文件读不出来' } }
  })
}

module.exports = { ganttHtml, listRoutes }
