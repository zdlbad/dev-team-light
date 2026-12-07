// 从一个主题的业务模型算出两棵树和它们之间的线：左边是目的的树（一路到成员的行为、属性），中间是目标代码结构。
// 目标代码结构不另写文件：照六个文件和固定的规矩（DDD 加六边形，只看应用层、领域层和端口）排出来。
// 规矩：一个主题一个模块；application 是对外的入口；端口一个对方主题一个；领域层分聚合（聚合根、实体、值对象、错误、仓储接口）、事件、领域服务；
// 应用层先按业务事项分，事项下面每一段（树上写 stage: true 的那一句）一个文件夹，不管这一段有几步；里面分命令、查询、事件响应、错误。没有分段的事项，这几样直接放在事项下面。定时任务在 system-function。
// 工作台的「架构与代码」页用它，检查在 pages/架构与代码/check.js。
// 英文名：架构角色给中间的每一样起的，存在 上下文/<名>/模型/<主题>/名字.json；targetOf 的第二个参数带上它，中间每一行就多出 en（英文名）和 path（放在哪个文件夹，从这个主题的文件夹算起）。
// targetOf(t, names?)：t 是合成一份的主题（六个文件的内容合在一起，lib/project.js 的 themes() 给的 data）
//   → { left, mid, links: [[左边的行, 中间的行]], sum: { units, 各种的数 } }
//   一行：{ id, label, kind, kids, code?, name?, note? }
const brief = (s, n) => (String(s ?? '').length > n ? String(s).slice(0, n - 1) + '…' : String(s ?? ''))
const N = (id, label, kind, kids = [], extra = {}) => ({ id, label, kind, kids: kids.filter(Boolean), ...extra })
const arr = (x) => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x])
// 中间算作一样东西的那几种（每一样在代码里是一个类或者一个行为）；文件夹、层不算
const UNIT_KINDS = ['对外的入口', '端口', '聚合根', '实体', '值对象', '错误', '仓储接口', '事件', '领域服务', '命令', '查询', '事件响应', '定时任务']

// 名字的写法：类是大写开头连着写，方法是小写开头连着写，文件夹是小写加连字符
const RE = { cls: /^[A-Z][A-Za-z0-9]*$/, fn: /^[a-z][A-Za-z0-9]*$/, dir: /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/ }
// 文件夹名从类名来：去掉种类后缀（命名规范让类名带后缀的项目，文件夹不带），再变成小写加连字符
const kebab = (s) => String(s).replace(/(AggregateRoot|Aggregate|Service)$/, (m, x, i) => (i ? '' : m)).replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase()
const str = (x) => (typeof x === 'string' && x.trim() ? x.trim() : null)
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})

// 把名字贴到中间的每一行上：en 是英文名，path 是照定好的模块结构它放在哪个文件夹（文件叫什么照各个项目定下的文件命名规范，这里不算）；要起名却没有起的标 unnamed。
// 路径只有上面各级文件夹的名字都起了才算得出来
function applyNames(mid, t, names) {
  const nm = obj(names), mem = obj(nm.members), svc = obj(nm.services), ports = obj(nm.ports)
  const kindDir = { 命令: 'commands', 查询: 'queries', 事件响应: 'handlers' }
  let unnamed = 0
  const folder = (p) => (p.replace(/[^/]*\.ts$/, '') || './')
  const set = (n, en, p) => { if (en) { n.en = en; if (p) n.path = folder(p) } else { n.unnamed = true; unnamed++ } }
  const join = (dir, x) => (dir === null || !x ? null : dir + x)
  const behNote = (m) => {
    const bs = m.behaviors ?? []; if (!bs.length) return null
    const table = obj(obj(mem[m.name]).behaviors)
    return '行为：' + bs.map((b) => { const en = str(table[b.id]); if (!en) unnamed++; return b.name + (en ? ' ' + en : '（没起名）') }).join('、')
  }
  const walk = (n, dir, ctx) => {
    const i = n.id.indexOf(':'), pre = i < 0 ? n.id : n.id.slice(0, i), rest = i < 0 ? '' : n.id.slice(i + 1)
    let kidDir = dir, kctx = ctx
    if (n.id === 'mod') { const d = str(nm.module); if (d) { n.en = d; n.path = d + '/' } else { n.unnamed = true; unnamed++ } kidDir = '' }
    else if (n.id === 'app') { n.en = 'Application'; n.path = './' }
    else if (n.id === 'ports') kidDir = join(dir, 'ports/')
    else if (pre === 'port') { const en = str(obj(ports[rest]).name); set(n, en, en && join(dir, kebab(en) + '.ts')); kctx = { port: rest } }
    else if (pre === 'portm') { const title = n.label.replace(/^[查办]：/, ''); set(n, str(obj(obj(ports[ctx.port]).methods)[title])) }
    else if (n.id === 'dom') kidDir = join(dir, 'domain/')
    else if (n.id === 'aggs') kidDir = join(dir, 'aggregates/')
    else if (pre === 'agg') { const en = str(obj(mem[rest]).name); kidDir = en ? join(dir, kebab(en) + '/') : null; if (kidDir) n.path = kidDir; kctx = { member: rest, root: en } }
    else if (pre === 'root') { set(n, ctx.root, ctx.root && join(dir, kebab(ctx.root) + '.ts')); const m = (t.members ?? []).find((x) => x.name === rest), note = m && behNote(m); if (note) n.note = note }
    else if (pre === 'ent') kidDir = join(dir, 'entities/')
    else if (pre === 'vo') kidDir = join(dir, 'value-objects/')
    else if (pre === 'kid') { const en = str(obj(obj(mem[ctx.member]).children)[n.label]); set(n, en, en && join(dir, kebab(en) + '.ts')) }
    else if (pre === 'errs' || n.id.endsWith(':错误')) kidDir = join(dir, 'errors/')
    else if (pre === 'err') { const table = ctx.member ? obj(mem[ctx.member]).errors : ctx.service ? obj(svc[ctx.service]).errors : nm.errors, en = str(obj(table)[n.label]); set(n, en, en && join(dir, kebab(en) + '.ts')) }
    else if (pre === 'repo') { if (ctx.root) { n.en = ctx.root + 'Repository'; n.path = dir } }
    else if (n.id === 'evs') kidDir = join(dir, 'events/')
    else if (pre === 'ev') { const en = str(obj(nm.events)[rest]); set(n, en, en && join(dir, kebab(en) + '.ts')) }
    else if (n.id === 'svcs') kidDir = join(dir, 'services/')
    else if (pre === 'svcd') { const en = str(obj(svc[rest]).name); kidDir = en ? join(dir, kebab(en) + '/') : null; if (kidDir) n.path = kidDir; kctx = { service: rest } }
    else if (pre === 'svc') { const en = str(obj(svc[rest]).name); set(n, en, en && join(dir, kebab(en) + '.ts')) }
    else if (n.id === 'appl') kidDir = join(dir, 'application/')
    else if (n.kind === '事项') { const d = str(obj(nm.items)[rest]); set(n, d, d && join(dir, d + '/')); kidDir = d ? join(dir, d + '/') : null; kctx = {} }
    else if (n.kind === '段') { const d = str(obj(nm.stages)[rest]); set(n, d, d && join(dir, d + '/')); kidDir = d ? join(dir, d + '/') : null }
    else if (n.id === 'sys') { kidDir = join(dir, 'system-function/'); n.path = kidDir; kctx = {} }
    else if (n.id === 'loose') kctx = {}
    else if (n.kind === '夹' && kindDir[n.label]) kidDir = join(dir, kindDir[n.label] + '/')
    else if (pre === 'feat') { const en = str(obj(nm.features)[rest]); set(n, en, en && join(dir, kebab(en) + '.ts')) }
    n.kids.forEach((k) => walk(k, kidDir, kctx))
  }
  walk(mid, '', {})
  return unnamed
}

// 名字文件对不对：指着的东西业务模型里有没有、写法对不对、重没重。交回 { errs: [句子], warns: [句子] }，tools/check.js 用
function checkNames(t, names) {
  const errs = [], warns = [], nm = obj(names)
  const known = ['module', 'members', 'services', 'events', 'features', 'errors', 'items', 'stages', 'ports']
  for (const k of Object.keys(nm)) if (!known.includes(k)) errs.push(k === 'flows' ? 'flows 这一栏没有了：应用层的文件夹是事项一层、段一层，段的文件夹名写在 stages 里（键是事项下面写 stage: true 的那一句的号）；没有分段的事项只在 items 里起名。' : '不认识的键「' + k + '」。名字文件只有 module、members、services、events、features、errors、items、stages、ports 这几栏。')
  const classes = new Map()
  const cls = (en, what) => {
    if (!str(en)) return errs.push(what + '的名字空着。')
    if (!RE.cls.test(en)) errs.push(what + '的名字「' + en + '」写法不对：类的名字大写开头、连着写，比如 FundAccount。')
    else if (classes.has(en)) errs.push(what + '和' + classes.get(en) + '都叫 ' + en + '。一个主题里类的名字不重。')
    else classes.set(en, what)
  }
  const fn = (en, what) => { if (!str(en) || !RE.fn.test(en)) errs.push(what + '的名字「' + (en ?? '') + '」写法不对：方法的名字小写开头、连着写，比如 deduct。') }
  const dirs = (table, what, has, miss = ' 业务模型里没有。', group = () => '') => {
    const seen = new Map()
    for (const [k, d0] of Object.entries(obj(table))) {
      if (!has(k)) { errs.push(what + ' ' + k + miss); continue }
      const d = d0, key = group(k) + '/' + d
      if (!str(d) || !RE.dir.test(d)) errs.push(what + ' ' + k + ' 的文件夹名「' + (d ?? '') + '」写法不对：小写、词之间用连字符，比如 fund-deduction。')
      else if (seen.has(key)) errs.push(what + ' ' + k + ' 和 ' + seen.get(key) + ' 的文件夹都叫 ' + d + '。')
      else seen.set(key, k)
    }
  }
  if (nm.module !== undefined && (!str(nm.module) || !RE.dir.test(nm.module))) errs.push('module（这个主题的文件夹名）「' + nm.module + '」写法不对：小写、词之间用连字符。')
  const errNamesOf = (hosts) => new Set(hosts.flatMap((h) => arr(h.steps).filter((s) => s && s.kind === '规则的检查' && str(s.error)).map((s) => s.error.trim())))
  for (const [name, v] of Object.entries(obj(nm.members))) {
    const m = (t.members ?? []).find((x) => x.name === name), say = '成员「' + name + '」'
    if (!m) { errs.push(say + '业务模型里没有。'); continue }
    cls(obj(v).name, say)
    const seen = new Map()
    for (const [id, en] of Object.entries(obj(obj(v).behaviors))) {
      const b = (m.behaviors ?? []).find((x) => x.id === id)
      if (!b) { errs.push(say + '没有行为 ' + id + '。'); continue }
      fn(en, say + '的行为「' + b.name + '」')
      if (seen.has(en)) errs.push(say + '的行为「' + b.name + '」和「' + seen.get(en) + '」都叫 ' + en + '。'); else seen.set(en, b.name)
    }
    for (const [c, en] of Object.entries(obj(obj(v).children))) {
      if (!(m.children ?? []).some((x) => x.name === c)) { errs.push(say + '下面没有「' + c + '」。'); continue }
      cls(en, say + '下面的「' + c + '」')
    }
    const es = errNamesOf(m.behaviors ?? [])
    for (const [e, en] of Object.entries(obj(obj(v).errors))) {
      if (!es.has(e)) { errs.push(say + '的行为里没有哪一步检查发出错误「' + e + '」。'); continue }
      cls(en, '错误「' + e + '」')
    }
  }
  for (const [id, v] of Object.entries(obj(nm.services))) {
    const s = (t.services ?? []).find((x) => x.id === id)
    if (!s) { errs.push('领域服务 ' + id + ' 业务模型里没有。'); continue }
    cls(obj(v).name, '领域服务「' + s.name + '」')
    const es = errNamesOf([s])
    for (const [e, en] of Object.entries(obj(obj(v).errors))) {
      if (!es.has(e)) { errs.push('领域服务「' + s.name + '」里没有哪一步检查发出错误「' + e + '」。'); continue }
      cls(en, '错误「' + e + '」')
    }
  }
  for (const [id, en] of Object.entries(obj(nm.events))) {
    const e = (t.events ?? []).find((x) => x.id === id)
    if (!e) { errs.push('事件 ' + id + ' 业务模型里没有。'); continue }
    cls(en, '事件「' + e.name + '」')
  }
  const feats = [...(t.commands ?? []), ...(t.queries ?? []), ...(t.handlers ?? []), ...(t['scheduled-sys-jobs'] ?? [])]
  for (const [id, en] of Object.entries(obj(nm.features))) {
    const o = feats.find((x) => x.id === id)
    if (!o) { errs.push('命令、查询、响应、定时任务里没有 ' + id + '。'); continue }
    cls(en, '「' + o.name + '」（' + id + '）')
  }
  const appErrs = errNamesOf(feats)
  for (const [e, en] of Object.entries(obj(nm.errors))) {
    if (!appErrs.has(e)) { errs.push('命令、查询里没有哪一步检查发出错误「' + e + '」（行为、领域服务发出的错误写在那个成员、那项领域服务下面）。'); continue }
    cls(en, '错误「' + e + '」')
  }
  dirs(nm.items, '业务事项', (k) => (t.goals ?? []).some((g) => g.id === k))
  // 段：事项下面写 stage: true 的那一句。同一个事项下面的几段文件夹名不重；不同事项下面的段可以同名
  const stageItem = {}; for (const g of arr(t.goals)) for (const s of stagesOf(g)) stageItem[s.id] = g.id
  dirs(nm.stages, '段', (k) => k in stageItem, ' 不是事项下面写 stage: true 的那一句（只有事项下面的段有自己的文件夹；段里面再分的段、路线、分路不另起文件夹）。', (k) => stageItem[k])
  const ext = {}
  for (const o of feats) for (const s of arr(o.steps)) if (s && (s.kind === '外部查询' || s.kind === '外部命令') && s.ref?.topic) (ext[s.ref.topic] ??= new Set()).add(s.ref.title ?? '')
  for (const [topic, v] of Object.entries(obj(nm.ports))) {
    if (!ext[topic]) { errs.push('端口「' + topic + '」：这个主题没有哪一步向它查、叫它办。'); continue }
    cls(obj(v).name, '端口「' + topic + '」')
    for (const [title, en] of Object.entries(obj(obj(v).methods))) {
      if (!ext[topic].has(title)) { errs.push('端口「' + topic + '」上没有「' + title + '」这一样。'); continue }
      fn(en, '端口「' + topic + '」的「' + title + '」')
    }
  }
  if (!errs.length) { const n = targetOf(t, nm).sum.unnamed; if (n) warns.push('目标代码结构里还有 ' + n + ' 样没有起英文名（跑 node tools/target.js <工作区> <上下文> <主题> 印出来，标着「没起名」的就是；工作台「架构与代码」页中间那一栏也标着）。') }
  return { errs, warns }
}

// 一个事项下面的段：挂在事项下面、写 stage: true 的那几句，照树上的先后。段里面再分的段不另算
const stagesOf = (item) => arr(item?.['sub-goals']).filter((g) => g && g.stage === true)

function targetOf(t, names) {
  const links = []
  const members = t.members ?? [], services = t.services ?? [], goals = t.goals ?? []
  const mapping = t.mapping ?? {}, mGoals = mapping.goals ?? [], mCons = mapping.constraints ?? []
  const feats = [...(t.commands ?? []).map((o) => ({ o, type: '命令' })), ...(t.queries ?? []).map((o) => ({ o, type: '查询' })), ...(t.handlers ?? []).map((o) => ({ o, type: '事件响应' })), ...(t['scheduled-sys-jobs'] ?? []).map((o) => ({ o, type: '定时任务' }))]
  const featOf = Object.fromEntries(feats.map((f) => [f.o.id, f]))
  const memberOfBeh = {}, behOf = {}
  for (const m of members) for (const b of m.behaviors ?? []) { memberOfBeh[b.id] = m.name; behOf[b.id] = b }
  const svcOf = Object.fromEntries(services.map((s) => [s.id, s]))

  // ---------- 错误：规则的检查拦下时发出的；同一个地方同一个名字的是同一个错误 ----------
  // 一步检查属于谁（scope）：行为上的归那个聚合，领域服务上的归那项领域服务，命令、查询上的归应用层它所在的文件夹
  const errId = {} // '<宿主号>#<第几步>' → 错误那一行的 id
  const errNodes = (scope, hosts) => {
    const seen = new Map()
    for (const h of hosts) arr(h.steps).forEach((s, i) => {
      if (!s || s.kind !== '规则的检查') return
      const name = typeof s.error === 'string' && s.error.trim() ? s.error.trim() : null
      const key = name ?? h.id + '#' + (i + 1)
      const id = 'err:' + scope + ':' + key
      errId[h.id + '#' + (i + 1)] = id
      if (!seen.has(key)) seen.set(key, N(id, name ?? brief(String(s.rule ?? s.short ?? '').split(/[；。]/)[0], 26), '错误', [], name ? {} : { note: '这一步检查还没有写错误的名字，先用它的头一句顶着' }))
    })
    return [...seen.values()]
  }

  // ---------- 中间：领域层 ----------
  const aggs = members.map((m) => {
    const errs = errNodes('agg/' + m.name, m.behaviors ?? [])
    const kids = (k) => (m.children ?? []).filter((c) => c.kind === k).map((c) => N('kid:' + m.name + '/' + c.name, c.name, k))
    const behs = (m.behaviors ?? []).map((b) => b.name + (b.kind === '公式的计算' ? '（公式）' : ''))
    return N('agg:' + m.name, m.name, '聚合', [
      N('root:' + m.name, m.name, '聚合根', [], behs.length ? { note: '行为：' + behs.join('、') } : {}),
      kids('实体').length ? N('ent:' + m.name, '实体', '夹', kids('实体')) : null,
      kids('值对象').length ? N('vo:' + m.name, '值对象', '夹', kids('值对象')) : null,
      errs.length ? N('errs:' + m.name, '错误', '夹', errs) : null,
      N('repo:' + m.name, m.name + ' 的仓储', '仓储接口'),
    ])
  })
  const svcs = services.map((s) => { const errs = errNodes('svc/' + s.id, [s]); return N('svcd:' + s.id, s.name, '夹', [N('svc:' + s.id, s.name, '领域服务', [], { code: s.id }), errs.length ? N('errs:svc/' + s.id, '错误', '夹', errs) : null]) })
  // 别的主题发来的事件只引用，不在这边定义
  const outer = (e) => e.by && typeof e.by === 'object' && !Array.isArray(e.by)
  const evs = (t.events ?? []).filter((e) => !outer(e)).map((e) => N('ev:' + e.id, e.name, '事件', [], { code: e.id }))

  // ---------- 中间：端口，一个对方主题一个，下面是我们要用的方法 ----------
  const ports = {}
  for (const { o } of feats) for (const s of arr(o.steps)) if (s && (s.kind === '外部查询' || s.kind === '外部命令') && s.ref?.topic) (ports[s.ref.topic] ??= new Set()).add((s.kind === '外部查询' ? '查：' : '办：') + (s.ref.title ?? ''))
  const portNodes = Object.entries(ports).map(([topic, set]) => N('port:' + topic, topic, '端口', [...set].map((x, i) => N('portm:' + topic + '#' + i, x, '方法'))))

  // ---------- 中间：应用层，事项一层，段一层。事项下面每一段（写 stage: true 的那一句）一个文件夹，不管它有几步；一条命令、查询放在它那一句所在的段下面，不在哪一段里的直接放在事项下面。
  //            不是段、但写了 flow 的句子（段里面再分的路线、分路）和段里面再分的段不另起文件夹 ----------
  const goalAt = {}
  ;(function walk(list, root, stage) { for (const g of list) { const s = stage ?? (root && goalAt[root].g['sub-goals'].includes(g) && g.stage === true ? g.id : null); goalAt[g.id] = { g, root: root ?? g.id, flow: s }; walk(g['sub-goals'] ?? [], root ?? g.id, s) } })(goals, null, null)
  const mg = Object.fromEntries(mGoals.map((x) => [x.goal, x]))
  const rootOfFeat = {}, flowOfFeat = {}
  for (const x of mGoals) if (x.feature && goalAt[x.goal]) { rootOfFeat[x.feature] ??= goalAt[x.goal].root; if (goalAt[x.goal].flow) flowOfFeat[x.feature] ??= goalAt[x.goal].flow }
  // 给命令备料、树上没有哪一句对着的查询，和挂在命令发的事件上的响应：跟着用它的那条命令放
  for (let again = true; again;) {
    again = false
    const follow = (id, host) => { if (featOf[id] && !rootOfFeat[id] && rootOfFeat[host]) { rootOfFeat[id] = rootOfFeat[host]; if (flowOfFeat[host]) flowOfFeat[id] = flowOfFeat[host]; again = true } }
    for (const { o } of feats) for (const s of arr(o.steps)) if (s && s.kind === '用查询') follow(s.ref, o.id)
    for (const { o, type } of feats) if (type === '事件响应') for (const e of arr(o.listen)) for (const by of arr((t.events ?? []).find((x) => x.id === e && !outer(x))?.by)) follow(o.id, by)
  }
  const featNode = ({ o, type }) => N('feat:' + o.id, o.name, type, [], { code: o.id })
  const kindsIn = (list, idp) => {
    const out = ['命令', '查询', '事件响应'].map((k) => { const xs = list.filter((f) => f.type === k); return xs.length ? N(idp + ':' + k, k, '夹', xs.map(featNode)) : null })
    const errs = errNodes('app/' + idp, list.map((f) => f.o))
    return [...out, errs.length ? N(idp + ':错误', '错误', '夹', errs) : null]
  }
  const items = goals.map((g) => {
    const mine = feats.filter((f) => rootOfFeat[f.o.id] === g.id && f.type !== '定时任务')
    const myFlows = stagesOf(g)
    return N('item:' + g.id, g.name ?? brief(g.desc, 16), '事项', [
      // 段没有名字，显示它那一整句：架构对着整句起文件夹名
      ...myFlows.map((f) => N('stage:' + f.id, f.name ?? String(f.desc ?? ''), '段', kindsIn(mine.filter((x) => flowOfFeat[x.o.id] === f.id), 'stage:' + f.id), { code: f.id })),
      ...kindsIn(mine.filter((x) => !myFlows.some((f) => f.id === flowOfFeat[x.o.id])), 'item:' + g.id),
    ], { code: g.id })
  })
  const loose = feats.filter((f) => !rootOfFeat[f.o.id] && f.type !== '定时任务')
  const jobs = feats.filter((f) => f.type === '定时任务')
  const exposed = feats.filter((f) => arr(f.o['exposed-to']).length)
  const mid = N('mod', t.title ?? t.topic ?? '', '模块', [
    N('app', 'application', '对外的入口', exposed.map((f) => N('exp:' + f.o.id, f.o.name, '放给外面的', [], { note: '给 ' + arr(f.o['exposed-to']).join('、') + ' 调用' })), exposed.length ? {} : { note: '这个主题现在没有标成给外面调用的命令、查询' }),
    portNodes.length ? N('ports', '端口', '夹', portNodes) : null,
    N('dom', '领域层', '层', [aggs.length ? N('aggs', '聚合', '夹', aggs) : null, evs.length ? N('evs', '事件', '夹', evs) : null, svcs.length ? N('svcs', '领域服务', '夹', svcs) : null]),
    N('appl', '应用层', '层', [...items, loose.length ? N('loose', '还没有归到哪个事项的', '夹', kindsIn(loose, 'loose')) : null, jobs.length ? N('sys', 'system-function', '夹', [...jobs.map(featNode), ...errNodes('app/sys', jobs.map((f) => f.o))]) : null]),
  ])
  const midIds = new Set(); (function w(n) { midIds.add(n.id); n.kids.forEach(w) })(mid)
  const link = (a, b) => { if (midIds.has(b)) links.push([a, b]) }

  // ---------- 左边：目的的树，每一句最下面落到成员的哪个行为、哪一栏属性 ----------
  // 一栏属性写成「成员-属性」或者「成员-子概念-属性」：落在子概念上的连到那个实体、值对象，别的连到聚合根
  const factTarget = (f) => {
    const m = members.find((x) => String(f).startsWith(x.name + '-')); if (!m) return null
    const rest = String(f).slice(m.name.length + 1), kid = (m.children ?? []).find((c) => rest === c.name || rest.startsWith(c.name + '-'))
    return kid ? 'kid:' + m.name + '/' + kid.name : 'root:' + m.name
  }
  const kindOf = (g) => (g.addressed === 'feature' ? '步骤' : g.addressed === 'service' ? '跨成员的' : g.addressed === 'action' || g.addressed === 'fact' ? '最下面的' : '目的')
  const goalNode = (g, depth) => {
    const id = 'goal:' + g.id, m = mg[g.id] ?? {}, subs = g['sub-goals'] ?? []
    if (!depth) link(id, 'item:' + g.id)
    link(id, 'stage:' + g.id)
    if (m.feature) link(id, 'feat:' + m.feature)
    if (m.service) link(id, 'svc:' + m.service)
    const below = []
    // 停在叫别的主题办的那一步：落在对着那个主题的端口上
    if (m.external) {
      link(id, 'feat:' + m.external.in)
      const ref = featOf[m.external.in]?.o.steps?.[m.external.step - 1]?.ref, xid = 'ext:' + g.id
      if (ref?.topic) { below.push(N(xid, ref.topic + ' · ' + (ref.title ?? ''), '叫别的主题办')); link(xid, 'port:' + ref.topic) }
    }
    // 约束：拦下的连到那一步检查发出的错误
    for (const c of g.constraints ?? []) {
      const cid = 'con:' + c.id, mc = mCons.find((x) => x.constraint === c.id)
      below.push(N(cid, c.desc ?? '', '约束', [], { code: c.id, note: mc?.way ?? '' }))
      if (mc && typeof mc.rule !== 'string') for (const r of arr(mc.rule)) if (r?.in && errId[r.in + '#' + r.step]) link(cid, errId[r.in + '#' + r.step])
    }
    if (m.action?.ref) {
      const b = behOf[m.action.ref], mem = memberOfBeh[m.action.ref], aid = 'act:' + g.id
      below.push(N(aid, (mem ?? '?') + ' · ' + (b?.name ?? m.action.ref), b?.kind === '公式的计算' ? '公式' : '行为', [], { code: m.action.ref }))
      if (mem) link(aid, 'root:' + mem)
    } else if (!subs.length) {
      arr(m.fact).forEach((f, i) => { const fid = 'fact:' + g.id + '#' + i, to = factTarget(f); below.push(N(fid, String(f).split('-').join(' · '), '属性')); if (to) link(fid, to) })
    }
    return N(id, g.desc ?? '', depth ? kindOf(g) : '事项', [...below, ...subs.map((k) => goalNode(k, depth + 1))], { code: g.id, name: depth ? '' : g.name ?? '' })
  }
  const left = N('tree', '目的的树', '模块', goals.map((g) => goalNode(g, 0)))

  const unnamed = applyNames(mid, t, names)

  // ---------- 数一数 ----------
  const linked = new Set(links.map((l) => l[1]))
  const count = (n, f) => (f(n) ? 1 : 0) + n.kids.reduce((a, k) => a + count(k, f), 0)
  const isUnit = (n) => UNIT_KINDS.includes(n.kind)
  // 中间的一样有没有被左边连到：聚合里的仓储、错误夹之类跟着聚合根算，不单数
  const sum = {
    units: count(mid, isUnit),
    // 要起英文名却还没有起的（类、文件夹、行为、端口上的方法都算）；named 是有没有名字文件
    named: !!names, unnamed,
    byKind: Object.fromEntries(UNIT_KINDS.map((k) => [k, count(mid, (n) => n.kind === k)]).filter(([, n]) => n)),
    leaves: count(left, (n) => !n.kids.length),
    // 左边最下面没有落到行为、属性上的目的（没有回答，或者只对着命令、段）
    loose: count(left, (n) => !n.kids.length && n.kind !== '行为' && n.kind !== '公式' && n.kind !== '属性' && n.kind !== '约束' && n.kind !== '叫别的主题办'),
    // 中间的命令、查询、事件响应、领域服务，左边没有哪一句连着的
    unasked: count(mid, (n) => ['命令', '查询', '事件响应', '领域服务'].includes(n.kind) && !linked.has(n.id)),
  }
  return { left, mid, links, sum }
}

// ---------- 现有的代码连到目标上 ----------
// 对照：架构角色读代码以后写的 上下文/<名>/代码/对照.json，{ base?, files: [{ path, is?: [{ topic, name }], infra?, note? }] }
//   files 是代码库里文件的全单子：架构一个不落地列进来，页面右边那一栏就照它列。
//   is 是这个文件实现的是哪个主题的哪个英文名（名字文件里起的类名，仓储是 <聚合根>Repository，对外的入口是 Application）；
//   infra 是不看的（基础设施、前端、入口和接线）；两样都没有的是认不出，note 写一句它是什么。
//   base 是 path 从哪算起，从工作区的根算起（代码在项目自己的代码库里时，比如 ../packages）；不写就是 上下文/<名>/代码
const isTest = (p) => /\.(test|spec)\.[A-Za-z]+$/.test(p)
const eachNode = (n, f) => { f(n); n.kids.forEach((k) => eachNode(k, f)) }
// 一个主题里能被文件指着的英文名 → 中间的那一行
function unitsByName(mid) {
  const out = new Map()
  eachNode(mid, (n) => { if (n.en && UNIT_KINDS.includes(n.kind) && !out.has(n.en)) out.set(n.en, n) })
  return out
}
// linkCode(T, topic, map)：T 是 targetOf 的结果（会在中间的行上标 st）。
//   → { code: 右边的树（文件带 st：ok 对上了、other 属于别的主题、infra 不看、unknown 认不出）,
//       links2: [[中间的行, 文件的行]], moves: [{ name, label, from, to }], csum }
//   中间每一样的 st：none 代码里没有、ok 对上了、split 散在几处、misplaced 对上了但不在该放的文件夹。测试文件连线，不算一处。
//   没有对照文件（map 是 null）时右边是空的，中间什么都不标
function linkCode(T, topic, map) {
  const entries = (Array.isArray(map?.files) ? map.files : []).filter((e) => e && typeof e.path === 'string')
  // 还没有起英文名的主题连不了，中间什么都不标
  const byName = map && T.sum.named ? unitsByName(T.mid) : new Map(), links2 = [], places = new Map(), dirs = {}
  const csum = { files: entries.length, linked: !!map, ok: 0, other: 0, infra: 0, unknown: 0, units: { ok: 0, none: 0, split: 0, misplaced: 0 } }
  for (const e of [...entries].sort((a, b) => a.path.localeCompare(b.path))) {
    const p = e.path, parts = p.split('/'), dir = parts.slice(0, -1).join('/'), id = 'file:' + p
    const is = Array.isArray(e.is) ? e.is.filter((x) => x && typeof x === 'object') : [], mine = is.filter((x) => x.topic === topic), others = [...new Set(is.filter((x) => x.topic !== topic).map((x) => x.topic))]
    const st = e.infra ? 'infra' : mine.length ? 'ok' : others.length ? 'other' : 'unknown'
    csum[st]++
    let kind = st === 'infra' ? '' : isTest(p) ? '测试' : ''   // 不看的那种行尾有记号，这里不再写
    for (const x of mine) {
      const n = byName.get(x.name); if (!n) continue
      if (!kind) kind = n.kind
      links2.push([n.id, id])
      if (!isTest(p)) (places.get(n.id) ?? places.set(n.id, []).get(n.id)).push(p)
    }
    const note = [st === 'other' ? '属于主题 ' + others.join('、') : '', e.note ?? ''].filter(Boolean).join('；')
    ;(dirs[dir] ??= []).push(N(id, parts.at(-1), kind, [], { st, path: p, ...(note ? { note } : {}) }))
  }
  const moves = [], mod = T.mid.en
  if (map) for (const n of byName.values()) {
    const ps = places.get(n.id) ?? []
    if (!ps.length) n.st = 'none'
    else if (ps.length > 1) { n.st = 'split'; n.places = ps.length }
    else {
      // 该放的文件夹：<主题的文件夹>/<这一样的文件夹>；现有的路径前面可以多几级（src/、src/modules/）
      const want = mod && n.path ? mod + '/' + (n.path === './' ? '' : n.path) : null, have = ps[0].split('/').slice(0, -1).join('/') + '/'
      if (want && have !== want && !have.endsWith('/' + want)) { n.st = 'misplaced'; moves.push({ name: n.en, label: n.label, from: ps[0], to: want }) } else n.st = 'ok'
    }
    csum.units[n.st]++
  }
  const code = N('code', '现有的代码', '模块', Object.keys(dirs).sort().map((d) => N('dir:' + d, (d || '.') + '/', '夹', dirs[d])), { files: entries.length })
  return { code, links2, moves, csum }
}

// 对照文件对不对。index：主题号 → 这个主题里能指的英文名（Set）；主题没有名字文件的是 null，不是新写法主题的没有这个键
function checkMap(map, index) {
  const errs = [], warns = [], files = map?.files
  if (!Array.isArray(files)) return { errs: ['对照文件写成 { base?, files: [{ path, is?, infra?, note? }] }，现在没有 files 这一栏。'], warns }
  for (const k of Object.keys(map)) if (!['base', 'files'].includes(k)) errs.push('不认识的键「' + k + '」。对照文件最外面只有 base 和 files。')
  if (map.base !== undefined && !str(map.base)) errs.push('base（文件的路径从哪算起）要写成一个路径，比如 ../packages。')
  const seen = new Set()
  for (const e of files) {
    if (!e || typeof e !== 'object' || !str(e.path)) { errs.push('有一项没有写 path（文件的路径）。'); continue }
    const say = '文件 ' + e.path
    if (seen.has(e.path)) errs.push(say + ' 列了两次。'); seen.add(e.path)
    for (const k of Object.keys(e)) if (!['path', 'is', 'infra', 'note'].includes(k)) errs.push(say + ' 有不认识的键「' + k + '」。')
    const is = e.is === undefined ? [] : Array.isArray(e.is) ? e.is : null
    if (!is) { errs.push(say + ' 的 is 写成数组：[{ topic, name }]。'); continue }
    if (e.infra && is.length) errs.push(say + ' 又标了不看（infra）、又写了它实现的是什么（is），只留一样。')
    if (!e.infra && !is.length && !str(e.note)) errs.push(say + ' 认不出的话，在 note 里写一句它是什么。')
    for (const x of is) {
      if (!x || !str(x.topic) || !str(x.name)) { errs.push(say + ' 的 is 里有一项没有写全 topic 和 name。'); continue }
      if (!(x.topic in index)) errs.push(say + ' 指着的主题 ' + x.topic + ' 不是照新写法写的主题。')
      else if (!index[x.topic]) errs.push(say + ' 指着主题 ' + x.topic + ' 的 ' + x.name + '，可这个主题还没有名字文件，先起英文名。')
      else if (!index[x.topic].has(x.name)) errs.push(say + ' 指着的 ' + x.name + ' 不是主题 ' + x.topic + ' 的名字文件里起的名字（仓储是 <聚合根的名字>Repository，对外的入口是 Application）。')
    }
  }
  return { errs, warns }
}

module.exports = { targetOf, checkNames, linkCode, checkMap, unitsByName, UNIT_KINDS }
