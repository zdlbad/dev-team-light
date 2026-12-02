// 从一个主题的业务模型算出两棵树和它们之间的线：左边是目的的树（一路到成员的行为、属性），中间是目标代码结构。
// 目标代码结构不另写文件：照七个文件和固定的规矩（DDD 加六边形，只看应用层、领域层和端口）排出来。
// 规矩：一个主题一个模块；application 是对外的入口；端口一个对方主题一个；领域层分聚合（聚合根、实体、值对象、错误、仓储接口）、事件、领域服务；
// 应用层先按业务事项分，事项下面每条流程一个文件夹，里面分命令、查询、事件响应、错误；定时任务在 system-function。
// 工作台的「建模及编码」页用它，检查在 pages/建模及编码/check.js。
// targetOf(t)：t 是合成一份的主题（七个文件的内容合在一起，lib/project.js 的 themes() 给的 data）
//   → { left, mid, links: [[左边的行, 中间的行]], sum: { units, 各种的数 } }
//   一行：{ id, label, kind, kids, code?, name?, note? }
const brief = (s, n) => (String(s ?? '').length > n ? String(s).slice(0, n - 1) + '…' : String(s ?? ''))
const N = (id, label, kind, kids = [], extra = {}) => ({ id, label, kind, kids: kids.filter(Boolean), ...extra })
const arr = (x) => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x])
// 中间算作一样东西的那几种（每一样在代码里是一个类或者一个行为）；文件夹、层不算
const UNIT_KINDS = ['对外的入口', '端口', '聚合根', '实体', '值对象', '错误', '仓储接口', '事件', '领域服务', '命令', '查询', '事件响应', '定时任务']

function targetOf(t) {
  const links = []
  const members = t.members ?? [], services = t.services ?? [], flows = t.flows ?? [], goals = t.goals ?? []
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
    for (const h of hosts) (h.steps ?? []).forEach((s, i) => {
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
  for (const { o } of feats) for (const s of o.steps ?? []) if (s && (s.kind === '外部查询' || s.kind === '外部命令') && s.ref?.topic) (ports[s.ref.topic] ??= new Set()).add((s.kind === '外部查询' ? '查：' : '办：') + (s.ref.title ?? ''))
  const portNodes = Object.entries(ports).map(([topic, set]) => N('port:' + topic, topic, '端口', [...set].map((x, i) => N('portm:' + topic + '#' + i, x, '方法'))))

  // ---------- 中间：应用层，先按事项，事项下面每条流程一个文件夹 ----------
  const goalAt = {}
  ;(function walk(list, root, up) { for (const g of list) { goalAt[g.id] = { g, root: root ?? g.id, up }; walk(g['sub-goals'] ?? [], root ?? g.id, g.id) } })(goals, null, null)
  const mg = Object.fromEntries(mGoals.map((x) => [x.goal, x]))
  const rootOfFeat = {}, flowOfFeat = {}
  for (const x of mGoals) if (x.feature && goalAt[x.goal]) rootOfFeat[x.feature] ??= goalAt[x.goal].root
  const flowGoal = Object.fromEntries(mGoals.filter((x) => x.flow).map((x) => [x.flow, x.goal]))
  const stepUses = (st) => [st.use, ...(st.routes ?? []).map((r) => r.use)].filter(Boolean)
  for (const f of flows) for (const st of f.steps ?? []) for (const u of stepUses(st)) { flowOfFeat[u] ??= f.id; rootOfFeat[u] ??= goalAt[flowGoal[f.id]]?.root }
  // 给命令备料、树上没有哪一句对着的查询，和挂在命令发的事件上的响应：跟着用它的那条命令放
  for (let again = true; again;) {
    again = false
    const follow = (id, host) => { if (featOf[id] && !rootOfFeat[id] && rootOfFeat[host]) { rootOfFeat[id] = rootOfFeat[host]; if (flowOfFeat[host]) flowOfFeat[id] = flowOfFeat[host]; again = true } }
    for (const { o } of feats) for (const s of o.steps ?? []) if (s && s.kind === '用查询') follow(s.ref, o.id)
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
    const myFlows = flows.filter((f) => goalAt[flowGoal[f.id]]?.root === g.id)
    return N('item:' + g.id, g.name ?? brief(g.desc, 16), '事项', [
      ...myFlows.map((f) => N('flow:' + f.id, f.name ?? f.id, '流程', kindsIn(mine.filter((x) => flowOfFeat[x.o.id] === f.id), 'flow:' + f.id), { code: f.id })),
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
    if (m.flow) link(id, 'flow:' + m.flow)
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

  // ---------- 数一数 ----------
  const linked = new Set(links.map((l) => l[1]))
  const count = (n, f) => (f(n) ? 1 : 0) + n.kids.reduce((a, k) => a + count(k, f), 0)
  const isUnit = (n) => UNIT_KINDS.includes(n.kind)
  // 中间的一样有没有被左边连到：聚合里的仓储、错误夹之类跟着聚合根算，不单数
  const sum = {
    units: count(mid, isUnit),
    byKind: Object.fromEntries(UNIT_KINDS.map((k) => [k, count(mid, (n) => n.kind === k)]).filter(([, n]) => n)),
    leaves: count(left, (n) => !n.kids.length),
    // 左边最下面没有落到行为、属性上的目的（没有回答，或者只对着命令、流程）
    loose: count(left, (n) => !n.kids.length && n.kind !== '行为' && n.kind !== '公式' && n.kind !== '属性' && n.kind !== '约束' && n.kind !== '叫别的主题办'),
    // 中间的命令、查询、事件响应、领域服务，左边没有哪一句连着的
    unasked: count(mid, (n) => ['命令', '查询', '事件响应', '领域服务'].includes(n.kind) && !linked.has(n.id)),
  }
  return { left, mid, links, sum }
}

// 现有的代码：照 代码/结构.json 列文件，一个文件夹一组。这一版只列，不连线
function codeTree(struct) {
  const files = struct?.files ?? [], dirs = {}
  for (const f of files) { const parts = String(f.path).split('/'), dir = parts.slice(0, -1).join('/'); (dirs[dir] ??= []).push(N('file:' + f.path, parts.at(-1), f.kind ?? '')) }
  return N('code', '现有的代码', '模块', Object.keys(dirs).sort().map((d) => N('dir:' + d, (d || '.') + '/', '夹', dirs[d])), { files: files.length })
}

module.exports = { targetOf, codeTree, UNIT_KINDS }
