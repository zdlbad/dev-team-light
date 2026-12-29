#!/usr/bin/env node
// 一个上下文（一个系统）的索引：有哪些模块、各有多少业务事项和命令查询，每个模块的号用到了哪里，每个模块有哪些成员、每个行为回答着树上的哪几句，
// 有哪些事件、谁发谁听，模块之间、和别的上下文有哪些来往。角色动手之前先看它，知道这个上下文里有什么、要动的那一块连着谁，不用把别的模块的文件都读一遍。
// 全部照工作区里的文件现算，不手写、不存盘。
// 用法：node tools/index.js <工作区> <上下文名> [<模块>]
//   写了模块的名字：第三节只展开这个模块的成员（别的模块一行带过），第五节只列这个模块自己去叫别处的，系统大了索引才读得完；要看整个上下文的不写模块名。最后多印两节，「别处连着这个模块的」和「这个模块的成员，每一个属性谁在改、树上哪一句指着它」。
// 只读文件，不改。文件怎么摆见 lib/layout.js。
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const layout = require('../lib/layout.js')
const { answers } = require('./answers.js')

const readJ = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')) } catch { return null } }
const arr = (x) => (Array.isArray(x) ? x : [])
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x)
const str = (x) => typeof x === 'string' && x.trim() !== ''
const dirsIn = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name) : [])
const brief = (s, n = 28) => { s = String(s ?? '').replace(/\s+/g, ' '); return s.length > n ? s.slice(0, n) + '…' : s }
const byNum = (a, b) => String(a).localeCompare(String(b), 'zh', { numeric: true })
const FEATS = { commands: '命令', queries: '查询', handlers: '响应', 'scheduled-sys-jobs': '定时任务' }
const list = (xs, none = '没有') => (xs.length ? xs.join('、') : none)

function index(ws, cx, want) {
  const C = path.join(ws, '上下文', cx), B = path.join(C, '业务'), L = layout.at(B)
  if (!fs.existsSync(B)) return { error: `工作区里没有上下文「${cx}」的 业务/` }
  if (layout.isThemed(B)) return { error: `「${cx}」的业务还是照主题摆的（业务/问题、业务/答案 两个文件夹还在）：要先搬成模块的摆法，这个工具不照旧的读` }
  const out = [], say = (l = '') => out.push(l)
  const map = readJ(L.map) ?? {}, mapMods = arr(map.modules).filter(isObj)
  const folders = layout.modulesIn(B, dirsIn).sort(byNum)
  if (want && !folders.includes(want)) return { error: `「${cx}」的 业务/模块/ 下面没有模块「${want}」的文件夹${mapMods.some((x) => x.id === want) ? '：它在全局图上只留了框，还没有往下写' : ''}` }

  // 每个模块读进来：问题这一边、应用层、领域核心
  const mods = folders.map((m) => {
    const M = layout.mod(B, m), tree = readJ(path.join(M.q, '问题空间解构.json')) ?? {}, app = readJ(M.app) ?? {}
    const mapping = readJ(path.join(M.q, 'mapping.json'))?.mapping ?? {}, asks = arr(readJ(path.join(M.q, '待定.json'))?.asks).filter(isObj)
    const noteList = arr(readJ(path.join(M.q, '留言.json'))?.comments).filter(isObj)
    const members = fs.existsSync(M.core) ? fs.readdirSync(M.core).filter(layout.isMemberFile).sort(byNum).map((f) => readJ(path.join(M.core, f))).filter(isObj) : []
    const services = arr(readJ(M.services)?.services).filter(isObj), coreEvents = arr(readJ(M.events)?.events).filter(isObj)
    const core = answers(ws, cx, m), items = new Map(core.error ? [] : core.items)
    return { m, tree, app, mapping, asks, noteList, members, services, coreEvents, items }
  })
  const MD = new Map(mods.map((x) => [x.m, x]))
  const feats = (x) => Object.keys(FEATS).flatMap((k) => arr(x.app[k]).filter(isObj).map((o) => ({ o, k })))
  const steps = (x) => feats(x).flatMap(({ o, k }) => arr(o.steps).map((s, i) => ({ o, k, s, i })).filter(({ s }) => isObj(s)))
  // 一步、一个属性、一个响应指着别处的那一样：{ module, title }
  const far = (ref) => (isObj(ref) && str(ref.module) ? { to: ref.module.trim(), title: String(ref.title ?? '') } : null)
  const where = (to) => (MD.has(to) ? '这个上下文的模块' : mapMods.some((x) => x.id === to) ? '这个上下文里只留了框的模块' : '别的上下文或者外面的系统')

  // ── 模块
  say(`上下文「${cx}」的索引（照文件现算的）`)
  say()
  say('一、模块')
  for (const x of mods) {
    const n = (k) => arr(x.app[k]).length
    say(`  ${x.m}　命令 ${n('commands')}　查询 ${n('queries')}　响应 ${n('handlers')}　定时任务 ${n('scheduled-sys-jobs')}　成员 ${x.members.length}　领域服务 ${x.services.length}　事件 ${x.coreEvents.length + arr(x.app.events).length}　待定没答 ${x.asks.filter((a) => !a.answer).length}　留言没处理 ${x.noteList.filter((c) => !c.done).length}`)
    for (const g of arr(x.tree.goals).filter(isObj)) {
      const stages = arr(g['sub-goals']).filter((s) => isObj(s) && s.stage)
      const n2 = arr(x.mapping.goals).filter((r) => isObj(r) && r.feature && (r.goal === g.id || String(r.goal).startsWith(g.id + '.'))).length
      say(`    业务事项 ${g.id}「${g.name ?? brief(g.desc)}」　${arr(g['sub-goals']).length ? `步骤 ${n2}` : '只列了，还没有往下写'}${stages.length ? '　段：' + stages.map((s) => `${s.id}「${s.name ?? ''}」`).join('、') : ''}`)
    }
  }
  const noFolder = mapMods.filter((x) => str(x.id) && !MD.has(x.id))
  const planned = mapMods.filter((x) => str(x.id) && MD.has(x.id)).map((x) => ({ id: x.id, names: arr(x.members).filter((n) => str(n) && !mods.find((y) => y.m === x.id)?.members.some((mb) => mb.name === n)) })).filter((x) => x.names.length)
  if (planned.length) say('  全局图上列着、还没有写出成员文件的成员：' + planned.map((x) => `${x.id}（${x.names.join('、')}）`).join('　'))
  if (noFolder.length) say('  全局图上只留了框、还没有文件夹的模块：' + noFolder.map((x) => `${x.id}${arr(x.members).length ? '（' + x.members.join('、') + '）' : ''}`).join('　'))

  // ── 号
  const maxOf = (ids, re) => ids.reduce((n, id) => { const r = String(id ?? '').match(re); return r ? Math.max(n, +r[1]) : n }, 0)
  say()
  say('二、号用到了哪里（号在一个模块里排；新起的号接着往后排，删掉的号不再用）')
  for (const x of mods) {
    const top = (xs) => { const by = new Map(); for (const o of xs) { const r = String(o?.id ?? '').match(/^([a-z]+)-(\d+)$/); if (r) by.set(r[1], Math.max(by.get(r[1]) ?? 0, +r[2])) } return [...by].map(([p, n]) => `${p}-${n}`) }
    const ids = [...x.items.keys()]
    const parts = [`业务事项 g-${maxOf(arr(x.tree.goals).map((g) => g?.id), /^g-(\d+)$/)}`, ...top(feats(x).map(({ o }) => o)), ...top(arr(x.app.events)), ...[['行为 b-', maxOf(ids, /^b-(\d+)$/)], ['领域服务 ds-', maxOf(ids, /^ds-(\d+)$/)], ['领域核心的事件 de-', maxOf(x.coreEvents.map((e) => e.id), /^de-(\d+)$/)]].filter(([, n]) => n).map(([p, n]) => p + n), ...(() => { const w = arr(x.tree.goals).flatMap((g) => arr(g?.work?.lines)), f = w.flatMap((l) => arr(l?.flows)), a = f.flatMap((y) => arr(y?.actions)); return [['线 ln-', maxOf(w.map((y) => y?.id), /^ln-(\d+)$/)], ['单角色操作流 rf-', maxOf(f.map((y) => y?.id), /^rf-(\d+)$/)], ['单角色操作动作 ra-', maxOf(a.map((y) => y?.id), /^ra-(\d+)$/)]].filter(([, n]) => n).map(([p, n]) => p + n) })(), ...top(x.asks)]
    say(`  ${x.m}：${parts.join('　')}`)
  }

  // ── 成员、行为、领域服务
  const behLine = (x, id, name, kind) => { const it = x.items.get(id); return `      ${id} ${kind}「${name ?? ''}」　回答：${list(it?.answers.map((a) => a.replace(/「.*」$/, '')) ?? [], '没有哪一句')}　调得到它的：${list(it?.features ?? [])}` }
  say()
  say('三、成员和它们的行为（成员、行为、领域服务归一个模块，只有这个模块自己的命令调用得到；改一个行为之前跑 node tools/answers.js <工作区> <上下文名> <模块> <号> 看它回答着的每一句）')
  for (const x of mods) {
    if (want && x.m !== want) { say(`  ${x.m}：${x.members.length} 个成员${x.services.length ? '、' + x.services.length + ' 项领域服务' : ''}（没有展开）`); continue }
    say(`  ${x.m}` + (x.members.length || x.services.length ? '' : '：还没有成员'))
    for (const mb of x.members) {
      say(`    ${mb.name}（${arr(mb.attrs).length} 个属性）${str(mb.note) ? '：' + brief(mb.note, 40) : ''}`)
      for (const b of arr(mb.behaviors).filter(isObj)) say(behLine(x, b.id, b.name, b.kind === '查询的行为' ? '查询的行为' : '修改的行为'))
    }
    if (x.services.length) { say('    领域服务'); for (const d of x.services) say(behLine(x, d.id, d.name, '领域服务')) }
  }
  const kernel = arr(readJ(L.kernel)?.concepts).filter((c) => isObj(c) && str(c.name))
  if (kernel.length) {
    say('  共享内核里的概念（几个模块共用，写在 业务/共享内核/概念.json）')
    for (const c of kernel) {
      const users = mods.flatMap((x) => x.members.flatMap((mb) => [mb, ...arr(mb.children).filter(isObj)].flatMap((host) => arr(host.attrs).filter((a) => isObj(a) && a.kernel === c.name).map((a) => `${x.m} 的 ${host === mb ? mb.name : mb.name + '里的' + host.name}-${a.name}`))))
      say(`    ${c.name}　用它的属性：${list(users)}`)
    }
  }

  // ── 事件
  const emitters = (x, id) => feats(x).filter(({ o }) => arr(o.steps).some((s) => isObj(s) && s.kind === '发出事件' && s.ref === id)).map(({ o }) => o.id)
  // 听一个事件的响应：这个模块自己的响应 listen 写它的号，别的模块的响应 listen 写 { module, title }
  const listeners = (x, e) => [...arr(x.app.handlers).filter((h) => isObj(h) && h.listen === e.id).map((h) => h.id),
    ...mods.filter((y) => y !== x).flatMap((y) => arr(y.app.handlers).filter((h) => isObj(h) && far(h.listen)?.to === x.m && far(h.listen).title === e.name).map((h) => `${y.m} 的 ${h.id}`))]
  say()
  say('四、事件')
  let anyEvent = false
  for (const x of mods) {
    for (const e of x.coreEvents) {
      anyEvent = true
      const by = x.members.flatMap((mb) => arr(mb.behaviors).filter((b) => isObj(b) && arr(b.effects?.events).includes(e.id)).map((b) => b.id))
      say(`  ${x.m} ${e.id}「${e.name ?? ''}」（领域核心）　产生它的行为：${list(by)}　发出：${list(emitters(x, e.id))}　听：${list(listeners(x, e))}${e.exposed === true ? '　标了 exposed，别的模块、别的上下文可以听' : ''}`)
    }
    for (const e of arr(x.app.events).filter(isObj)) {
      anyEvent = true
      say(`  ${x.m} ${e.id}「${e.name ?? ''}」（应用层）　发出：${list([...new Set([...[].concat(e.by ?? []).filter(str), ...emitters(x, e.id)])])}　听：${list(listeners(x, e))}${e.exposed === true ? '　标了 exposed，别的模块、别的上下文可以听' : ''}`)
    }
  }
  if (!anyEvent) say('  没有')

  // ── 模块之间、和别的上下文的来往
  say()
  say('五、模块之间，和别的上下文、外面的系统的来往' + (want ? `（只列模块「${want}」自己这一边的；别处连着它的在第六节）` : ''))
  const mods5 = want ? mods.filter((x) => x.m === want) : mods
  const outs = mods5.flatMap((x) => steps(x).filter(({ s }) => ['外部查询', '外部命令'].includes(s.kind)).map(({ o, k, s, i }) => { const f = far(s.ref); return `    ${x.m} ${FEATS[k]} ${o.id}「${brief(o.name)}」第 ${i + 1} 步${s.kind}：${f ? `${f.to} 的「${f.title}」（${where(f.to)}）` : String(s.ref ?? '')}` }))
  say('  去叫别处办的、向别处查的：' + (outs.length ? '' : '没有')); outs.forEach((l) => say(l))
  const hears = mods5.flatMap((x) => arr(x.app.handlers).filter((h) => isObj(h) && far(h.listen)).map((h) => { const f = far(h.listen); return `    ${x.m} 响应 ${h.id}「${brief(h.name)}」听 ${f.to} 的「${f.title}」（${where(f.to)}）` }))
  say('  听别处的事件的响应：' + (hears.length ? '' : '没有')); hears.forEach((l) => say(l))
  const exposed = mods5.flatMap((x) => feats(x).filter(({ o }) => o.exposed === true).map(({ o, k }) => `    ${x.m} ${FEATS[k]} ${o.id}「${brief(o.name)}」`))
  say('  标了 exposed、对外提供、供别处调用的命令和查询：' + (exposed.length ? '' : '没有')); exposed.forEach((l) => say(l))
  const outAttrs = mods5.flatMap((x) => x.members.flatMap((mb) => [mb, ...arr(mb.children).filter(isObj)].flatMap((host) => arr(host.attrs).filter((a) => isObj(a) && far(a.to)).map((a) => `    ${x.m} 的 ${host === mb ? mb.name : mb.name + '里的' + host.name}-${a.name} 指着 ${far(a.to).to} 的「${far(a.to).title}」（${where(far(a.to).to)}）`))))
  if (outAttrs.length) { say('  成员上指着别处的属性：'); outAttrs.forEach((l) => say(l)) }
  const proj = readJ(path.join(ws, '项目.json')) ?? {}, me = arr(proj.contexts).find((c) => isObj(c) && (c.name === cx || c.id === cx)), nameOf = (id) => arr(proj.contexts).find((c) => isObj(c) && c.id === id)?.name ?? id
  // 上下文之间的线不另外写文件：照各个上下文的全局图算，和页面用的是同一个函数
  const edges = me ? arr(require('../lib/project.js').pageData(ws, '业务').EDGES).filter((e) => isObj(e) && (e.from === me.id || e.to === me.id)) : []
  say('  上下文地图上连着这个上下文的线（照各个全局图算的，前面是用的一方）：' + (edges.length ? '' : '没有')); for (const e of edges) say(`    ${nameOf(e.from)} → ${nameOf(e.to)}　${e.name ?? ''}`)

  if (!want) return { lines: out }

  // ── 只对着一个模块的两节
  const x = MD.get(want), others = mods.filter((y) => y !== x)
  say()
  say(`六、别处连着模块「${want}」的`)
  const mapEdges = arr(map.edges).filter((e) => isObj(e) && (e.from === want || e.to === want))
  say('  全局图上的线：' + (mapEdges.length ? '' : '没有')); for (const e of mapEdges) say(`    ${e.from} → ${e.to}　${e.label ?? ''}`)
  const callers = others.flatMap((y) => steps(y).filter(({ s }) => ['外部查询', '外部命令'].includes(s.kind) && far(s.ref)?.to === want).map(({ o, k, s, i }) => `    ${y.m} ${FEATS[k]} ${o.id}「${brief(o.name)}」第 ${i + 1} 步${s.kind}：「${far(s.ref).title}」`))
  say('  别的模块调用这个模块的命令、查询的那几步（改这几条命令、查询的名字和交回的东西之前，把那几步也读一遍）：' + (callers.length ? '' : '没有')); callers.forEach((l) => say(l))
  const heard = others.flatMap((y) => arr(y.app.handlers).filter((h) => isObj(h) && far(h.listen)?.to === want).map((h) => `    ${y.m} 响应 ${h.id}「${brief(h.name)}」听「${far(h.listen).title}」`))
  say('  别的模块里听这个模块的事件的响应：' + (heard.length ? '' : '没有')); heard.forEach((l) => say(l))
  const pointed = others.flatMap((y) => y.members.flatMap((mb) => [mb, ...arr(mb.children).filter(isObj)].flatMap((host) => arr(host.attrs).filter((a) => isObj(a) && far(a.to)?.to === want).map((a) => `    ${y.m} 的 ${host === mb ? mb.name : mb.name + '里的' + host.name}-${a.name} 指着「${far(a.to).title}」`))))
  say('  别的模块的成员上指着这个模块的成员的属性：' + (pointed.length ? '' : '没有')); pointed.forEach((l) => say(l))
  const screens = path.join(C, '界面', want), sFiles = fs.existsSync(screens) ? fs.readdirSync(screens).filter((f) => f.endsWith('.json') && f !== '留言.json').sort(byNum) : []
  say('  界面的小样（改了步骤、检查、名字，交回时要列出碰到了哪几屏）：' + (sFiles.length ? '' : '没有')); for (const f of sFiles) { const j = readJ(path.join(screens, f)); const n = arr(j?.views).reduce((a, v) => a + arr(v?.screens).length, 0); say(`    界面/${want}/${f}${n ? `　${n} 屏` : ''}`) }

  say()
  say(`七、模块「${want}」的成员：每一个属性谁在改、树上哪一句指着它`)
  for (const mb of x.members) {
    say(`  ${mb.name}`)
    for (const a of arr(mb.attrs).filter(isObj)) {
      const writers = arr(mb.behaviors).filter((b) => isObj(b) && arr(b.effects?.attrs).includes(a.name)).map((b) => b.id)
      const key = `${mb.name}-${a.name}`
      const facts = arr(x.mapping.goals).filter((g) => isObj(g) && arr(g.fact).includes(key)).map((g) => g.goal)
      const covers = arr(x.mapping.constraints).filter((c) => isObj(c) && arr(c.covers).includes(key)).map((c) => c.constraint)
      say(`    ${a.name}　改它的行为：${list(writers)}　树上指着它的：${list([...facts, ...covers])}`)
    }
  }
  if (!x.members.length) say('  这个模块还没有成员')
  return { lines: out }
}

module.exports = { index }

if (require.main === module) {
  const [ws, cx, m] = process.argv.slice(2)
  if (!ws || !cx) { console.error('用法：node tools/index.js <工作区> <上下文名> [<模块>]'); process.exit(2) }
  const r = index(path.resolve(ws), cx, m)
  if (r.error) { console.error(r.error); process.exit(1) }
  console.log(r.lines.join('\n'))
}
