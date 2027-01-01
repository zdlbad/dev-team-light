// 项目目录 ⇄ 四页要的数据。pageData 把文件读成页面里那几个常量；applyAction 把「定下」「答」「模块留言」「界面留言」「做不做」写回文件。
// 哪个常量对应哪个文件，写在各份小样 <script> 开头的头注释里，每一项的意思写在下面算它的那个函数前面。这里只做搬运和推导。
// 一个上下文里面分模块。业务页的数据照模块的说法起键名（module、MAP.modules）；总览、界面、架构与代码三页也读的那几样（PROGRESS、TASKS、DECISIONS、MOCKUPS、UNITS、TARGET 的 themes、OPEN）
// 键还叫 topic、topicTitle、themes，值是模块的名字，等那三页改的时候再换。
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { itemsOf, unitTarget, targetOf, linkCode, KERNEL, GLOBAL_MAP, UNIT_KINDS } = require('./target.js')
const { cardOf } = require('./card.js')
const { listRoutes } = require('./gantt.js')
const layout = require('./layout.js')

const ROOT = path.resolve(__dirname, '..')
// 四个阶段：业务、架构、界面、编码。派工书、现场、日志里的 stage 是其中一个（树上的 stage: true 是段，是另一回事）
const STAGES = ['业务', '架构', '界面', '编码']

// 这一版的记号：页面打开时带出去，人按「定下」、答问题、填做不做时带回来；和文件现在的对不上就不记（页面开着的时候文件改过了）。只在按的那一下比，不存进文件
const sigOf = (...parts) => crypto.createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 12)
// 屏的记号：屏的内容加它的小样文件；定下的日期、问题的答案不算（这两样是人自己按出来的），工作台推出来的 stepTitle 这几栏也不算。
// folder 是屏的小样所在的文件夹 界面/<模块>/<号>/
function screenSig(folder, sc) {
  const { decidedAt, stepTitle, stepKind, stepItem, sig, ...rest } = sc
  const asks = (sc.asks ?? []).map(({ answer, answeredAt, ...a }) => a)
  const f = path.join(folder, sc.file ?? sc.id + '.html')
  return sigOf({ ...rest, asks }, exists(f) ? readText(f) : null)
}
// 一条问题的记号：它挂在哪（聚合的哪个成员、哪个行为；伪代码的哪一块）、问的是什么；答案不算
const askSig = (where, ask) => { const { answer, answeredAt, sig, ...rest } = ask; return sigOf(where, rest) }
// 现场上在干的角色要写哪些文件：这几份在页面上先按不了，免得角色写回去时把人刚按的盖掉。
// writes 的一项可以是一份文件、一个文件夹、带 <占位> 的一类文件；「a.json、b/」这样连着写的，后面的从头一个所在的文件夹算；括号里的补充不看
function writerOf(dir, file, scene = readJson(path.join(dir, '现场.json'), { now: [] })) {
  const norm = (p) => p.split(path.sep).join('/').replace(/[/]+$/, '')
  const F = norm(path.resolve(file))
  for (const n of Array.isArray(scene.now) ? scene.now : []) {
    for (const w of n.writes ?? []) {
      const pieces = String(w).split('（')[0].split('、').map((x) => x.trim()).filter(Boolean)
      if (!pieces.length) continue
      const firstDir = path.dirname(path.resolve(dir, pieces[0]))
      for (const [i, piece] of pieces.entries()) {
        for (const c of [path.resolve(dir, piece), ...(i ? [path.resolve(firstDir, piece)] : [])].map(norm)) {
          const hit = c.includes('<')
            ? new RegExp('^' + c.split(/<[^>]*>/).map((x) => x.replace(/[.*+?^$()|[\]{}\\]/g, (m) => '\\' + m)).join('[^/]+') + '(/.*)?$').test(F)
            : F === c || F.startsWith(c + '/')
          if (hit) return { role: n.role, step: n.step }
        }
      }
    }
  }
  return null
}
const lockedMsg = (w) => `${w.role}正在改这一份（${w.step}），等它交回再按`
const staleMsg = '这一处在你打开页面以后改过了：刷新页面，看一遍现在的再按'

// ---------- 读 ----------
// 算页面数据的时候（pageData 里面）读过的东西记着：一次请求里一个文件只看一遍、只读一遍、只解析一遍；两次请求之间照修改时间和大小判变没变，没变的不再读。
// 记着的是解析好的那一份，算页面数据的代码只读它、不改它。按按钮写文件的那些动作（applyAction）不在 pageData 里面，照旧每次从盘上读，不会改到记着的这一份。
const KEPT = new Map()   // 路径 -> { sig, text, json }
let SEEN = null          // 正在算的这一次请求里看过的：路径 -> 签名（文件是修改时间加大小，文件夹是里面的名字，没有的是空）
const fileSig = (p) => { try { const s = fs.statSync(p); return s.isDirectory() ? 'dir' : s.mtimeMs + ':' + s.size } catch { return '' } }
const dirSig = (entries) => entries.map((d) => (d.isDirectory() ? '/' : '') + d.name).join('|')
const seenSig = (p) => { if (!SEEN) return fileSig(p); let s = SEEN.get(p); if (s === undefined) SEEN.set(p, (s = fileSig(p))); return s }
const exists = (p) => (SEEN ? seenSig(p) !== '' : fs.existsSync(p))
const readText = (p) => {
  if (!SEEN) return fs.readFileSync(p, 'utf8')
  const sig = seenSig(p); let k = KEPT.get(p)
  if (!k || k.sig !== sig) KEPT.set(p, (k = { sig, text: fs.readFileSync(p, 'utf8') }))
  return k.text
}
const readJson = (p, dflt) => {
  if (!SEEN) return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : dflt
  if (!exists(p)) return dflt
  readText(p); const k = KEPT.get(p)
  if (!('json' in k)) k.json = JSON.parse(k.text)
  return k.json
}
// 一个文件夹里有什么（带是不是文件夹）；没有这个文件夹回空的
const entriesOf = (dir) => {
  if (SEEN && SEEN.has('ls:' + dir)) return SEEN.get('ls:' + dir).list
  let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }) } catch {}
  if (SEEN) SEEN.set('ls:' + dir, { list, sig: dirSig(list) })
  return list
}
// 读不出也不让整页挂掉的那几份（日志的一行、人填的做不做和先后）：读不出当成没有，检查工具另报
const tryJson = (p, dflt) => { try { return readJson(p, dflt) } catch { return dflt } }
const listJson = (dir) => entriesOf(dir).map((d) => d.name).filter((f) => f.endsWith('.json')).sort().map((f) => ({ name: f.slice(0, -5), data: readJson(path.join(dir, f)) }))
const listDirs = (dir) => entriesOf(dir).filter((d) => d.isDirectory()).map((d) => d.name).sort()
// 一个上下文的业务文件照模块摆（路径在 lib/layout.js）：业务/模块/<模块>/问题/ 里是模块、问题空间解构、mapping、待定（和人留言写出来的 留言.json），
// 业务/模块/<模块>/答案/应用层.json 是这个模块的命令、查询、响应、定时任务、事件，答案/领域核心/ 里是归这个模块的成员、领域服务和行为产生的事件（事件.json）。
// 一个模块合成一份读出来（页面和 lib/target.js 照它算），带 module（模块的名字，也是它文件夹的名字），待定（待定.json 的 asks）放在 asks 里；title 没写的用模块的名字。
// 合成的那一份里 members、services 是这个模块的领域核心里全部的成员、领域服务；events 是应用层的事件后面接上领域核心的事件（带 core: true，by 是这个模块里发出它的那几条的号）；
// 合成的那一份里 perm 是这个模块的权限表（模块的 答案/权限.json）里的那几行 [{ id, roles, note? }]，照表里的先后；权限表读不出、形状不对的当成没有，检查工具另报。
// file 是人答待定时写回去的那一份（问题/待定.json），commentFile 是留言写回去的那一份，lock 是看角色是不是正在改它时拿去比的路径（这个模块问题那一边的文件夹里的一个位置：角色要写整个模块的文件夹、或者写它的 问题/，都算正在改）
const QUESTION_PARTS = ['模块', '问题空间解构', 'mapping']
const MODULE_EMPTY = () => ({ goals: [], commands: [], queries: [], handlers: [], 'scheduled-sys-jobs': [], events: [], members: [], services: [], mapping: { goals: [], constraints: [] } })
// 还是主题的摆法的上下文（业务/问题、业务/答案 两个文件夹还在）：不照旧的读，说一句要先搬
class OldLayoutError extends Error { constructor(m) { super(m); this.name = 'OldLayoutError'; this.oldLayout = true } }
const contextOfBiz = (b) => path.basename(path.dirname(b))
function mustBeModular(b) {
  if (!SEEN ? layout.isThemed(b) : exists(path.join(b, layout.Q)) || exists(path.join(b, layout.A)))
    throw new OldLayoutError('上下文「' + contextOfBiz(b) + '」的业务还是照主题摆的（业务/问题、业务/答案 两个文件夹还在）。现在一个上下文里面分模块，文件在 业务/模块/<模块>/问题、答案 下面：这个工作区要先搬成模块的摆法，工具才读得了。')
}
// 一个模块的领域核心：答案/领域核心/ 下一个根成员一个文件，领域服务.json 里是领域服务，事件.json 里是行为产生的事件。回 { members, services, events }
function coreOf(b, m) {
  const L = layout.mod(b, m)
  const members = listJson(L.core).filter((x) => layout.isMemberFile(x.name + '.json')).map((x) => x.data).filter((x) => x && typeof x === 'object')
  return { members, services: readJson(L.services, {}).services ?? [], events: readJson(L.events, {}).events ?? [] }
}
// 权限表：一个模块一份（模块的 答案/权限.json）。回 { <模块>: [{ id, roles, note? }] }，读不出、形状不对的当成空的
function permOf(b) {
  const by = {}
  for (const m of layout.modulesIn(b, listDirs)) {
    let j = null; try { j = readJson(layout.mod(b, m).perm, null) } catch {}
    const rows = (Array.isArray(j?.items) ? j.items : []).filter((x) => x && typeof x === 'object' && typeof x.id === 'string')
    if (rows.length) by[m] = rows.map(({ module: _, ...row }) => ({ ...row, roles: Array.isArray(row.roles) ? row.roles.filter((r) => typeof r === 'string' && r.trim()) : [] }))
  }
  return by
}
// 共享内核：这个上下文里几个模块共用的概念（业务/共享内核/概念.json 的 concepts）。读不出、形状不对的当成没有，检查工具另报
function kernelOf(b) {
  let j = null; try { j = readJson(layout.at(b).kernel, null) } catch {}
  return (Array.isArray(j?.concepts) ? j.concepts : []).filter((c) => c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim())
}
// 角色表：业务/角色.json 的 roles，一个角色一项 { name, who, uses, source, made? }；没有这个文件的是空的
const rolesOf = (b) => { const j = tryJson(layout.at(b).roles, null); return (Array.isArray(j?.roles) ? j.roles : []).filter((r) => r && typeof r === 'object' && typeof r.name === 'string' && r.name.trim()) }
// 全局图：{ background, modules, edges }；modules 里可以有只留了框、没有文件夹的模块
const mapOf = (b) => { const j = tryJson(layout.at(b).map, null); const mods = Array.isArray(j?.modules) ? j.modules.filter((x) => x && typeof x === 'object') : []; const exts = Array.isArray(j?.externals) ? j.externals.filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && !mods.some((m) => m.id === x.id)) : []; const known = new Set([...mods, ...exts].map((x) => x.id)); return { ...(j && typeof j === 'object' ? j : {}), modules: mods, ...(exts.length ? { externals: exts } : {}), edges: Array.isArray(j?.edges) ? j.edges.filter((e) => e && known.has(e.from) && known.has(e.to)) : [] } }
function modules(b) {
  mustBeModular(b)
  const out = [], perm = permOf(b)
  for (const m of layout.modulesIn(b, listDirs)) {
    const L = layout.mod(b, m)
    const data = { module: m, ...MODULE_EMPTY() }
    for (const k of QUESTION_PARTS) Object.assign(data, readJson(path.join(L.q, k + '.json'), {}))
    Object.assign(data, readJson(L.app, {}))
    data.module = m; data.title ??= m
    data.mapping = { goals: [], constraints: [], ...(data.mapping ?? {}) }
    const askFile = path.join(L.q, '待定.json')
    data.asks = readJson(askFile, {}).asks ?? []
    // 以后再想的（待定.json 的 later）：做这一轮时想到的后面几轮的事，不是要人答的问题，不数进「等你答」；没有的不带这个键
    const later = readJson(askFile, {}).later
    if (Array.isArray(later) && later.length) data.later = later.filter((x) => x && typeof x === 'object')
    // 留言：人在页面上指着一处留的话（指挥也能替人或者角色记一条，带 from），留言.json，可以没有
    const commentFile = path.join(L.q, '留言.json')
    data.comments = readJson(commentFile, {}).comments ?? []
    const core = coreOf(b, m)
    data.members = core.members
    data.services = core.services
    const by = new Map(layout.eventsUsedBy(data, core, { members: new Set(), services: new Set(), behaviors: new Set() }).map((e) => [e.id, e.by]))
    data.events = [...(Array.isArray(data.events) ? data.events : []), ...(Array.isArray(core.events) ? core.events : []).filter((e) => e && typeof e === 'object').map((e) => ({ ...e, core: true, by: by.get(e.id) ?? [] }))]
    data.perm = perm[m] ?? []
    out.push({ module: m, data, file: askFile, commentFile, lock: path.join(L.q, '_') })
  }
  return out
}
// 架构角色起的英文名（名字文件）：模型/<模块>/名字.json 一个模块一份（模块的代码文件夹、成员、领域服务、事件、事项、段、命令和查询、错误、端口），模型/共享内核/名字.json 整个上下文一份。
// cx 是上下文的文件夹，mods 是模块的名字；read 是读一份 JSON 的函数（读不出的怎么办由调的人定）。回 { kernel, modules: { 模块名: 那一份 } }，没有的是 null
const namesPath = (cx, scope) => path.join(cx, '模型', scope, '名字.json')
function namesIn(cx, mods, read = readJson) { const by = {}; for (const m of mods) by[m] = read(namesPath(cx, m), null); return { kernel: read(namesPath(cx, KERNEL), null), modules: by } }
// 算一个模块的目标代码结构时交给 lib/target.js 的那一份 { own, kernel, others }
const namesFor = (all, m) => ({ own: all.modules[m] ?? null, kernel: all.kernel, others: all.modules })
// 一个模块所在的上下文（lib/target.js 的 targetOf 要的 ctx）：上下文的名字和它的共享内核
const ctxOf = (name, b) => ({ name, kernel: kernelOf(b) })
// 架构角色写的对照：代码/对照/<模块>.json 一个模块一份，全局.json 是不归哪个模块的文件，<端>.json 一个端一份。没有的是 null
const mapDir = (cx) => path.join(cx, '代码', '对照')
const codeMap = (cx, name) => readJson(path.join(mapDir(cx), name + '.json'), null)
// 一个模块里，一个号指的是什么：界面的屏（step）指着它，页面念出来用。
// 回 { <模块>: { title, at: { <号>: { kind, text, item? } } } }：目的号——树上写了谁来办（who，一个角色或者几个角色的一列）的一步，kind 是「步」，带它所在的业务事项的名字；
// 别的目的 kind 是「目的」；命令、查询的号 kind 是「命令」「查询」。text 是那一句目的，或者命令、查询的名字
function moduleIndex(b) {
  const out = {}
  for (const t of modules(b)) {
    const at = {}, d = t.data
    const walkGoals = (list, item) => { for (const g of Array.isArray(list) ? list : []) if (g && typeof g === 'object') { const it = item ?? (g.name ?? g.desc ?? g.id); if (g.id) at[g.id] = (Array.isArray(g.who) ? g.who : [g.who]).some((w) => typeof w === 'string' && w.trim()) ? { kind: '步', text: g.desc ?? '', item: it } : { kind: '目的', text: g.desc ?? '' }; walkGoals(g['sub-goals'], it) } }
    walkGoals(d.goals, null)
    for (const [key, kind] of [['commands', '命令'], ['queries', '查询']]) for (const x of Array.isArray(d[key]) ? d[key] : []) if (x?.id) at[x.id] = { kind, text: x.name ?? x.id }
    out[t.module] = { title: d.title ?? t.module, at }
  }
  return out
}
// 模块的卡片（lib/card.js）：一个模块的边界合在一处。mods 不给就现读；路线读不出的那一份不算
function routesOf(b) {
  return entriesOf(layout.at(b).routes).map((d) => d.name).filter((f) => f.endsWith('.json')).sort().flatMap((f) => { const r = tryJson(path.join(layout.at(b).routes, f), null); return r && typeof r === 'object' ? [{ ...r, file: f.slice(0, -5) }] : [] })
}
const cardsIn = (b, mods = modules(b)) => { const map = mapOf(b), routes = routesOf(b); return (m) => cardOf(m, { mods, map, routes }) }
// 给命令行用（tools/module.js）：dir 是工作区，cx 是上下文的名字，m 是模块的名字。回 { card } 或者 { error }
function moduleCard(dir, cx, m) {
  const P = project(dir)
  if (!P.names.includes(cx)) return { error: '没有上下文「' + cx + '」' + (P.names.length ? '；有：' + P.names.join('、') : '') + '。' }
  const b = path.join(P.cx(cx), '业务'), mods = modules(b), card = cardsIn(b, mods)(m)
  if (!card) { const all = [...new Set([...mods.map((x) => x.module), ...mapOf(b).modules.map((x) => x.id)])]; return { error: '上下文「' + cx + '」里没有模块「' + m + '」' + (all.length ? '；有：' + all.join('、') : '') + '。' } }
  return { card }
}

const pad = (n) => String(n).padStart(2, '0')
const localNow = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`

// 项目.json：{ name, contexts: [{ id, name, role, c, ends? }] }。一个上下文的 ends 是它的端（比如 ["网页", "手机"]）
function project(dir) {
  const pj = readJson(path.join(dir, '项目.json'), { name: path.basename(dir), contexts: [] })
  const names = pj.contexts.map((c) => c.name)
  const endsOf = (name) => { const e = pj.contexts.find((c) => c.name === name)?.ends; return Array.isArray(e) ? e.filter((x) => typeof x === 'string' && x.trim()) : [] }
  return { pj, names, contexts: [...names], cx: (name) => path.join(dir, '上下文', name), endsOf }
}

// ---------- 界面的小样在哪 ----------
// 一个派活的单位一份 上下文/<名>/界面/<模块>/<号>.json，屏的小样在同级的文件夹 界面/<模块>/<号>/。mockup 是它相对 界面/ 的路径去掉 .json，写成「<模块>/<号>」。
// 直接放在 界面/ 下面的文件不是一份小样，不读（风格和设计原则-<端>.md 就放在那里）
function mockupsIn(uiDir) {
  const out = []
  for (const m of listDirs(uiDir)) {
    for (const { name: goal, data } of listJson(path.join(uiDir, m))) out.push({ module: m, goal, mockup: m + '/' + goal, data, file: path.join(uiDir, m, goal + '.json'), folder: path.join(uiDir, m, goal) })
  }
  return out
}

// ---------- 业务事项、派活的单位、做不做和先后、进度 ----------
// 键：派活的单位、业务事项都是「<上下文>/<模块>/<号>」，模块是「<上下文>/<模块>」。没有分段的事项，事项的键和它那一个派活的单位的键一样；
// 分了段的事项下面有不在哪一段里的几句的，那几句合起来的派活的单位也用事项的键
const DECIDE_FILE = '做不做和先后.json'
const DECISIONS = ['做', '不做', '再看']
// 一个业务事项分三轮做：主线（带它的出错处理）、支线（带它的出错处理）、体验增强。做到哪一轮为止由人定，写在做不做和先后那一行的 upto 里，没有写的当作主线
const ROUNDS = ['主线', '支线', '体验增强']
const uptoOf = (dec) => (ROUNDS.includes(dec?.upto) ? dec.upto : ROUNDS[0])
// 一个业务事项名下记着几条以后再想的：about 指着这个事项或者它下面哪一句的。细枝末节不数：它轮到哪一轮都不拿出来做，数进去人会以为后面还有这么多条要做
const laterOf = (t, goal) => (t.later ?? []).filter((x) => { if (x.layer === '细枝末节') return false; const g = x.about?.goal; return typeof g === 'string' && (g === goal || g.startsWith(goal + '.')) }).length
const decisionsOf = (dir) => { const d = tryJson(path.join(dir, DECIDE_FILE), { items: [] }); return { items: Array.isArray(d?.items) ? d.items.filter((x) => x && typeof x === 'object') : [] } }
const decisionsSig = (data) => sigOf(data.items ?? [])
// 业务建模以前叫业务，架构以前叫建模；老日志里记的角色还是「业务」「建模」，新旧两个名字都认。指挥的派出不算哪一个阶段
const STAGE_OF_ROLE = { '业务建模': '业务', '业务': '业务', '建模': '架构', '架构': '架构', 'UI 设计': '界面', '软件工程师': '编码' }

// 现场和日志读一遍：now 是现场上正在干的；sent[阶段] 是这个阶段的角色派出过的 task；done[键] 是指挥记做完的那天
function trailOf(dir) {
  const scene = tryJson(path.join(dir, '现场.json'), { now: [], waiting: [] })
  const now = Array.isArray(scene.now) ? scene.now : scene.now ? [scene.now] : []
  const sent = {}, done = {}, logDir = path.join(dir, '日志')
  for (const f of entriesOf(logDir).map((d) => d.name).filter((x) => x.endsWith('.jsonl')).sort()) {
    for (const line of readText(path.join(logDir, f)).split(/\r?\n/)) {
      if (!line.trim()) continue
      let e; try { e = JSON.parse(line) } catch { continue }
      // 键里没有斜杠的 task（老日志里的需求编号、随手写的字）不算到任何派活的单位上
      if (typeof e.task !== 'string' || !e.task.includes('/')) continue
      if (e.kind === '派出' && STAGE_OF_ROLE[e.role]) (sent[STAGE_OF_ROLE[e.role]] ??= new Set()).add(e.task)
      else if (e.kind === '做完') done[e.task] ??= f.slice(0, -6)
    }
  }
  return { scene, now, sent, done }
}

// 整个项目的业务事项和派活的单位，带上做不做和先后、每个派活的单位四个阶段到哪了。
//   modules：键「<上下文>/<模块>」→ { context, topic（模块的名字）, title }
//   items：一个业务事项一项 { key, context, topic, topicTitle, goal, name, desc, listed, units: [派活的单位的键], decision?, order?, why?, at? }，照上下文、模块、树上的先后
//   units：键 → { key, context, topic, topicTitle, goal（号）, item（事项的号）, itemName, itemKey, kind（段、事项）, name, whole?, label, mockup: { total, decided } | null, progress }
//   topic、topicTitle 是模块的名字和它的 title：页面这一轮还照这两个键读
// 四个阶段怎么算，见下面 progressOf 前的说明
function workIndex(dir, P = project(dir), trail = trailOf(dir)) {
  const decisions = decisionsOf(dir).items
  const out = { modules: {}, items: [], units: {} }
  for (const cx of P.names) {
    const c = P.cx(cx), b = path.join(c, '业务')
    const mockups = mockupsIn(path.join(c, '界面'))
    const ms = modules(b), all = namesIn(c, ms.map((x) => x.module), tryJson), ctx = ctxOf(cx, b)
    for (const th of ms) {
      const t = th.data, m = th.module, title = t.title ?? m, tkey = cx + '/' + m
      out.modules[tkey] = { context: cx, topic: m, title }
      // 架构：照这个模块的名字文件算它里面每个派活的单位还有几样没起名；没有名字文件的不算起了名。业务文件写坏了算不出来的，当成没起名
      const names = namesFor(all, m)
      let T = null; try { T = targetOf(t, names, ctx) } catch { T = null }
      for (const it of itemsOf(t)) {
        const ikey = tkey + '/' + it.id, dec = decisions.find((x) => x.context === cx && x.module === m && x.goal === it.id)
        out.items.push({ key: ikey, context: cx, topic: m, topicTitle: title, goal: it.id, name: it.name, desc: it.desc, listed: it.listed, units: it.units.map((u) => tkey + '/' + u.id),
          ...(dec ? { decision: dec.decision, ...(dec.order !== undefined ? { order: dec.order } : {}), ...(dec.decision === '做' ? { upto: uptoOf(dec) } : {}), ...(dec.why ? { why: dec.why } : {}), ...(dec.at ? { at: dec.at } : {}) } : {}),
          ...(laterOf(t, it.id) ? { later: laterOf(t, it.id) } : {}) })
        for (const u of it.units) {
          const key = tkey + '/' + u.id, mk = mockups.find((x) => x.module === m && x.goal === u.id)
          const scs = mk ? (mk.data?.views ?? []).flatMap((v) => v.screens ?? []) : []
          let unnamed = null; if (T && names.own) { try { unnamed = unitTarget(t, T, names, u.id).unnamed } catch { unnamed = null } }
          const unit = { key, context: cx, topic: m, topicTitle: title, goal: u.id, item: it.id, itemName: it.name, itemKey: ikey, kind: u.kind, name: u.name, ...(u.whole ? { whole: true } : {}),
            label: u.whole ? `${title} › ${it.name}` : `${title} › ${it.name} › ${u.name}`, mockup: mk ? { total: scs.length, decided: scs.filter((s) => s.decidedAt).length } : null }
          unit.progress = progressOf(unit, unnamed, trail)
          out.units[key] = unit
        }
      }
    }
  }
  return out
}

// 一个派活的单位 U（所在事项 I、所在模块 M）四个阶段到哪了，不用谁去填，从树、名字文件、小样、现场和日志算。每个阶段是 done（做完）、doing（在做）、todo（没到）：
//   业务  做完：I 已经往下写了（不是只列了的；有派活的单位的事项都是），而且现场上没有业务建模正为 I 或者 U 干；在做：现场上业务建模正为 I 或者 U 干
//   架构  做完：U 要写的那几样（连模块的文件夹名、用到的共享内核的概念）在名字文件里都起了名（照 lib/target.js 的 unitTarget 筛出来的那一份；M 没有名字文件的不算）；在做：现场上架构正为 M 干，或者还有没起名的、架构为 M 派出过
//   界面  做完：U 的小样在，屏全定下了；在做：U 的小样在、还有没定的屏，或者现场上 UI 设计正为 U 干
//   编码  做完：指挥为 U 记了做完；在做：软件工程师为 U 派出过
// 指挥为 U 记了做完，四个阶段全做完。by 是现场上正在干某个阶段的角色（{ 阶段: 角色 }），done 是记做完的那天
function progressOf(u, unnamed, trail) {
  const T = u.context + '/' + u.topic
  const on = (stage, keys) => trail.now.find((n) => STAGE_OF_ROLE[n.role] === stage && keys.includes(n.task))
  const sent = (stage, key) => !!trail.sent[stage]?.has(key)
  const dn = trail.done[u.key] ?? null
  const w = { 业务: on('业务', [u.itemKey, u.key]), 架构: on('架构', [T]), 界面: on('界面', [u.key]), 编码: on('编码', [u.key]) }
  const st = {
    业务: w.业务 ? 'doing' : 'done',
    架构: unnamed === 0 ? 'done' : w.架构 || sent('架构', T) ? 'doing' : 'todo',
    界面: u.mockup?.total && u.mockup.decided === u.mockup.total ? 'done' : u.mockup || w.界面 ? 'doing' : 'todo',
    编码: dn ? 'done' : sent('编码', u.key) ? 'doing' : 'todo',
  }
  if (dn) for (const k of STAGES) st[k] = 'done'
  const by = {}; for (const k of STAGES) if (w[k] && st[k] !== 'done') by[k] = w[k].role
  return { ...st, by, done: dn }
}
// 一个业务事项做完：它的派活的单位都记了做完（只列了的、还没有派活的单位的不算做完）
const itemDone = (it, W) => it.units.length > 0 && it.units.every((k) => W.units[k]?.progress.done)

// ---------- 每一页 ----------
// 业务页每个有业务文件夹的上下文都读，放进 BIZ（键是上下文名）；页面按 hash 切上下文。
function business(dir, P) {
  const BIZ = {}
  for (const name of P.names) {
    const b = path.join(P.cx(name), '业务')
    if (!exists(b)) continue
    const mods = modules(b), card = cardsIn(b, mods), map = mapOf(b)
    BIZ[name] = {
      // MAP：全局图，照文件的样子 { background, modules: [{ id, c, x, y, does, members, note? }], edges: [{ from, to, label }] }；id 是模块的名字，只留了框的模块也在里面（带 note）；写了文件夹的模块文件里不写 members，这里照它领域核心里的根成员补上，只留了框的照文件里写的
      MAP: { ...map, modules: map.modules.map((x) => { const w = mods.find((t) => t.module === x.id); const own = Array.isArray(x.members) ? x.members.filter((n) => typeof n === 'string' && n.trim()) : []; if (!w) return { ...x, members: own }; const have = (w.data.members ?? []).map((m) => m?.name).filter(Boolean), planned = own.filter((n) => !have.includes(n)); return { ...x, members: [...have, ...planned.map((n) => n + '（还没有写）')], ...(planned.length ? { planned } : {}) } }) },
      // ROUTES：存着的路线（业务/路线/<名字>.json），业务页左边栏最下面「路线甘特图」一组一份一行；图由工作台照现在的树现出（lib/gantt.js）
      ROUTES: listRoutes(b),
      // KERNEL：这个上下文的共享内核里的概念（业务/共享内核/概念.json 的 concepts）
      KERNEL: kernelOf(b),
      // ROLES：这个上下文的角色表（业务/角色.json 的 roles）
      ROLES: rolesOf(b),
      // ENDS：这个上下文的端
      ENDS: P.endsOf(name),
      // CARDS：模块的卡片，键是模块的名字；全局图上只留了框的模块也有一张（written: false）。形状见 lib/card.js
      CARDS: Object.fromEntries([...new Set([...mods.map((x) => x.module), ...map.modules.map((x) => x.id).filter((x) => typeof x === 'string')])].map((m) => [m, card(m)])),
      // MODULES：一个模块一份，键是模块的名字；问题/、应用层和领域核心合成一份；待定带上这一版的记号（答过的也带，人改答案时用）
      MODULES: Object.fromEntries(mods.map(({ module: m, data, lock }) => {
        for (const a of data.asks ?? []) a.sig = askSig(['module', m], a)
        const locked = writerOf(dir, lock)
        return [m, { ...data, ...(locked ? { locked } : {}) }]
      })) }
  }
  const W = workIndex(dir, P), open = openInModules(dir, P)
  // OPEN：模块里没答的待定条数（键 <上下文>/module/<模块>），业务页「业务」一栏模块那一行后面的条数用；OPENC 是没处理的留言条数，键一样
  // DECISIONS：做不做和先后的表（所有上下文、所有模块的业务事项一行一个）和这一版的记号；业务页「业务」树上事项那一行的标记也照它
  return { CONTEXTS: P.contexts, BIZ, ...contextMap(dir, P, W), OPEN: open.byModule, OPENC: open.byComment, DECISIONS: decisionTable(dir, W) }
}
// 做不做和先后的表：一个业务事项一行。「做」的照 order 排在最上面，后面是还没定的、再看的、不做的；同一组里照上下文、模块、树上的先后
function decisionTable(dir, W) {
  const rank = (r) => (r.decision === '做' ? 0 : r.decision === undefined ? 1 : r.decision === '再看' ? 2 : 3)
  const rows = W.items.map((it, i) => ({ ...it, i })).sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? (a.order ?? Infinity) - (b.order ?? Infinity) : 0) || a.i - b.i)
    .map(({ i, units, ...r }) => ({ ...r, decision: r.decision ?? null }))
  return { sig: decisionsSig(decisionsOf(dir)), rows }
}

// 架构和编码到哪一步：模块里几个有了名字文件；有名字文件的那几个，目标代码结构里要有的几样里，代码里有了几样（照对照认的，位置不对、散在几处的也算有）。
// 共享内核的那几样每个模块都看得到，只数一次
function codeProgress(cx, b, name) {
  const ms = modules(b), all = namesIn(cx, ms.map((x) => x.module)), ctx = ctxOf(name, b), global = codeMap(cx, GLOBAL_MAP)
  let named = 0, units = 0, inCode = 0, kernelDone = false
  for (const { module: m, data } of ms) {
    const names = namesFor(all, m)
    if (!names.own) continue
    named++
    const T = targetOf(data, names, ctx); linkCode(T, codeMap(cx, m), global)
    const want = new Set([m, ...(names.kernel && !kernelDone ? [KERNEL] : [])]); kernelDone ||= !!names.kernel
    ;(function each(n) { if (UNIT_KINDS.includes(n.kind) && want.has(n.of)) { units++; if (['ok', 'split', 'misplaced'].includes(n.st)) inCode++ } n.kids.forEach(each) })(T.mid)
  }
  return { named, units, inCode }
}
// 上下文地图（业务页里项目级的那一页）：项目.json，加数出来的「用了共享内核什么」「到哪一步」和上下文之间的线。
// EDGES：照每个上下文的全局图算。全局图上外面的系统里名字和项目里另一个上下文一样的，连着它的一条线就是一条来往：
// { from, to, name, module }，from 是用的一方的上下文，to 是被用的一方的，name 是那条线上的话，module 是画这条线的全局图里的那个模块。两份全局图各画了一样的只留一条
// USES：一个上下文的成员的属性上写了 kernel 的，是它自己的共享内核里的哪几个概念（照概念文件里的先后）
// 到哪一步的「事项」：这个上下文里定了做的业务事项几个、其中做完几个（total 是 0 的页面写「—」）；「业务」：全局图上几个模块、其中几个写了文件
function contextMap(dir, P, W = workIndex(dir, P)) {
  const USES = {}, PROGRESS = {}, EDGES = [], seen = new Set()
  const cxId = Object.fromEntries(P.pj.contexts.map((c) => [c.name, c.id]))
  for (const c of P.pj.contexts) {
    const b = path.join(P.cx(c.name), '业务')
    const ms = modules(b), map = mapOf(b)
    const used = new Set(ms.flatMap((t) => (t.data.members ?? []).flatMap((m) => [...(m.attrs ?? []), ...(m.children ?? []).flatMap((k) => k?.attrs ?? [])])).map((a) => a?.kernel).filter((k) => typeof k === 'string'))
    USES[c.id] = kernelOf(b).map((k) => k.name).filter((k) => used.has(k))
    const written = new Set(ms.map((t) => t.module)), boxes = new Set([...map.modules.map((x) => x.id), ...written])
    const ext = new Set((map.externals ?? []).map((x) => x.id))
    for (const e of map.edges ?? []) {
      const out = ext.has(e.to) ? { from: c.id, to: cxId[e.to], module: e.from } : ext.has(e.from) ? { from: cxId[e.from], to: c.id, module: e.to } : null
      if (!out || out.from == null || out.to == null || out.from === out.to) continue
      const name = typeof e.label === 'string' ? e.label : '', key = out.from + '|' + out.to + '|' + name
      if (!seen.has(key)) { seen.add(key); EDGES.push({ from: out.from, to: out.to, name, module: out.module }) }
    }
    const code = codeProgress(P.cx(c.name), b, c.name)
    const todo = W.items.filter((it) => it.context === c.name && it.decision === '做')
    PROGRESS[c.id] = {
      '事项': { total: todo.length, done: todo.filter((it) => itemDone(it, W)).length },
      '业务': { total: boxes.size, done: written.size, unit: '模块' },
      '架构': { total: written.size, done: code.named, unit: '模块起了名' },
      '编码': { total: code.units, done: code.inCode, unit: '样在代码里' } }
  }
  return { PROJECT: P.pj, EDGES, USES, PROGRESS }
}

// 规范不用人按「定下」：上面没有挂着的待定项就算定了。老文件里的 decidedAt、decidedSig 照原样留着，页面不看
const readSpec = (p) => readJson(p, null)

// 现有的代码在哪：对照的 base 是文件路径从哪算起，从工作区的根算起（代码在项目自己的代码库里时，比如 ../packages）；不写就是 上下文/<名>/代码
const codeBase = (dir, cx, map) => (map?.base ? path.resolve(dir, map.base) : path.join(cx, '代码'))
// 一个文件的全文，页面点开文件时来取。只给这个上下文的对照（代码/对照/ 下面的每一份）里列着的文件，别的路径一律不给
function codeText(dir, cxName, file) {
  const P = project(dir)
  if (!P.names.includes(cxName)) return null
  const cx = P.cx(cxName)
  for (const { data: map } of listJson(mapDir(cx))) {
    if (!map || !(map.files ?? []).some((f) => f && f.path === file)) continue
    const p = path.join(codeBase(dir, cx, map), file)
    if (exists(p)) return readText(p)
  }
  return null
}

// 等你定：只有界面的小样要人按「定下」，这里一个派活的单位一行，列还有屏没定下的；首页和 scene.js pending 共用
// { page, title, hash, ref, note }：title 是「模块名 › 事项名 › 段名」，ref 是派活的单位的键（只作佐证），hash 是界面页上第一屏没定的地址
function pendingDecisions(dir, P = project(dir), W = null) {
  const out = []
  for (const name of P.names) for (const m of mockupsIn(path.join(P.cx(name), '界面'))) {
    const key = name + '/' + m.mockup, scs = (m.data?.views ?? []).flatMap((v) => v.screens ?? []), left = scs.filter((sc) => !sc.decidedAt)
    if (!left.length) continue
    W ??= workIndex(dir, P)
    const u = W.units[key]
    out.push({ page: '界面', title: u?.label ?? `${W.modules[name + '/' + m.module]?.title ?? m.module} › ${m.goal}`, hash: `${key}/${left[0].id}`, ref: key, note: `${left.length} / ${scs.length} 屏没定` })
  }
  return out
}

// 首页（总览）
function command(dir, P, opts) {
  const now = opts.now ?? localNow()
  const scene = readJson(path.join(dir, '现场.json'), { now: [], waiting: [] })
  const readLog = (ymd) => { const f = path.join(dir, '日志', ymd + '.jsonl'); return exists(f) ? readText(f).split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [] }
  const today = readLog(now.slice(0, 10))
  // RECENT：流水只看今天，一天一组的形状不变；泳道也只画今天
  const RECENT = [0].map((k) => { const d = new Date(now.slice(0, 10) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - k); const ymd = d.toISOString().slice(0, 10); return { date: ymd, rows: k ? readLog(ymd) : today } }).filter((g) => g.rows.length)
  const W = workIndex(dir, P)
  // PAGE_ASKS：问题留在各自页上、在那一页上答的，这里只给条数（业务的记在模块的待定文件里，UI 设计的挂在小样那一屏上，软件工程师的记在规范文件的 asks 里）
  // DECIDES：等你定的，一个派活的单位一行
  // TASKS：现场、日志里 task 写的键 → 它是什么、念出来怎么写、四个阶段到哪了；PROGRESS：进度那一块（只列定了做的业务事项，照先后）；BY_CONTEXT：左边栏每个上下文定了做的派活的单位做完几个
  // ROUND：指挥手写的「这一轮做到哪」（项目管理/总进度.json，没有这份文件就不出这一块）：{ updated, note, groups: [{ name, done, total, items: [{ name, state: 做完|在做|没做, note }] }] }
  // PROJECTS：工作台开着的所有项目一项一段，左边栏最上面「所有项目」那一张表
  return { CONTEXTS: P.contexts, NOW_TS: now, SCENE: { ...scene, today }, RECENT, DECIDES: pendingDecisions(dir, P, W), PAGE_ASKS: { '业务': openInModules(dir, P).total, '界面': openInMockups(dir, P).total, '架构与代码': openInSpecs(dir, P).total },
    ROUND: readJson(path.join(dir, '项目管理', '总进度.json'), null),
    TASKS: tasksIndex(W), PROGRESS: progressBlock(W, dir), BY_CONTEXT: byContext(P, W), PROJECTS: allProjects(opts.dirs ?? [dir], opts, dir, W) }
}
// 键 → 念出来的样子。模块的键 kind 是「模块」；事项的键 kind 是「事项」，带 item 和 units（它的派活的单位的键）；段的键 kind 是「段」。
// 是派活的单位的（段，没有分段的事项，分了段的事项里不在哪一段里的几句），带 unit：{ kind, name, whole?, label, progress }。
// 事项的键和派活的单位的键是同一个时（没有分段的事项、不在哪一段里的几句），这一项既有 item 又有 unit：业务建模的活念 label，UI 设计、软件工程师的活念 unit.label
function tasksIndex(W) {
  const out = {}
  for (const [k, t] of Object.entries(W.modules)) out[k] = { kind: '模块', context: t.context, topic: t.topic, topicTitle: t.title, label: t.title }
  for (const it of W.items) out[it.key] = { kind: '事项', context: it.context, topic: it.topic, topicTitle: it.topicTitle, label: `${it.topicTitle} › ${it.name}`, item: { goal: it.goal, name: it.name, listed: it.listed }, units: it.units }
  for (const u of Object.values(W.units)) {
    const unit = { kind: u.kind, name: u.name, ...(u.whole ? { whole: true } : {}), label: u.label, progress: u.progress, mockup: u.mockup }
    if (out[u.key]) out[u.key].unit = unit
    else out[u.key] = { kind: '段', context: u.context, topic: u.topic, topicTitle: u.topicTitle, label: u.label, item: { goal: u.item, name: u.itemName, listed: false }, unit }
  }
  return out
}
// 进度：只列定了做的业务事项，照 order 排。一个事项一项，带它的派活的单位和每个的四个阶段；undecided 是树上有、做不做和先后里没有的业务事项几个
// pending 是不在「做」里的业务事项（还没定的、再看的、不做的，照这个次序），人在总览上直接选做不做用；sig 是做不做和先后这一版的记号，写回时带上
function progressBlock(W, dir) {
  const items = W.items.filter((it) => it.decision === '做').sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity)).map((it) => {
    const units = it.units.map((k) => { const u = W.units[k]; return { key: k, goal: u.goal, kind: u.kind, name: u.name, ...(u.whole ? { whole: true } : {}), label: u.label, mockup: u.mockup, ...u.progress } })
    return { key: it.key, context: it.context, topic: it.topic, topicTitle: it.topicTitle, goal: it.goal, name: it.name, desc: it.desc, listed: it.listed, order: it.order ?? null, upto: it.upto ?? ROUNDS[0], ...(it.later ? { later: it.later } : {}), ...(it.why ? { why: it.why } : {}), units, unitsDone: units.filter((u) => u.done).length, unitsTotal: units.length, done: itemDone(it, W) }
  })
  const rank = (it) => (it.decision === undefined ? 0 : it.decision === '再看' ? 1 : 2)
  const pending = W.items.map((it, i) => ({ it, i })).filter(({ it }) => it.decision !== '做').sort((a, b) => rank(a.it) - rank(b.it) || a.i - b.i)
    .map(({ it }) => ({ key: it.key, context: it.context, topic: it.topic, topicTitle: it.topicTitle, goal: it.goal, name: it.name, desc: it.desc, decision: it.decision ?? null, ...(it.why ? { why: it.why } : {}) }))
  return { items, undecided: W.items.filter((it) => it.decision === undefined).length, pending, ...(dir ? { sig: decisionsSig(decisionsOf(dir)) } : {}) }
}
// 左边栏一个上下文一项：定了做的业务事项里的派活的单位做完几个、一共几个
function byContext(P, W) {
  const out = {}
  for (const cx of P.names) {
    const us = W.items.filter((it) => it.context === cx && it.decision === '做').flatMap((it) => it.units.map((k) => W.units[k]))
    out[cx] = { units: { total: us.length, done: us.filter((u) => u.progress.done).length } }
  }
  return out
}
// 所有项目：工作台开着的项目一个一项（opts.dirs，没给就只有这一个）。一项：目录名、项目名、现在谁在干、等你答几条、定了做的业务事项做完几个；
// contexts 一个上下文一小节，列它定了做的业务事项（照 order）、每个做完几段 / 几段。别的项目还是主题的摆法的，那一项只有目录名、项目名和 error（一句要先搬的话）
function allProjects(dirs, opts, self, selfW) {
  return dirs.map((d) => {
    const P = project(d)
    let W
    try { W = path.resolve(d) === path.resolve(self) ? selfW : workIndex(d, P) } catch (e) { if (!e.oldLayout) throw e; return { dir: path.basename(path.resolve(d)), name: P.pj.name, now: [], waiting: 0, pageAsks: 0, itemsTotal: 0, itemsDone: 0, contexts: [], error: e.message } }
    const scene = tryJson(path.join(d, '现场.json'), { now: [], waiting: [] }), now = Array.isArray(scene.now) ? scene.now : []
    const todo = W.items.filter((it) => it.decision === '做').sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))
    const waiting = (scene.waiting ?? []).filter((q) => !(q && q.did === true)).length, pageAsks = openInModules(d, P).total + openInMockups(d, P).total + openInSpecs(d, P).total
    return { dir: path.basename(path.resolve(d)), name: P.pj.name, now: now.map((n) => ({ role: n.role, context: n.context ?? null, task: n.task ?? null, step: n.step ?? '', since: n.since ?? '' })),
      waiting, pageAsks, itemsTotal: todo.length, itemsDone: todo.filter((it) => itemDone(it, W)).length,
      contexts: P.pj.contexts.map((c) => ({ id: c.id, name: c.name, items: todo.filter((it) => it.context === c.name).map((it) => ({ key: it.key, topic: it.topic, topicTitle: it.topicTitle, goal: it.goal, name: it.name, order: it.order ?? null, unitsDone: it.units.filter((k) => W.units[k].progress.done).length, unitsTotal: it.units.length, done: itemDone(it, W) })) })) }
  })
}

// 界面页：UI 设计的小样。一个派活的单位一份，里面按视角分屏；屏的 html 读进 MOCKS（键是一屏的全称 <上下文>/<模块>/<号>/<屏 id>）；每屏定下的日期就在它自己的 decidedAt 上。
// 屏上的问题就是屏自己的 asks，在界面页那一屏旁边答。每一屏可以写 on（它在哪个端上，是这个上下文的 ends 里的一个），照原样带给页面
function ui(dir, P) {
  // OPEN：每屏还没答的问题条数（键是一屏的全称，没有没答的不列），左边栏屏那一行和上面几层的红点用
  // ENDS：每个上下文的端（键是上下文名）
  const W = workIndex(dir, P)
  const out = { CONTEXTS: P.contexts, MOCKUPS: {}, MOCKS: {}, OPEN: openInMockups(dir, P).byScreen, UNITS: {}, ENDS: Object.fromEntries(P.names.map((n) => [n, P.endsOf(n)])) }
  // UNITS：所有派活的单位，键 → 念出来的名字、它在树上的位置（itemIndex 是事项在模块里的先后，unitIndex 是派活的单位在事项里的先后）；按到 to 是全称的按钮时，那一份小样还没有也念得出是哪一段
  const order = {}; W.items.forEach((it) => { const n = W.items.filter((x) => x.context === it.context && x.topic === it.topic).indexOf(it); it.units.forEach((k, j) => (order[k] = { itemIndex: n, unitIndex: j })) })
  for (const u of Object.values(W.units)) out.UNITS[u.key] = { context: u.context, topic: u.topic, topicTitle: u.topicTitle, item: u.item, itemName: u.itemName, goal: u.goal, kind: u.kind, name: u.name, ...(u.whole ? { whole: true } : {}), label: u.label, ...order[u.key] }
  for (const name of P.names) {
    const u = path.join(P.cx(name), '界面')
    if (!exists(u)) continue
    const TH = moduleIndex(path.join(P.cx(name), '业务'))
    out.MOCKUPS[name] = mockupsIn(u).map((m) => {
      const key = name + '/' + m.mockup, unit = out.UNITS[key]
      // topic 是这一份小样所在的模块（文件夹的名字）；文件里写的 module 照原样也在
      const d = { ...m.data, key, mockup: m.mockup, topic: m.module, goal: m.data?.goal ?? m.goal, topicTitle: TH[m.module]?.title ?? m.module,
        ...(unit ? { item: unit.item, itemName: unit.itemName, kind: unit.kind, name: unit.name, ...(unit.whole ? { whole: true } : {}), label: unit.label, itemIndex: unit.itemIndex, unitIndex: unit.unitIndex } : { name: m.goal, label: `${TH[m.module]?.title ?? m.module} › ${m.goal}`, unknown: true }) }
      const locked = writerOf(dir, m.file) ?? writerOf(dir, path.join(m.folder, '_'))
      if (locked) d.locked = locked
      // notes：人在这一页对着各屏留的话（界面/<模块>/<号>/留言.json），右边一栏「留言」那张卡用
      const notes = tryJson(path.join(m.folder, '留言.json'), { comments: [] })?.comments
      d.notes = Array.isArray(notes) ? notes : []
      const scs = (d.views ?? []).flatMap((v) => v.screens ?? [])
      d.total = scs.length; d.decided = scs.filter((s) => s.decidedAt).length
      // 屏的 step 指着这个模块里的一步：树上写了谁来办的一步写那一步的目的号（g-1.2.1），树上没有哪一步对着的写命令或者查询的号（c-3、q-2）。
      // 工作台照它推出几栏给页头念：stepKind（步、命令、查询、目的）、stepTitle（那一句目的，或者命令、查询的名字）、是树上一步的另有 stepItem（它所在的业务事项的名字）。指不到的不给这几栏
      for (const sc of scs) {
        sc.sig = screenSig(m.folder, sc)
        const hit = sc.step == null ? null : TH[m.module]?.at[String(sc.step)]
        if (hit) { sc.stepKind = hit.kind; sc.stepTitle = hit.text; if (hit.item) sc.stepItem = hit.item }
        const f = path.join(m.folder, sc.file ?? sc.id + '.html')
        if (exists(f)) out.MOCKS[key + '/' + sc.id] = readText(f)
      }
      return d
    })
  }
  return out
}
// 小样上还没答的问题：按屏数（键是一屏的全称），给界面页左边栏的红点和首页「等你答」那一行用
function openInMockups(dir, P) {
  const byScreen = {}
  let total = 0
  for (const name of P.names) for (const m of mockupsIn(path.join(P.cx(name), '界面'))) {
    for (const v of m.data?.views ?? []) for (const sc of v.screens ?? []) {
      const n = (sc.asks ?? []).filter((a) => !a.answer).length
      if (n) { byScreen[name + '/' + m.mockup + '/' + sc.id] = n; total += n }
    }
  }
  return { byScreen, total }
}

// 「架构与代码」页：一个模块两部分对着摆。左边的目标代码结构照这个模块的业务模型算（lib/target.js），右边是架构角色写的对照（代码/对照/<模块>.json）里列着的文件，照对照连到左边。
// TARGET 的键是上下文名：themes 一个模块一项（id 是模块的名字；键还叫 themes，页面这一轮照它读），带着算出来的几棵树和线（left 是业务模型的树，页面现在不画，检查和 tools/target.js 还在用）；
//   global 是 对照/全局.json 里列着的文件（不归哪个模块的），ends 是 { <端>: 对照/<端>.json 里列着的文件 }，都照文件原样，没有那一份的是空的。
// 中间那棵树从 src/ 起：shared-kernel/（这个上下文有共享内核时）和 modules/ 下面这一个模块。架构角色起的英文名在 模型/<模块>/名字.json 和 模型/共享内核/名字.json，有就带上
// 左边栏另有「规范」一组：软件工程师定的全局结构（整个项目一份）和每个上下文的规范。规范照后端和各个端分文件夹：代码/规范/后端/ 和 代码/规范/<端>/ 下面各有 结构设计、文件命名、技术选型。
//   SPECS[<上下文>] 是后端的那几份（键是 结构设计、文件命名、技术选型）；SPECS_ENDS[<上下文>][<端>] 是一个端的那几份（键一样）。还没定的页面给模板，标出来
const SPEC_KINDS = ['结构设计', '文件命名', '技术选型']
const BACKEND = '后端'
const specPath = (cx, end, kind) => path.join(cx, '代码', '规范', end ?? BACKEND, kind + '.json')
function targetPage(dir, P) {
  const TARGET = {}, SPECS = {}, SPECS_ENDS = {}
  const filesOf = (map) => (Array.isArray(map?.files) ? map.files : [])
  for (const name of P.names) {
    const cx = P.cx(name), b = path.join(cx, '业务')
    const read = (end) => { const got = {}; for (const kind of SPEC_KINDS) { const j = readSpec(specPath(cx, end, kind)); if (j) got[kind] = j } return got }
    const back = read(null); if (Object.keys(back).length) SPECS[name] = back
    for (const end of P.endsOf(name)) { const got = read(end); if (Object.keys(got).length) (SPECS_ENDS[name] ??= {})[end] = got }
    const ms = exists(b) ? modules(b) : []
    if (!ms.length) continue
    const all = namesIn(cx, ms.map((x) => x.module)), ctx = ctxOf(name, b), global = codeMap(cx, GLOBAL_MAP)
    TARGET[name] = {
      themes: ms.map(({ module: m, data }) => { const T = targetOf(data, namesFor(all, m), ctx); return { id: m, title: data.title ?? m, ...T, ...linkCode(T, codeMap(cx, m), global) } }),
      global: filesOf(global),
      ends: Object.fromEntries(P.endsOf(name).map((end) => [end, filesOf(codeMap(cx, end))])) }
  }
  const tpl = (n, d) => readJson(path.join(ROOT, 'templates', n + '.json'), d)
  const GLOBAL = readSpec(globalSpecPath(dir)) ?? { ...tpl('全局结构', { nodes: [], edges: [] }), fromTemplate: true }
  // TEMPLATES：还没定的规范给的默认。后端的用 结构设计、文件命名、技术选型；端的三样用带「-前端」的那三份
  return { CONTEXTS: P.contexts, TARGET, SPECS, SPECS_ENDS, ENDS: Object.fromEntries(P.names.map((n) => [n, P.endsOf(n)])), OPEN: openInSpecs(dir, P).bySpec, GLOBAL, TEMPLATES: { 结构设计: tpl('结构设计', {}), '结构设计-前端': tpl('结构设计-前端', {}), 文件命名: tpl('文件命名', {}), '文件命名-前端': tpl('文件命名-前端', { sample: [] }), 技术选型: tpl('技术选型', { questions: [] }).questions, '技术选型-前端': tpl('技术选型-前端', { questions: [] }).questions } }
}

const PAGES = { '总览': command, '业务': business, '界面': ui, '架构与代码': targetPage }
function pageData(dir, page, opts = {}) {
  const fn = PAGES[page]; if (!fn) throw new Error('没有这一页：' + page)
  if (SEEN) return fn(dir, project(dir), opts)
  SEEN = new Map()
  try { return fn(dir, project(dir), opts) } finally { LAST_SEEN = SEEN; SEEN = null }
}
// 工作台用的：记着上一次算好的整页数据，和算它的时候看过的文件、文件夹；这些都没变就直接用上一次的，变了一样才重算。
// 总览页上有「现在几点」，所以它的那一份只在同一分钟里用。回的是记着的那一份，调用的人只读不改。
let LAST_SEEN = null
const PAGE_KEPT = new Map()
function pageDataKept(dir, page, opts = {}) {
  const key = [path.resolve(dir), page, (opts.dirs ?? []).join('|'), page === '总览' ? (opts.now ?? localNow()).slice(0, 16) : ''].join(' :: ')
  const hit = PAGE_KEPT.get(key)
  if (hit) {
    let same = true
    for (const [p, was] of hit.seen) {
      if (p.startsWith('ls:')) { let list = []; try { list = fs.readdirSync(p.slice(3), { withFileTypes: true }) } catch {} ; if (dirSig(list) !== was.sig) { same = false; break } }
      else if (fileSig(p) !== was) { same = false; break }
    }
    if (same) return hit.data
  }
  const data = pageData(dir, page, opts)
  PAGE_KEPT.set(key, { data, seen: LAST_SEEN })
  return data
}

// ---------- 写 ----------
const writeJson = (p, data) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n') }
function appendLog(dir, now, row) {
  const p = path.join(dir, '日志', now.slice(0, 10) + '.jsonl')
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.appendFileSync(p, JSON.stringify({ ts: now.slice(11), ...row }) + '\n')
}

// 页面传来的 mockup（「<模块>/<号>」）对着哪一份小样
function mockupFile(dir, body) {
  const cxDir = path.join(dir, '上下文', body.context ?? '', '界面'), m = String(body.mockup ?? '')
  const ok = /^[^/\\]+\/[^/\\]+$/.test(m) && !m.split('/').some((x) => x === '.' || x === '..')
  if (!ok) return { error: `没有 ${body.context ?? '?'} 的小样 ${m || '?'}：mockup 写成「<模块>/<号>」` }
  const p = path.join(cxDir, m + '.json')
  if (!body.context || !exists(p)) return { error: `没有 ${body.context ?? '?'} 的小样 ${m}` }
  return { p, folder: path.join(cxDir, m), key: body.context + '/' + m }
}
// 一份小样对着的派活的单位念出来叫什么（段的名字；没有分段的事项是事项的名字），日志里用
const unitName = (dir, key) => { try { return workIndex(dir).units[key]?.name ?? key.split('/').pop() } catch { return key.split('/').pop() } }

// 定下小样：一次定一屏。上下文/<名>/界面/<模块>/<号>.json 里那一屏记 decidedAt: 今天；日志记一条，task 是派活的单位的键
function decideMockup(dir, body, now) {
  const f = mockupFile(dir, body); if (f.error) return { ok: false, error: f.error }
  const data = readJson(f.p)
  const hit = (data.views ?? []).flatMap((v) => v.screens ?? []).find((sc) => sc.id === body.screen)
  if (!hit) return { ok: false, error: `${body.mockup} 里没有屏 ${body.screen}` }
  if (hit.decidedAt) return { ok: false, error: `${body.mockup}/${body.screen} 已经定过了（${hit.decidedAt}）` }
  const w = writerOf(dir, f.p) ?? writerOf(dir, path.join(f.folder, '_'))
  if (w) return { ok: false, error: lockedMsg(w) }
  if (body.sig && body.sig !== screenSig(f.folder, hit)) return { ok: false, error: staleMsg }
  hit.decidedAt = now.slice(0, 10)
  writeJson(f.p, data)
  appendLog(dir, now, { kind: '定下', role: '你', context: body.context, task: f.key, text: `${unitName(dir, f.key)} › ${hit.title ?? body.screen}` })
  return { ok: true, mockup: body.mockup, screen: body.screen, date: hit.decidedAt }
}

// 定下：只有界面的小样要人按，一次一屏
function decide(dir, body, now) {
  if (!body.mockup) return { ok: false, error: '只有界面的小样要按定下：别的东西上没有挂着的待定项，就算定了' }
  return decideMockup(dir, body, now)
}

// 答：从 现场.json 的 waiting 里拿掉这个问题，日志记一条；模块的待定、小样上的问题、规范上拿不准的各写回各自的文件
// 答模块的待定：body { module: 模块的名字, context, ask: 待定号, text, change? }；写回 业务/模块/<模块>/问题/待定.json 里那条的 answer 与 answeredAt；日志记一条。
// 答过的再答：带 change 的是人在改答案，换掉，日志里多记 change 和原来答的；不带的拒掉，挡住一条答两次
const moduleAt = (dir, context, m) => (context && typeof m === 'string' ? modules(path.join(dir, '上下文', context, '业务')).find((x) => x.module === m) : null)
function answerInModule(dir, body, now) {
  const t = moduleAt(dir, body.context, body.module)
  if (!t) return { ok: false, error: `没有 ${body.context ?? '?'} 模块「${body.module}」的业务` }
  // 待定单放一个文件 待定.json；这里重读一遍、只改这一条的 answer 和 answeredAt 再写回，别的条、别的文件都不碰
  const p = t.file
  if (!exists(p)) return { ok: false, error: `模块「${body.module}」的业务里没有待定 ${body.ask}` }
  const data = readJson(p)
  const hit = (data.asks ?? []).find((a) => a.id === body.ask)
  if (!hit) return { ok: false, error: `模块「${body.module}」的业务里没有待定 ${body.ask}` }
  if (hit.answer && !body.change) return { ok: false, error: `${body.ask} 已经答过了：刷新页面看一眼` }
  const was = hit.answer
  const w = writerOf(dir, t.lock) ?? writerOf(dir, p)
  if (w) return { ok: false, error: lockedMsg(w) }
  if (body.sig && body.sig !== askSig(['module', body.module], hit)) return { ok: false, error: staleMsg }
  hit.answer = body.text; hit.answeredAt = now.slice(0, 10)
  writeJson(p, data)
  appendLog(dir, now, { kind: '答', role: '你', context: body.context, q: `module/${body.module}/${hit.id}`, text: body.text, ...(was ? { change: true, was } : {}) })
  return { ok: true, id: hit.id }
}
// 模块里没答的待定各有几条（键 <上下文>/module/<模块>）：给业务页「业务」一栏模块那一行后面的条数和首页「等你答」那一行用；byComment 是没处理的留言条数
function openInModules(dir, P) {
  const byModule = {}, byComment = {}
  let total = 0
  for (const name of P.names) for (const { module: m, data } of modules(path.join(P.cx(name), '业务'))) {
    const n = (data.asks ?? []).filter((a) => !a.answer).length
    if (n) { byModule[name + '/module/' + m] = n; total += n }
    const c = (data.comments ?? []).filter(commentOpen).length
    if (c) byComment[name + '/module/' + m] = c
  }
  return { byModule, total, byComment }
}

// 答小样上的问题：body { context, mockup: '<模块>/<号>', screen: 屏 id, ask: 问题 id, text }；写回那一屏那条问题的 answer 与 answeredAt；答过的再答要带 change（人在改答案），换掉，日志里多记 change 和原来答的；不带的拒掉；
// 日志记一条，q 写「<模块>/<号>/<屏 id>/<问题号>」（上下文在这一行的 context 里）
function answerInMockup(dir, body, now) {
  const f = mockupFile(dir, body); if (f.error) return { ok: false, error: f.error }
  if (!body.text) return { ok: false, error: '答案是空的' }
  const data = readJson(f.p)
  const sc = (data.views ?? []).flatMap((v) => v.screens ?? []).find((s) => s.id === body.screen)
  if (!sc) return { ok: false, error: `${body.mockup} 里没有屏 ${body.screen}` }
  const hit = (sc.asks ?? []).find((a) => a.id === body.ask)
  if (!hit) return { ok: false, error: `${body.mockup}/${body.screen} 上没有问题 ${body.ask}` }
  if (hit.answer && !body.change) return { ok: false, error: `${body.mockup}/${body.screen}/${body.ask} 已经答过了（${hit.answeredAt ?? ''}）` }
  const was = hit.answer
  if (was && was === body.text) return { ok: true, id: hit.id }
  const w = writerOf(dir, f.p) ?? writerOf(dir, path.join(f.folder, '_'))
  if (w) return { ok: false, error: lockedMsg(w) }
  if (body.sig && body.sig !== screenSig(f.folder, sc)) return { ok: false, error: staleMsg }
  hit.answer = body.text; hit.answeredAt = now.slice(0, 10)
  writeJson(f.p, data)
  appendLog(dir, now, { kind: '答', role: '你', context: body.context, q: `${body.mockup}/${body.screen}/${hit.id}`, text: body.text, ...(was ? { change: true, was } : {}) })
  return { ok: true, id: hit.id }
}

// 规范上拿不准的（代码/规范/后端/<哪一样>.json、代码/规范/<端>/<哪一样>.json 的 asks，一条 { q, text }，没有号）还没答的各有几条：
// 后端的键是 <上下文>/规范/<哪一样>，端的键是 <上下文>/规范/<端>/<哪一样>。给「架构与代码」页左边栏的条数和首页「等你答」那一行用
function openInSpecs(dir, P) {
  const bySpec = {}
  let total = 0
  for (const name of P.names) for (const end of [null, ...P.endsOf(name)]) for (const kind of SPEC_KINDS) {
    const n = (readSpec(specPath(P.cx(name), end, kind))?.asks ?? []).filter((a) => !a.answer).length
    if (n) { bySpec[name + '/规范/' + (end ? end + '/' : '') + kind] = n; total += n }
  }
  return { bySpec, total }
}
// 答规范上拿不准的：body { context, spec: 哪一样规范, end?: 哪个端（不写是后端）, index: 第几条（从 0 数）, q: 那一条的 q（对一遍，文件改过了就对不上）, text, change? }；
// 写回那一条的 answer 与 answeredAt，别的不碰；答过的再答要带 change，换掉，日志里多记 change 和原来答的；日志的 q 写「规范/<哪一样>/<那一条的 q>」，端的写「规范/<端>/<哪一样>/<那一条的 q>」
function answerInSpec(dir, body, now) {
  const P = project(dir), end = body.end ?? null
  if (!body.context || !P.names.includes(body.context) || !SPEC_KINDS.includes(body.spec)) return { ok: false, error: `没有 ${body.context ?? '?'} 的规范 ${body.spec ?? '?'}` }
  if (end !== null && !P.endsOf(body.context).includes(end)) return { ok: false, error: `上下文「${body.context}」没有「${end}」这个端` }
  if (!body.text) return { ok: false, error: '答案是空的' }
  const p = specPath(P.cx(body.context), end, body.spec)
  if (!exists(p)) return { ok: false, error: `${body.context} 还没有定${end ? end + '的' : ''} ${body.spec}` }
  const data = readJson(p), hit = (data.asks ?? [])[body.index]
  if (!hit || hit.q !== body.q) return { ok: false, error: staleMsg }
  if (hit.answer && !body.change) return { ok: false, error: `这一条已经答过了（${hit.answeredAt ?? ''}）：刷新页面看一眼` }
  const was = hit.answer
  if (was && was === body.text) return { ok: true }
  const w = writerOf(dir, p)
  if (w) return { ok: false, error: lockedMsg(w) }
  hit.answer = body.text; hit.answeredAt = now.slice(0, 10)
  writeJson(p, data)
  appendLog(dir, now, { kind: '答', role: '你', context: body.context, q: `规范/${end ? end + '/' : ''}${body.spec}/${hit.q}`, text: body.text, ...(was ? { change: true, was } : {}) })
  return { ok: true }
}

function answer(dir, body, now) {
  if (body.mockup) return answerInMockup(dir, body, now)
  if (body.spec) return answerInSpec(dir, body, now)
  if (body.module) return answerInModule(dir, body, now)
  const scenePath = path.join(dir, '现场.json'), scene = readJson(scenePath, { now: [], waiting: [] })
  const q = scene.waiting.find((x) => x.id === body.q)
  if (!q) return { ok: false, error: '没有这个问题：' + body.q }
  scene.waiting = scene.waiting.filter((x) => x.id !== body.q)
  writeJson(scenePath, scene)
  appendLog(dir, now, { kind: '答', role: '你', context: q.context, task: q.task, stage: q.stage, q: q.id, text: body.text })
  return { ok: true }
}

// 做不做和先后：工作区根下 做不做和先后.json { items: [{ context, module, goal, decision, order?, upto?, why?, at }] }，整个项目一份，只由人在页面上填，角色只读。
// body { context, module, goal, decision?, order?, upto?, why?, sig? }：module 是模块的名字。
//   upto 是做到哪一轮为止（主线、支线、体验增强里的一个，只有「做」的能写）：人检查过这一轮、说下一轮可以开始，就把它往后改一格
//   decision 是做、不做、再看里的一个。改成「做」的排到「做」的最后一个；改成「不做」「再看」的拿掉它的 order，后面的往前补
//   order 是要排到第几（正整数，只有「做」的能排），「做」的整列重排成 1、2、3…，不留空号、不重号；超出的排到最后
//   why 是人写的一句为什么，空的拿掉
// 只改人动的那一行（和重排的 order），at 记今天。带版本记号：页面打开以后文件被改过的不记，提示刷新。这个文件不受角色写模块文件夹的锁。
// 回 { ok, sig: 写完以后这一版的记号, items: 写完以后的全部行 }：页面接着按不用刷新，带新的 sig 就行
function decideItem(dir, body, now) {
  const file = path.join(dir, DECIDE_FILE)
  let data
  try { data = readJson(file, { items: [] }) } catch (e) { return { ok: false, error: `${DECIDE_FILE} 读不出：${String(e.message).split('\n')[0]}` } }
  if (!Array.isArray(data.items)) data.items = []
  if (body.sig && body.sig !== decisionsSig(data)) return { ok: false, error: staleMsg }
  const P = project(dir)
  if (!P.names.includes(body.context)) return { ok: false, error: `没有上下文「${body.context ?? '?'}」` }
  const mod = body.module
  const th = moduleAt(dir, body.context, mod)
  if (!th) return { ok: false, error: `上下文「${body.context}」里没有模块「${mod ?? '?'}」` }
  const it = itemsOf(th.data).find((x) => x.id === body.goal)
  if (!it) return { ok: false, error: `模块「${mod}」里没有业务事项 ${body.goal ?? '?'}` }
  if (body.decision !== undefined && !DECISIONS.includes(body.decision)) return { ok: false, error: '做不做只有三种：做、不做、再看' }
  if (body.order !== undefined && !(Number.isInteger(body.order) && body.order > 0)) return { ok: false, error: '先后要写一个正整数，1 最先做' }
  const same = (x) => x.context === body.context && x.module === mod && x.goal === body.goal
  let row = data.items.find(same)
  if (!row && body.decision === undefined) return { ok: false, error: `「${it.name}」还没有定做不做：先选做、不做还是再看` }
  const was = row ? { ...row } : null
  const decision = body.decision ?? row.decision
  if (body.order !== undefined && decision !== '做') return { ok: false, error: `「${it.name}」不是「做」的，只有「做」的排先后` }
  if (body.upto !== undefined && !ROUNDS.includes(body.upto)) return { ok: false, error: '做到哪一轮为止只有三种：' + ROUNDS.join('、') }
  if (body.upto !== undefined && decision !== '做') return { ok: false, error: `「${it.name}」不是「做」的，只有「做」的才说做到哪一轮为止` }
  // 「做」的整列，先拿掉这一行，再把它插到该在的位置，重排 1、2、3…
  const doing = data.items.filter((x) => x !== row && x.decision === '做').sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))
  const next = { context: body.context, module: mod, goal: body.goal, decision }
  if (decision === '做') {
    const pos = body.order !== undefined ? Math.min(body.order, doing.length + 1) : was?.decision === '做' && Number.isInteger(was.order) ? Math.min(Math.max(1, was.order), doing.length + 1) : doing.length + 1
    doing.splice(pos - 1, 0, next)
  }
  doing.forEach((x, i) => (x.order = i + 1))
  const why = body.why !== undefined ? String(body.why).trim() : row?.why
  if (why) next.why = why
  const upto = decision === '做' ? body.upto ?? row?.upto : undefined
  if (upto) next.upto = upto
  next.at = now.slice(0, 10)
  // 写回：顺序不动，只换这一行（新的一行放在最后）；别的行只有 order 可能变
  const tidy = (x) => { const { context, module, goal, decision, order, upto, why, at, ...rest } = x; return { context, module, goal, decision, ...(decision === '做' && order !== undefined ? { order } : {}), ...(decision === '做' && upto ? { upto } : {}), ...(why ? { why } : {}), ...(at ? { at } : {}), ...rest } }
  data.items = row ? data.items.map((x) => (x === row ? tidy(next) : x)) : [...data.items, tidy(next)]
  writeJson(file, data)
  const placed = data.items.find(same)
  appendLog(dir, now, { kind: '做不做', role: '你', context: body.context, text: body.upto !== undefined && body.decision === undefined && body.order === undefined ? `「${it.name}」：做到${placed.upto}为止` : `「${it.name}」：${placed.decision}${placed.decision === '做' ? '，排第 ' + placed.order : placed.why ? '（' + placed.why + '）' : ''}` })
  return { ok: true, sig: decisionsSig(data), items: data.items }
}

// 全局结构是项目根那一份，不带上下文
const globalSpecPath = (dir) => path.join(dir, '代码', '规范', '全局结构.json')

// 模块上的留言：人在业务页上指着一处留的话，写在 业务/模块/<模块>/问题/留言.json 的 comments 里（动作叫「模块留言」）。
// body { context, module, op: 'add' | 'edit' | 'del', id?, about?, text? }。add 起一个新的号；edit 改那句话，已经处理过的改了以后算要再处理一遍（again）；del 拿掉这一条。
// 指挥替人或者角色记的那一条带 from（谁说的），人在页面上照样能改、能删，改的时候 from 留着。
// 角色处理完往这一条上写 done { at, say }。没处理的全留；处理过的只留最近 100 条，再多就把最早处理的拿掉
const commentOpen = (c) => !c.done || !!c.again
const COMMENT_KEEP = 100
const nextCommentId = (list) => 'cm-' + (Math.max(0, ...list.map((x) => parseInt(String(x.id ?? '').replace(/\D/g, ''), 10) || 0)) + 1)
const trimDone = (list) => {
  const done = list.filter((c) => !commentOpen(c)).sort((a, b) => String(a.done.at ?? '').localeCompare(String(b.done.at ?? '')))
  const drop = new Set(done.slice(0, Math.max(0, done.length - COMMENT_KEEP)))
  return list.filter((c) => !drop.has(c))
}
function commentInModule(dir, body, now) {
  const t = moduleAt(dir, body.context, body.module)
  if (!t) return { ok: false, error: `没有 ${body.context ?? '?'} 模块「${body.module}」的业务` }
  const w = writerOf(dir, t.lock) ?? writerOf(dir, t.commentFile)
  if (w) return { ok: false, error: lockedMsg(w) }
  const data = readJson(t.commentFile, { comments: [] }); data.comments ??= []
  const text = String(body.text ?? '').trim()
  let hit
  if (body.op === 'add') {
    if (!text) return { ok: false, error: '留言是空的' }
    if (!body.about || typeof body.about !== 'object') return { ok: false, error: '要说这条留言指着哪一处' }
    // 指着整个模块的写 { module: true }
    hit = { id: nextCommentId(data.comments), about: body.about, text, at: now }
    data.comments.push(hit)
  } else {
    hit = data.comments.find((x) => x.id === body.id)
    if (!hit) return { ok: false, error: `没有留言 ${body.id ?? '?'}：刷新页面看一眼` }
    if (body.op === 'edit') {
      if (!text) return { ok: false, error: '留言是空的' }
      hit.text = text; hit.edited = now
      if (hit.done) hit.again = now
    } else if (body.op === 'del') data.comments = data.comments.filter((x) => x !== hit)
    else return { ok: false, error: '没有这种做法：' + body.op }
  }
  data.comments = trimDone(data.comments)
  writeJson(t.commentFile, data)
  appendLog(dir, now, { kind: '留言', role: '你', context: body.context, q: `module/${body.module}/${hit.id}`, text: (body.op === 'del' ? '删掉了：' : body.op === 'edit' ? '改成：' : '') + hit.text })
  return { ok: true, id: hit.id }
}
// 指挥替人或者别的角色记一条留言（tools/scene.js note 调它）：{ context, module, text, about?, from? }。
// about 不写指着整个模块；写目的号（g-1.2）指着那一句；写约束号（g-1.3/c1）指着那条约束；写命令、查询、响应、定时任务、行为、领域服务的号指着那一样。号在模块里找不到的不记。
// from 不写算「你」。模块正被一个角色写着的，不记。日志记一条「留言」，role 是指挥
function noteInModule(dir, body, now) {
  const t = moduleAt(dir, body.context, body.module)
  if (!t) return { ok: false, error: `上下文「${body.context ?? '?'}」里没有模块「${body.module ?? '?'}」` }
  const w = writerOf(dir, t.lock) ?? writerOf(dir, t.commentFile)
  if (w) return { ok: false, error: `${w.role}正在改这个模块，等它交回再记` }
  const text = String(body.text ?? '').trim()
  if (!text) return { ok: false, error: '留言是空的' }
  let about = { module: true }
  if (body.about) {
    const no = String(body.about), d = t.data, ids = new Set(), cons = new Set()
    ;(function walk(l) { for (const g of Array.isArray(l) ? l : []) if (g && typeof g === 'object') { if (g.id) ids.add(g.id); for (const c of Array.isArray(g.constraints) ? g.constraints : []) if (c?.id) cons.add(c.id); walk(g['sub-goals']) } })(d.goals)
    const acts = new Set([...['commands', 'queries', 'handlers', 'scheduled-sys-jobs'].flatMap((k) => (Array.isArray(d[k]) ? d[k] : []).map((x) => x?.id)), ...(d.members ?? []).flatMap((m) => (m?.behaviors ?? []).map((b) => b?.id)), ...(d.services ?? []).map((s) => s?.id)].filter(Boolean))
    if (no.includes('/')) { if (!cons.has(no)) return { ok: false, error: `模块「${body.module}」里没有约束 ${no}` }; about = { constraint: no } }
    else if (/^g-/.test(no)) { if (!ids.has(no)) return { ok: false, error: `模块「${body.module}」的树上没有 ${no}` }; about = { goal: no } }
    else { if (!acts.has(no)) return { ok: false, error: `模块「${body.module}」里没有号是 ${no} 的命令、查询、响应、定时任务、行为或者领域服务` }; about = { in: no } }
  }
  const data = readJson(t.commentFile, { comments: [] }); data.comments ??= []
  const hit = { id: nextCommentId(data.comments), about, text, at: now, from: String(body.from ?? '').trim() || '你' }
  data.comments.push(hit)
  data.comments = trimDone(data.comments)
  writeJson(t.commentFile, data)
  appendLog(dir, now, { kind: '留言', role: '指挥', context: body.context, q: `module/${body.module}/${hit.id}`, text })
  return { ok: true, id: hit.id, about }
}
// 界面上指着一屏的留言：人在界面页上对着一屏留的话，写在 界面/<模块>/<号>/留言.json 的 comments 里，一条 { id, screen, text, at, edited?, done?: { at, say }, again? }。
// body { context, mockup: '<模块>/<号>', screen, op: 'add' | 'edit' | 'del', id?, text? }。和模块上的留言一样：改一条处理过的算要再处理；处理过的只留最近 100 条。
// 角色正在改这一份小样时不记（和定下、答一样）；UI 设计处理完往这一条上写 done { at, say }
const screenNotesFile = (folder) => path.join(folder, '留言.json')
function commentOnScreen(dir, body, now) {
  const f = mockupFile(dir, body); if (f.error) return { ok: false, error: f.error }
  const file = screenNotesFile(f.folder)
  const w = writerOf(dir, f.p) ?? writerOf(dir, path.join(f.folder, '_'))
  if (w) return { ok: false, error: lockedMsg(w) }
  const data = readJson(file, { comments: [] }); data.comments ??= []
  const text = String(body.text ?? '').trim()
  let hit
  if (body.op === 'add') {
    if (!text) return { ok: false, error: '留言是空的' }
    const sc = (readJson(f.p).views ?? []).flatMap((v) => v.screens ?? []).find((s) => s.id === body.screen)
    if (!sc) return { ok: false, error: `${body.mockup} 里没有屏 ${body.screen ?? '?'}` }
    hit = { id: nextCommentId(data.comments), screen: sc.id, text, at: now }
    data.comments.push(hit)
  } else {
    hit = data.comments.find((x) => x.id === body.id)
    if (!hit) return { ok: false, error: `没有留言 ${body.id ?? '?'}：刷新页面看一眼` }
    if (body.op === 'edit') {
      if (!text) return { ok: false, error: '留言是空的' }
      hit.text = text; hit.edited = now
      if (hit.done) hit.again = now
    } else if (body.op === 'del') data.comments = data.comments.filter((x) => x !== hit)
    else return { ok: false, error: '没有这种做法：' + body.op }
  }
  data.comments = trimDone(data.comments)
  writeJson(file, data)
  appendLog(dir, now, { kind: '留言', role: '你', context: body.context, task: f.key, q: `ui/${body.mockup}/${hit.screen}/${hit.id}`, text: (body.op === 'del' ? '删掉了：' : body.op === 'edit' ? '改成：' : '') + hit.text })
  return { ok: true, id: hit.id }
}
// 各模块上、各小样上还没处理的留言：scene.js notes / pending 用。小样上的带 screen（<模块>/<号>/<屏 id>）和 file
function pendingComments(dir) {
  const P = project(dir), out = []
  for (const name of P.names) for (const { module: m, data } of modules(path.join(P.cx(name), '业务')))
    for (const c of (data.comments ?? []).filter(commentOpen)) out.push({ context: name, module: m, title: data.title ?? m, id: c.id, about: c.about ?? null, text: c.text, at: c.at, again: !!c.again, ...(c.from ? { from: c.from } : {}) })
  for (const name of P.names) for (const m of mockupsIn(path.join(P.cx(name), '界面'))) {
    const list = tryJson(screenNotesFile(m.folder), { comments: [] })?.comments
    for (const c of (Array.isArray(list) ? list : []).filter(commentOpen)) out.push({ context: name, module: m.module, title: m.mockup, id: c.id, screen: m.mockup + '/' + c.screen, file: `界面/${m.mockup}/留言.json`, text: c.text, at: c.at, again: !!c.again })
  }
  return out
}

const ACTIONS = { '定下': decide, '答': answer, '模块留言': commentInModule, '界面留言': commentOnScreen, '做不做': decideItem }
function applyAction(dir, action, body, opts = {}) {
  const fn = ACTIONS[action]; if (!fn) throw new Error('没有这个动作：' + action)
  return fn(dir, body, opts.now ?? localNow())
}

// 各上下文的原型：上下文/<名>/代码/原型.json，没有这份就是还没有原型；顶栏的「原型」入口用。
// 一个地址的写 { url, start, note? }；几个端各起各的写 { ends: { <端>: { url, start, note? } } }，一个端一项（交回的每一项多 end）
function prototypes(dir) {
  const P = project(dir)
  return P.names.flatMap((name) => {
    const p = readJson(path.join(P.cx(name), '代码', '原型.json'), null)
    const one = (x, end) => (x && typeof x === 'object' && typeof x.url === 'string' && x.url ? [{ context: name, ...(end ? { end } : {}), url: x.url, start: x.start ?? '', note: x.note ?? '' }] : [])
    const ends = p?.ends && typeof p.ends === 'object' && !Array.isArray(p.ends) ? Object.entries(p.ends).flatMap(([end, x]) => one(x, end)) : []
    return [...one(p), ...ends]
  })
}

module.exports = { modules, namesIn, namesFor, ctxOf, namesPath, coreOf, kernelOf, mapOf, codeMap, moduleCard, pageData, pageDataKept, codeText, applyAction, localNow, prototypes, pendingDecisions, pendingComments, writerOf, workIndex, noteInModule, mockupsIn, project, OldLayoutError, DECIDE_FILE, DECISIONS, SPEC_KINDS }
