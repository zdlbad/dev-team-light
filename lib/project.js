// 项目目录 ⇄ 四页要的数据。pageData 把文件读成页面里那几个常量；applyAction 把「定下」「答」「主题留言」「做不做」写回文件。
// 哪个常量对应哪个文件，写在各份小样 <script> 开头的头注释里，每一项的意思写在下面算它的那个函数前面。这里只做搬运和推导，不改形状。
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { itemsOf, unitTarget, targetOf, linkCode, CORE, UNIT_KINDS } = require('./target.js')
const { listRoutes } = require('./gantt.js')
const layout = require('./layout.js')

const ROOT = path.resolve(__dirname, '..')
// 四个阶段：业务、架构、界面、编码。派工书、现场、日志里的 stage 是其中一个（树上的 stage: true 是段，是另一回事）
const STAGES = ['业务', '架构', '界面', '编码']

// 这一版的记号：页面打开时带出去，人按「定下」、答问题、填做不做时带回来；和文件现在的对不上就不记（页面开着的时候文件改过了）。只在按的那一下比，不存进文件
const sigOf = (...parts) => crypto.createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 12)
// 屏的记号：屏的内容加它的小样文件；定下的日期、问题的答案不算（这两样是人自己按出来的），工作台推出来的 stepTitle 这几栏也不算。
// folder 是屏的小样所在的文件夹 界面/<主题>/<号>/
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
// 业务的概念文件：概念/<主题>.json 一个主题一份；分了子主题的主题另有 概念/<主题>/<子主题>.json，名字写成「主题/子主题」
const conceptFiles = (b) => { const d = path.join(b, '概念'); return [...listJson(d), ...listDirs(d).flatMap((t) => listJson(path.join(d, t)).map((x) => ({ ...x, name: t + '/' + x.name })))] }
// 一个上下文的业务文件照问题、答案两个文件夹摆（路径在 lib/layout.js）：问题/<主题>/ 里是主题、问题空间解构、mapping、待定（和人留言写出来的 留言.json），
// 答案/应用层/<主题>.json 是这个主题的命令、查询、响应、定时任务、事件，答案/领域核心/ 里的成员、领域服务和行为产生的事件（事件.json）属于整个上下文。
// 新写法的主题合成一份读出来（原来一个主题六样东西的样子，页面和 lib/target.js 照它算），带 folder: true，待定（待定.json 的 asks）放在 asks 里；
// 合成的那一份里 events 是主题自己的事件后面接上它用到的领域核心的事件（带 core: true，by 是这个主题里发出它的那几条，见 lib/layout.js 的 eventsUsedBy）；
// 合成的那一份里 members、services 只放这个主题用到的（经 mapping 和它的命令、查询、响应、定时任务的步骤用到的，见 lib/layout.js 的 usedBy），整个上下文的在 core。
// 合成的那一份里 perm 是整个上下文的权限表（答案/权限.json）里这个主题的那几行 [{ id, roles, note? }]，照表里的先后；页面拿它说一条命令、查询许哪几个角色做，
// 权限表里没有的照旧看命令、查询上写着的 who（过渡期，搬完以后命令上不再写）。权限表读不出、形状不对的当成没有，检查工具另报
// 旧写法：一个主题一个文件 模块业务/<主题>.json，原样读出来，只给旧写法的那份只读页面看。同一个主题两样都有的，认新写法的。
// file 是人答待定时写回去的那一份（新写法是 问题/<主题>/待定.json），lock 是看角色是不是正在改它时拿去比的路径（新写法是 问题/<主题>/ 这个文件夹）
const QUESTION_PARTS = ['主题', '问题空间解构', 'mapping']
const THEME_EMPTY = () => ({ goals: [], commands: [], queries: [], handlers: [], 'scheduled-sys-jobs': [], events: [], members: [], services: [], mapping: { goals: [], constraints: [] } })
// 整个上下文的领域核心：答案/领域核心/ 下一个根成员一个文件，领域服务.json 里是领域服务，事件.json 里是行为产生的事件。回 { members, services, events }
function coreOf(b) {
  const L = layout.at(b)
  const members = listJson(L.core).filter((x) => layout.isMemberFile(x.name + '.json')).map((x) => x.data).filter((m) => m && typeof m === 'object')
  return { members, services: readJson(L.services, {}).services ?? [], events: readJson(L.events, {}).events ?? [] }
}
// 权限表：整个上下文一份。回 { <主题号>: [{ id, roles, note? }] }，读不出、形状不对的当成空的
function permOf(b) {
  let j = null; try { j = readJson(layout.at(b).perm, null) } catch {}
  const by = {}
  for (const x of Array.isArray(j?.items) ? j.items : []) if (x && typeof x === 'object' && typeof x.topic === 'string' && typeof x.id === 'string') {
    const { topic, ...row } = x
    ;(by[topic] ??= []).push({ ...row, roles: Array.isArray(row.roles) ? row.roles.filter((r) => typeof r === 'string' && r.trim()) : [] })
  }
  return by
}
function themes(b) {
  const out = []
  const core = coreOf(b), perm = permOf(b)
  for (const topic of layout.topicsIn(b, listDirs)) {
    const d = layout.themeDir(b, topic)
    const data = { topic, folder: true, ...THEME_EMPTY() }
    for (const k of QUESTION_PARTS) Object.assign(data, readJson(path.join(d, k + '.json'), {}))
    Object.assign(data, readJson(layout.appFile(b, topic), {}))
    data.mapping = { goals: [], constraints: [], ...(data.mapping ?? {}) }
    const askFile = path.join(d, '待定.json')
    data.asks = readJson(askFile, {}).asks ?? []
    // 留言：人在页面上指着一处留的话（指挥也能替人或者角色记一条，带 from），留言.json，可以没有
    const commentFile = path.join(d, '留言.json')
    data.comments = readJson(commentFile, {}).comments ?? []
    // 这个主题用到的成员和领域服务（这一趟页面上「主题手里的成员」照它算）；顺序照领域核心里的
    const used = layout.usedBy(data, core)
    data.members = core.members.filter((m) => used.members.has(m.name))
    data.services = core.services.filter((s) => s && used.services.has(s.id))
    data.events = [...(Array.isArray(data.events) ? data.events : []), ...layout.eventsUsedBy(data, core, used)]
    data.perm = perm[topic] ?? []
    out.push({ topic, data, folder: true, file: askFile, commentFile, lock: d, core })
  }
  for (const { name: topic, data } of listJson(path.join(b, '模块业务'))) if (!out.some((x) => x.topic === topic)) out.push({ topic, data, folder: false, file: path.join(b, '模块业务', topic + '.json'), lock: path.join(b, '模块业务', topic + '.json') })
  return out.sort((x, y) => (x.topic < y.topic ? -1 : x.topic > y.topic ? 1 : 0))
}
// 新写法的主题没有概念文件，它的概念是成员文件里的根成员和它们装着的实体、值对象。别处要「这个上下文有哪些业务概念」的（用了共享内核的哪些概念、哪个概念模型里还没有、哪些主题写了业务），
// 新写法的主题照成员算一份概念文件的样子给它：只有名字和定义，图上的线由业务页自己照成员算
const themeConcepts = (b) => themes(b).filter((t) => t.folder && !exists(path.join(b, '概念', t.topic + '.json'))).map((t) => ({ name: t.topic, derived: true,
  data: { topic: t.topic, title: t.data.title, concepts: (t.data.members ?? []).flatMap((m) => [m, ...(m.children ?? [])]).filter((x) => x?.name).map((x) => ({ id: x.name, title: x.name, definition: x.note ?? '' })), external: [], edges: [] } }))
const conceptsAll = (b) => [...conceptFiles(b), ...themeConcepts(b)]
// 架构角色起的英文名（名字文件）：模型/领域核心/名字.json 整个上下文一份（模块、成员、领域服务、领域层的错误、端口），模型/<主题>/名字.json 一个主题一份（主题的文件夹、事项、段、命令和查询、事件、应用层的错误）。
// cx 是上下文的文件夹，topics 是新写法主题的号；read 是读一份 JSON 的函数（读不出的怎么办由调的人定）。回 { core, topics: { 主题号: 那一份 } }，没有的是 null
const namesPath = (cx, scope) => path.join(cx, '模型', scope, '名字.json')
function namesIn(cx, topics, read = readJson) { const by = {}; for (const t of topics) by[t] = read(namesPath(cx, t), null); return { core: read(namesPath(cx, CORE), null), topics: by } }
// 算一个主题的目标代码结构时交给 lib/target.js 的那一份 { core, topic, others }
const namesFor = (all, topic) => ({ core: all.core, topic: all.topics[topic] ?? null, others: all.topics })
// 整个上下文（lib/target.js 的 targetOf 要的 ctx）：领域核心里全部的成员、领域服务，和每个新写法主题合成的那一份。ts 是 themes() 里新写法的那几个
const ctxOf = (name, ts, core) => ({ name, members: core.members, services: core.services, events: core.events ?? [], topics: ts.map(({ topic, data }) => ({ topic, title: data.title ?? topic, data })) })
// 新写法的主题里，一个号指的是什么：界面的屏（step）、模型的 trace 指着它，页面念出来用。
// 回 { <主题号>: { title, at: { <号>: { kind, text, item? } } } }：目的号——树上写了谁来办（who，一个角色或者几个角色的一列）的一步，kind 是「步」，带它所在的业务事项的名字；
// 别的目的 kind 是「目的」；命令、查询的号 kind 是「命令」「查询」。text 是那一句目的，或者命令、查询的名字
function themeIndex(b) {
  const out = {}
  for (const t of themes(b).filter((x) => x.folder)) {
    const at = {}, d = t.data
    const walkGoals = (list, item) => { for (const g of Array.isArray(list) ? list : []) if (g && typeof g === 'object') { const it = item ?? (g.name ?? g.desc ?? g.id); if (g.id) at[g.id] = (Array.isArray(g.who) ? g.who : [g.who]).some((w) => typeof w === 'string' && w.trim()) ? { kind: '步', text: g.desc ?? '', item: it } : { kind: '目的', text: g.desc ?? '' }; walkGoals(g['sub-goals'], it) } }
    walkGoals(d.goals, null)
    for (const [key, kind] of [['commands', '命令'], ['queries', '查询']]) for (const x of Array.isArray(d[key]) ? d[key] : []) if (x?.id) at[x.id] = { kind, text: x.name ?? x.id }
    out[t.topic] = { title: d.title ?? t.topic, at }
  }
  return out
}

const pad = (n) => String(n).padStart(2, '0')
const localNow = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`

function project(dir) {
  const pj = readJson(path.join(dir, '项目.json'), { name: path.basename(dir), contexts: [], kernel: { concepts: [] } })
  const names = pj.contexts.map((c) => c.name)
  return { pj, names, contexts: [...names, '共享内核'], cx: (name) => path.join(dir, '上下文', name) }
}

// ---------- 界面的小样在哪 ----------
// 一个派活的单位一份 上下文/<名>/界面/<主题>/<号>.json，屏的小样在同级的文件夹 界面/<主题>/<号>/。mockup 是它相对 界面/ 的路径去掉 .json，写成「<主题>/<号>」。
// 直接放在 界面/ 下面的 json 不是一份小样，不读（检查工具提醒它要放进主题的文件夹）
function mockupsIn(uiDir) {
  const out = []
  for (const topic of listDirs(uiDir)) {
    for (const { name: goal, data } of listJson(path.join(uiDir, topic))) out.push({ topic, goal, mockup: topic + '/' + goal, data, file: path.join(uiDir, topic, goal + '.json'), folder: path.join(uiDir, topic, goal) })
  }
  return out
}

// ---------- 业务事项、派活的单位、做不做和先后、进度 ----------
// 键：派活的单位、业务事项都是「<上下文>/<主题>/<号>」，主题是「<上下文>/<主题>」。没有分段的事项，事项的键和它那一个派活的单位的键一样；
// 分了段的事项下面有不在哪一段里的几句的，那几句合起来的派活的单位也用事项的键
const DECIDE_FILE = '做不做和先后.json'
const DECISIONS = ['做', '不做', '再看']
const decisionsOf = (dir) => { const d = tryJson(path.join(dir, DECIDE_FILE), { items: [] }); return { items: Array.isArray(d?.items) ? d.items.filter((x) => x && typeof x === 'object') : [] } }
const decisionsSig = (data) => sigOf(data.items ?? [])
// 业务建模以前叫业务，架构以前叫建模；老日志里记的角色还是「业务」「建模」，新旧两个名字都认。项目管理、指挥的派出不算哪一个阶段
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
//   themes：键「<上下文>/<主题>」→ { context, topic, title }
//   items：一个业务事项一项 { key, context, topic, topicTitle, goal, name, desc, listed, units: [派活的单位的键], decision?, order?, why?, at? }，照上下文、主题、树上的先后
//   units：键 → { key, context, topic, topicTitle, goal（号）, item（事项的号）, itemName, itemKey, kind（段、事项）, name, whole?, label, mockup: { total, decided } | null, progress }
// 四个阶段怎么算，见下面 progressOf 前的说明
function workIndex(dir, P = project(dir), trail = trailOf(dir)) {
  const decisions = decisionsOf(dir).items
  const out = { themes: {}, items: [], units: {} }
  for (const cx of P.names) {
    const c = P.cx(cx), b = path.join(c, '业务')
    const mockups = mockupsIn(path.join(c, '界面'))
    const ts = themes(b).filter((x) => x.folder), all = namesIn(c, ts.map((x) => x.topic), tryJson), ctx = ts.length ? ctxOf(cx, ts, ts[0].core) : null
    for (const th of ts) {
      const t = th.data, topic = th.topic, title = t.title ?? topic, tkey = cx + '/' + topic
      out.themes[tkey] = { context: cx, topic, title }
      // 架构：照名字文件（领域核心那一份和这个主题那一份）算这个主题里每个派活的单位还有几样没起名；两份都没有的不算起了名。业务文件写坏了算不出来的，当成没起名
      const names = namesFor(all, topic)
      let T = null; try { T = targetOf(t, names, ctx) } catch { T = null }
      for (const it of itemsOf(t)) {
        const ikey = tkey + '/' + it.id, dec = decisions.find((x) => x.context === cx && x.topic === topic && x.goal === it.id)
        out.items.push({ key: ikey, context: cx, topic, topicTitle: title, goal: it.id, name: it.name, desc: it.desc, listed: it.listed, units: it.units.map((u) => tkey + '/' + u.id),
          ...(dec ? { decision: dec.decision, ...(dec.order !== undefined ? { order: dec.order } : {}), ...(dec.why ? { why: dec.why } : {}), ...(dec.at ? { at: dec.at } : {}) } : {}) })
        for (const u of it.units) {
          const key = tkey + '/' + u.id, m = mockups.find((x) => x.topic === topic && x.goal === u.id)
          const scs = m ? (m.data?.views ?? []).flatMap((v) => v.screens ?? []) : []
          let unnamed = null; if (T && (names.core || names.topic)) { try { unnamed = unitTarget(t, T, names, u.id).unnamed } catch { unnamed = null } }
          const unit = { key, context: cx, topic, topicTitle: title, goal: u.id, item: it.id, itemName: it.name, itemKey: ikey, kind: u.kind, name: u.name, ...(u.whole ? { whole: true } : {}),
            label: u.whole ? `${title} › ${it.name}` : `${title} › ${it.name} › ${u.name}`, mockup: m ? { total: scs.length, decided: scs.filter((s) => s.decidedAt).length } : null }
          unit.progress = progressOf(unit, unnamed, trail)
          out.units[key] = unit
        }
      }
    }
  }
  return out
}

// 一个派活的单位 U（所在事项 I、所在主题 T）四个阶段到哪了，不用谁去填，从树、名字文件、小样、现场和日志算。每个阶段是 done（做完）、doing（在做）、todo（没到）：
//   业务  做完：I 已经往下写了（不是只列了的；有派活的单位的事项都是），而且现场上没有业务建模正为 I 或者 U 干；在做：现场上业务建模正为 I 或者 U 干
//   架构  做完：U 要写的那几样（连模块的名字）在名字文件里都起了名（照 lib/target.js 的 unitTarget 筛出来的那一份；领域核心那一份和 T 那一份都没有的不算）；在做：现场上架构正为 T 干，或者还有没起名的、架构为 T 派出过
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
    const CONCEPTS = {}
    for (const { name: id, data } of conceptFiles(b)) CONCEPTS[id] = data
    BIZ[name] = {
      MAP: readJson(layout.at(b).map, { topics: [], edges: [] }),
      CONCEPTS,
      // ROUTES：存着的路线（业务/问题/路线/<名字>.json），业务页左边栏最下面「路线甘特图」一组一份一行；图由工作台照现在的树现出（lib/gantt.js）
      ROUTES: listRoutes(b),
      // FLOWS：旧写法的流程文件（业务/流程/<流程名>.json）。业务页不再画它，只读给旁边旧写法的只读页面看；上面的规则和问题页面上不答
      FLOWS: listJson(path.join(b, '流程')).map(({ name: file, data }) => ({ ...data, file: data.file ?? file })),
      // 模块业务：一个主题一份，键是主题号；新写法的（问题/<主题>/ 加上它的应用层和用到的领域核心）合成一份、带 folder: true，旧写法的原样；待定带上这一版的记号（答过的也带，人改答案时用）
      MODULES: Object.fromEntries(themes(b).map(({ topic, data, lock }) => {
        for (const a of data.asks ?? []) a.sig = askSig(['module', topic], a)
        const locked = writerOf(dir, lock)
        return [topic, { ...data, ...(locked ? { locked } : {}) }]
      })) }
  }
  // 兼容：MAP/CONCEPTS/FLOWS 仍给第一个有业务的上下文的（旧写法的只读页面还用）
  const first = Object.values(BIZ)[0] ?? { MAP: { topics: [], edges: [] }, CONCEPTS: {}, FLOWS: [] }
  const W = workIndex(dir, P)
  // OPEN：新写法的主题没答的待定条数（键 <上下文>/module/<主题>），业务页「业务」一栏主题那一行后面的条数用
  // DECISIONS：做不做和先后的表（所有上下文、所有主题的业务事项一行一个）和这一版的记号；业务页「业务」树上事项那一行的标记也照它
  return { CONTEXTS: P.contexts, BIZ, ...first, ...contextMap(dir, P, W), OPEN: openInThemes(dir, P).byTheme, OPENC: openInThemes(dir, P).byComment, DECISIONS: decisionTable(dir, W) }
}
// 做不做和先后的表：一个业务事项一行。「做」的照 order 排在最上面，后面是还没定的、再看的、不做的；同一组里照上下文、主题、树上的先后
function decisionTable(dir, W) {
  const rank = (r) => (r.decision === '做' ? 0 : r.decision === undefined ? 1 : r.decision === '再看' ? 2 : 3)
  const rows = W.items.map((it, i) => ({ ...it, i })).sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? (a.order ?? Infinity) - (b.order ?? Infinity) : 0) || a.i - b.i)
    .map(({ i, units, ...r }) => ({ ...r, decision: r.decision ?? null }))
  return { sig: decisionsSig(decisionsOf(dir)), rows }
}

// 架构和编码到哪一步：新写法的主题里几个起了英文名（领域核心那一份和这个主题那一份都有）；起了名的那几份，目标代码结构里要有的几样里，代码里有了几样（照对照认的，位置不对、散在几处的也算有）。
// 上下文一层的那几样（领域层、端口、对外的入口）每个主题都看得到，只数一次
function codeProgress(cx, b, name) {
  const map = readJson(path.join(cx, '代码', '对照.json'), null)
  const ts = themes(b).filter((t) => t.folder), all = namesIn(cx, ts.map((x) => x.topic)), ctx = ts.length ? ctxOf(name, ts, ts[0].core) : null
  let named = 0, units = 0, inCode = 0, coreDone = false
  for (const { topic, data } of ts) {
    const names = namesFor(all, topic)
    if (names.core && names.topic) named++
    if (!names.core && !names.topic) continue
    const T = targetOf(data, names, ctx); linkCode(T, topic, map)
    const want = new Set([...(names.topic ? [topic] : []), ...(names.core && !coreDone ? [CORE] : [])]); coreDone ||= !!names.core
    ;(function each(n) { if (UNIT_KINDS.includes(n.kind) && want.has(n.of)) { units++; if (['ok', 'split', 'misplaced'].includes(n.st)) inCode++ } n.kids.forEach(each) })(T.mid)
  }
  return { named, units, inCode }
}
// 上下文地图（业务页里项目级的那一页）：项目.json、上下文图.json，加数出来的「用了共享内核什么」「到哪一步」。
// 到哪一步的「事项」：这个上下文里定了做的业务事项几个、其中做完几个（total 是 0 的页面写「—」）
function contextMap(dir, P, W = workIndex(dir, P)) {
  const kernel = P.pj.kernel?.concepts ?? []
  const USES = {}, PROGRESS = {}
  for (const c of P.pj.contexts) {
    const b = path.join(P.cx(c.name), '业务')
    const conceptText = conceptsAll(b).map((x) => JSON.stringify(x.data)).join('\n')
    USES[c.id] = kernel.filter((name) => conceptText.includes(name))
    const map = readJson(layout.at(b).map, { topics: [] })
    const written = new Set(themes(b).filter((t) => t.folder).map((t) => t.topic))
    const topicsWithConcept = map.topics.filter((t) => exists(path.join(b, '概念', t.id + '.json')) || written.has(t.id))
    const code = codeProgress(P.cx(c.name), b, c.name)
    const todo = W.items.filter((it) => it.context === c.name && it.decision === '做')
    PROGRESS[c.id] = {
      '事项': { total: todo.length, done: todo.filter((it) => itemDone(it, W)).length },
      '业务': { total: map.topics.length, done: topicsWithConcept.length, unit: '主题' },
      '架构': { total: written.size, done: code.named, unit: '主题起了名' },
      '编码': { total: code.units, done: code.inCode, unit: '样在代码里' } }
  }
  return { PROJECT: P.pj, EDGES: readJson(path.join(dir, '上下文图.json'), { edges: [] }).edges, USES, PROGRESS }
}

// 规范不用人按「定下」：上面没有挂着的待定项就算定了。老文件里的 decidedAt、decidedSig 照原样留着，页面不看
const readSpec = (p) => readJson(p, null)

// 现有的代码在哪：对照的 base 是文件路径从哪算起，从工作区的根算起（代码在项目自己的代码库里时，比如 ../packages）；不写就是 上下文/<名>/代码
const codeBase = (dir, cx, map) => (map?.base ? path.resolve(dir, map.base) : path.join(cx, '代码'))
// 一个文件的全文，页面点开文件时来取。只给这个上下文对照里列着的文件，别的路径一律不给
function codeText(dir, cxName, file) {
  const P = project(dir)
  if (!P.names.includes(cxName)) return null
  const cx = P.cx(cxName), map = readJson(path.join(cx, '代码', '对照.json'), null)
  if (!map || !(map.files ?? []).some((f) => f.path === file)) return null
  const p = path.join(codeBase(dir, cx, map), file)
  return exists(p) ? readText(p) : null
}

// 等你定：只有界面的小样要人按「定下」，这里一个派活的单位一行，列还有屏没定下的；首页和 scene.js pending 共用
// { page, title, hash, ref, note }：title 是「主题名 › 事项名 › 段名」，ref 是派活的单位的键（只作佐证），hash 是界面页上第一屏没定的地址
function pendingDecisions(dir, P = project(dir), W = null) {
  const out = []
  for (const name of P.names) for (const m of mockupsIn(path.join(P.cx(name), '界面'))) {
    const key = name + '/' + m.mockup, scs = (m.data?.views ?? []).flatMap((v) => v.screens ?? []), left = scs.filter((sc) => !sc.decidedAt)
    if (!left.length) continue
    W ??= workIndex(dir, P)
    const u = W.units[key]
    out.push({ page: '界面', title: u?.label ?? `${W.themes[name + '/' + m.topic]?.title ?? m.topic} › ${m.goal}`, hash: `${key}/${left[0].id}`, ref: key, note: `${left.length} / ${scs.length} 屏没定` })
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
  // PAGE_ASKS：问题留在各自页上、在那一页上答的，这里只给条数（业务的记在主题的待定文件里，UI 设计的挂在小样那一屏上，软件工程师的记在规范文件的 asks 里）
  // DECIDES：等你定的，一个派活的单位一行
  // TASKS：现场、日志里 task 写的键 → 它是什么、念出来怎么写、四个阶段到哪了；PROGRESS：进度那一块（只列定了做的业务事项，照先后）；BY_CONTEXT：左边栏每个上下文定了做的派活的单位做完几个
  // PROJECTS：工作台开着的所有项目一项一段，左边栏最上面「所有项目」那一张表
  return { CONTEXTS: P.contexts, NOW_TS: now, SCENE: { ...scene, today }, RECENT, DECIDES: pendingDecisions(dir, P, W), PAGE_ASKS: { '业务': openInThemes(dir, P).total, '界面': openInMockups(dir, P).total, '架构与代码': openInSpecs(dir, P).total },
    TASKS: tasksIndex(W), PROGRESS: progressBlock(W, dir), BY_CONTEXT: byContext(P, W), PROJECTS: allProjects(opts.dirs ?? [dir], opts, dir, W) }
}
// 键 → 念出来的样子。主题的键 kind 是「主题」；事项的键 kind 是「事项」，带 item 和 units（它的派活的单位的键）；段的键 kind 是「段」。
// 是派活的单位的（段，没有分段的事项，分了段的事项里不在哪一段里的几句），带 unit：{ kind, name, whole?, label, progress }。
// 事项的键和派活的单位的键是同一个时（没有分段的事项、不在哪一段里的几句），这一项既有 item 又有 unit：业务建模的活念 label，UI 设计、软件工程师的活念 unit.label
function tasksIndex(W) {
  const out = {}
  for (const [k, t] of Object.entries(W.themes)) out[k] = { kind: '主题', context: t.context, topic: t.topic, topicTitle: t.title, label: t.title }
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
    return { key: it.key, context: it.context, topic: it.topic, topicTitle: it.topicTitle, goal: it.goal, name: it.name, desc: it.desc, listed: it.listed, order: it.order ?? null, ...(it.why ? { why: it.why } : {}), units, unitsDone: units.filter((u) => u.done).length, unitsTotal: units.length, done: itemDone(it, W) }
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
// contexts 一个上下文一小节，列它定了做的业务事项（照 order）、每个做完几段 / 几段
function allProjects(dirs, opts, self, selfW) {
  return dirs.map((d) => {
    const P = project(d), W = path.resolve(d) === path.resolve(self) ? selfW : workIndex(d, P)
    const scene = tryJson(path.join(d, '现场.json'), { now: [], waiting: [] }), now = Array.isArray(scene.now) ? scene.now : []
    const todo = W.items.filter((it) => it.decision === '做').sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))
    const waiting = (scene.waiting ?? []).length, pageAsks = openInThemes(d, P).total + openInMockups(d, P).total + openInSpecs(d, P).total
    return { dir: path.basename(path.resolve(d)), name: P.pj.name, now: now.map((n) => ({ role: n.role, context: n.context ?? null, task: n.task ?? null, step: n.step ?? '', since: n.since ?? '' })),
      waiting, pageAsks, itemsTotal: todo.length, itemsDone: todo.filter((it) => itemDone(it, W)).length,
      contexts: P.pj.contexts.map((c) => ({ id: c.id, name: c.name, items: todo.filter((it) => it.context === c.name).map((it) => ({ key: it.key, topic: it.topic, topicTitle: it.topicTitle, goal: it.goal, name: it.name, order: it.order ?? null, unitsDone: it.units.filter((k) => W.units[k].progress.done).length, unitsTotal: it.units.length, done: itemDone(it, W) })) })) }
  })
}

// 界面页：UI 设计的小样。新写法一个派活的单位一份，里面按视角分屏；屏的 html 读进 MOCKS（键是一屏的全称 <上下文>/<主题>/<号>/<屏 id>）；每屏定下的日期就在它自己的 decidedAt 上。
// 屏上的问题就是屏自己的 asks，在界面页那一屏旁边答
function ui(dir, P) {
  // OPEN：每屏还没答的问题条数（键是一屏的全称，没有没答的不列），左边栏屏那一行和上面几层的红点用
  const W = workIndex(dir, P)
  const out = { CONTEXTS: P.contexts, MOCKUPS: {}, MOCKS: {}, OPEN: openInMockups(dir, P).byScreen, UNITS: {} }
  // UNITS：所有派活的单位，键 → 念出来的名字、它在树上的位置（itemIndex 是事项在主题里的先后，unitIndex 是派活的单位在事项里的先后）；按到 to 是全称的按钮时，那一份小样还没有也念得出是哪一段
  const order = {}; W.items.forEach((it) => { const n = W.items.filter((x) => x.context === it.context && x.topic === it.topic).indexOf(it); it.units.forEach((k, j) => (order[k] = { itemIndex: n, unitIndex: j })) })
  for (const u of Object.values(W.units)) out.UNITS[u.key] = { context: u.context, topic: u.topic, topicTitle: u.topicTitle, item: u.item, itemName: u.itemName, goal: u.goal, kind: u.kind, name: u.name, ...(u.whole ? { whole: true } : {}), label: u.label, ...order[u.key] }
  for (const name of P.names) {
    const u = path.join(P.cx(name), '界面')
    if (!exists(u)) continue
    const TH = themeIndex(path.join(P.cx(name), '业务'))
    out.MOCKUPS[name] = mockupsIn(u).map((m) => {
      const key = name + '/' + m.mockup, unit = out.UNITS[key]
      const d = { ...m.data, key, mockup: m.mockup, topic: m.data?.topic ?? m.topic, goal: m.data?.goal ?? m.goal, topicTitle: TH[m.topic]?.title ?? m.topic,
        ...(unit ? { item: unit.item, itemName: unit.itemName, kind: unit.kind, name: unit.name, ...(unit.whole ? { whole: true } : {}), label: unit.label, itemIndex: unit.itemIndex, unitIndex: unit.unitIndex } : { name: m.goal, label: `${TH[m.topic]?.title ?? m.topic} › ${m.goal}`, unknown: true }) }
      const locked = writerOf(dir, m.file) ?? writerOf(dir, path.join(m.folder, '_'))
      if (locked) d.locked = locked
      // notes：人在这一页对着各屏留的话（界面/<主题>/<号>/留言.json），右边一栏「留言」那张卡用
      const notes = tryJson(path.join(m.folder, '留言.json'), { comments: [] })?.comments
      d.notes = Array.isArray(notes) ? notes : []
      const scs = (d.views ?? []).flatMap((v) => v.screens ?? [])
      d.total = scs.length; d.decided = scs.filter((s) => s.decidedAt).length
      // 屏的 step 指着这个主题里的一步：树上写了谁来办的一步写那一步的目的号（g-1.2.1），树上没有哪一步对着的写命令或者查询的号（c-3、q-2）。
      // 工作台照它推出几栏给页头念：stepKind（步、命令、查询、目的）、stepTitle（那一句目的，或者命令、查询的名字）、是树上一步的另有 stepItem（它所在的业务事项的名字）。指不到的不给这几栏
      for (const sc of scs) {
        sc.sig = screenSig(m.folder, sc)
        const hit = sc.step == null ? null : TH[m.topic]?.at[String(sc.step)]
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

// 「架构与代码」页：一个主题两部分对着摆。左边的目标代码结构照这个主题的业务模型算（lib/target.js），右边是架构角色写的对照（代码/对照.json）里列着的文件，照对照连到左边。
// 只算新写法的主题（问题/<主题>/ 加上应用层和用到的领域核心合成的那一份）；TARGET 的键是上下文名，每个主题带着算出来的几棵树和线（left 是业务模型的树，页面现在不画，检查和 tools/target.js 还在用）。
// 一个上下文一个模块：每个主题的中间那棵树都是整个上下文的模块，领域层、端口照整个上下文全列，应用层只展开这个主题（lib/target.js 头上的说明）。
// 架构角色起的英文名在 模型/领域核心/名字.json 和 模型/<主题>/名字.json，有就带上
// 左边栏另有「规范」一组：软件工程师定的全局结构（整个项目一份）和每个上下文的结构设计、文件命名、技术选型；有前端的上下文另有 结构设计-前端、文件命名-前端 两份。还没定的给模板，标出来
function targetPage(dir, P) {
  const TARGET = {}, SPECS = {}
  for (const name of P.names) {
    const cx = P.cx(name), b = path.join(cx, '业务')
    const got = {}
    for (const kind of ['结构设计', '结构设计-前端', '文件命名', '文件命名-前端', '技术选型']) { const j = readSpec(path.join(cx, '代码', '规范', kind + '.json')); if (j) got[kind] = j }
    if (Object.keys(got).length) SPECS[name] = got
    const ts = exists(b) ? themes(b).filter((t) => t.folder) : []
    if (!ts.length) continue
    const map = readJson(path.join(cx, '代码', '对照.json'), null), all = namesIn(cx, ts.map((x) => x.topic)), ctx = ctxOf(name, ts, ts[0].core)
    TARGET[name] = { themes: ts.map(({ topic, data }) => { const T = targetOf(data, namesFor(all, topic), ctx); return { id: topic, title: data.title ?? topic, ...T, ...linkCode(T, topic, map) } }) }
  }
  const tpl = (n, d) => readJson(path.join(ROOT, 'templates', n + '.json'), d)
  const GLOBAL = readSpec(globalSpecPath(dir)) ?? { ...tpl('全局结构', { nodes: [], edges: [] }), fromTemplate: true }
  return { CONTEXTS: P.contexts, TARGET, SPECS, OPEN: openInSpecs(dir, P).bySpec, GLOBAL, TEMPLATES: { 结构设计: tpl('结构设计', {}), '结构设计-前端': tpl('结构设计-前端', {}), 文件命名: tpl('文件命名', {}), '文件命名-前端': tpl('文件命名-前端', { sample: [] }), 技术选型: tpl('技术选型', { questions: [] }).questions } }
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

// 页面传来的 mockup（「<主题>/<号>」）对着哪一份小样
function mockupFile(dir, body) {
  const cxDir = path.join(dir, '上下文', body.context ?? '', '界面'), m = String(body.mockup ?? '')
  const ok = /^[^/\\]+\/[^/\\]+$/.test(m) && !m.split('/').some((x) => x === '.' || x === '..')
  if (!ok) return { error: `没有 ${body.context ?? '?'} 的小样 ${m || '?'}：mockup 写成「<主题>/<号>」` }
  const p = path.join(cxDir, m + '.json')
  if (!body.context || !exists(p)) return { error: `没有 ${body.context ?? '?'} 的小样 ${m}` }
  return { p, folder: path.join(cxDir, m), key: body.context + '/' + m }
}
// 一份小样对着的派活的单位念出来叫什么（段的名字；没有分段的事项是事项的名字），日志里用
const unitName = (dir, key) => { try { return workIndex(dir).units[key]?.name ?? key.split('/').pop() } catch { return key.split('/').pop() } }

// 定下小样：一次定一屏。上下文/<名>/界面/<主题>/<号>.json 里那一屏记 decidedAt: 今天；日志记一条，task 是派活的单位的键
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

// 业务页的地址 <上下文>/module/<主题>、<上下文>/concepts/<主题>、<上下文>/map 对应的文件
function bizFileOf(dir, hash) {
  const [cx, kind, id, sub] = hash.split('/'), b = path.join(dir, '上下文', cx, '业务')
  if (kind === 'module') return themes(b).find((t) => t.topic === id)?.lock ?? path.join(b, '模块业务', id + '.json')
  if (kind === 'concepts') return sub ? path.join(b, '概念', id, sub + '.json') : path.join(b, '概念', id + '.json')
  if (kind === 'map') return layout.at(b).map
  return null
}

// 答：从 现场.json 的 waiting 里拿掉这个问题，日志记一条；主题的待定、小样上的问题、规范上拿不准的各写回各自的文件
// 答模块业务上的待定：body { module: 主题号, context, ask: 待定号, text, change? }；写回 问题/<主题>/待定.json 里那条的 answer 与 answeredAt；日志记一条。旧写法的主题不在页面上答。
// 答过的再答：带 change 的是人在改答案，换掉，日志里多记 change 和原来答的；不带的拒掉，挡住一条答两次
function answerInModule(dir, body, now) {
  const t = body.context ? themes(path.join(dir, '上下文', body.context, '业务')).find((x) => x.topic === body.module) : null
  if (!t) return { ok: false, error: `没有 ${body.context ?? '?'} 主题 ${body.module} 的业务` }
  if (!t.folder) return { ok: false, error: `主题 ${body.module} 还是旧写法，页面上不答它的待定：等它照新结构改写` }
  // 新写法的待定单放一个文件 待定.json；这里重读一遍、只改这一条的 answer 和 answeredAt 再写回，别的条、别的文件都不碰
  const p = t.file
  if (!exists(p)) return { ok: false, error: `主题 ${body.module} 的业务里没有待定 ${body.ask}` }
  const data = readJson(p)
  const hit = (data.asks ?? []).find((a) => a.id === body.ask)
  if (!hit) return { ok: false, error: `主题 ${body.module} 的业务里没有待定 ${body.ask}` }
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
// 新写法的主题里没答的待定各有几条（键 <上下文>/module/<主题>）：给业务页「业务」一栏主题那一行后面的条数和首页「等你答」那一行用。
// 旧写法的主题、旧写法的流程文件页面上答不了，它们上面的待定、规则、问题不数
function openInThemes(dir, P) {
  const byTheme = {}, byComment = {}
  let total = 0
  for (const name of P.names) for (const { topic, data } of themes(path.join(P.cx(name), '业务')).filter((t) => t.folder)) {
    const n = (data.asks ?? []).filter((a) => !a.answer).length
    if (n) { byTheme[name + '/module/' + topic] = n; total += n }
    const c = (data.comments ?? []).filter(commentOpen).length
    if (c) byComment[name + '/module/' + topic] = c
  }
  return { byTheme, total, byComment }
}

// 答小样上的问题：body { context, mockup: '<主题>/<号>', screen: 屏 id, ask: 问题 id, text }；写回那一屏那条问题的 answer 与 answeredAt；答过的再答要带 change（人在改答案），换掉，日志里多记 change 和原来答的；不带的拒掉；
// 日志记一条，q 写「<主题>/<号>/<屏 id>/<问题号>」（上下文在这一行的 context 里）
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

// 规范上拿不准的（代码/规范/<哪一样>.json 的 asks，一条 { q, text }，没有号）还没答的各有几条（键 <上下文>/规范/<哪一样>）：给「架构与代码」页左边栏的条数和首页「等你答」那一行用
const SPEC_KINDS = ['结构设计', '结构设计-前端', '文件命名', '文件命名-前端', '技术选型']
function openInSpecs(dir, P) {
  const bySpec = {}
  let total = 0
  for (const name of P.names) for (const kind of SPEC_KINDS) {
    const n = (readSpec(path.join(P.cx(name), '代码', '规范', kind + '.json'))?.asks ?? []).filter((a) => !a.answer).length
    if (n) { bySpec[name + '/规范/' + kind] = n; total += n }
  }
  return { bySpec, total }
}
// 答规范上拿不准的：body { context, spec: 哪一样规范, index: 第几条（从 0 数）, q: 那一条的 q（对一遍，文件改过了就对不上）, text, change? }；
// 写回那一条的 answer 与 answeredAt，别的不碰；答过的再答要带 change，换掉，日志里多记 change 和原来答的；日志的 q 写「规范/<哪一样>/<那一条的 q>」
function answerInSpec(dir, body, now) {
  if (!body.context || !SPEC_KINDS.includes(body.spec)) return { ok: false, error: `没有 ${body.context ?? '?'} 的规范 ${body.spec ?? '?'}` }
  if (!body.text) return { ok: false, error: '答案是空的' }
  const p = path.join(dir, '上下文', body.context, '代码', '规范', body.spec + '.json')
  if (!exists(p)) return { ok: false, error: `${body.context} 还没有定 ${body.spec}` }
  const data = readJson(p), hit = (data.asks ?? [])[body.index]
  if (!hit || hit.q !== body.q) return { ok: false, error: staleMsg }
  if (hit.answer && !body.change) return { ok: false, error: `这一条已经答过了（${hit.answeredAt ?? ''}）：刷新页面看一眼` }
  const was = hit.answer
  if (was && was === body.text) return { ok: true }
  const w = writerOf(dir, p)
  if (w) return { ok: false, error: lockedMsg(w) }
  hit.answer = body.text; hit.answeredAt = now.slice(0, 10)
  writeJson(p, data)
  appendLog(dir, now, { kind: '答', role: '你', context: body.context, q: `规范/${body.spec}/${hit.q}`, text: body.text, ...(was ? { change: true, was } : {}) })
  return { ok: true }
}

function answer(dir, body, now) {
  if (body.mockup) return answerInMockup(dir, body, now)
  if (body.spec) return answerInSpec(dir, body, now)
  if (body.flow) return { ok: false, error: '流程文件（业务/流程/）是旧写法，页面上不答它上面的规则和问题：主题照新结构改写时，把它们并进主题的待定文件' }
  if (body.module) return answerInModule(dir, body, now)
  const scenePath = path.join(dir, '现场.json'), scene = readJson(scenePath, { now: [], waiting: [] })
  const q = scene.waiting.find((x) => x.id === body.q)
  if (!q) return { ok: false, error: '没有这个问题：' + body.q }
  scene.waiting = scene.waiting.filter((x) => x.id !== body.q)
  writeJson(scenePath, scene)
  appendLog(dir, now, { kind: '答', role: '你', context: q.context, task: q.task, stage: q.stage, q: q.id, text: body.text })
  return { ok: true }
}

// 做不做和先后：工作区根下 做不做和先后.json { items: [{ context, topic, goal, decision, order?, why?, at }] }，整个项目一份，只由人在业务页上填，角色只读。
// body { context, topic, goal, decision?, order?, why?, sig? }：
//   decision 是做、不做、再看里的一个。改成「做」的排到「做」的最后一个；改成「不做」「再看」的拿掉它的 order，后面的往前补
//   order 是要排到第几（正整数，只有「做」的能排），「做」的整列重排成 1、2、3…，不留空号、不重号；超出的排到最后
//   why 是人写的一句为什么，空的拿掉
// 只改人动的那一行（和重排的 order），at 记今天。带版本记号：页面打开以后文件被改过的不记，提示刷新。这个文件不受角色写主题文件夹的锁。
// 回 { ok, sig: 写完以后这一版的记号, items: 写完以后的全部行 }：页面接着按不用刷新，带新的 sig 就行
function decideItem(dir, body, now) {
  const file = path.join(dir, DECIDE_FILE)
  let data
  try { data = readJson(file, { items: [] }) } catch (e) { return { ok: false, error: `${DECIDE_FILE} 读不出：${String(e.message).split('\n')[0]}` } }
  if (!Array.isArray(data.items)) data.items = []
  if (body.sig && body.sig !== decisionsSig(data)) return { ok: false, error: staleMsg }
  const P = project(dir)
  if (!P.names.includes(body.context)) return { ok: false, error: `没有上下文「${body.context ?? '?'}」` }
  const th = themes(path.join(P.cx(body.context), '业务')).find((t) => t.topic === body.topic && t.folder)
  if (!th) return { ok: false, error: `上下文「${body.context}」里没有照新结构写的主题 ${body.topic ?? '?'}` }
  const it = itemsOf(th.data).find((x) => x.id === body.goal)
  if (!it) return { ok: false, error: `主题 ${body.topic} 里没有业务事项 ${body.goal ?? '?'}` }
  if (body.decision !== undefined && !DECISIONS.includes(body.decision)) return { ok: false, error: '做不做只有三种：做、不做、再看' }
  if (body.order !== undefined && !(Number.isInteger(body.order) && body.order > 0)) return { ok: false, error: '先后要写一个正整数，1 最先做' }
  const same = (x) => x.context === body.context && x.topic === body.topic && x.goal === body.goal
  let row = data.items.find(same)
  if (!row && body.decision === undefined) return { ok: false, error: `「${it.name}」还没有定做不做：先选做、不做还是再看` }
  const was = row ? { ...row } : null
  const decision = body.decision ?? row.decision
  if (body.order !== undefined && decision !== '做') return { ok: false, error: `「${it.name}」不是「做」的，只有「做」的排先后` }
  // 「做」的整列，先拿掉这一行，再把它插到该在的位置，重排 1、2、3…
  const doing = data.items.filter((x) => x !== row && x.decision === '做').sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))
  const next = { context: body.context, topic: body.topic, goal: body.goal, decision }
  if (decision === '做') {
    const pos = body.order !== undefined ? Math.min(body.order, doing.length + 1) : was?.decision === '做' && Number.isInteger(was.order) ? Math.min(Math.max(1, was.order), doing.length + 1) : doing.length + 1
    doing.splice(pos - 1, 0, next)
  }
  doing.forEach((x, i) => (x.order = i + 1))
  const why = body.why !== undefined ? String(body.why).trim() : row?.why
  if (why) next.why = why
  next.at = now.slice(0, 10)
  // 写回：顺序不动，只换这一行（新的一行放在最后）；别的行只有 order 可能变
  const tidy = (x) => { const { context, topic, goal, decision, order, why, at, ...rest } = x; return { context, topic, goal, decision, ...(decision === '做' && order !== undefined ? { order } : {}), ...(why ? { why } : {}), ...(at ? { at } : {}), ...rest } }
  data.items = row ? data.items.map((x) => (x === row ? tidy(next) : x)) : [...data.items, tidy(next)]
  writeJson(file, data)
  const placed = data.items.find(same)
  appendLog(dir, now, { kind: '做不做', role: '你', context: body.context, text: `「${it.name}」：${placed.decision}${placed.decision === '做' ? '，排第 ' + placed.order : placed.why ? '（' + placed.why + '）' : ''}` })
  return { ok: true, sig: decisionsSig(data), items: data.items }
}

// 全局结构是项目根那一份，不带上下文
const globalSpecPath = (dir) => path.join(dir, '代码', '规范', '全局结构.json')

// 主题上的留言：人在业务页上指着一处留的话，写在 问题/<主题>/留言.json 的 comments 里。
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
  const t = body.context ? themes(path.join(dir, '上下文', body.context, '业务')).find((x) => x.topic === body.module) : null
  if (!t) return { ok: false, error: `没有 ${body.context ?? '?'} 主题 ${body.module} 的业务` }
  if (!t.folder) return { ok: false, error: `主题 ${body.module} 还是旧写法，页面上不能留言：等它照新结构改写` }
  const w = writerOf(dir, t.lock) ?? writerOf(dir, t.commentFile)
  if (w) return { ok: false, error: lockedMsg(w) }
  const data = readJson(t.commentFile, { comments: [] }); data.comments ??= []
  const text = String(body.text ?? '').trim()
  let hit
  if (body.op === 'add') {
    if (!text) return { ok: false, error: '留言是空的' }
    if (!body.about || typeof body.about !== 'object') return { ok: false, error: '要说这条留言指着哪一处' }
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
// 指挥替人或者别的角色记一条留言（tools/scene.js note 调它）：{ context, topic, text, about?, from? }。
// about 不写指着整个主题；写目的号（g-1.2）指着那一句；写约束号（g-1.3/c1）指着那条约束；写命令、查询、响应、定时任务、行为、领域服务的号指着那一样。号在主题里找不到的不记。
// from 不写算「你」。主题是旧写法的、正被一个角色写着的，不记。日志记一条「留言」，role 是指挥
function noteInModule(dir, body, now) {
  const t = body.context ? themes(path.join(dir, '上下文', body.context, '业务')).find((x) => x.topic === body.topic) : null
  if (!t) return { ok: false, error: `上下文「${body.context ?? '?'}」里没有主题 ${body.topic ?? '?'}` }
  if (!t.folder) return { ok: false, error: `主题 ${body.topic} 还是旧写法，记不了留言：等它照新结构改写` }
  const w = writerOf(dir, t.lock) ?? writerOf(dir, t.commentFile)
  if (w) return { ok: false, error: `${w.role}正在改这个主题，等它交回再记` }
  const text = String(body.text ?? '').trim()
  if (!text) return { ok: false, error: '留言是空的' }
  let about = { topic: true }
  if (body.about) {
    const no = String(body.about), d = t.data, ids = new Set(), cons = new Set()
    ;(function walk(l) { for (const g of Array.isArray(l) ? l : []) if (g && typeof g === 'object') { if (g.id) ids.add(g.id); for (const c of Array.isArray(g.constraints) ? g.constraints : []) if (c?.id) cons.add(c.id); walk(g['sub-goals']) } })(d.goals)
    const acts = new Set([...['commands', 'queries', 'handlers', 'scheduled-sys-jobs'].flatMap((k) => (Array.isArray(d[k]) ? d[k] : []).map((x) => x?.id)), ...(t.core?.members ?? []).flatMap((m) => (m?.behaviors ?? []).map((b) => b?.id)), ...(t.core?.services ?? []).map((s) => s?.id)].filter(Boolean))
    if (no.includes('/')) { if (!cons.has(no)) return { ok: false, error: `主题 ${body.topic} 里没有约束 ${no}` }; about = { constraint: no } }
    else if (/^g-/.test(no)) { if (!ids.has(no)) return { ok: false, error: `主题 ${body.topic} 的树上没有 ${no}` }; about = { goal: no } }
    else { if (!acts.has(no)) return { ok: false, error: `主题 ${body.topic} 里没有号是 ${no} 的命令、查询、响应、定时任务、行为或者领域服务` }; about = { in: no } }
  }
  const data = readJson(t.commentFile, { comments: [] }); data.comments ??= []
  const hit = { id: nextCommentId(data.comments), about, text, at: now, from: String(body.from ?? '').trim() || '你' }
  data.comments.push(hit)
  data.comments = trimDone(data.comments)
  writeJson(t.commentFile, data)
  appendLog(dir, now, { kind: '留言', role: '指挥', context: body.context, q: `module/${body.topic}/${hit.id}`, text })
  return { ok: true, id: hit.id, about }
}
// 界面上指着一屏的留言：人在界面页上对着一屏留的话，写在 界面/<主题>/<号>/留言.json 的 comments 里，一条 { id, screen, text, at, edited?, done?: { at, say }, again? }。
// body { context, mockup: '<主题>/<号>', screen, op: 'add' | 'edit' | 'del', id?, text? }。和主题留言一样：改一条处理过的算要再处理；处理过的只留最近 100 条。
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
// 各主题上、各小样上还没处理的留言：scene.js notes / pending 用。小样上的带 screen（<主题>/<号>/<屏 id>）和 file
function pendingComments(dir) {
  const P = project(dir), out = []
  for (const name of P.names) for (const { topic, data } of themes(path.join(P.cx(name), '业务')).filter((t) => t.folder))
    for (const c of (data.comments ?? []).filter(commentOpen)) out.push({ context: name, topic, title: data.title ?? topic, id: c.id, about: c.about ?? null, text: c.text, at: c.at, again: !!c.again, ...(c.from ? { from: c.from } : {}) })
  for (const name of P.names) for (const m of mockupsIn(path.join(P.cx(name), '界面'))) {
    const list = tryJson(screenNotesFile(m.folder), { comments: [] })?.comments
    for (const c of (Array.isArray(list) ? list : []).filter(commentOpen)) out.push({ context: name, topic: m.topic, title: m.mockup, id: c.id, screen: m.mockup + '/' + c.screen, file: `界面/${m.mockup}/留言.json`, text: c.text, at: c.at, again: !!c.again })
  }
  return out
}

const ACTIONS = { '定下': decide, '答': answer, '主题留言': commentInModule, '界面留言': commentOnScreen, '做不做': decideItem }
function applyAction(dir, action, body, opts = {}) {
  const fn = ACTIONS[action]; if (!fn) throw new Error('没有这个动作：' + action)
  return fn(dir, body, opts.now ?? localNow())
}

// 各上下文的原型：上下文/<名>/代码/原型.json { url, start, note? }，没有这份就是还没有原型；顶栏的「原型」入口用
function prototypes(dir) {
  const P = project(dir)
  return P.names.flatMap((name) => {
    const p = readJson(path.join(P.cx(name), '代码', '原型.json'), null)
    return p?.url ? [{ context: name, url: p.url, start: p.start ?? '', note: p.note ?? '' }] : []
  })
}

module.exports = { themes, namesIn, namesFor, ctxOf, namesPath, coreOf, pageData, pageDataKept, codeText, applyAction, localNow, prototypes, pendingDecisions, pendingComments, writerOf, workIndex, noteInModule, mockupsIn, project, DECIDE_FILE, DECISIONS }
