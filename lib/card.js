// 模块的卡片：一个模块的业务边界合在一处讲清——职责、管什么、不管什么、归它的成员、对外提供的命令和查询、对外发布的事件、依赖的模块、依赖它的模块、它所在的业务路线和它是其中的第几个环节。
// 卡片上的每一样都在别处写过（模块.json、领域核心文件夹、应用层里标了 exposed 的、别的模块指着它的外部查询、外部命令和 listen、全局图的边、路线文件），
// 所以每次现算，不存成文件，免得有两份要对齐。业务页上选中一个模块最上面画它；角色碰到别的模块只读这一张，不进它的文件夹（命令行 tools/module.js）。
// 这里只算、不读文件：读文件的在 lib/project.js 的 moduleCard。
const arr = (x) => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x])
const str = (x) => (typeof x === 'string' && x.trim() ? x.trim() : null)
const FEATS = ['commands', 'queries', 'handlers', 'scheduled-sys-jobs']
const CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const cnNum = (n) => (n <= 10 ? CN[n] : n < 20 ? '十' + CN[n - 10] : CN[Math.floor(n / 10)] + '十' + (n % 10 ? CN[n % 10] : ''))

// 一个模块在它的步骤里指着别的模块的地方：外部查询、外部命令的 ref，响应的 listen 写成 { module, title } 的。回 [{ to, kind: 'query' | 'command' | 'event', title }]
function pointsOf(data) {
  const out = []
  for (const k of FEATS) for (const o of arr(data?.[k])) {
    if (!o || typeof o !== 'object') continue
    for (const l of arr(o.listen)) if (l && typeof l === 'object' && str(l.module)) out.push({ to: l.module.trim(), kind: 'event', title: l.title ?? '' })
    for (const s of arr(o.steps)) if (s && typeof s === 'object' && (s.kind === '外部查询' || s.kind === '外部命令') && str(s.ref?.module)) out.push({ to: s.ref.module.trim(), kind: s.kind === '外部查询' ? 'query' : 'command', title: s.ref.title ?? '' })
  }
  return out
}
// 一组指着同一个模块的地方，并成一项：{ module, label?（全局图那条边上写的话）, queries, commands, events }
function group(points, keyOf, labels) {
  const by = new Map()
  const at = (m) => by.get(m) ?? by.set(m, { module: m, queries: [], commands: [], events: [] }).get(m)
  for (const p of points) { const g = at(keyOf(p)), list = p.kind === 'query' ? g.queries : p.kind === 'command' ? g.commands : g.events; if (!list.includes(p.title)) list.push(p.title) }
  for (const [m, label] of labels) { const g = at(m); if (label && !g.label) g.label = label }
  return [...by.values()]
}

// cardOf(name, { mods, map, routes })：
//   mods 是这个上下文里写了文件的模块 [{ module, data }]（data 是合成的那一份，lib/project.js 的 modules() 给的）；
//   map 是全局图（{ modules: [{ id, does, members, note? }], edges: [{ from, to, label }] }）；routes 是路线文件 [{ file, title, items: ['<模块>/<号>'] }]。
// 模块只在全局图上留了一个框、还没有文件夹的，也出一张卡：written 是 false，职责取框里的 does，成员取框里的 members，对外的口都是空的。
// 全局图上没有、也没有文件夹的，回 null。
// → { module, written, summary, owns: [管什么], notOwns: [不管什么], duty: [不是「管」「不管」开头的那几句], roles: [{ who, says }], members: [成员名],
//     commands: [对外提供的命令的名字], queries: [对外提供的查询的名字], events: [对外发布的事件的名字],
//     errors: { <对外提供的命令、查询的名字>: [{ name: 错误的名字, when: 那条规则的原话 }] }，不会发出错误的不在里面,
//     calls: [{ module, label?, queries, commands, events }], calledBy: [同样的形状],
//     lines: [{ file, title, gates: [它是这条线上的第几个环节], of: 这条路线一共几个环节, items: [这条线经过它的哪几项的号] }] }
function cardOf(name, { mods = [], map = null, routes = [] } = {}) {
  const me = mods.find((x) => x.module === name), box = arr(map?.modules).find((x) => x && x.id === name)
  if (!me && !box) return null
  const d = me?.data ?? {}
  const duty = arr(d.intro?.duty).map(str).filter(Boolean)
  const strip = (s, head) => s.slice(head.length).replace(/^[：:，,\s]+/, '')
  const owns = duty.filter((s) => s.startsWith('管')).map((s) => strip(s, '管'))
  const notOwns = duty.filter((s) => s.startsWith('不管')).map((s) => strip(s, '不管'))
  const exposedOf = (k) => arr(d[k]).filter((o) => o && o.exposed === true && str(o.name)).map((o) => o.name)
  // 对外提供的一条命令、查询会发出的错误：它自己的步骤里规则的检查发出的，和它调用的行为、领域服务（领域服务再调用的行为）里规则的检查发出的；一个错误带那条规则的原话
  const hostOf = (ref) => arr(d.members).flatMap((m) => arr(m?.behaviors)).find((b) => b?.id === ref) ?? arr(d.services).find((s) => s?.id === ref) ?? arr(d.queries).find((q) => q?.id === ref)
  const errorsOf = (host, seen = new Set(), out = new Map()) => {
    if (!host || seen.has(host)) return out
    seen.add(host)
    for (const s of arr(host.steps)) {
      if (!s || typeof s !== 'object') continue
      if (s.kind === '规则的检查' && str(s.error) && !out.has(s.error.trim())) out.set(s.error.trim(), str(s.rule) ?? str(s.short) ?? '')
      else if (typeof s.ref === 'string' && /^(调用|用查询)/.test(String(s.kind))) errorsOf(hostOf(s.ref), seen, out)
    }
    return out
  }
  const errors = {}
  for (const k of ['commands', 'queries']) for (const o of arr(d[k])) if (o && o.exposed === true && str(o.name)) { const es = [...errorsOf(o)].map(([name, when]) => ({ name, when })); if (es.length) errors[o.name] = es }
  const edges = arr(map?.edges).filter((e) => e && typeof e === 'object')
  const calls = group(pointsOf(d), (p) => p.to, edges.filter((e) => e.from === name).map((e) => [e.to, str(e.label)]))
  const others = mods.filter((x) => x.module !== name).flatMap((x) => pointsOf(x.data).filter((p) => p.to === name).map((p) => ({ ...p, from: x.module })))
  const calledBy = group(others, (p) => p.from, edges.filter((e) => e.to === name).map((e) => [e.from, str(e.label)]))
  // 一条路线上的环节：路线的 items 从头数，连着的几项在同一个模块里算一道；一个模块在一条线上可以是不止一个环节
  const lines = []
  for (const r of routes) {
    const items = arr(r?.items).filter((k) => typeof k === 'string' && k.includes('/')).map((k) => ({ module: k.slice(0, k.indexOf('/')), no: k.slice(k.indexOf('/') + 1) }))
    const gates = []; for (const it of items) if (gates.at(-1) !== it.module) gates.push(it.module)
    const mine = gates.map((m, i) => (m === name ? i + 1 : 0)).filter(Boolean)
    if (mine.length) lines.push({ file: r.file ?? '', title: r.title ?? r.file ?? '', gates: mine, of: gates.length, items: items.filter((it) => it.module === name).map((it) => it.no) })
  }
  return {
    module: name, written: !!me,
    summary: str(d.summary) ?? arr(box?.does).map(str).filter(Boolean).join('；'),
    owns, notOwns, duty: duty.filter((s) => !s.startsWith('管') && !s.startsWith('不管')),
    roles: arr(d.intro?.roles).filter((r) => r && str(r.who)).map((r) => ({ who: r.who, says: r.says ?? '' })),
    members: me ? arr(d.members).map((m) => m?.name).filter(Boolean) : arr(box?.members).map(str).filter(Boolean),
    commands: exposedOf('commands'), queries: exposedOf('queries'), events: exposedOf('events'), errors,
    calls, calledBy, lines,
    ...(str(box?.note) ? { note: box.note.trim() } : {}),
  }
}

// 把卡片印成文字，一行一样；没有的写「（没有）」
function cardLines(card) {
  // 几句并成一行：每一句去掉句尾的句号，用分号隔开，最后补一个句号
  const joinSentences = (xs) => xs.map((s) => s.replace(/[。.]+$/, '')).join('；') + '。'
  const none = '（没有）', list = (xs) => (xs.length ? xs.join('、') : none)
  const one = (g) => { const parts = [...g.queries.map((t) => '查询「' + t + '」'), ...g.commands.map((t) => '调用命令「' + t + '」'), ...g.events.map((t) => '订阅事件「' + t + '」')]; return g.module + '：' + (parts.length ? parts.join('、') : g.label ?? '全局图上连着，步骤里还没有写') }
  const row = (k, v) => '  ' + k + '    ' + v
  const out = [card.module + (card.written ? '' : '（全局图上只留了一个框，还没有写）')]
  out.push(row('职责', card.summary || none))
  out.push(row('负责的范围', card.owns.length ? joinSentences(card.owns) : none))
  out.push(row('不负责的范围', card.notOwns.length ? joinSentences(card.notOwns) : none))
  for (const s of card.duty) out.push(row('另外', s))
  out.push(row('成员', list(card.members)))
  out.push(row('对外提供的命令', list(card.commands)))
  out.push(row('对外提供的查询', list(card.queries)))
  for (const n of [...card.commands, ...card.queries]) for (const e of card.errors?.[n] ?? []) out.push(row('「' + n + '」会发出的错误', e.name + (e.when ? '：' + e.when : '')))
  out.push(row('对外发布的事件', list(card.events)) + (card.events.length ? '' : '  （只列标明对外发布的）'))
  out.push(row('依赖的模块', card.calls.length ? card.calls.map(one).join('；') : none))
  out.push(row('依赖它的模块', card.calledBy.length ? card.calledBy.map(one).join('；') : none))
  out.push(row('所在的业务路线', card.lines.length ? card.lines.map((l) => l.title + '：' + l.gates.map((n) => '第' + cnNum(n)).join('、') + '个环节（这条路线共' + cnNum(l.of) + '个环节，对应 ' + l.items.join('、') + '）').join('；') : none))
  return out
}

module.exports = { cardOf, cardLines, pointsOf }
