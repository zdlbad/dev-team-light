#!/usr/bin/env node
// 领域核心里的一个行为（修改的、查询的）或者领域服务回答着哪几个主题的哪几句、被谁调用。成员和领域服务属于整个上下文，
// 哪个主题的命令都可以调；要改一个行为之前，先看它在几个主题里都回答着什么。
// 用法：node tools/answers.js <工作区> <上下文名> [<行为或者领域服务的号，b-3、ds-1 这样的>]
//   不写号：列出领域核心里的每一个。
// 印出来的：
//   对着的句子  每个主题的 mapping 里指着它的那几句（行为写 action，领域服务写 service），带主题号、目的号和那一句
//   调用它的    每个主题的命令、查询、响应、定时任务里调用它（种类「调用行为」）的那一步；
//               领域服务、同一个成员的别的行为里调用它的那一步（这几样也写出是哪几个主题的命令经它调到的）
// 只读文件，不改。文件怎么摆见 lib/layout.js。
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const layout = require('../lib/layout.js')

const readJ = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^﻿/, '')) } catch { return null } }
const arr = (x) => (Array.isArray(x) ? x : [])
const dirsIn = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name) : [])
const brief = (s, n = 30) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s }
const FEATS = { commands: '命令', queries: '查询', handlers: '响应', 'scheduled-sys-jobs': '定时任务' }

function answers(ws, cx, want) {
  const B = path.join(ws, '上下文', cx, '业务'), L = layout.at(B)
  if (!fs.existsSync(L.core)) return { error: `「${cx}」没有 业务/答案/领域核心/：还不是问题和答案分开的摆法，或者还没有成员` }
  // 领域核心：每个行为、领域服务一项
  const items = new Map()
  for (const f of fs.readdirSync(L.core).filter((x) => x.endsWith('.json')).sort()) {
    const j = readJ(path.join(L.core, f)); if (!j) continue
    if (f === layout.SERVICE_FILE) { for (const d of arr(j.services)) if (d?.id) items.set(d.id, { id: d.id, say: `领域服务 ${d.id}「${d.name ?? ''}」`, o: d, svc: true }) }
    else for (const b of arr(j.behaviors)) if (b?.id) items.set(b.id, { id: b.id, say: `${b.kind === '查询的行为' ? '查询的行为' : '行为'} ${b.id}「${j.name}-${b.name ?? ''}」`, o: b, member: j.name })
  }
  if (want && !items.has(want)) return { error: `「${cx}」的领域核心里没有 ${want}` }
  for (const it of items.values()) { it.answers = []; it.callers = [] }
  // 领域核心里互相调用的：领域服务调用行为、调用别的领域服务；行为调用同一个成员的行为
  for (const it of items.values()) arr(it.o.steps).forEach((s, i) => {
    if (s && s.kind === '调用行为' && items.has(s.ref)) items.get(s.ref).callers.push({ inner: it.id, text: `${it.say}第 ${i + 1} 步${s.kind}` })
  })
  // 每个主题：mapping 指着它的那几句，应用层里调用它的那几步
  const direct = new Map() // 号 → 直接调用它的主题
  for (const t of layout.topicsIn(B, dirsIn).sort((a, b) => a.localeCompare(b, 'zh', { numeric: true }))) {
    const q = layout.themeDir(B, t), goals = new Map()
    ;(function walk(l) { for (const g of arr(l)) if (g && typeof g === 'object') { if (g.id) goals.set(g.id, g); walk(g['sub-goals']) } })(readJ(path.join(q, '问题空间解构.json'))?.goals)
    for (const m of arr(readJ(path.join(q, 'mapping.json'))?.mapping?.goals)) {
      const ref = m?.action?.ref ?? m?.service
      if (items.has(ref)) items.get(ref).answers.push(`${t} ${m.goal}「${brief(goals.get(m.goal)?.desc, 40)}」`)
    }
    const app = readJ(layout.appFile(B, t)) ?? {}
    for (const [k, name] of Object.entries(FEATS)) for (const o of arr(app[k])) arr(o?.steps).forEach((s, i) => {
      if (!s || s.kind !== '调用行为' || !items.has(s.ref)) return
      items.get(s.ref).callers.push({ text: `${t} ${name} ${o.id}「${brief(o.name)}」第 ${i + 1} 步${s.kind}` })
      ;(direct.get(s.ref) ?? direct.set(s.ref, new Set()).get(s.ref)).add(t)
    })
  }
  // 经领域服务、别的行为调到的：哪几个主题
  const reach = (id, seen = new Set()) => { if (seen.has(id)) return new Set(); seen.add(id); const out = new Set(direct.get(id) ?? []); for (const c of items.get(id)?.callers ?? []) if (c.inner) for (const t of reach(c.inner, seen)) out.add(t); return out }
  for (const it of items.values()) it.themes = [...reach(it.id)] // 用到它的主题，tools/index.js 也读
  const lines = []
  for (const it of items.values()) {
    if (want && it.id !== want) continue
    const ts = it.themes
    lines.push(it.say + (it.member ? `（成员「${it.member}」）` : ''))
    lines.push('  对着的句子：' + (it.answers.length ? '' : '没有'))
    for (const a of it.answers) lines.push('    ' + a)
    lines.push('  调用它的：' + (it.callers.length ? '' : '没有'))
    for (const c of it.callers) lines.push('    ' + c.text + (c.inner ? `（${[...reach(c.inner)].join('、') || '没有哪个主题'}的命令经它调到）` : ''))
    lines.push('  用到它的主题：' + (ts.length ? ts.join('、') : '没有'))
  }
  return { lines, items }
}

module.exports = { answers }

if (require.main === module) {
  const [ws, cx, id] = process.argv.slice(2)
  if (!ws || !cx) { console.error('用法：node tools/answers.js <工作区> <上下文名> [<b-3、ds-1 这样的号>]'); process.exit(2) }
  const r = answers(path.resolve(ws), cx, id)
  if (r.error) { console.error(r.error); process.exit(1) }
  console.log(r.lines.join('\n'))
}
