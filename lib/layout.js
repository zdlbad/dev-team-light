// 一个上下文（一个系统）的业务文件怎么摆（2026-12-23 起，主题去掉了，上下文里面分模块）：
//   上下文/<名>/业务/
//     全局图.json（{ background, modules, edges }）、路线/<名字>.json、共享内核/概念.json
//     模块/<模块的名字>/问题/（模块、问题空间解构、mapping、待定，人留言写出来的 留言.json）
//     模块/<模块的名字>/答案/应用层.json（commands、queries、handlers、scheduled-sys-jobs、events）
//     模块/<模块的名字>/答案/领域核心/<成员名>.json（一个根成员一个文件）、领域服务.json（{ services }）、事件.json（{ events }：行为一做就有的事件）
// 成员、领域服务、领域核心的事件归一个模块；命令 c-N、查询 q-N、行为 b-N、领域服务 ds-N、事件 e-N 和 de-N 都在一个模块里排，两个模块里可以有同一个号。
// 模块之间不用号互相指，用名字：{ module, title }；对外提供的命令、查询、事件标 exposed: true。
// 别处要读写这几样的，都从这里拿路径，不自己拼。只用 node 自带的，不读别的文件。
const fs = require('node:fs')
const path = require('node:path')

const Q = '问题', A = '答案'
const MODULE_DIR = '模块'
const ROUTE_DIR = '路线'
const KERNEL_DIR = '共享内核'
const MODULE_FILE = '模块.json'
const SERVICE_FILE = '领域服务.json'
const EVENT_FILE = '事件.json'
const PERM_FILE = '权限.json'
// 领域核心这个文件夹里，这个文件是不是一个成员的文件（领域服务、事件那两份不是）
const isMemberFile = (name) => name.endsWith('.json') && name !== SERVICE_FILE && name !== EVENT_FILE
// 一个模块在问题这一边的文件（留言.json 可以没有，不算在里面）
const QUESTION_FILES = [MODULE_FILE, '问题空间解构.json', 'mapping.json', '待定.json']

// 系统这一级的几样。b 是 上下文/<名>/业务
const at = (b) => ({
  map: path.join(b, '全局图.json'), roles: path.join(b, '角色.json'), routes: path.join(b, ROUTE_DIR), oldPerm: path.join(b, PERM_FILE),
  kernel: path.join(b, KERNEL_DIR, '概念.json'), modules: path.join(b, MODULE_DIR),
})
// 一个模块的几样。m 是模块的名字，也是它文件夹的名字
const moduleDir = (b, m) => path.join(b, MODULE_DIR, m)
const mod = (b, m) => { const d = moduleDir(b, m); return {
  dir: d, q: path.join(d, Q), a: path.join(d, A),
  app: path.join(d, A, '应用层.json'), core: path.join(d, A, '领域核心'),
  services: path.join(d, A, '领域核心', SERVICE_FILE), events: path.join(d, A, '领域核心', EVENT_FILE),
  perm: path.join(d, A, PERM_FILE),   // 权限表：{ note?, items: [{ id, roles, note? }] }，这个模块的命令、查询各许哪几个角色做，一个模块一份
} }
// 成员的文件名：成员名里有 Windows 文件名里不许的字的，换成「_」
const fileNameOf = (name) => String(name).replace(/[\\/:*?"<>|]/g, '_').trim()
const memberFile = (b, m, name) => path.join(moduleDir(b, m), A, '领域核心', fileNameOf(name) + '.json')
// 这个上下文是不是照模块摆的
const isModular = (b) => fs.existsSync(path.join(b, MODULE_DIR))
// 这个上下文还是照主题摆的（业务/问题、业务/答案 两个文件夹）：工具碰到了报一句要先搬，不照旧的读
const isThemed = (b) => fs.existsSync(path.join(b, Q)) || fs.existsSync(path.join(b, A))

// 模块有哪几个：模块/ 下面的文件夹。ls 是「列出一个文件夹里的子文件夹名」的函数（工作台传它自己记着的那一个进来）
const modulesIn = (b, ls) => ls(path.join(b, MODULE_DIR))

// 一个模块的命令、查询、响应、定时任务、行为、领域服务的步骤里，号指着的东西：一个模块用到了领域核心里的哪几样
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

// 一个模块用到的领域核心的事件：它的命令、响应、定时任务里有一步发出的，它的响应听的，它用到的行为产生的。
// 回一列事件，每一项是事件.json 里那一项抄一份，多 core: true 和 by（这个模块里发出它的那几条命令、响应、定时任务的号；别的模块的事件不在这里）。
// 合成一个模块的那一份时把它们接在应用层的事件后面：页面、甘特图照一张事件表读，号是 de-N，不和应用层的 e-N 撞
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

// 一个模块的六样东西合成的一份拆成文件：给检查和搬家的脚本用。
// bundle 的键是 模块.json、问题空间解构.json、应用层.json、成员.json、mapping.json、待定.json，可以有 留言.json；回 { 相对 业务/ 的路径: 内容 }
// 成员.json 是 { members, services?, events? }：拆成这个模块的 答案/领域核心/ 下面一个成员一个文件、领域服务.json、事件.json
// 可以有 权限.json：{ items: [{ id, roles, note? }] }，这个模块的权限表，照原样放在这个模块的 答案/权限.json
function splitBundle(m, bundle) {
  const out = {}, d = path.join(MODULE_DIR, m)
  for (const [f, data] of Object.entries(bundle)) {
    if (f === '应用层.json') out[path.join(d, A, '应用层.json')] = data
    else if (f === '成员.json') {
      for (const x of Array.isArray(data && data.members) ? data.members : []) out[path.join(d, A, '领域核心', fileNameOf(x && x.name) + '.json')] = x
      if (data && 'services' in data) out[path.join(d, A, '领域核心', SERVICE_FILE)] = { services: data.services }
      if (data && 'events' in data) out[path.join(d, A, '领域核心', EVENT_FILE)] = { events: data.events }
    } else if (f === PERM_FILE) out[path.join(d, A, PERM_FILE)] = data
    else out[path.join(d, Q, f)] = data
  }
  return out
}

module.exports = { Q, A, MODULE_DIR, ROUTE_DIR, KERNEL_DIR, MODULE_FILE, SERVICE_FILE, EVENT_FILE, PERM_FILE, QUESTION_FILES, at, moduleDir, mod, memberFile, fileNameOf, isMemberFile, isModular, isThemed, modulesIn, usedBy, eventsUsedBy, splitBundle }
