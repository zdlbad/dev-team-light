// 指挥记现场、写派工书、追加日志：每个动作之前写，做完清掉。
//   node tools/scene.js <项目> dispatch <派工书.json>        现场.now 加一项（几个角色可以同时在干）；派工/<日期>-<序号>.json 存一份；日志记「派出」
//                                                           task 写派活的单位的键 <上下文>/<模块>/<号>（业务建模写一个业务事项是事项的键，架构起名、认代码是模块的键 <上下文>/<模块>，整个项目的活不写）；
//                                                           写成不带斜杠的（需求编号那种）不拦，印一行提醒
//   node tools/scene.js <项目> back "<一句话>" [--role <角色>] [--files a,b] [--asks <问题.json>] [--answers q-5,q-6]
//                                                           那个角色从 现场.now 里去掉（几个人在干时要 --role，同一角色在几个上下文时再要 --context）；asks 并进 waiting；日志记「交回」和每个「问」
//                                                           问题带 to（业务建模、架构这些角色的名字）的是问上游角色，不进 waiting，只记日志，等指挥派；没写 to 或 to 是「你」才挂给他
//                                                           answers 是这一趟答了的问上游的问题：日志每条记「答」，答的是交回的这个角色；编号不在还开着的里就报错
//                                                           挂给他的问题 q、why 里带内部字眼（in/out、小样、伪代码、问题号、文件名、英文代号）就印一行提醒，不拦
//                                                           问题带 did: true 的，是角色照偏向已经做了、人没有讲过的一条：照样进 waiting，首页单排在「角色已经照做了」一组，人点同意或者另说
//   node tools/scene.js <项目> ask <问题.json> --role <角色> [--context <上下文>]
//                                                           不交回也能挂问题（比如角色交回后才发现页面上答不了）：并进 waiting、日志记「问」
//   node tools/scene.js <项目> drop <q-1,q-2…> "<为什么>"     撤下没答的问题：等你答里的（比如改记进模块的待定里了），或者还开着的问上游的（比如改记进模块的留言了）；日志每条记「撤问」
//   node tools/scene.js <项目> answered <q-1,q-2…> --role <答的角色> "<一句话：答在哪>"
//                                                           事后补记问上游的问题答了（交回时忘了带 --answers）；日志每条记「答」
//   node tools/scene.js <项目> done <上下文>/<模块>/<号> "<一句话>"
//                                                           记一个派活的单位做完了（软件工程师交回了它的代码、测试跑过、原型打得开）；日志记「做完」，页面上它的四个阶段全绿。
//                                                           号是业务事项下面第一层一段的号，或者事项的号（没有分段的事项、分了段的事项里不在哪一段里的几步）。
//                                                           上下文、模块找不到的，号不是这个模块里的一个派活的单位的，事项只列了的，已经记过做完的，都报错；上下文还是主题的摆法的，说一句要先搬成模块
//   node tools/scene.js <项目> upstream                      打印还开着的问上游的问题，按问谁分组：问了什么、谁问的、哪天问的（派那个角色之前看一眼，顺路带上）
//   node tools/scene.js <项目> show                          打印现场；先一行一个在干的角色、派出去多久，超过 30 分钟没交回的标出来（起了吗）
//   node tools/scene.js <项目> pending                       打印等你定的：界面的小样里还没按定下的屏，一个派活的单位一行（模块名 › 事项名 › 段名，后面是键和几屏没定；和首页「等你定」同一份）；末尾带一行待处理留言几条
//   node tools/scene.js <项目> notes                         打印模块上、小样上还没处理的留言：一个模块一组、一份小样一组，指着哪一处、原话；指挥替人或者角色记的带上是谁说的。他说派再派给业务建模
//   node tools/scene.js <项目> note <上下文>/<模块> "<一句话>" [--about <号>] [--from <你|角色>]
//                                                           指挥替人（他在对话里说的、按小样时说的，照原话）或者角色（做活时发现的）在模块上记一条留言，写进 业务/模块/<模块>/问题/留言.json，带 from。
//                                                           --about 不写指着整个模块；写目的号（g-1.2）、约束号（g-1.3/c1），或者命令、查询、响应、定时任务、行为、领域服务的号（c-3、q-2、h-1、b-4、ds-1）。
//                                                           --from 不写算「你」。号找不到的、模块正被一个角色写着的，报错；日志记一条「留言」，role 是指挥
const fs = require('node:fs')
const path = require('node:path')
const [dir, cmd, ...rest] = process.argv.slice(2)
if (!dir || !cmd) { console.error('用法见文件头'); process.exit(1) }
const P = path.resolve(dir)
const pad = (n) => String(n).padStart(2, '0')
const d = new Date(), today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, now = `${today} ${pad(d.getHours())}:${pad(d.getMinutes())}`
const scenePath = path.join(P, '现场.json')
const scene = JSON.parse(fs.readFileSync(scenePath, 'utf8'))
// 读业务文件的那几个命令：上下文还是主题的摆法的，lib/project.js 抛出一句要先搬成模块的话，照原样印出来
const reading = (fn) => { try { return fn() } catch (e) { if (e.oldLayout) { console.error(e.message); process.exit(1) } throw e } }
const save = () => fs.writeFileSync(scenePath, JSON.stringify(scene, null, 2) + '\n')
const log = (row) => { const p = path.join(P, '日志', today + '.jsonl'); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.appendFileSync(p, JSON.stringify({ ts: now.slice(11), ...row }) + '\n') }
const opt = (name) => { const i = rest.indexOf(name); return i < 0 ? null : rest[i + 1] }

// 问题编号由现场统一发（_qn 是发到几号了），角色自己写的编号不算：几个角色同时交回会撞号
// 问题沿上游一级一级问：to 是上游角色的不挂给他，只记日志，指挥照日志派
// 挂给他的问题要他看得懂：粗查内部字眼，只提醒不拦
const JARGON = [/\b(in|out)\b/g, /小样/g, /伪代码/g, /问题\s*\d+/g, /\b[qa]-\d+\b/g, /[\w.-]+\.(ts|js|json|html)\b/g, /\b[a-z]+(?:-[a-z]+)+\b/g]
const jargon = (text) => [...new Set(JARGON.flatMap((re) => text.match(re) ?? []))]
function addAsks(asks, n) {
  // 现场上没有记发到几号、却已经有问题的（旧的现场，或者手写的），从已有的最大号接着发，不然新挂的会和旧的撞号
  scene._qn = Math.max(scene._qn ?? 0, ...(scene.waiting ?? []).map((q) => +String(q.id ?? '').replace(/^q-/, '') || 0))
  const up = {}
  for (const q of asks) {
    q.id = 'q-' + (++scene._qn); q.role ??= n.role; q.context ??= n.context
    const to = q.to && q.to !== '你' ? q.to : null
    if (to) up[to] = (up[to] ?? 0) + 1
    else {
      scene.waiting.push(q)
      const hit = jargon([q.q, q.why].filter(Boolean).join(' '))
      if (hit.length) console.log(`${q.id} 已经挂上了。它带内部字眼：${hit.join('、')}，读得懂吗？要改字的先 drop 这一条再挂，不要直接再挂一遍。`)
    }
    log({ kind: '问', role: n.role, context: n.context, task: n.task, stage: n.stage, q: q.id, text: q.q, ...(to ? { to } : {}) })
  }
  for (const [to, k] of Object.entries(up)) console.log(`${k} 条转给 ${to}，等指挥派`)
}
// 问上游的问题不进 waiting，开着的从日志算：「问」带 to 的打开，同一编号的「答」「撤问」关上
// 业务建模这个角色以前叫「业务」：老日志里问它的问题 to 还是旧名字，读的时候照新名字算，和新问的列在同一组
const ROLE_NOW = { '业务': '业务建模' }
function upstreamOpen() {
  const dir = path.join(P, '日志'), open = new Map()
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl')).sort() : []) {
    for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue
      const e = JSON.parse(line)
      if (e.kind === '问' && e.to && e.to !== '你') open.set(e.q, { ...e, to: ROLE_NOW[e.to] ?? e.to, date: f.slice(0, -6) })
      else if ((e.kind === '答' || e.kind === '撤问') && e.q) open.delete(e.q)
    }
  }
  return [...open.values()]
}
if (cmd === 'dispatch') {
  const brief = JSON.parse(fs.readFileSync(rest[0], 'utf8'))
  // 序号取当天已有最大的加一：数个数会在删过文件、夹着别的文件时撞号
  const seq = fs.existsSync(path.join(P, '派工')) ? fs.readdirSync(path.join(P, '派工')).filter((f) => f.startsWith(today + '-') && /^\d+\.json$/.test(f.slice(today.length + 1))).map((f) => parseInt(f.slice(today.length + 1), 10)) : []
  const n = Math.max(0, ...seq) + 1
  const file = `派工/${today}-${pad(n)}.json`
  // 几个角色可以同时在干：now 是一排；同一个角色在同一个上下文不能派两次，不同上下文可以
  if (!Array.isArray(scene.now)) scene.now = scene.now ? [scene.now] : []
  // 同一个角色在同一个上下文也可以同时干两件，只要写的文件不一样；写的文件有一样的就不让派
  const same = scene.now.filter((x) => x.role === brief.role && (x.context ?? null) === (brief.context ?? null))
  // 一项 writes 是「路径（只动哪一处）」：路径一样、或者一个是另一个下面的，算碰着；两边都用括号写明了各动哪一处、写的不一样，才让一起派，并把这一处印出来给指挥看
  const part = (w) => { const m = String(w).trim().match(/^(.*?)\s*[（(]([^（(]*)[）)]$/); return m ? { p: m[1].trim(), note: m[2].trim() } : { p: String(w).trim(), note: '' } }
  const touch = (a, b) => { const x = part(a), y = part(b); if (!(x.p === y.p || (x.p.endsWith('/') && y.p.startsWith(x.p)) || (y.p.endsWith('/') && x.p.startsWith(y.p)))) return null; return x.note && y.note && x.note !== y.note ? { shared: x.p === y.p ? x.p : x.p + ' 和 ' + y.p, mine: y.note, theirs: x.note } : { clash: true } }
  const shared = []
  const clash = same.find((x) => !(brief.writes ?? []).length || !(x.writes ?? []).length || (x.writes ?? []).some((w) => (brief.writes ?? []).some((v) => { const t = touch(w, v); if (t && t.shared) shared.push({ ...t, order: x.order ?? x.step }); return t && t.clash })))
  if (!clash) for (const s of shared) console.log(`留意：这一份和在干的 ${s.order} 都写 ${s.shared}，这一份只动「${s.mine}」，那一份只动「${s.theirs}」；工具看不出这两处相不相干，你核过再派`)
  if (clash) { console.error(`${brief.role}${brief.context ? '（' + brief.context + '）' : ''} 还在干（${clash.order ?? clash.step}），写的文件和这一份有一样的（或者有一份没写 writes），先 back 再派`); process.exit(1) }
  fs.mkdirSync(path.join(P, '派工'), { recursive: true })
  fs.writeFileSync(path.join(P, file), JSON.stringify(brief, null, 2) + '\n')
  scene.now.push({ order: `${today}-${pad(n)}`, role: brief.role, context: brief.context ?? null, task: brief.task ?? null, stage: brief.stage ?? null, step: brief.step, since: now, reads: brief.reads ?? [], writes: brief.writes ?? [], stop: brief.stop ?? '' })
  save()
  log({ kind: '派出', role: brief.role, context: brief.context ?? null, task: brief.task ?? null, stage: brief.stage ?? null, text: brief.step, files: brief.writes ?? [] })
  console.log('派出', brief.role, '→', file, scene.now.length > 1 ? `（同时在干：${scene.now.map((x) => x.role).join('、')}）` : '')
  // task 现在写派活的单位（或者事项、模块）的键，都带斜杠；不带斜杠的多半还照老的需求编号写，进度算不到它头上
  if (typeof brief.task === 'string' && brief.task.trim() && !brief.task.includes('/')) console.log(`提醒：task 写的是「${brief.task}」。task 现在写派活的单位：<上下文>/<模块>/<号>`)
  // 现场只记了「在干」，角色要指挥另外起；记了不起，现场显示在干、其实没人
  console.log(`现在就起${brief.role}，提示词给派工书的路径：${path.join(P, file).split(path.sep).join('/')}`)
} else if (cmd === 'back') {
  // 几个人在干时要说是谁交回：--role <角色>；只有一个人时可以省
  if (!Array.isArray(scene.now)) scene.now = scene.now ? [scene.now] : []
  if (!scene.now.length) { console.error('现场没人在干'); process.exit(1) }
  const who = opt('--role')
  if (!who && scene.now.length > 1) { console.error(`几个人在干（${scene.now.map((x) => x.role).join('、')}），要 --role 说是谁交回`); process.exit(1) }
  // 同一个角色在几个上下文都在干时，再要 --context
  const ctx = opt('--context')
  const mine = who ? scene.now.filter((x) => x.role === who && (!ctx || x.context === ctx)) : [scene.now[0]]
  // 同一个角色在同一个上下文干着两件时，再要 --order <派工书的号>（派工/ 下的文件名，不带 .json）
  const ord = opt('--order')
  const pick = ord ? mine.filter((x) => x.order === ord) : mine
  if (pick.length > 1 && new Set(pick.map((x) => x.context)).size > 1) { console.error(`${who} 在几个上下文都在干（${pick.map((x) => x.context).join('、')}），要 --context 说是哪个`); process.exit(1) }
  if (pick.length > 1) { console.error(`${who}${ctx ? '（' + ctx + '）' : ''} 干着几件（${pick.map((x) => x.order ?? x.step).join('、')}），要 --order 说是哪一份派工书`); process.exit(1) }
  const n = pick[0]
  if (!n) { console.error(`${who}${ctx ? '（' + ctx + '）' : ''} 没在干`); process.exit(1) }
  const files = opt('--files') ? opt('--files').split(',') : undefined
  const answers = opt('--answers') ? opt('--answers').split(',').filter(Boolean) : []
  const openUp = answers.length ? upstreamOpen() : []
  const notOpen = answers.filter((id) => !openUp.some((q) => q.q === id))
  if (notOpen.length) { console.error('不在还开着的问上游的问题里：' + notOpen.join('、') + '（upstream 看全）'); process.exit(1) }
  log({ kind: '交回', role: n.role, context: n.context, task: n.task, stage: n.stage, text: rest[0], ...(files ? { files } : {}) })
  for (const id of answers) { const q = openUp.find((x) => x.q === id); log({ kind: '答', role: n.role, context: n.context, task: n.task, stage: n.stage, q: id, text: '答了' + q.role + '问的：' + q.text }) }
  if (opt('--asks')) {
    addAsks(JSON.parse(fs.readFileSync(opt('--asks'), 'utf8')), n)
  }
  scene.now = scene.now.filter((x) => x !== n)
  save()
  console.log('交回', n.role, scene.waiting.length ? `· ${scene.waiting.length} 个等你答` : '', scene.now.length ? `· 还在干：${scene.now.map((x) => x.role).join('、')}` : '')
} else if (cmd === 'ask') {
  if (!opt('--role')) { console.error('要 --role 说是谁问的'); process.exit(1) }
  const asks = JSON.parse(fs.readFileSync(rest[0], 'utf8'))
  addAsks(asks, { role: opt('--role'), context: opt('--context') ?? null })
  save()
  const mine = asks.filter((q) => !q.to || q.to === '你').length
  if (mine) console.log('挂上', mine, '个问题', `· ${scene.waiting.length} 个等你答`)
} else if (cmd === 'drop') {
  const ids = (rest[0] ?? '').split(',').filter(Boolean), why = rest[1] ?? ''
  const openUp = upstreamOpen().map((q) => ({ ...q, id: q.q }))
  const miss = ids.filter((id) => !scene.waiting.some((q) => q.id === id) && !openUp.some((q) => q.id === id))
  if (!ids.length || miss.length) { console.error('不在等你答里，也不在还开着的问上游的问题里：' + (miss.join('、') || '（没给编号）')); process.exit(1) }
  for (const id of ids) { const q = scene.waiting.find((x) => x.id === id) ?? openUp.find((x) => x.id === id); log({ kind: '撤问', role: q.role, context: q.context, q: id, text: why }) }
  scene.waiting = scene.waiting.filter((q) => !ids.includes(q.id))
  save()
  console.log('撤下', ids.length, '个', `· ${scene.waiting.length} 个等你答`)
} else if (cmd === 'pending') {
  const items = reading(() => require('../lib/project.js').pendingDecisions(P))
  if (!items.length) console.log('没有等你定的')
  for (const pg of [...new Set(items.map((x) => x.page))]) {
    console.log(`「${pg}」页`)
    for (const x of items.filter((y) => y.page === pg)) console.log(`  ${x.title}  （${x.ref}）${x.note ? '  · ' + x.note : ''}  → #${x.hash}`)
  }
  const cms = reading(() => require('../lib/project.js').pendingComments(P))
  if (cms.length) console.log(`待处理留言 ${cms.length} 条（notes 看全）`)
} else if (cmd === 'notes') {
  const cms = reading(() => require('../lib/project.js').pendingComments(P))
  if (!cms.length) console.log('没有待处理的留言')
  // 业务页上指着一处留的话：一个模块一组，有就派业务建模
  // 界面页上指着一屏留的话（带 screen）：一份小样一组，有就派 UI 设计（是业务上的事再派业务建模）
  const keyOf = (x) => x.context + '/' + (x.screen ? 'ui:' + x.title : x.module)
  for (const key of [...new Set(cms.map(keyOf))]) {
    const list = cms.filter((y) => keyOf(y) === key), h = list[0]
    console.log(h.screen ? `「${h.context}」界面 · 小样 ${h.title}（${h.file}）` : `「${h.context}」业务 · ${h.title}（业务/模块/${h.module}/问题/留言.json）`)
    for (const x of list) console.log(`  ${x.id}  指着 ${x.screen ? '屏 ' + x.screen.split('/').pop() : JSON.stringify(x.about)}：${x.text}${x.from ? `（${x.from} 说的，指挥记）` : ''}  （${x.at ?? ''}${x.again ? '，处理过以后他又改了' : ''}）`)
  }
} else if (cmd === 'note') {
  const [where, text] = rest.filter((x, i) => !x.startsWith('--') && !['--about', '--from'].includes(rest[i - 1]))
  const k = String(where ?? '').indexOf('/')
  if (k <= 0 || !text) { console.error('用法：note <上下文>/<模块> "<一句话>" [--about <号>] [--from <你|角色>]'); process.exit(1) }
  const r = reading(() => require('../lib/project.js').noteInModule(P, { context: where.slice(0, k), module: where.slice(k + 1), text, about: opt('--about'), from: opt('--from') }, now))
  if (!r.ok) { console.error(r.error); process.exit(1) }
  console.log(`记了留言 ${r.id}，指着 ${JSON.stringify(r.about)}（${where}）`)
} else if (cmd === 'answered') {
  const ids = (rest[0] ?? '').split(',').filter(Boolean), who = opt('--role'), why = rest.find((x, i) => i > 0 && !x.startsWith('--') && rest[i - 1] !== '--role') ?? ''
  if (!ids.length || !who) { console.error('要编号和 --role'); process.exit(1) }
  const openUp = upstreamOpen(), notOpen = ids.filter((id) => !openUp.some((q) => q.q === id))
  if (notOpen.length) { console.error('不在还开着的问上游的问题里：' + notOpen.join('、')); process.exit(1) }
  for (const id of ids) { const q = openUp.find((x) => x.q === id); log({ kind: '答', role: who, context: q.context, q: id, text: '答了' + q.role + '问的：' + q.text + (why ? '（' + why + '）' : '') }) }
  console.log('记了', ids.length, '条答', `· 还开着 ${openUp.length - ids.length} 条`)
} else if (cmd === 'done') {
  const id = rest[0], why = rest[1] ?? ''
  const how = '照段记做完：<上下文>/<模块>/<段的号>（没有分段的事项、分了段的事项里不在哪一段里的几步，写事项的号）'
  if (!id) { console.error('要说哪个派活的单位做完了。' + how); process.exit(1) }
  // 键是 <上下文>/<模块>/<号>：上下文、模块在，号是这个模块里一个派活的单位，事项不是只列了的
  const parts = id.split('/'), [cx, m, no] = parts, lib = require('../lib/project.js'), { itemsOf } = require('../lib/target.js')
  const proj = lib.project(P), th = parts.length === 3 && proj.names.includes(cx) ? reading(() => lib.modules(path.join(proj.cx(cx), '业务'))).find((t) => t.module === m) : null
  const items = th ? itemsOf(th.data) : []
  const unit = items.flatMap((it) => it.units).find((u) => u.id === no), listed = items.find((it) => it.listed && it.id === no)
  const why0 = parts.length !== 3 ? '「' + id + '」不是一个派活的单位的键' : !proj.names.includes(cx) ? '没有上下文「' + cx + '」' : !th ? '上下文「' + cx + '」里没有模块「' + m + '」' : listed ? '业务事项「' + listed.name + '」只列了，还没有往下写，没有派活的单位' : !unit ? '模块「' + m + '」里没有派活的单位 ' + no + '（有：' + items.flatMap((it) => it.units.map((u) => u.id + '「' + u.name + '」')).join('、') + '）' : ''
  if (why0) { console.error(why0 + '。' + how); process.exit(1) }
  const logDir = path.join(P, '日志')
  const was = (fs.existsSync(logDir) ? fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl')).sort() : []).find((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split(/\r?\n/).some((l) => l.trim() && ((e) => e.kind === '做完' && e.task === id)(JSON.parse(l))))
  if (was) { console.error(id + ' 已经记过做完了（' + was.slice(0, -6) + '）'); process.exit(1) }
  log({ kind: '做完', role: '指挥', context: cx, task: id, text: why })
  console.log('做完', id, '「' + unit.name + '」')
} else if (cmd === 'upstream') {
  const qs = upstreamOpen()
  if (!qs.length) console.log('没有开着的问上游的问题')
  for (const to of [...new Set(qs.map((q) => q.to))]) {
    console.log(`问${to}`)
    for (const q of qs.filter((x) => x.to === to)) console.log(`  ${q.q}  ${q.role}问（${q.date}）：${q.text}`)
  }
} else if (cmd === 'show') {
  const LONG = 30
  for (const x of Array.isArray(scene.now) ? scene.now : []) {
    const min = Math.round((d - new Date(String(x.since).replace(' ', 'T'))) / 60000)
    console.log(`${x.role}${x.context ? '（' + x.context + '）' : ''} 在干，派出 ${Number.isNaN(min) ? '？' : min} 分钟${min > LONG ? '  ⚠ 很久了，角色起了吗？' : ''}  · ${x.step}`)
  }
  console.log(JSON.stringify(scene, null, 2))
} else { console.error('没有这个命令：' + cmd); process.exit(1) }
