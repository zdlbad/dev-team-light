// 一个上下文的业务文件怎么摆（2026-12-14 起，问题和答案分开）：
//   上下文/<名>/业务/
//     问题/全局图.json、问题/路线/<名字>.json、问题/<主题>/（主题、问题空间解构、mapping、待定，人留言写出来的 留言.json）
//     答案/应用层/<主题>.json（commands、queries、handlers、scheduled-sys-jobs、events）
//     答案/领域核心/<成员名>.json（一个根成员一个文件，形状是原来 members 里的一项）、答案/领域核心/领域服务.json（{ services }）、
//     答案/领域核心/事件.json（{ events }：行为一做就有的事件，哪个主题的命令调了那个行为都可以发它；命令查过、判断过才有的事件留在主题的应用层里）
//     答案/权限.json（{ note?, items: [{ topic, id, roles: [角色], note? }] }：整个上下文一份权限表，一条命令或者查询一行，写哪几个角色许做它；2026-12-15 起，
//       原来写在命令、查询上的 who 挪到这里。只给别的上下文调用的（exposed-to）照旧写在命令上，不进这张表）
// 成员、领域服务、领域核心的事件属于整个上下文，哪个主题的命令都可以调；行为 b-N、领域服务 ds-N、领域核心的事件 de-N 在整个上下文里不重复。
// 别处要读写这几样的，都从这里拿路径，不自己拼。只用 node 自带的，不读别的文件。
const fs = require('node:fs')
const path = require('node:path')

const Q = '问题', A = '答案'
const ROUTE_DIR = '路线'
const SERVICE_FILE = '领域服务.json'
const EVENT_FILE = '事件.json'
const PERM_FILE = '权限.json'
// 领域核心这个文件夹里，这个文件是不是一个成员的文件（领域服务、事件那两份不是）
const isMemberFile = (name) => name.endsWith('.json') && name !== SERVICE_FILE && name !== EVENT_FILE
// 一个主题在问题这一边的文件（留言.json 可以没有，不算在里面）
const QUESTION_FILES = ['主题.json', '问题空间解构.json', 'mapping.json', '待定.json']

const at = (b) => ({
  q: path.join(b, Q), a: path.join(b, A),
  map: path.join(b, Q, '全局图.json'), routes: path.join(b, Q, ROUTE_DIR),
  app: path.join(b, A, '应用层'), core: path.join(b, A, '领域核心'), services: path.join(b, A, '领域核心', SERVICE_FILE), events: path.join(b, A, '领域核心', EVENT_FILE),
  perm: path.join(b, A, PERM_FILE),
})
const themeDir = (b, topic) => path.join(b, Q, topic)
const appFile = (b, topic) => path.join(b, A, '应用层', topic + '.json')
// 成员的文件名：成员名里有 Windows 文件名里不许的字的，换成「_」
const fileNameOf = (name) => String(name).replace(/[\\/:*?"<>|]/g, '_').trim()
const memberFile = (b, name) => path.join(b, A, '领域核心', fileNameOf(name) + '.json')
// 这个上下文是不是照问题、答案两个文件夹摆的
const isSplit = (b) => fs.existsSync(path.join(b, Q)) || fs.existsSync(path.join(b, A))

// 主题有哪几个：问题/ 下面除了 路线/ 以外的文件夹。ls 是「列出一个文件夹里的子文件夹名」的函数（工作台传它自己记着的那一个进来）
const topicsIn = (b, ls) => ls(path.join(b, Q)).filter((n) => n !== ROUTE_DIR)

// 一个主题的命令、查询、响应、定时任务、行为、领域服务的步骤里，号指着的东西：一个主题用到了领域核心里的哪几样
// t：{ goals, mapping, commands, queries, handlers, scheduled-sys-jobs, asks?, comments? }；core：{ members, services }
// 回 { members: 名字的集合, services: 号的集合, behaviors: 号的集合 }。算法：mapping 里指着的行为、领域服务，命令这几样步骤里调用的，
// 被调用的领域服务步骤里调用的，行为自己调用的同一个成员的行为；成员还算上 mapping 的 fact、covers、约束的 rule，待定、留言指着的成员和栏
function usedBy(t, core) {
  const arr = (x) => (Array.isArray(x) ? x : [])
  const members = arr(core.members).filter((m) => m && typeof m === 'object'), services = arr(core.services).filter((s) => s && typeof s === 'object')
  const behOwner = new Map(); for (const m of members) for (const b of arr(m.behaviors)) if (b && b.id) behOwner.set(b.id, m)
  const svcOf = new Map(services.filter((s) => s.id).map((s) => [s.id, s]))
  const B = new Set(), S = new Set(), M = new Set()
  const ref = (r) => { if (typeof r !== 'string') return; if (svcOf.has(r)) { if (!S.has(r)) { S.add(r); steps(svcOf.get(r)) } } else if (behOwner.has(r) && !B.has(r)) { B.add(r); steps(behOwner.get(r).behaviors.find((b) => b.id === r)) } }
  const steps = (o) => { for (const s of arr(o && o.steps)) if (s && typeof s === 'object' && s.kind === '调用行为') ref(s.ref) }
  const mp = t.mapping || {}
  for (const g of arr(mp.goals)) { if (g && g.action) ref(g.action.ref); if (g && g.service) ref(g.service) }
  for (const c of arr(mp.constraints)) for (const r of [].concat(c && c.rule || [])) if (r && typeof r === 'object') ref(r.in)
  for (const k of ['commands', 'queries', 'handlers', 'scheduled-sys-jobs']) for (const o of arr(t[k])) steps(o)
  for (const id of B) M.add(behOwner.get(id).name)
  const byAttr = (a) => { if (typeof a !== 'string') return; for (const m of members) if (a.startsWith(m.name + '-')) M.add(m.name) }
  for (const g of arr(mp.goals)) for (const a of arr(g && g.fact)) byAttr(a)
  for (const c of arr(mp.constraints)) for (const a of arr(c && c.covers)) byAttr(a)
  for (const x of [...arr(t.asks), ...arr(t.comments)]) { const ab = x && x.about; if (!ab || typeof ab !== 'object') continue; if (ab.member) M.add(ab.member); byAttr(ab.attr); ref(ab.in) }
  for (const id of B) M.add(behOwner.get(id).name)
  return { members: M, services: S, behaviors: B }
}

// 一个主题用到的领域核心的事件：它的命令、响应、定时任务里有一步发出的，它的响应听的，它用到的行为产生的。
// 回一列事件，每一项是事件.json 里那一项抄一份，多 core: true 和 by（这个主题里发出它的那几条命令、响应、定时任务的号；别的主题发的这里不列）。
// 合成一个主题的那一份时把它们接在主题自己的事件后面：页面、甘特图照一张事件表读，号是 de-N，不和主题自己的 e-N 撞
function eventsUsedBy(t, core, used) {
  const arr = (x) => (Array.isArray(x) ? x : [])
  const all = arr(core.events).filter((e) => e && typeof e === 'object' && typeof e.id === 'string')
  if (!all.length) return []
  const u = used || usedBy(t, core), want = new Set(), by = {}
  for (const k of ['commands', 'queries', 'handlers', 'scheduled-sys-jobs']) for (const o of arr(t[k])) {
    if (!o || typeof o !== 'object') continue
    if (typeof o.listen === 'string') want.add(o.listen)
    for (const s of arr(o.steps)) if (s && typeof s === 'object' && s.kind === '发出事件' && typeof s.ref === 'string') { want.add(s.ref); (by[s.ref] ??= []).push(o.id) }
  }
  for (const m of arr(core.members)) for (const b of arr(m && m.behaviors)) if (b && u.behaviors.has(b.id)) for (const e of arr(b.effects && b.effects.events)) want.add(e)
  return all.filter((e) => want.has(e.id)).map((e) => ({ ...e, core: true, by: by[e.id] || [] }))
}

// 一个主题的六样东西（原来一个文件夹六个文件合成的那一份）拆成新摆法下的文件：给检查和搬家的脚本用。
// bundle 的键是原来的文件名（主题.json、问题空间解构.json、应用层.json、成员.json、mapping.json、待定.json，可以有 留言.json）；回 { 相对 业务/ 的路径: 内容 }
// 成员.json 里可以带 events：领域核心的事件，拆成 答案/领域核心/事件.json
// 可以有 权限.json：{ items: [{ id, roles, note? }] }，这个主题的那几行，拆成 答案/权限.json，没写 topic 的行补上这个主题
function splitBundle(topic, bundle) {
  const out = {}
  for (const [f, data] of Object.entries(bundle)) {
    if (f === '应用层.json') out[path.join(A, '应用层', topic + '.json')] = data
    else if (f === '成员.json') {
      for (const m of Array.isArray(data && data.members) ? data.members : []) out[path.join(A, '领域核心', fileNameOf(m && m.name) + '.json')] = m
      if (data && 'services' in data) out[path.join(A, '领域核心', SERVICE_FILE)] = { services: data.services }
      if (data && 'events' in data) out[path.join(A, '领域核心', EVENT_FILE)] = { events: data.events }
    } else if (f === PERM_FILE) out[path.join(A, PERM_FILE)] = { ...(data ?? {}), items: Array.isArray(data && data.items) ? data.items.map((r) => (r && typeof r === 'object' && !Array.isArray(r) ? { topic, ...r } : r)) : data && data.items }
    else out[path.join(Q, topic, f)] = data
  }
  return out
}

module.exports = { Q, A, ROUTE_DIR, SERVICE_FILE, EVENT_FILE, PERM_FILE, QUESTION_FILES, at, themeDir, appFile, memberFile, fileNameOf, isMemberFile, isSplit, topicsIn, usedBy, eventsUsedBy, splitBundle }
