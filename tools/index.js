#!/usr/bin/env node
// 一个上下文的索引：有哪些主题、各有多少业务事项和命令查询，号用到了哪里，有哪些成员、每个行为回答着哪几个主题的哪几句，
// 有哪些事件、谁发谁听，和别的上下文有哪些来往。角色动手之前先看它，知道这个上下文里有什么、要动的那一块连着谁，不用把别的主题的文件都读一遍。
// 全部照工作区里的文件现算，不手写、不存盘。
// 用法：node tools/index.js <工作区> <上下文名> [<主题号>]
//   写了主题号：最后多印两节，「别处连着这个主题的」和「这个主题用到的成员，每一栏谁在改、谁的树上指着它」。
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
  if (!layout.isSplit(B)) return { error: `「${cx}」还不是问题、答案两个文件夹的摆法` }
  const out = [], say = (l = '') => out.push(l)
  const map = readJ(L.map) ?? {}, mapTopics = arr(map.topics).filter(isObj)
  const folders = layout.topicsIn(B, dirsIn).sort(byNum)
  if (want && !folders.includes(want)) return { error: `「${cx}」的 业务/问题/ 下面没有主题 ${want}` }

  // 每个主题读进来
  const themes = folders.map((t) => {
    const q = layout.themeDir(B, t), tree = readJ(path.join(q, '问题空间解构.json')) ?? {}, app = readJ(layout.appFile(B, t)) ?? {}
    const mapping = readJ(path.join(q, 'mapping.json'))?.mapping ?? {}, asks = arr(readJ(path.join(q, '待定.json'))?.asks).filter(isObj)
    const notes = readJ(path.join(q, '留言.json')), noteList = arr(notes?.comments ?? notes?.notes ?? notes).filter(isObj)
    const goals = new Map(); (function walk(l, top) { for (const g of arr(l)) if (isObj(g)) { if (g.id) goals.set(g.id, { g, top: top ?? g.id }); walk(g['sub-goals'], top ?? g.id) } })(tree.goals)
    return { t, title: readJ(path.join(q, '主题.json'))?.title ?? mapTopics.find((x) => x.id === t)?.title ?? '', tree, app, mapping, asks, noteList, goals }
  })
  const TH = new Map(themes.map((th) => [th.t, th]))
  const feats = (th) => Object.keys(FEATS).flatMap((k) => arr(th.app[k]).filter(isObj).map((o) => ({ o, k })))

  // ── 主题
  say(`上下文「${cx}」的索引（照文件现算的）`)
  say()
  say('一、主题')
  for (const th of themes) {
    const n = (k) => arr(th.app[k]).length
    say(`  ${th.t}「${th.title}」　命令 ${n('commands')}　查询 ${n('queries')}　响应 ${n('handlers')}　定时任务 ${n('scheduled-sys-jobs')}　主题自己的事件 ${arr(th.app.events).length}　待定没答 ${th.asks.filter((a) => !a.answer).length}　留言没处理 ${th.noteList.filter((c) => !c.done).length}`)
    for (const g of arr(th.tree.goals).filter(isObj)) {
      const stages = arr(g['sub-goals']).filter((s) => isObj(s) && s.stage)
      const steps = arr(th.mapping.goals).filter((m) => isObj(m) && m.feature && (m.goal === g.id || String(m.goal).startsWith(g.id + '.'))).length
      say(`    业务事项 ${g.id}「${g.name ?? brief(g.desc)}」　${arr(g['sub-goals']).length ? `步骤 ${steps}` : '只列了，还没有往下写'}${stages.length ? '　段：' + stages.map((s) => `${s.id}「${s.name ?? ''}」`).join('、') : ''}`)
    }
  }
  const noFolder = mapTopics.filter((x) => x.id && !TH.has(x.id))
  if (noFolder.length) say('  全局图上有、还没有文件夹的主题：' + noFolder.map((x) => `${x.id}「${x.title ?? ''}」`).join('、'))

  // ── 号
  const core = answers(ws, cx)
  const coreItems = core.error ? [] : [...core.items.values()]
  const coreEvents = arr(readJ(L.events)?.events).filter(isObj)
  const maxOf = (ids, re) => ids.reduce((n, id) => { const m = String(id ?? '').match(re); return m ? Math.max(n, +m[1]) : n }, 0)
  say()
  say('二、号用到了哪里（新起的号接着往后排，删掉的号不再用）')
  say(`  整个上下文：行为 b-${maxOf(coreItems.map((x) => x.id), /^b-(\d+)$/)}　领域服务 ds-${maxOf(coreItems.map((x) => x.id), /^ds-(\d+)$/)}　领域核心的事件 de-${maxOf(coreEvents.map((e) => e.id), /^de-(\d+)$/)}`)
  for (const th of themes) {
    const ids = { c: arr(th.app.commands), q: arr(th.app.queries), h: arr(th.app.handlers), j: arr(th.app['scheduled-sys-jobs']), e: arr(th.app.events) }
    const top = (xs) => { const by = new Map(); for (const o of xs) { const m = String(o?.id ?? '').match(/^([a-z]+)-(\d+)$/); if (m) by.set(m[1], Math.max(by.get(m[1]) ?? 0, +m[2])) } return [...by].map(([p, n]) => `${p}-${n}`) }
    const parts = [`业务事项 g-${maxOf(arr(th.tree.goals).map((g) => g?.id), /^g-(\d+)$/)}`, ...top([...ids.c, ...ids.q, ...ids.h, ...ids.j, ...ids.e]), ...top(th.asks)]
    say(`  ${th.t}：${parts.join('　')}`)
  }

  // ── 成员、行为、领域服务
  const members = fs.existsSync(L.core) ? fs.readdirSync(L.core).filter(layout.isMemberFile).sort(byNum).map((f) => readJ(path.join(L.core, f))).filter(isObj) : []
  const itemOf = new Map(coreItems.map((x) => [x.id, x]))
  const behLine = (id, name, kind) => { const it = itemOf.get(id); return `    ${id} ${kind}「${name ?? ''}」　回答：${list(it?.answers.map((a) => a.replace(/「.*」$/, '')) ?? [], '没有哪一句')}　用到它的主题：${list(it?.themes ?? [])}` }
  say()
  say('三、成员和它们的行为（成员归整个上下文，哪个主题的命令都可以调用；改一个行为之前跑 node tools/answers.js 看它回答着的每一句）')
  for (const m of members) {
    say(`  ${m.name}（${arr(m.attrs).length} 栏）${str(m.note) ? '：' + brief(m.note, 40) : ''}`)
    for (const b of arr(m.behaviors).filter(isObj)) say(behLine(b.id, b.name, b.kind === '查询的行为' ? '查询的行为' : '修改的行为'))
  }
  const services = arr(readJ(L.services)?.services).filter(isObj)
  if (services.length) { say('  领域服务'); for (const d of services) say(behLine(d.id, d.name, '领域服务')) }

  // ── 事件
  const emitters = (id) => themes.flatMap((th) => feats(th).filter(({ o }) => arr(o.steps).some((s) => isObj(s) && s.kind === '发出事件' && s.ref === id)).map(({ o }) => `${th.t} ${o.id}`))
  const listeners = (id, own) => themes.flatMap((th) => (own && th !== own ? [] : arr(th.app.handlers).filter((h) => isObj(h) && h.listen === id).map((h) => `${th.t} ${h.id}`)))
  say()
  say('四、事件')
  for (const e of coreEvents) {
    const by = members.flatMap((m) => arr(m.behaviors).filter((b) => isObj(b) && arr(b.effects?.events).includes(e.id)).map((b) => b.id))
    say(`  ${e.id}「${e.name ?? ''}」（领域核心）　产生它的行为：${list(by)}　发出：${list(emitters(e.id))}　听：${list(listeners(e.id))}${arr(e['exposed-to']).length ? '　给外面：' + e['exposed-to'].join('、') : ''}`)
  }
  for (const th of themes) for (const e of arr(th.app.events).filter(isObj)) {
    if (isObj(e.by)) say(`  ${th.t} ${e.id}「${e.name ?? e.by.title ?? ''}」（外面来的：${e.by.topic ?? ''} 的「${e.by.title ?? ''}」）　听：${list(listeners(e.id, th))}`)
    else say(`  ${th.t} ${e.id}「${e.name ?? ''}」（主题自己的）　发出：${list([].concat(e.by ?? []).map((x) => `${th.t} ${x}`))}　听：${list(listeners(e.id, th))}${arr(e['exposed-to']).length ? '　给外面：' + e['exposed-to'].join('、') : ''}`)
  }
  if (!coreEvents.length && !themes.some((th) => arr(th.app.events).length)) say('  没有')

  // ── 和别的上下文的来往
  say()
  say('五、和别的上下文、外面的系统的来往')
  const outs = themes.flatMap((th) => feats(th).flatMap(({ o, k }) => arr(o.steps).map((s, i) => ({ s, i })).filter(({ s }) => isObj(s) && ['外部查询', '外部命令'].includes(s.kind)).map(({ s, i }) => `    ${th.t} ${FEATS[k]} ${o.id}「${brief(o.name)}」第 ${i + 1} 步${s.kind}：${isObj(s.ref) ? `${s.ref.topic ?? ''} 的「${s.ref.title ?? ''}」` : String(s.ref ?? '')}`)))
  say('  这边去叫别人的：' + (outs.length ? '' : '没有')); outs.forEach((l) => say(l))
  const exposed = themes.flatMap((th) => feats(th).filter(({ o }) => arr(o['exposed-to']).length).map(({ o, k }) => `    ${th.t} ${FEATS[k]} ${o.id}「${brief(o.name)}」给：${o['exposed-to'].join('、')}`))
  say('  这边放给别人调用的命令、查询：' + (exposed.length ? '' : '没有')); exposed.forEach((l) => say(l))
  const outAttrs = members.flatMap((m) => arr(m.attrs).filter((a) => isObj(a) && isObj(a.to) && a.to.topic).map((a) => `    ${m.name}-${a.name} 指着 ${a.to.topic} 的「${a.to.title ?? ''}」`))
  if (outAttrs.length) { say('  成员上指着别的上下文的栏：'); outAttrs.forEach((l) => say(l)) }
  const proj = readJ(path.join(ws, '项目.json')) ?? {}, me = arr(proj.contexts).find((c) => isObj(c) && (c.name === cx || c.id === cx)), nameOf = (id) => arr(proj.contexts).find((c) => isObj(c) && c.id === id)?.name ?? id
  const edges = me ? arr(readJ(path.join(ws, '上下文图.json'))?.edges).filter((e) => isObj(e) && (e.from === me.id || e.to === me.id)) : []
  say('  上下文地图上连着这个上下文的线：' + (edges.length ? '' : '没有')); for (const e of edges) say(`    ${nameOf(e.from)} → ${nameOf(e.to)}　${e.kind ?? ''}「${e.name ?? ''}」${str(e.note) ? '：' + e.note : ''}`)

  if (!want) return { lines: out }

  // ── 只对着一个主题的两节
  const th = TH.get(want), names = new Set([want, th.title].filter(str))
  say()
  say(`六、别处连着主题 ${want}「${th.title}」的`)
  const mapEdges = arr(map.edges).filter((e) => isObj(e) && (e.from === want || e.to === want))
  say('  全局图上的线：' + (mapEdges.length ? '' : '没有')); for (const e of mapEdges) say(`    ${e.from} → ${e.to}　${e.label ?? ''}`)
  const used = layout.usedBy({ ...th.app, mapping: th.mapping, goals: th.tree.goals }, { members, services })
  const shared = [...used.behaviors, ...used.services].sort(byNum).map((id) => itemOf.get(id)).filter((it) => it && (it.themes.some((t) => t !== want) || it.answers.some((a) => !a.startsWith(want + ' '))))
  say('  这个主题用到、别的主题也指着的行为和领域服务（改它们之前要把别的主题的那几句也读一遍）：' + (shared.length ? '' : '没有'))
  for (const it of shared) say(`    ${it.say}　别的主题的句子：${list(it.answers.filter((a) => !a.startsWith(want + ' ')))}　别的主题调用：${list(it.themes.filter((t) => t !== want))}`)
  const myEmits = new Set(feats(th).flatMap(({ o }) => arr(o.steps).filter((s) => isObj(s) && s.kind === '发出事件').map((s) => s.ref)))
  const heard = themes.filter((x) => x !== th).flatMap((x) => arr(x.app.handlers).filter((h) => isObj(h) && (myEmits.has(h.listen) && /^de-/.test(h.listen) || arr(x.app.events).some((e) => isObj(e) && e.id === h.listen && isObj(e.by) && names.has(String(e.by.topic ?? '').trim())))).map((h) => `    ${x.t} 响应 ${h.id}「${brief(h.name)}」听 ${h.listen}`))
  say('  别的主题里听这个主题发出的事件的响应：' + (heard.length ? '' : '没有')); heard.forEach((l) => say(l))
  const screens = path.join(C, '界面', want), sFiles = fs.existsSync(screens) ? fs.readdirSync(screens).filter((f) => f.endsWith('.json') && f !== '留言.json').sort(byNum) : []
  say('  界面的小样（改了步骤、检查、名字，交回时要列出碰到了哪几屏）：' + (sFiles.length ? '' : '没有')); for (const f of sFiles) { const j = readJ(path.join(screens, f)); const n = arr(j?.views).reduce((a, v) => a + arr(v?.screens).length, 0) || arr(j?.screens).length; say(`    界面/${want}/${f}${n ? `　${n} 屏` : ''}`) }

  say()
  say(`七、主题 ${want} 用到的成员：每一栏谁在改、谁的树上指着它`)
  for (const m of members.filter((x) => used.members.has(x.name))) {
    say(`  ${m.name}`)
    for (const a of arr(m.attrs).filter(isObj)) {
      const writers = arr(m.behaviors).filter((b) => isObj(b) && arr(b.effects?.attrs).includes(a.name)).map((b) => b.id)
      const key = `${m.name}-${a.name}`
      const facts = themes.flatMap((x) => arr(x.mapping.goals).filter((g) => isObj(g) && arr(g.fact).includes(key)).map((g) => `${x.t} ${g.goal}`))
      const covers = themes.flatMap((x) => arr(x.mapping.constraints).filter((c) => isObj(c) && arr(c.covers).includes(key)).map((c) => `${x.t} ${c.constraint}`))
      say(`    ${a.name}　改它的行为：${list(writers)}　树上指着它的：${list([...facts, ...covers])}`)
    }
  }
  if (!used.members.size) say('  这个主题还没有用到哪个成员')
  return { lines: out }
}

module.exports = { index }

if (require.main === module) {
  const [ws, cx, t] = process.argv.slice(2)
  if (!ws || !cx) { console.error('用法：node tools/index.js <工作区> <上下文名> [<主题号>]'); process.exit(2) }
  const r = index(path.resolve(ws), cx, t)
  if (r.error) { console.error(r.error); process.exit(1) }
  console.log(r.lines.join('\n'))
}
