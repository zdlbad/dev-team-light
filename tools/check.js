// 查工作区里角色交出的文件有没有硬伤：读不出的 JSON、指不到的引用、缺的文件。只看形状和引用，不看内容写得对不对。
// 用法：node tools/check.js <工作区> [<上下文名>]
//   角色交回之前自己跑一遍；指挥收活时再跑一遍，有「错」就退回给写那份文件的角色。
//   「错」是页面会画坏、下游会照着错的；「提醒」是不一定错、看一眼的。有「错」退出码 1。
// 查什么：
//   全部    每份 .json 读不读得出（原料/、_wip/ 不看）
//   业务    分了子主题的主题：子主题号重不重复、撞不撞主题号，每个子主题有没有概念文件，子主题之间的线两头在不在，子文件夹里有没有图上没有的文件
//           业务/流程/ 下的流程文件是旧写法，不再查里面：只提醒一句「旧写法的流程文件，主题改写时把内容并进主题」
//           全局图（业务/问题/全局图.json）：写没写整个上下文的背景（提醒）
//           问题和答案（文件怎么摆见 lib/layout.js）：问题/<主题>/ 里是主题、问题空间解构、mapping、待定（和人留的 留言.json），答案/应用层/<主题>.json 是这个主题的应用层，
//           答案/领域核心/ 是整个上下文的成员（一个根成员一个文件）和 领域服务.json。交给 tools/check-theme.js 查：整个上下文的领域核心查一次（mode core），每个主题查一次（mode theme）；
//           它查哪几条用 node tools/check-theme.js --list 看；报出来的每一句最后的〔〕里是那一条的号。这里另查几样：问题/ 下文件夹的名字是不是全局图上的主题（不是是错）；
//           同一个主题是不是又有 问题/<主题>/ 又有旧写法的单个文件（是错）；还留着搬之前的摆法（模块业务/<主题>/ 文件夹，业务/全局图.json、业务/路线/ 没挪进 问题/）的（是错，用搬家的脚本搬）；
//           新写法的主题是不是还留着概念文件（提醒，概念图由页面照领域核心算）；
//           目的、约束的出处（source）里写着的代码文件是不是也出现在别的主题的出处里（提醒，可能有一句放错了主题）。
//           旧写法是一个主题一个文件 模块业务/<主题>.json：只提醒一句「这个主题还是旧写法，要照新结构改写」，里面不再查；它的概念文件也不再查
//   界面    新写法：一个派活的单位一份 界面/<主题>/<号>.json，屏的小样在 界面/<主题>/<号>/。查：文件夹名是不是照新结构写的主题；topic、goal 和文件夹名、文件名对不对得上；
//           号是不是这个主题里的一个派活的单位（事项下面第一层的段，或者事项）；屏号（几个视角之间也算）、问题号有没有重复；每一屏的小样文件在不在；
//           does 的 to：不带斜杠的是这一份里的一屏，带斜杠的是别的小样（<上下文>/<主题>/<号>[/<屏 id>]），树上找不到那个派活的单位是错，那一份小样还没有只提醒；
//           屏的 step：目的号要在这个派活的单位下面、写了谁来办（who），命令、查询的号要是这个主题里有的（这个单位下面没有哪一步用到它的只提醒）；
//           小样里 data-ask 标的问题在不在这一屏的 asks 里；文件夹里有没有哪一屏都不用的小样文件（提醒）；不认识的键（老的 req、finds、flow 这些，提醒）。
//           直接放在 界面/ 下面的 json 不是照新结构放的小样：每一份提醒一句要放进主题的文件夹，不往下查
//   做不做  工作区根下 做不做和先后.json（人在业务页上填的）：读不读得出、decision 是不是做、不做、再看、一个事项有没有两行、「做」的 order 是不是 1 起的正整数、
//           有没有重号（错）；「不做」「再看」写了 order、一行指着的上下文、主题、业务事项找不到（提醒）
//   架构    名字文件两种（一个上下文一个模块）：模型/领域核心/名字.json（整个上下文一份：模块、成员、领域服务、领域层的错误、端口）、模型/<主题>/名字.json（一个主题一份：主题的文件夹、事项、段、
//           命令和查询、事件、应用层的错误）。查指着的东西业务模型里有没有（成员的属性、行为，领域服务的方法也查）、名字的写法对不对、重没重名（应用层的类不和领域核心那一份的重名，
//           各个主题的事件、主题的文件夹在一个上下文里不重名）、哪一样写错了那一份；还有没起名的只提醒。还是一个主题一个模块的老名字文件（写着 module、members、services、ports）报错，用搬家的脚本搬
//           结构设计（代码/规范/结构设计.json）里这个上下文的主题对着的模块文件夹（modules 的 dir）和领域核心那一份的 module 是不是一样（提醒：页面只认名字文件的 module）
//   规范    代码/规范/ 下只认五个文件名：结构设计、文件命名、技术选型，有前端的上下文另有 结构设计-前端、文件命名-前端；别的文件名页面不读（提醒）。
//           结构设计.json 讲后端，老项目里还在这一份写着 kind「前端」的，提醒挪进 结构设计-前端.json
//           对照（代码/对照.json）：指着的那一份名字文件（「领域核心」或者主题号）、英文名在不在，指错了那一份的说该写哪一份；认不出的写没写它是什么；一个文件列没列两次；
//           has（类里的属性和方法各认到目标的哪一样）的形状、is 指着的目标里那个类有没有；对着成员或者领域服务的文件没写 has 的只提醒
const fs = require('node:fs')
const path = require('node:path')
const { check: checkTheme } = require('./check-theme.js')
const { CORE, EMPTY_TOPIC, checkCoreNames, checkTopicNames, checkMap, targetOf, unitsByName, itemsOf, unitGoalIds } = require('../lib/target.js')
const { themes, namesFor, ctxOf, namesPath } = require('../lib/project.js')
const MOVE_NAMES = '这一份还是一个主题一个模块时的名字文件（写着 module、members、services、ports）：一个上下文一个模块以后，模块、成员、领域服务、端口的名字写在 模型/领域核心/名字.json，这一份只留 folder、items、stages、features、events、errors。用搬家的脚本「名字和对照提到上下文一层.js」搬（node <脚本> <工作区>，搬名字文件和对照），或者照这个样子手改。'
const layout = require('../lib/layout.js')

const [dirArg, onlyCx] = process.argv.slice(2)
if (!dirArg || !fs.existsSync(path.join(dirArg, '项目.json'))) { console.error('用法：node tools/check.js <工作区> [<上下文名>]（工作区是放着 项目.json 的目录）'); process.exit(1) }
const P = path.resolve(dirArg)
const rel = (p) => path.relative(P, p).split(path.sep).join('/')
const exists = (p) => fs.existsSync(p)
const found = []   // { level: 错 | 提醒, cx, part, file, text }
const say = (level, cx, part, file, text) => found.push({ level, cx, part, file: rel(file), text })

// —— 全部：每份 JSON 读得出 ——
const cache = new Map()
function load(p, cx = '项目', part = '全部') {
  if (cache.has(p)) return cache.get(p)
  let data = null
  try { data = JSON.parse(fs.readFileSync(p, 'utf8')) } catch (e) { say('错', cx, part, p, 'JSON 读不出：' + String(e.message).split('\n')[0]) }
  cache.set(p, data)
  return data
}
const SKIP = new Set(['原料', '_wip', 'node_modules', '.git'])
function walkJson(dir, cx, part) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.isDirectory()) { if (!SKIP.has(d.name)) walkJson(path.join(dir, d.name), cx, part) }
    else if (d.name.endsWith('.json')) load(path.join(dir, d.name), cx, part)
  }
}
const jsonIn = (dir) => (exists(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ name: f.slice(0, -5), file: path.join(dir, f) })) : [])
const dirsIn = (dir) => (exists(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [])
const dups = (xs) => [...new Set(xs.filter((x, i) => x != null && xs.indexOf(x) !== i))]
const project = load(path.join(P, '项目.json'))
const names = (project?.contexts ?? []).map((c) => c.name)
if (onlyCx && !names.includes(onlyCx)) { console.error(`项目.json 里没有上下文「${onlyCx}」：有 ${names.join('、')}`); process.exit(1) }
const cxDir = (cx) => path.join(P, '上下文', cx)

// 读成索引：每个上下文新写法主题里的号
// themes：键是主题号，一个新写法的主题一项 { goals 树上所有的号, steps 树上写了谁来办（who，一个角色或者几个角色的一列）的那几句的号（功能那一层，和有人去查的查询那一句）, acts 命令和查询的号,
//          tree 合成的那一份里界面要用的几样（goals、命令、查询、响应、定时任务、mapping），items 业务事项和它们的派活的单位 }；界面的小样、做不做和先后指着它们
const IDX = {}
for (const cx of names) {
  const c = cxDir(cx), ix = (IDX[cx] = { themes: {} })
  const b = path.join(c, '业务')
  for (const t of layout.topicsIn(b, dirsIn)) {
    const part = (f) => { const fp = f === '应用层' ? layout.appFile(b, t) : path.join(layout.themeDir(b, t), f + '.json'); return (exists(fp) ? load(fp, cx, '业务') : null) ?? {} }
    const goals = new Set(), steps = new Set(), acts = new Set(), list = (x) => (Array.isArray(x) ? x : [])
    ;(function walk(l) { for (const g of list(l)) if (g && typeof g === 'object') { if (g.id) { goals.add(g.id); if ((Array.isArray(g.who) ? g.who : [g.who]).some((w) => typeof w === 'string' && w.trim())) steps.add(g.id) } walk(g['sub-goals']) } })(part('问题空间解构').goals)
    const app = part('应用层')
    for (const k of ['commands', 'queries']) for (const x of list(app[k])) if (x?.id) acts.add(x.id)
    const tree = { goals: list(part('问题空间解构').goals), commands: list(app.commands), queries: list(app.queries), handlers: list(app.handlers), 'scheduled-sys-jobs': list(app['scheduled-sys-jobs']), mapping: part('mapping').mapping ?? {} }
    let items = []; try { items = itemsOf(tree) } catch { items = [] }
    ix.themes[t] = { goals, steps, acts, tree, items }
  }
}

for (const cx of names) {
  if (onlyCx && cx !== onlyCx) continue
  const c = cxDir(cx)
  if (!exists(c)) continue
  walkJson(c, cx, '全部')

  // —— 业务 ——
  // 业务/流程/ 下的流程文件是旧写法：里面不再查，只提醒一句
  for (const { file } of jsonIn(path.join(c, '业务', '流程'))) say('提醒', cx, '业务', file, '旧写法的流程文件，主题改写时把内容并进主题（问题/<主题>/ 和 答案/）')

  // 子主题：主题那份概念文件里有 subs 的，每个子主题一份 概念/<主题>/<子主题>.json
  const B = path.join(c, '业务'), LB = layout.at(B)
  const cdir = path.join(B, '概念'), gp = LB.map
  const gmap = exists(gp) ? load(gp, cx, '业务') : null, topicList = gmap?.topics ?? []
  if (topicList.length && !String(gmap.background ?? '').trim()) say('提醒', cx, '业务', gp, '全局图没写背景（background）：用一两句话写整个上下文所处的情形')
  const topicIds = topicList.map((t) => t.id), topicTitles = topicList.map((t) => t.title)
  const allSubs = []
  for (const { name, file } of jsonIn(cdir)) {
    const d = load(file, cx, '业务'); if (!d) continue
    const folder = path.join(cdir, name)
    if (!Array.isArray(d.subs)) {
      if (exists(folder)) say('错', cx, '业务', file, `概念/${name}/ 下有子主题的文件，这一份却没写 subs：要么写上子主题图，要么把子文件夹拿掉`)
      continue
    }
    const ids = d.subs.map((x) => x.id)
    for (const x of d.subs) if (!x.id) say('错', cx, '业务', file, `有一个子主题没写号（id）：${x.title ?? ''}`)
    for (const x of dups(ids)) say('错', cx, '业务', file, `子主题号重复：${x}`)
    for (const x of ids.filter((i) => i && topicIds.includes(i))) say('错', cx, '业务', file, `子主题号 ${x} 跟全局图上的主题号撞了`)
    for (const e of d.edges ?? []) for (const end of [e.from, e.to]) if (!ids.includes(end)) say('错', cx, '业务', file, `子主题之间的线 ${e.from} → ${e.to}：${end} 不是这个主题的子主题`)
    for (const x of d.subs) if (x.id && !exists(path.join(folder, x.id + '.json'))) say('错', cx, '业务', file, `子主题 ${x.id}（${x.title ?? ''}）没有自己的概念文件：概念/${name}/${x.id}.json`)
    for (const { name: f, file: sf } of jsonIn(folder)) {
      if (!ids.includes(f)) { say('错', cx, '业务', sf, `子主题图上没有 ${f}：在 ${name}.json 的 subs 里加上，或者把这份拿掉`); continue }
      const sd = load(sf, cx, '业务'); if (!sd) continue
      if (sd.topic !== name) say('错', cx, '业务', sf, `topic 要写主题号 ${name}，写的是 ${sd.topic}`)
      if (sd.sub !== f) say('错', cx, '业务', sf, `sub 要写子主题号 ${f}，写的是 ${sd.sub}`)
    }
    allSubs.push(...[...new Set(ids.filter(Boolean))].map((i) => ({ id: i, file })))
  }
  for (const x of dups(allSubs.map((a) => a.id))) say('错', cx, '业务', allSubs.find((a) => a.id === x).file, `子主题号 ${x} 在几个主题里都用了`)

  // —— 问题和答案：整个上下文的领域核心交给 tools/check-theme.js 查一次，每个主题（问题/<主题>/ 和它的应用层）各查一次；旧写法（一个主题一个文件）只提醒一句 ——
  const mdir = path.join(B, '模块业务'), themeDirs = layout.topicsIn(B, dirsIn)
  // 搬之前的摆法还留着的：模块业务/<主题>/ 文件夹、业务/全局图.json、业务/路线/。工具和页面只读新摆法，这几样不读
  const MOVE = '先搬成新摆法：问题/全局图.json、问题/路线/、问题/<主题>/，答案/应用层/<主题>.json，答案/领域核心/（一个根成员一个文件，行为、领域服务的号在整个上下文里重新排）'
  for (const t of dirsIn(mdir)) say('错', cx, '业务', path.join(mdir, t), `模块业务/${t}/ 还是搬之前的摆法（一个主题一个文件夹六个文件），工具和页面不读它：${MOVE}`)
  if (exists(path.join(B, '全局图.json'))) say('错', cx, '业务', path.join(B, '全局图.json'), `全局图在 业务/问题/全局图.json，这一份工具和页面不读：${exists(gp) ? '两份都在，拿掉这一份' : MOVE}`)
  if (exists(path.join(B, layout.ROUTE_DIR))) say('错', cx, '业务', path.join(B, layout.ROUTE_DIR), `路线在 业务/问题/路线/，这个文件夹工具和页面不读：${MOVE}`)
  // 目的、约束的出处里写着的代码文件：同一个文件出现在两个主题的出处里，可能有一句放错了主题
  const codeIn = (t) => [...new Set(String(t ?? '').match(/[\w\-./\\]+\.(?:tsx?|jsx?|vue|py|java|cs|go|rb|php|kt|swift|sql)\b/g) ?? [])]
  const walkGoals = (list, out = []) => { for (const g of Array.isArray(list) ? list : []) if (g && typeof g === 'object') { out.push(g); walkGoals(g['sub-goals'], out) } return out }
  const sourced = (topic) => { const gf = path.join(layout.themeDir(B, topic), '问题空间解构.json'), d = exists(gf) ? load(gf, cx, '业务') : null; return walkGoals(d?.goals).flatMap((g) => [g, ...(Array.isArray(g.constraints) ? g.constraints : [])]).filter((x) => x && typeof x === 'object') }
  const srcTopics = new Map()
  for (const t of themeDirs) for (const x of sourced(t)) for (const p of codeIn(x.source)) srcTopics.set(p, (srcTopics.get(p) ?? new Set()).add(t))
  const at = (f) => (path.isAbsolute(f) ? f : path.join(B, f))
  // 领域核心有错时，用到它的主题算不出目标代码结构；整个上下文查一次。
  // 只说同一个上下文里不该叫别的主题的命令、查询（步10、动5）的错不碍着算目标代码结构，名字文件、对照照样查
  const SHAPE_OK = new Set(['步10', '动5']), hard = (l) => l.filter((e) => !SHAPE_OK.has(e.code)).length
  const core = (exists(LB.a) || themeDirs.length) ? checkTheme(B, { mode: 'core' }) : { errs: [], warns: [] }
  for (const e of core.errs) say('错', cx, '业务', at(e.file), `${e.msg}〔${e.code}〕`)
  for (const w of core.warns) say('提醒', cx, '业务', at(w.file), `${w.msg}〔${w.code}〕`)
  const themeErrs = new Map()
  // 名字文件：领域核心那一份、每个主题那一份，都读出来（读不出的上面已经报过）；算目标代码结构用的整个上下文
  const TS = themes(B).filter((x) => x.folder), ctx = TS.length ? ctxOf(cx, TS, TS[0].core) : null
  const coreNf = namesPath(c, CORE), NM = { core: exists(coreNf) ? load(coreNf, cx, '架构') : null, topics: {} }
  for (const t of themeDirs) { const nf = namesPath(c, t); NM.topics[t] = exists(nf) ? load(nf, cx, '架构') : null }
  const oldNames = (d) => d && typeof d === 'object' && ['module', 'members', 'services', 'ports'].some((k) => k in d)
  for (const t of themeDirs) {
    const dir = layout.themeDir(B, t), old = path.join(mdir, t + '.json'), cf = path.join(cdir, t + '.json')
    if (topicIds.length && !topicIds.includes(t)) say('错', cx, '业务', path.join(dir, '主题.json'), `${t} 不是全局图上的主题：问题/ 下文件夹的名字要写主题号`)
    if (exists(old)) say('错', cx, '业务', old, `主题 ${t} 已经有新写法的 问题/${t}/，这一份旧写法的文件拿掉：两样都在时页面只认新写法`)
    if (exists(cf) && !Array.isArray(load(cf, cx, '业务')?.subs)) say('提醒', cx, '业务', cf, `主题 ${t} 是新写法：概念图由页面照领域核心（答案/领域核心/）算，这一份概念文件拿掉`)
    const r = checkTheme(dir, { mode: 'theme' })
    themeErrs.set(t, hard(r.errs) + hard(core.errs))
    for (const e of r.errs) say('错', cx, '业务', at(e.file), `${e.msg}〔${e.code}〕`)
    for (const w of r.warns) say('提醒', cx, '业务', at(w.file), `${w.msg}〔${w.code}〕`)
    // 架构角色起的英文名（模型/<主题>/名字.json）：有这份文件才查；业务文件自己有错的先不查。还是一个主题一个模块的老样子的，只说一句怎么搬
    const nf = namesPath(c, t)
    if (oldNames(NM.topics[t])) say('错', cx, '架构', nf, MOVE_NAMES)
    else if (NM.topics[t] && !themeErrs.get(t)) {
      const th = TS.find((x) => x.topic === t)
      if (th) { const n = checkTopicNames(th.data, namesFor(NM, t), ctx); for (const e of n.errs) say('错', cx, '架构', nf, e); for (const w of n.warns) say('提醒', cx, '架构', nf, w) }
    }
    const shared = [...new Set(sourced(t).flatMap((x) => codeIn(x.source)))].filter((p) => [...(srcTopics.get(p) ?? [])].some((o) => o !== t))
    if (shared.length) say('提醒', cx, '业务', path.join(dir, '问题空间解构.json'), `出处里写着的 ${shared.join('、')} 也在别的主题（${[...new Set(shared.flatMap((p) => [...srcTopics.get(p)]).filter((o) => o !== t))].join('、')}）的出处里：看一看是不是有一句目的或者约束放错了主题`)
  }
  // 领域核心那一份名字文件（整个上下文一份）：领域核心的业务文件有错的先不查；老样子的主题名字文件还没搬的也先不查（搬的时候会合进来）
  if (NM.core && ctx && !hard(core.errs) && !themeDirs.some((t) => oldNames(NM.topics[t]))) {
    const n = checkCoreNames(namesFor(NM, ''), ctx); for (const e of n.errs) say('错', cx, '架构', coreNf, e); for (const w of n.warns) say('提醒', cx, '架构', coreNf, w)
  }
  // 一个上下文一个模块，模块的文件夹名只认领域核心那一份名字文件的 module：结构设计里这个上下文的主题对着的模块文件夹写的不一样的提醒
  const stFile = path.join(c, '代码', '规范', '结构设计.json'), mod = typeof NM.core?.module === 'string' && NM.core.module.trim() ? NM.core.module : null
  if (exists(stFile) && mod) for (const m of Array.isArray(load(stFile, cx, '架构')?.modules) ? load(stFile, cx, '架构').modules : []) {
    if (m?.topic && themeDirs.includes(String(m.topic)) && m.dir !== mod) say('提醒', cx, '架构', stFile, `modules 里主题 ${m.topic} 的文件夹写的是「${m.dir ?? ''}」，这个上下文的模块在 模型/领域核心/名字.json 里叫「${mod}」：一个上下文一个模块，页面算每一样该放在哪只认名字文件的 module，这里照它写`)
  }
  // 规范：一个上下文的 代码/规范/ 下只认五个文件名；结构设计.json 讲后端，前端的写在 结构设计-前端.json
  const specDir = path.join(c, '代码', '规范'), SPEC_FILES = ['结构设计', '结构设计-前端', '文件命名', '文件命名-前端', '技术选型'].map((k) => k + '.json')
  if (exists(specDir)) for (const f of fs.readdirSync(specDir).filter((f) => f.endsWith('.json') && !SPEC_FILES.includes(f))) say('提醒', cx, '代码', path.join(specDir, f), '规范只认五个文件名：' + SPEC_FILES.join('、') + '。这一份页面不读；是前端的结构设计或者文件命名的，改名成 结构设计-前端.json 或者 文件命名-前端.json')
  if (exists(stFile) && load(stFile, cx, '代码')?.kind === '前端') say('提醒', cx, '代码', stFile, '这一份写着 kind「前端」。结构设计.json 讲后端；前端的结构设计挪进同一个文件夹的 结构设计-前端.json，形状照 templates/结构设计-前端.json，不用再写 kind')
  // 架构角色读代码以后写的对照（代码/对照.json）：有这份文件才查
  const mapFile = path.join(c, '代码', '对照.json')
  if (exists(mapFile)) {
    let map = load(mapFile, cx, '架构'); const index = {}
    // 业务文件有错的主题不算它的目标代码结构（上面已经报了错），对照里指着它的不查；领域核心有错的，指着上下文一层的也不查。还没搬的老名字文件也先不查对照
    const stale = themeDirs.some((t) => oldNames(NM.topics[t]))
    if (ctx && !hard(core.errs) && !stale) index[CORE] = NM.core ? unitsByName(targetOf(EMPTY_TOPIC(), namesFor(NM, ''), ctx).mid, CORE) : null
    if (!stale) for (const th of TS.filter((x) => !themeErrs.get(x.topic))) index[th.topic] = NM.topics[th.topic] ? unitsByName(targetOf(th.data, namesFor(NM, th.topic), ctx).mid, th.topic) : null
    const broken = new Set([...themeDirs.filter((t) => !(t in index)), ...(CORE in index || stale ? [] : [CORE])])
    if (stale) map = null
    if (map && Array.isArray(map.files)) map = { ...map, files: map.files.filter((e) => !(Array.isArray(e?.is) && e.is.some((x) => broken.has(x?.topic)))) }
    if (map) { const r = checkMap(map, index); for (const e of r.errs) say('错', cx, '架构', mapFile, e); for (const w of r.warns) say('提醒', cx, '架构', mapFile, w) }
  }
  for (const { name, file } of jsonIn(mdir)) if (!themeDirs.includes(name)) say('提醒', cx, '业务', file, '这个主题还是旧写法，要照新结构改写：问题/<主题>/ 里是主题、问题空间解构、mapping、待定，应用层写在 答案/应用层/<主题>.json，成员和领域服务写进 答案/领域核心/')

  // —— 界面 ——
  // 直接放在 界面/ 下面的 json：页面不读它，每一份提醒一句，不往下查
  const udir = path.join(c, '界面'), list = (x) => (Array.isArray(x) ? x : [])
  for (const { file } of jsonIn(udir)) say('提醒', cx, '界面', file, '界面/ 下面的小样要放在主题的文件夹里：界面/<主题>/<号>.json')
  for (const topic of dirsIn(udir)) {
    const tdir = path.join(udir, topic), th = IDX[cx].themes[topic]
    if (!th) { say('错', cx, '界面', tdir, `界面/${topic}/ 这个文件夹的名字不是照新结构写的主题（业务/问题/ 下没有 ${topic}/）：新写法的小样放在 界面/<主题>/<号>.json`); continue }
    const units = th.items.flatMap((it) => it.units.map((u) => ({ ...u, item: it.id })))
    for (const { name: goal, file } of jsonIn(tdir)) {
      const d = load(file, cx, '界面'); if (!d) continue
      const folder = path.join(tdir, goal), unit = units.find((u) => u.id === goal)
      if (d.topic !== topic) say('错', cx, '界面', file, `topic 要写主题号 ${topic}（和文件夹名一样），写的是 ${JSON.stringify(d.topic)}`)
      if (d.goal !== goal) say('错', cx, '界面', file, `goal 要写这一份对着的派活的单位的号 ${goal}（和文件名一样），写的是 ${JSON.stringify(d.goal)}`)
      if (!unit) say('错', cx, '界面', file, `${goal} 不是主题 ${topic} 里的一个派活的单位：派活的单位是业务事项下面第一层的段，或者事项本身（没有分段的事项、分了段的事项里不在哪一段里的几步）。这个主题里有：${units.map((u) => u.id + '「' + u.name + '」').join('、') || '一个也没有'}`)
      for (const k of Object.keys(d)) if (!['topic', 'goal', 'views'].includes(k)) say('提醒', cx, '界面', file, `不认识的键「${k}」：小样最外面只有 topic、goal、views${k === 'req' || k === 'title' ? '（照段出的小样不写需求编号、不写标题，段的名字页面从树上取）' : k === 'finds' ? '（发现的事由指挥记成那个主题的留言）' : k === 'flow' ? '（flow 指着旧写法的流程文件，改照段出）' : ''}`)
      const views = list(d.views)
      for (const v of views) for (const k of Object.keys(v ?? {})) if (!['who', 'screens'].includes(k)) say('提醒', cx, '界面', file, `视角「${v.who ?? ''}」上有不认识的键「${k}」：一个视角只有 who、screens`)
      const screens = views.flatMap((v) => list(v?.screens)), ids = screens.map((sc) => sc?.id)
      for (const x of dups(ids)) say('错', cx, '界面', file, `屏号重复：${x}（几个视角之间也不能重）`)
      for (const x of dups(screens.flatMap((sc) => list(sc?.asks).map((a) => a?.id)))) say('错', cx, '界面', file, `问题号重复：${x}`)
      // step：目的号要落在这个派活的单位下面、写了谁来办；命令、查询的号要是这个主题里有的，这个单位下面没有哪一步用到它的只提醒
      const inUnit = unit ? unitGoalIds(th.tree, goal) : new Set()
      const usedActs = new Set()
      for (const m of list(th.tree.mapping.goals)) if (inUnit.has(m?.goal) && typeof m.feature === 'string') usedActs.add(m.feature)
      const feats = [...th.tree.commands, ...th.tree.queries, ...th.tree.handlers, ...th.tree['scheduled-sys-jobs']]
      for (let again = true; again;) { again = false; for (const o of feats) if (usedActs.has(o?.id)) for (const st of list(o.steps)) if (st?.kind === '用查询' && typeof st.ref === 'string' && !usedActs.has(st.ref)) { usedActs.add(st.ref); again = true } }
      const stepCheck = (sc) => {
        const no = String(sc.step)
        if (/^g-/.test(no)) {
          if (!th.goals.has(no)) return say('错', cx, '界面', file, `屏 ${sc.id} 对着的 ${no}：主题 ${topic} 的树上没有这一句目的`)
          if (unit && !inUnit.has(no)) return say('错', cx, '界面', file, `屏 ${sc.id} 对着的 ${no} 不在这个派活的单位（${goal}「${unit.name}」）下面${unit.kind === '事项' && !unit.whole ? '：这一份是事项里不在哪一段里的几步，段里的步骤照段另出小样' : ''}`)
          if (!th.steps.has(no)) say('错', cx, '界面', file, `屏 ${sc.id} 对着的 ${no}：主题 ${topic} 的树上这一句没有写谁来办（who），不是有人办的一步（屏对着的是功能那一层、或者有人去查的查询那一句；没有这样一句的，写命令或者查询的号）`)
        } else if (no.includes('/')) say('错', cx, '界面', file, `屏 ${sc.id} 的 step「${sc.step}」：step 只写号，不带主题号（一份小样只在一个主题里）`)
        else if (!th.acts.has(no)) say('错', cx, '界面', file, `屏 ${sc.id} 对着的「${no}」：主题 ${topic} 里没有这个号的命令或者查询`)
        else if (unit && !usedActs.has(no)) say('提醒', cx, '界面', file, `屏 ${sc.id} 对着的「${no}」：这个派活的单位（${goal}「${unit.name}」）下面没有哪一步用到它，看一看是不是对错了号`)
      }
      // to：不带斜杠的是这一份里的一屏；「完」；带斜杠的是别的小样 <上下文>/<主题>/<号>[/<屏 id>]
      const toCheck = (sc, dd) => {
        const to = String(dd?.to ?? '')
        if (to === '完') return
        if (!to.includes('/')) { if (!ids.includes(to)) say('错', cx, '界面', file, `屏 ${sc.id} 的「${dd?.act ?? ''}」指到的屏 ${to || '（空的）'} 这一份里没有`); return }
        const [ocx, otopic, ono, oscreen, ...more] = to.split('/')
        const where = `屏 ${sc.id} 的「${dd?.act ?? ''}」指到「${to}」`
        if (more.length || !ono) return say('错', cx, '界面', file, `${where}：别的小样写成 <上下文>/<主题>/<号>，指到那一份里的一屏写成 <上下文>/<主题>/<号>/<屏 id>`)
        if (!IDX[ocx]) return say('错', cx, '界面', file, `${where}：项目里没有上下文「${ocx}」`)
        const oth = IDX[ocx].themes[otopic]
        if (!oth) return say('错', cx, '界面', file, `${where}：上下文「${ocx}」的 业务/问题/ 下没有照新结构写的主题 ${otopic}`)
        if (!oth.items.some((it) => it.units.some((u) => u.id === ono))) return say('错', cx, '界面', file, `${where}：主题 ${otopic} 的树上没有这个派活的单位 ${ono}`)
        const of = path.join(cxDir(ocx), '界面', otopic, ono + '.json')
        if (!exists(of)) return say('提醒', cx, '界面', file, `${where}：那一段的小样还没有出（${rel(of)}）`)
        const od = load(of, ocx, '界面')
        if (od && oscreen !== undefined && !list(od.views).some((v) => list(v?.screens).some((x) => x?.id === oscreen))) say('错', cx, '界面', file, `${where}：那一份小样里没有屏 ${oscreen}`)
      }
      const used = new Set()
      for (const sc of screens) {
        if (!sc || typeof sc !== 'object') continue
        const html = path.join(folder, sc.file ?? sc.id + '.html')
        used.add(path.basename(html))
        if (!exists(html)) say('错', cx, '界面', file, `屏 ${sc.id} 的小样文件不在：${rel(html)}`)
        for (const dd of list(sc.does)) toCheck(sc, dd)
        if (sc.step != null) stepCheck(sc)
        if (exists(html)) {
          const marked = [...fs.readFileSync(html, 'utf8').matchAll(/data-ask="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/).filter(Boolean))
          const asks = list(sc.asks).map((a) => a?.id)
          for (const x of new Set(marked)) if (!asks.includes(x)) say('错', cx, '界面', html, `小样里标着 data-ask="${x}"，这一屏的 asks 里没有这条问题`)
        }
      }
      if (exists(folder)) for (const f of fs.readdirSync(folder)) if (f.endsWith('.html') && !used.has(f)) say('提醒', cx, '界面', path.join(folder, f), '哪一屏都没用到这份小样文件')
    }
  }

}
// 项目根下的几份
for (const f of ['上下文图.json', '现场.json', path.join('代码', '规范', '全局结构.json'), path.join('共享内核', '业务', '概念.json')]) if (exists(path.join(P, f))) load(path.join(P, f))

// —— 做不做和先后（工作区根下 做不做和先后.json，人在业务页上填，角色只读）——
{
  const f = path.join(P, '做不做和先后.json')
  const d = exists(f) ? load(f, '项目', '做不做') : null
  if (d) {
    const rows = Array.isArray(d.items) ? d.items : null
    if (!rows) say('错', '项目', '做不做', f, '要写成 { items: [{ context, topic, goal, decision, order?, why?, at }] }，现在没有 items 这一列')
    const seen = new Map(), orders = new Map()
    for (const [i, r] of (rows ?? []).entries()) {
      if (!r || typeof r !== 'object') { say('错', '项目', '做不做', f, `第 ${i + 1} 行不是一个对象`); continue }
      const who = `${r.context ?? '?'}/${r.topic ?? '?'}/${r.goal ?? '?'}`
      if (!['做', '不做', '再看'].includes(r.decision)) say('错', '项目', '做不做', f, `${who} 的 decision 写的是 ${JSON.stringify(r.decision)}：只写做、不做、再看里的一个`)
      if (seen.has(who)) say('错', '项目', '做不做', f, `${who} 有两行（第 ${seen.get(who)} 行和第 ${i + 1} 行）：一个业务事项只有一行`); else seen.set(who, i + 1)
      if (r.decision === '做') {
        if (r.order === undefined) say('错', '项目', '做不做', f, `${who} 是「做」的，没有写 order（先后）`)
        else if (!Number.isInteger(r.order) || r.order < 1) say('错', '项目', '做不做', f, `${who} 的 order 写的是 ${JSON.stringify(r.order)}：先后是 1 起的正整数，1 最先做`)
        else if (orders.has(r.order)) say('错', '项目', '做不做', f, `${who} 和 ${orders.get(r.order)} 都排第 ${r.order}：「做」的整个项目排一个顺序，不重号`)
        else orders.set(r.order, who)
      } else if (r.order !== undefined && ['不做', '再看'].includes(r.decision)) say('提醒', '项目', '做不做', f, `${who} 是「${r.decision}」的，却写了 order：只有「做」的排先后`)
      const th = IDX[r.context]?.themes[r.topic]
      if (!IDX[r.context]) say('提醒', '项目', '做不做', f, `${who}：项目里没有上下文「${r.context}」`)
      else if (!th) say('提醒', '项目', '做不做', f, `${who}：上下文「${r.context}」里没有照新结构写的主题 ${r.topic}（主题改了号，或者拿掉了）`)
      else if (!th.items.some((it) => it.id === r.goal)) say('提醒', '项目', '做不做', f, `${who}：主题 ${r.topic} 的树上没有业务事项 ${r.goal}（事项被删了、挪走了）`)
    }
  }
}

// —— 印出来：一个上下文一段，里面按业务、界面、架构、代码排，同一份文件的摆在一起 ——
const errs = found.filter((x) => x.level === '错'), notes = found.filter((x) => x.level === '提醒')
for (const cx of [...new Set(found.map((x) => x.cx))]) {
  console.log(`「${cx}」`)
  for (const part of ['全部', '做不做', '业务', '界面', '架构', '代码']) {
    const rows = found.filter((x) => x.cx === cx && x.part === part)
    for (const file of [...new Set(rows.map((x) => x.file))]) {
      console.log(`  ${part === '全部' ? '' : part + ' · '}${file}`)
      for (const x of rows.filter((y) => y.file === file)) console.log(`    ${x.level}：${x.text}`)
    }
  }
}
console.log(found.length ? `${errs.length} 处错，${notes.length} 处提醒` : '没查出毛病')
process.exit(errs.length ? 1 : 0)
