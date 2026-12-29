// 查工作区里角色交出的文件有没有硬伤：读不出的 JSON、指不到的引用、缺的文件。只看形状和引用，不看内容写得对不对。
// 用法：node tools/check.js <工作区> [<上下文名>]
//   角色交回之前自己跑一遍；指挥收活时再跑一遍，有「错」就退回给写那份文件的角色。
//   「错」是页面会画坏、下游会照着错的；「提醒」是不一定错、看一眼的。有「错」退出码 1。
// 查什么：
//   全部    每份 .json 读不读得出（原料/、_wip/ 不看）
//   业务    一个上下文（一个系统）里面分模块，文件怎么摆见 lib/layout.js：业务/ 下面是全局图.json、共享内核/概念.json、路线/，权限表在每个模块的 答案/权限.json，
//           业务/模块/<模块>/问题/ 里是模块、问题空间解构、mapping、待定（和人留的 留言.json），业务/模块/<模块>/答案/ 里是应用层.json 和 领域核心/。
//           交给 tools/check-module.js 查：系统这一级的几份查一次（mode system），每个模块查一次（mode module）；
//           它查哪几条用 node tools/check-module.js --list 看；报出来的每一句最后的〔〕里是那一条的号。这里另查几样：
//           这个上下文还是主题的摆法（业务/问题、业务/答案 两个文件夹还在）的报一句错，说要先搬成模块，这个上下文别的都不往下查；
//           更早的摆法留下的文件夹 业务/模块业务/<名>/ 报错；
//           更早的单个文件 业务/模块业务/<名>.json、业务/流程/ 下的流程文件、业务/概念/ 下的概念文件，工具和页面不读，各提醒一句；
//           目的、约束的出处（source）里写着的代码文件是不是也出现在别的模块的出处里（提醒，可能有一句放错了模块）；
//           两个模块各有一个同名的事件、同名的错误的报错〔名1〕：一个系统里事件、错误的名字不重，名字要带上是哪样东西。
//   界面    一个派活的单位一份 界面/<模块>/<号>.json，屏的小样在 界面/<模块>/<号>/。查：文件夹名是不是这个上下文里有文件夹的模块；module、goal 和文件夹名、文件名对不对得上；
//           号是不是这个模块里的一个派活的单位（事项下面第一层的段，或者事项）；屏号（几个视角之间也算）、问题号有没有重复；每一屏的小样文件在不在；
//           屏的 on（这一屏在哪个端上）是不是 项目.json 里这个上下文的 ends 里的一个，这个上下文有不止一个端、一屏却没有写 on 的提醒；
//           does 的 to：不带斜杠的是这一份里的一屏，带斜杠的是别的小样（<上下文>/<模块>/<号>[/<屏 id>]），树上找不到那个派活的单位是错，那一份小样还没有只提醒；
//           屏的 step：目的号要在这个派活的单位下面、写了谁来办（who），命令、查询的号要是这个模块里有的（这个单位下面没有哪一步用到它的只提醒）；
//           小样里 data-ask 标的问题在不在这一屏的 asks 里；文件夹里有没有哪一屏都不用的小样文件（提醒）；不认识的键（提醒）。
//           直接放在 界面/ 下面的 json 不是照模块放的小样：每一份提醒一句要放进模块的文件夹，不往下查
//   做不做  工作区根下 做不做和先后.json（人在业务页上填的）：读不读得出、decision 是不是做、不做、再看、upto（做到哪一轮为止）是不是主线、支线、体验增强、一个事项有没有两行、「做」的 order 是不是 1 起的正整数、
//           有没有重号（错）；「不做」「再看」写了 order、一行指着的上下文、模块、业务事项找不到（提醒）
//   架构    名字文件：模型/<模块>/名字.json 一个模块一份，模型/共享内核/名字.json 整个上下文一份。查指着的东西业务模型里有没有、名字的写法对不对、重没重名
//           （查什么在 lib/target.js 的 checkNames、checkKernelNames）；还有没起名的只提醒。模型/ 下面的文件夹名不是模块、也不是「共享内核」的报错。
//           业务文件有错的模块，它的名字文件和对照先不查（算不出目标代码结构），业务改对了再查。
//           对照：代码/对照/<模块>.json 一个模块一份，代码/对照/全局.json 是不归哪个模块的文件，代码/对照/<端>.json 一个端一份（查什么在 lib/target.js 的 checkMap）；
//           文件名不是模块、「全局」、这个上下文的一个端的报错；还留着 代码/对照.json 的报错，说要照模块分开。
//   规范    代码/规范/后端/ 和 代码/规范/<端>/ 下面各认三个文件名：结构设计、文件命名、技术选型；别的文件名、直接放在 代码/规范/ 下面的、不是「后端」也不是这个上下文的端的文件夹，页面不读（提醒）。
//           后端的结构设计里 modules 的一项写成 { module, dir }：dir 和这个模块名字文件的 module 不一样的提醒（页面只认名字文件的 module）
const fs = require('node:fs')
const path = require('node:path')
const { check: checkModule } = require('./check-module.js')
const { KERNEL, GLOBAL_MAP, checkNames, checkKernelNames, checkMap, targetOf, unitsByName, itemsOf, unitGoalIds } = require('../lib/target.js')
const { modules, namesFor, ctxOf, namesPath } = require('../lib/project.js')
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
const list = (x) => (Array.isArray(x) ? x : [])
const project = load(path.join(P, '项目.json'))
const contexts = list(project?.contexts).filter((c) => c && typeof c === 'object' && typeof c.name === 'string')
const names = contexts.map((c) => c.name)
if (onlyCx && !names.includes(onlyCx)) { console.error(`项目.json 里没有上下文「${onlyCx}」：有 ${names.join('、')}`); process.exit(1) }
const cxDir = (cx) => path.join(P, '上下文', cx)
const bizDir = (cx) => path.join(cxDir(cx), '业务')
const endsOf = (cx) => list(contexts.find((c) => c.name === cx)?.ends).filter((e) => typeof e === 'string' && e.trim())
// 还是主题的摆法的上下文：不照旧的读，只报一句要先搬
const themed = (cx) => layout.isThemed(bizDir(cx))
const OLD = '这个上下文的业务还是照主题摆的（业务/问题、业务/答案 两个文件夹还在）。现在一个上下文里面分模块，文件在 业务/模块/<模块>/问题、业务/模块/<模块>/答案 下面（权限表也是一个模块一份，在 答案/权限.json），全局图.json、共享内核/、路线/ 直接在 业务/ 下面。这个工作区要先搬成模块的摆法；没搬之前，工具不照旧的摆法读，这个上下文的业务、界面、架构都不往下查。'

// 读成索引：每个上下文每个模块里的号
// mods：键是模块的名字，一个有文件夹的模块一项 { goals 树上所有的号, steps 树上写了谁来办（who，一个角色或者几个角色的一列）的那几句的号（功能那一层，和有人去查的查询那一句）, acts 命令和查询的号,
//        tree 界面要用的几样（goals、命令、查询、响应、定时任务、mapping），items 业务事项和它们的派活的单位 }；界面的小样、做不做和先后指着它们
const IDX = {}
for (const cx of names) {
  const ix = (IDX[cx] = { mods: {} })
  const b = bizDir(cx)
  if (themed(cx)) continue
  for (const m of layout.modulesIn(b, dirsIn)) {
    const L = layout.mod(b, m)
    const part = (fp) => (exists(fp) ? load(fp, cx, '业务') : null) ?? {}
    const goals = new Set(), steps = new Set(), acts = new Set()
    const tree0 = part(path.join(L.q, '问题空间解构.json')), app = part(L.app)
    ;(function walk(l) { for (const g of list(l)) if (g && typeof g === 'object') { if (g.id) { goals.add(g.id); if ((Array.isArray(g.who) ? g.who : [g.who]).some((w) => typeof w === 'string' && w.trim())) steps.add(g.id) } walk(g['sub-goals']) } })(tree0.goals)
    for (const k of ['commands', 'queries']) for (const x of list(app[k])) if (x?.id) acts.add(x.id)
    const tree = { goals: list(tree0.goals), commands: list(app.commands), queries: list(app.queries), handlers: list(app.handlers), 'scheduled-sys-jobs': list(app['scheduled-sys-jobs']), mapping: part(path.join(L.q, 'mapping.json')).mapping ?? {} }
    let items = []; try { items = itemsOf(tree) } catch { items = [] }
    ix.mods[m] = { goals, steps, acts, tree, items }
  }
}

for (const cx of names) {
  if (onlyCx && cx !== onlyCx) continue
  const c = cxDir(cx)
  if (!exists(c)) continue
  walkJson(c, cx, '全部')
  const B = bizDir(cx), LB = layout.at(B)
  if (themed(cx)) { say('错', cx, '业务', B, OLD); continue }

  // —— 业务 ——
  // 更早的摆法留下的：工具和页面都不读
  const mdir = path.join(B, '模块业务'), mods = layout.modulesIn(B, dirsIn)
  for (const t of dirsIn(mdir)) say('错', cx, '业务', path.join(mdir, t), `模块业务/${t}/ 是更早的摆法（一个主题一个文件夹六个文件），工具和页面不读它：照模块重新写进 业务/模块/<模块>/问题、业务/模块/<模块>/答案，写完把这个文件夹拿掉`)
  for (const { file } of jsonIn(mdir)) say('提醒', cx, '业务', file, '这一份是更早的写法（一个文件写完一块业务），工具和页面不读它：照模块改写进 业务/模块/<模块>/问题、业务/模块/<模块>/答案，写完把这一份拿掉')
  for (const { file } of jsonIn(path.join(B, '流程'))) say('提醒', cx, '业务', file, '更早的写法留下的流程文件，工具和页面不读它：内容并进模块的树（业务/模块/<模块>/问题/问题空间解构.json）以后把这一份拿掉')
  const cdir = path.join(B, '概念')
  if (exists(cdir)) say('提醒', cx, '业务', cdir, '业务/概念/ 是更早的写法留下的概念文件，工具和页面不读它：概念图由页面照每个模块的领域核心算，几个模块共用的概念写在 业务/共享内核/概念.json。把这个文件夹拿掉')

  // 系统这一级的几份（全局图、权限表、共享内核的概念、成员的名字重不重复）查一次，每个模块各查一次
  const at = (f) => (path.isAbsolute(f) ? f : path.join(B, f))
  const put = (r) => { for (const e of r.errs) say('错', cx, '业务', at(e.file), `${e.msg}〔${e.code}〕`); for (const w of r.warns) say('提醒', cx, '业务', at(w.file), `${w.msg}〔${w.code}〕`) }
  const sys = (exists(LB.map) || exists(LB.oldPerm) || exists(LB.kernel) || mods.length) ? checkModule(B, { mode: 'system' }) : { errs: [], warns: [] }
  put(sys)
  // 全局图上外面的系统，名字和项目里别的上下文只差一点的：上下文地图上的线照名字一字不差地对，差一点就算不出来
  {
    let mj = null; try { mj = JSON.parse(fs.readFileSync(LB.map, 'utf8')) } catch {}
    const norm = (t) => String(t).replace(/\s+/g, '').toLowerCase()
    for (const x of list(mj?.externals)) {
      const id = x?.id; if (typeof id !== 'string' || norm(id).length < 2 || names.includes(id)) continue
      const near = names.find((n) => n !== cx && norm(n).length >= 2 && (norm(n) === norm(id) || (Math.min(norm(n).length, norm(id).length) >= 3 && (norm(n).includes(norm(id)) || norm(id).includes(norm(n))))))
      if (near) say('提醒', cx, '业务', LB.map, `externals 里的「${id}」和项目里的上下文「${near}」名字只差一点：是不是指这个上下文？是的话，名字要和 项目.json 里写的一字不差，上下文地图上的线照这个名字算，差一个字就算不出来；不是的话不用改`)
    }
  }
  // 目的、约束的出处里写着的代码文件：同一个文件出现在两个模块的出处里，可能有一句放错了模块
  const codeIn = (t) => [...new Set(String(t ?? '').match(/[\w\-./\\]+\.(?:tsx?|jsx?|vue|py|java|cs|go|rb|php|kt|swift|sql)\b/g) ?? [])]
  const walkGoals = (l, out = []) => { for (const g of list(l)) if (g && typeof g === 'object') { out.push(g); walkGoals(g['sub-goals'], out) } return out }
  const sourced = (m) => walkGoals(IDX[cx].mods[m]?.tree.goals).flatMap((g) => [g, ...list(g.constraints)]).filter((x) => x && typeof x === 'object')
  const srcMods = new Map()
  for (const m of mods) for (const x of sourced(m)) for (const p of codeIn(x.source)) srcMods.set(p, (srcMods.get(p) ?? new Set()).add(m))
  const modErrs = new Map()
  for (const m of mods) {
    const L = layout.mod(B, m)
    const r = checkModule(L.dir, { mode: 'module' })
    modErrs.set(m, r.errs.length)
    put(r)
    const shared = [...new Set(sourced(m).flatMap((x) => codeIn(x.source)))].filter((p) => [...(srcMods.get(p) ?? [])].some((o) => o !== m))
    if (shared.length) say('提醒', cx, '业务', path.join(L.q, '问题空间解构.json'), `出处里写着的 ${shared.join('、')} 也在别的模块（${[...new Set(shared.flatMap((p) => [...srcMods.get(p)]).filter((o) => o !== m))].join('、')}）的出处里：看一看是不是有一句目的或者约束放错了模块`)
  }

  // 事件、错误的名字一个系统里不重：两个模块各有一个同名的事件或者错误，说明至少有一个名字没有说出它是哪样东西的
  const answerFiles = (d) => (exists(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? answerFiles(path.join(d, e.name)) : e.name.endsWith('.json') ? [path.join(d, e.name)] : [])) : [])
  const namedIn = (m) => { const ev = new Set(), er = new Set()
    const walk = (x, top) => { if (Array.isArray(x)) x.forEach((y) => walk(y)); else if (x && typeof x === 'object') { if (x.kind === '规则的检查' && typeof x.error === 'string' && x.error.trim()) er.add(x.error.trim()); if (top) for (const e of list(x.events)) if (e && typeof e.name === 'string' && e.name.trim()) ev.add(e.name.trim()); Object.values(x).forEach((y) => walk(y)) } }
    for (const p of answerFiles(path.join(layout.mod(B, m).dir, '答案'))) { try { walk(JSON.parse(fs.readFileSync(p, 'utf8')), true) } catch { /* 读不出的上面报过 */ } }
    return { 事件: ev, 错误: er } }
  const NAMED = mods.map((m) => [m, namedIn(m)])
  for (const kind of ['事件', '错误']) { const seen = new Map()
    for (const [m, n] of NAMED) for (const name of n[kind]) seen.set(name, [...(seen.get(name) ?? []), m])
    for (const [name, ms] of seen) if (ms.length > 1) say('错', cx, '业务', path.join(layout.mod(B, ms[1]).dir, '答案'), `模块「${ms.join('」「')}」各有一个${kind}叫「${name}」。一个系统里${kind}的名字不重：名字要带上是哪样东西${kind === '事件' ? '发生了什么，比如「预算调整已批准」「报销单已由部门经理批准」，不只写「已批准」' : '的哪条规矩没有守住，比如「报销单不是待审核的状态」，不只写「不是待审核的状态」'}。照各自讲的那样东西把名字写全〔名1〕`) }

  // —— 架构 ——
  // 名字文件：每个模块一份、共享内核一份，都读出来（读不出的上面已经报过）。合成一份的模块由 lib/project.js 给；业务文件读不出的时候它给不出来，那时名字文件和对照都先不查
  let MS = []; try { MS = modules(B) } catch { MS = [] }
  const ctx = ctxOf(cx, B)
  const ndir = path.join(c, '模型')
  const kernelNf = namesPath(c, KERNEL), NM = { kernel: exists(kernelNf) ? load(kernelNf, cx, '架构') : null, modules: {} }
  for (const m of mods) { const nf = namesPath(c, m); NM.modules[m] = exists(nf) ? load(nf, cx, '架构') : null }
  // 共享内核里写了概念、有模块已经起了名字、共享内核那一份却整份没有：提醒一条
  if (!exists(kernelNf) && exists(LB.kernel) && mods.some((m) => exists(namesPath(c, m)))) { let k = null; try { k = JSON.parse(fs.readFileSync(LB.kernel, 'utf8')) } catch { k = null }; const cs = list(k?.concepts).map((x) => x?.name).filter((x) => typeof x === 'string' && x.trim()); if (cs.length) say('提醒', cx, '架构', kernelNf, `共享内核里的概念（${cs.join('、')}）还没有起英文名：共享内核的名字文件（模型/${KERNEL}/名字.json）整份没有，用到这些概念的属性软件工程师写不了`) }
  for (const d of dirsIn(ndir)) if (d !== KERNEL && !mods.includes(d)) say('错', cx, '架构', path.join(ndir, d), `模型/${d}/ 这个文件夹的名字不是这个上下文里有文件夹的模块（业务/模块/ 下面有：${mods.join('、') || '一个也没有'}），也不是「${KERNEL}」：名字文件放在 模型/<模块>/名字.json，共享内核的那一份放在 模型/${KERNEL}/名字.json`)
  const sysErrs = sys.errs.length
  const okMods = MS.filter((x) => !modErrs.get(x.module) && !sysErrs)
  for (const x of okMods) {
    const nf = namesPath(c, x.module)
    if (!NM.modules[x.module]) continue
    const n = checkNames(x.data, namesFor(NM, x.module), ctx)
    for (const e of n.errs) say('错', cx, '架构', nf, e); for (const w of n.warns) say('提醒', cx, '架构', nf, w)
  }
  if (NM.kernel && !sysErrs) { const n = checkKernelNames(NM.kernel, ctx.kernel); for (const e of n.errs) say('错', cx, '架构', kernelNf, e); for (const w of n.warns) say('提醒', cx, '架构', kernelNf, w) }

  // 对照：代码/对照/<模块>.json、全局.json、<端>.json
  const ends = endsOf(cx)
  // 原型.json：一个地址的写 { url, start, note? }；几个端各起各的写 { ends: { <端>: { url, start, note? } } }
  {
    const pf = path.join(c, '代码', '原型.json')
    if (exists(pf)) {
      const p = load(pf, cx, '代码')
      if (p && typeof p === 'object' && p.ends !== undefined) {
        if (!p.ends || typeof p.ends !== 'object' || Array.isArray(p.ends)) say('错', cx, '代码', pf, '原型.json 的 ends 写成 { <端>: { url, start, note? } }，一个端一项')
        else for (const [e, x] of Object.entries(p.ends)) {
          if (!ends.includes(e)) say('错', cx, '代码', pf, `原型.json 的 ends 里写着「${e}」，它不是 项目.json 里上下文「${cx}」的端（${ends.join('、') || '这个上下文还没有写 ends'}）`)
          if (!x || typeof x !== 'object' || typeof x.url !== 'string' || !x.url.trim()) say('错', cx, '代码', pf, `原型.json 的 ends 里「${e}」这一项没有写 url（打开这个端的原型的地址）`)
        }
      }
    }
  }
  const oldMap = path.join(c, '代码', '对照.json')
  if (exists(oldMap)) say('错', cx, '架构', oldMap, `对照现在照模块分开：代码/对照/<模块>.json 一个模块一份，不归哪个模块的文件列在 代码/对照/${GLOBAL_MAP}.json，一个端的文件列在 代码/对照/<端>.json。这一份工具和页面不读，分开以后拿掉`)
  for (const { name, file } of jsonIn(path.join(c, '代码', '对照'))) {
    const map = load(file, cx, '架构'); if (!map) continue
    let r = null
    if (name === GLOBAL_MAP) {
      // 全局的那一份只有共享内核的代码写 is：拿任意一个没有错的模块算出共享内核那几行
      const any = okMods[0]
      const units = NM.kernel && !sysErrs && any ? unitsByName(targetOf(any.data, namesFor(NM, any.module), ctx).mid, KERNEL) : null
      r = checkMap(map, units, 'global')
    } else if (mods.includes(name)) {
      const x = okMods.find((y) => y.module === name)
      if (!x) continue   // 这个模块的业务文件有错，上面已经报了，对照先不查
      r = checkMap(map, NM.modules[name] ? unitsByName(targetOf(x.data, namesFor(NM, name), ctx).mid, name) : null, 'module')
    } else if (ends.includes(name)) r = checkMap(map, null, 'end')
    else { say('错', cx, '架构', file, `代码/对照/ 下面的文件名要是这个上下文里有文件夹的模块（${mods.join('、') || '一个也没有'}）、「${GLOBAL_MAP}」，或者这个上下文的一个端（项目.json 里它的 ends：${ends.join('、') || '没有写'}）。「${name}」哪一样都不是`); continue }
    for (const e of r.errs) say('错', cx, '架构', file, e); for (const w of r.warns) say('提醒', cx, '架构', file, w)
  }

  // —— 规范：代码/规范/后端/ 和 代码/规范/<端>/ 下面各认三个文件名 ——
  const specDir = path.join(c, '代码', '规范'), BACKEND = '后端', SPEC_FILES = ['结构设计', '文件命名', '技术选型']
  for (const { file } of jsonIn(specDir)) say('提醒', cx, '代码', file, `规范照后端和各个端分文件夹：代码/规范/${BACKEND}/ 和 代码/规范/<端>/ 下面各有 ${SPEC_FILES.join('、')}。直接放在 代码/规范/ 下面的这一份页面不读，挪进对应的文件夹`)
  for (const d of dirsIn(specDir)) {
    if (d !== BACKEND && !ends.includes(d)) { say('提醒', cx, '代码', path.join(specDir, d), `代码/规范/ 下面的文件夹只认「${BACKEND}」和这个上下文的端（项目.json 里它的 ends：${ends.join('、') || '没有写'}）。「${d}」页面不读`); continue }
    for (const { name, file } of jsonIn(path.join(specDir, d))) if (!SPEC_FILES.includes(name)) say('提醒', cx, '代码', file, `一个规范的文件夹里只认三个文件名：${SPEC_FILES.join('、')}。这一份页面不读`)
  }
  // 模块的代码文件夹名只认名字文件的 module：后端的结构设计里 modules 写的不一样的提醒
  const stFile = path.join(specDir, BACKEND, '结构设计.json'), st = exists(stFile) ? load(stFile, cx, '代码') : null
  for (const row of list(st?.modules)) {
    if (!row || typeof row !== 'object') continue
    if (row.topic !== undefined) { say('提醒', cx, '代码', stFile, `modules 里有一项还写着 topic「${row.topic}」：一个上下文里面现在分模块，这一项写成 { module: 模块的名字, dir: 它的代码文件夹名 }`); continue }
    const en = typeof NM.modules[row.module]?.module === 'string' ? NM.modules[row.module].module.trim() : ''
    if (en && row.dir !== en) say('提醒', cx, '代码', stFile, `modules 里模块「${row.module}」的文件夹写的是「${row.dir ?? ''}」，这个模块的名字文件（模型/${row.module}/名字.json）里它叫「${en}」：页面算每一样该放在哪只认名字文件的 module，这里照它写`)
  }

  // —— 界面 ——
  const readTree = (p) => { try { return list(JSON.parse(fs.readFileSync(p, 'utf8')).goals) } catch { return [] } }
  // 直接放在 界面/ 下面的 json：页面不读它，每一份提醒一句，不往下查
  const udir = path.join(c, '界面')
  for (const { file } of jsonIn(udir)) say('提醒', cx, '界面', file, '界面/ 下面的小样要放在模块的文件夹里：界面/<模块>/<号>.json')
  for (const m of dirsIn(udir)) {
    const tdir = path.join(udir, m), th = IDX[cx].mods[m]
    if (!th) { say('错', cx, '界面', tdir, `界面/${m}/ 这个文件夹的名字不是这个上下文里有文件夹的模块（业务/模块/ 下没有 ${m}/）：小样放在 界面/<模块>/<号>.json`); continue }
    const units = th.items.flatMap((it) => it.units.map((u) => ({ ...u, item: it.id })))
    for (const { name: goal, file } of jsonIn(tdir)) {
      const d = load(file, cx, '界面'); if (!d) continue
      const folder = path.join(tdir, goal), unit = units.find((u) => u.id === goal)
      if (d.module !== m) say('错', cx, '界面', file, `module 要写模块的名字「${m}」（和文件夹名一样），写的是 ${JSON.stringify(d.module)}${d.topic !== undefined ? '；这一份还写着 topic，把 topic 换成 module' : ''}`)
      if (d.goal !== goal) say('错', cx, '界面', file, `goal 要写这一份对着的派活的单位的号 ${goal}（和文件名一样），写的是 ${JSON.stringify(d.goal)}`)
      if (!unit) say('错', cx, '界面', file, `${goal} 不是模块「${m}」里的一个派活的单位：派活的单位是业务事项下面第一层的段，或者事项本身（没有分段的事项、分了段的事项里不在哪一段里的几步）。这个模块里有：${units.map((u) => u.id + '「' + u.name + '」').join('、') || '一个也没有'}`)
      for (const k of Object.keys(d)) if (!['module', 'goal', 'views'].includes(k) && !(k === 'topic' && d.module !== m)) say('提醒', cx, '界面', file, `不认识的键「${k}」：小样最外面只有 module、goal、views${k === 'topic' ? '（topic 换成了 module，拿掉）' : k === 'req' || k === 'title' ? '（照段出的小样不写需求编号、不写标题，段的名字页面从树上取）' : k === 'finds' ? '（发现的事由指挥记成那个模块的留言）' : k === 'flow' ? '（flow 指着更早的流程文件，改照段出）' : ''}`)
      const views = list(d.views)
      for (const v of views) for (const k of Object.keys(v ?? {})) if (!['who', 'screens'].includes(k)) say('提醒', cx, '界面', file, `视角「${v.who ?? ''}」上有不认识的键「${k}」：一个视角只有 who、screens`)
      const screens = views.flatMap((v) => list(v?.screens)), ids = screens.map((sc) => sc?.id)
      for (const x of dups(ids)) say('错', cx, '界面', file, `屏号重复：${x}（几个视角之间也不能重）`)
      for (const x of dups(screens.flatMap((sc) => list(sc?.asks).map((a) => a?.id)))) say('错', cx, '界面', file, `问题号重复：${x}`)
      // step：目的号要落在这个派活的单位下面、写了谁来办；命令、查询的号要是这个模块里有的，这个单位下面没有哪一步用到它的只提醒
      const inUnit = unit ? unitGoalIds(th.tree, goal) : new Set()
      const usedActs = new Set()
      for (const g of list(th.tree.mapping.goals)) if (inUnit.has(g?.goal) && typeof g.feature === 'string') usedActs.add(g.feature)
      const feats = [...th.tree.commands, ...th.tree.queries, ...th.tree.handlers, ...th.tree['scheduled-sys-jobs']]
      for (let again = true; again;) { again = false; for (const o of feats) if (usedActs.has(o?.id)) for (const st of list(o.steps)) if (st?.kind === '用查询' && typeof st.ref === 'string' && !usedActs.has(st.ref)) { usedActs.add(st.ref); again = true } }
      const stepCheck = (sc) => {
        const no = String(sc.step)
        if (/^g-/.test(no)) {
          if (!th.goals.has(no)) return say('错', cx, '界面', file, `屏 ${sc.id} 对着的 ${no}：模块「${m}」的树上没有这一句目的`)
          if (unit && !inUnit.has(no)) return say('错', cx, '界面', file, `屏 ${sc.id} 对着的 ${no} 不在这个派活的单位（${goal}「${unit.name}」）下面${unit.kind === '事项' && !unit.whole ? '：这一份是事项里不在哪一段里的几步，段里的步骤照段另出小样' : ''}`)
          if (!th.steps.has(no)) say('错', cx, '界面', file, `屏 ${sc.id} 对着的 ${no}：模块「${m}」的树上这一句没有写谁来办（who），不是有人办的一步（屏对着的是功能那一层、或者有人去查的查询那一句；没有这样一句的，写命令或者查询的号）`)
        } else if (no.includes('/')) say('错', cx, '界面', file, `屏 ${sc.id} 的 step「${sc.step}」：step 只写号，不带模块的名字（一份小样只在一个模块里）`)
        else if (!th.acts.has(no)) say('错', cx, '界面', file, `屏 ${sc.id} 对着的「${no}」：模块「${m}」里没有这个号的命令或者查询`)
        else if (unit && !usedActs.has(no)) say('提醒', cx, '界面', file, `屏 ${sc.id} 对着的「${no}」：这个派活的单位（${goal}「${unit.name}」）下面没有哪一步用到它，看一看是不是对错了号`)
      }
      // to：不带斜杠的是这一份里的一屏；「完」；带斜杠的是别的小样 <上下文>/<模块>/<号>[/<屏 id>]
      const toCheck = (sc, dd) => {
        const to = String(dd?.to ?? '')
        if (to === '完') return
        if (!to.includes('/')) { if (!ids.includes(to)) say('错', cx, '界面', file, `屏 ${sc.id} 的「${dd?.act ?? ''}」指到的屏 ${to || '（空的）'} 这一份里没有`); return }
        const [ocx, omod, ono, oscreen, ...more] = to.split('/')
        const where = `屏 ${sc.id} 的「${dd?.act ?? ''}」指到「${to}」`
        if (more.length || !ono) return say('错', cx, '界面', file, `${where}：别的小样写成 <上下文>/<模块>/<号>，指到那一份里的一屏写成 <上下文>/<模块>/<号>/<屏 id>`)
        if (!IDX[ocx]) return say('错', cx, '界面', file, `${where}：项目里没有上下文「${ocx}」`)
        const oth = IDX[ocx].mods[omod]
        if (!oth) return say('错', cx, '界面', file, `${where}：上下文「${ocx}」的 业务/模块/ 下没有模块「${omod}」`)
        if (!oth.items.some((it) => it.units.some((u) => u.id === ono))) return say('错', cx, '界面', file, `${where}：模块「${omod}」的树上没有这个派活的单位 ${ono}`)
        const of = path.join(cxDir(ocx), '界面', omod, ono + '.json')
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
        if (sc.on !== undefined && !ends.includes(sc.on)) say('错', cx, '界面', file, `屏 ${sc.id} 的 on 写的是 ${JSON.stringify(sc.on)}：on 是这一屏在哪个端上，要是 项目.json 里上下文「${cx}」的 ends 里的一个（${ends.join('、') || '这个上下文还没有写 ends'}）`)
        if (sc.on === undefined && ends.length > 1) say('提醒', cx, '界面', file, `屏 ${sc.id} 没有写 on：上下文「${cx}」有不止一个端（${ends.join('、')}），这一屏在哪个端上要写出来`)
        for (const dd of list(sc.does)) toCheck(sc, dd)
        if (sc.step != null) stepCheck(sc)
        if (exists(html)) {
          const marked = [...fs.readFileSync(html, 'utf8').matchAll(/data-ask="([^"]*)"/g)].flatMap((x) => x[1].split(/\s+/).filter(Boolean))
          const asks = list(sc.asks).map((a) => a?.id)
          for (const x of new Set(marked)) if (!asks.includes(x)) say('错', cx, '界面', html, `小样里标着 data-ask="${x}"，这一屏的 asks 里没有这条问题`)
        }
      }
      // 业务方案里去向对着这一段的步骤的动作，要有一屏对着那一步：屏是照单角色操作流排的，人要在系统里做的一下没有屏，就是漏画了
      if (screens.length) {
        const tree = readTree(path.join(c, '业务', '模块', m, '问题', '问题空间解构.json'))
        const under = (id, top) => id === top || String(id).startsWith(top + '.')
        const steps = screens.map((sc) => sc?.step).filter((x) => typeof x === 'string')
        for (const g of tree) for (const l of list(g?.work?.lines)) for (const f of list(l?.flows)) for (const a of list(f?.actions)) {
          const x = a?.to?.goal
          if (typeof x !== 'string' || !under(x, goal)) continue
          // 这一份是整个事项的小样、事项又分了段的：落在哪一段里的动作归那一段自己的小样查，这里只查不在哪一段里的几步
          if (g?.id === goal && list(g['sub-goals']).some((k) => k?.stage === true && under(x, k.id))) continue
          if (!steps.some((s) => under(s, x) || under(x, s))) say('提醒', cx, '界面', file, `业务方案里的动作 ${a.id}「${String(a.does ?? '').slice(0, 16)}」要在系统里做（去向对着 ${x}），这一份小样里没有哪一屏的 step 对着这一步：补一屏，或者在已有的一屏上办它、把那一屏的 step 写成这一步`)
        }
      }
      if (exists(folder)) for (const f of fs.readdirSync(folder)) if (f.endsWith('.html') && !used.has(f)) say('提醒', cx, '界面', path.join(folder, f), '哪一屏都没用到这份小样文件')
    }
  }
}
// 项目根下的几份
for (const f of ['现场.json', path.join('代码', '规范', '全局结构.json')]) if (exists(path.join(P, f))) load(path.join(P, f))
if (exists(path.join(P, '上下文图.json'))) say('提醒', '', '业务', path.join(P, '上下文图.json'), '上下文之间的线现在照各个上下文的全局图算，这个文件没有人读了。把里面的每一条来往画到用到对方的那个上下文的全局图上（对方写在 externals 里，名字写那个上下文的名字），再把这个文件删掉')

// —— 做不做和先后（工作区根下 做不做和先后.json，人在业务页上填，角色只读）——
{
  const f = path.join(P, '做不做和先后.json')
  const d = exists(f) ? load(f, '项目', '做不做') : null
  if (d) {
    const rows = Array.isArray(d.items) ? d.items : null
    if (!rows) say('错', '项目', '做不做', f, '要写成 { items: [{ context, module, goal, decision, order?, upto?, why?, at }] }，现在没有 items 这一列')
    const seen = new Map(), orders = new Map()
    for (const [i, r] of (rows ?? []).entries()) {
      if (!r || typeof r !== 'object') { say('错', '项目', '做不做', f, `第 ${i + 1} 行不是一个对象`); continue }
      const who = `${r.context ?? '?'}/${r.module ?? '?'}/${r.goal ?? '?'}`
      if (!['做', '不做', '再看'].includes(r.decision)) say('错', '项目', '做不做', f, `${who} 的 decision 写的是 ${JSON.stringify(r.decision)}：只写做、不做、再看里的一个`)
      if (r.upto !== undefined && !['主线', '支线', '体验增强'].includes(r.upto)) say('错', '项目', '做不做', f, `${who} 的 upto 写的是 ${JSON.stringify(r.upto)}：做到哪一轮为止只写主线、支线、体验增强里的一个，没有写的当作主线`)
      else if (r.upto !== undefined && r.decision !== '做') say('提醒', '项目', '做不做', f, `${who} 是「${r.decision}」的，却写了 upto：只有「做」的才说做到哪一轮为止`)
      if (seen.has(who)) say('错', '项目', '做不做', f, `${who} 有两行（第 ${seen.get(who)} 行和第 ${i + 1} 行）：一个业务事项只有一行`); else seen.set(who, i + 1)
      if (r.decision === '做') {
        if (r.order === undefined) say('错', '项目', '做不做', f, `${who} 是「做」的，没有写 order（先后）`)
        else if (!Number.isInteger(r.order) || r.order < 1) say('错', '项目', '做不做', f, `${who} 的 order 写的是 ${JSON.stringify(r.order)}：先后是 1 起的正整数，1 最先做`)
        else if (orders.has(r.order)) say('错', '项目', '做不做', f, `${who} 和 ${orders.get(r.order)} 都排第 ${r.order}：「做」的整个项目排一个顺序，不重号`)
        else orders.set(r.order, who)
      } else if (r.order !== undefined && ['不做', '再看'].includes(r.decision)) say('提醒', '项目', '做不做', f, `${who} 是「${r.decision}」的，却写了 order：只有「做」的排先后`)
      const th = IDX[r.context]?.mods[r.module]
      if (!IDX[r.context]) say('提醒', '项目', '做不做', f, `${who}：项目里没有上下文「${r.context}」`)
      else if (themed(r.context)) continue   // 还是主题的摆法的上下文，上面已经报过要先搬
      else if (r.module === undefined && r.topic !== undefined) say('提醒', '项目', '做不做', f, `${r.context}/${r.topic}/${r.goal ?? '?'}：这一行还写着 topic，现在一行写成 { context, module, goal, … }，module 是模块的名字`)
      else if (!th) say('提醒', '项目', '做不做', f, `${who}：上下文「${r.context}」里没有模块「${r.module}」的文件夹（模块改了名字，或者拿掉了）`)
      else if (!th.items.some((it) => it.id === r.goal)) say('提醒', '项目', '做不做', f, `${who}：模块「${r.module}」的树上没有业务事项 ${r.goal}（事项被删了、挪走了）`)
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
