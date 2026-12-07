// 查工作区里角色交出的文件有没有硬伤：读不出的 JSON、指不到的引用、缺的文件。只看形状和引用，不看内容写得对不对。
// 用法：node tools/check.js <工作区> [<上下文名>]
//   角色交回之前自己跑一遍；指挥收活时再跑一遍，有「错」就退回给写那份文件的角色。
//   「错」是页面会画坏、下游会照着错的；「提醒」是不一定错、看一眼的。有「错」退出码 1。
// 查什么：
//   全部    每份 .json 读不读得出（原料/、_wip/ 不看）
//   业务    分了子主题的主题：子主题号重不重复、撞不撞主题号，每个子主题有没有概念文件，子主题之间的线两头在不在，子文件夹里有没有图上没有的文件
//           业务/流程/ 下的流程文件是旧写法，不再查里面：只提醒一句「旧写法的流程文件，主题改写时把内容并进主题的六个文件」
//           全局图：写没写整个上下文的背景（提醒）
//           模块业务：新写法是一个主题一个文件夹 模块业务/<主题>/，里面固定六个文件（主题、问题空间解构、应用层、成员、mapping、待定）。每个文件夹交给 tools/check-theme.js 查，
//           它查哪几条用 node tools/check-theme.js --list 看；报出来的每一句最后的〔〕里是那一条的号。这里另查四样：文件夹的名字是不是全局图上的主题（不是是错）；
//           同一个主题是不是又有文件夹又有旧写法的单个文件（是错）；新写法的主题是不是还留着概念文件（提醒，概念图由页面照成员文件算）；
//           目的、约束的出处（source）里写着的代码文件是不是也出现在别的主题的出处里（提醒，可能有一句放错了主题）。
//           跨主题对名字（提醒）：一步外部查询、外部命令指着同一个上下文里另一个照六个文件写的主题时，那个主题里有没有叫这个名字的命令或者查询，它的 exposed-to 里有没有这边主题的名字。
//           旧写法是一个主题一个文件 模块业务/<主题>.json：只提醒一句「这个主题还是旧写法，要照新结构改写」，里面不再查；它的概念文件也不再查
//   界面    屏号、问题号有没有重复；每一屏的小样文件在不在；does 的 to 指不指得到屏；topic 写的是不是新写法的主题；
//           屏的 step 指着的那一步在不在：目的号要是主题的树上写了谁来办（who）的一步，别的要是那个主题的命令或者查询的号；还写着 flow 的是旧写法，只提醒；
//           小样里 data-ask 标的问题在不在这一屏的 asks 里；文件夹里有没有哪一屏都不用的小样文件（提醒）
//   架构    名字文件（模型/<主题>/名字.json）：指着的东西业务模型里有没有、名字的写法对不对、重没重名；还有没起名的只提醒
//           结构设计（代码/规范/结构设计.json）里一个主题的文件夹（modules 的 dir）和这个主题名字文件的 module 是不是一样（提醒：页面只认名字文件的 module）
//           对照（代码/对照.json）：指着的主题、英文名在不在；认不出的写没写它是什么；一个文件列没列两次
const fs = require('node:fs')
const path = require('node:path')
const { check: checkTheme } = require('./check-theme.js')
const { checkNames, checkMap, targetOf, unitsByName } = require('../lib/target.js')
const { themes } = require('../lib/project.js')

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
// themes：键是主题号，一个新写法的主题一项 { goals 树上所有的号, steps 树上写了谁来办（who，一个角色或者几个角色的一列）的那几句的号（功能那一层，和有人去查的查询那一句）, acts 命令和查询的号 }；界面的屏指着它们
const IDX = {}
for (const cx of names) {
  const c = cxDir(cx), ix = (IDX[cx] = { themes: {} })
  for (const t of dirsIn(path.join(c, '业务', '模块业务'))) {
    const part = (f) => { const fp = path.join(c, '业务', '模块业务', t, f + '.json'); return (exists(fp) ? load(fp, cx, '业务') : null) ?? {} }
    const goals = new Set(), steps = new Set(), acts = new Set(), list = (x) => (Array.isArray(x) ? x : [])
    ;(function walk(l) { for (const g of list(l)) if (g && typeof g === 'object') { if (g.id) { goals.add(g.id); if ((Array.isArray(g.who) ? g.who : [g.who]).some((w) => typeof w === 'string' && w.trim())) steps.add(g.id) } walk(g['sub-goals']) } })(part('问题空间解构').goals)
    const app = part('应用层')
    for (const k of ['commands', 'queries']) for (const x of list(app[k])) if (x?.id) acts.add(x.id)
    ix.themes[t] = { goals, steps, acts }
  }
}

for (const cx of names) {
  if (onlyCx && cx !== onlyCx) continue
  const c = cxDir(cx)
  if (!exists(c)) continue
  walkJson(c, cx, '全部')

  // —— 业务 ——
  // 业务/流程/ 下的流程文件是旧写法：里面不再查，只提醒一句
  for (const { file } of jsonIn(path.join(c, '业务', '流程'))) say('提醒', cx, '业务', file, '旧写法的流程文件，主题改写时把内容并进主题的六个文件')

  // 子主题：主题那份概念文件里有 subs 的，每个子主题一份 概念/<主题>/<子主题>.json
  const cdir = path.join(c, '业务', '概念'), gp = path.join(c, '业务', '全局图.json')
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

  // —— 模块业务：新写法一个主题一个文件夹，里面固定六个文件，交给 tools/check-theme.js 查；旧写法（一个主题一个文件）只提醒一句 ——
  const mdir = path.join(c, '业务', '模块业务'), themeDirs = dirsIn(mdir)
  // 目的、约束的出处里写着的代码文件：同一个文件出现在两个主题的出处里，可能有一句放错了主题
  const codeIn = (t) => [...new Set(String(t ?? '').match(/[\w\-./\\]+\.(?:tsx?|jsx?|vue|py|java|cs|go|rb|php|kt|swift|sql)\b/g) ?? [])]
  const walkGoals = (list, out = []) => { for (const g of Array.isArray(list) ? list : []) if (g && typeof g === 'object') { out.push(g); walkGoals(g['sub-goals'], out) } return out }
  const sourced = (topic) => { const gf = path.join(mdir, topic, '问题空间解构.json'), d = exists(gf) ? load(gf, cx, '业务') : null; return walkGoals(d?.goals).flatMap((g) => [g, ...(Array.isArray(g.constraints) ? g.constraints : [])]).filter((x) => x && typeof x === 'object') }
  const srcTopics = new Map()
  for (const t of themeDirs) for (const x of sourced(t)) for (const p of codeIn(x.source)) srcTopics.set(p, (srcTopics.get(p) ?? new Set()).add(t))
  for (const t of themeDirs) {
    const dir = path.join(mdir, t), old = path.join(mdir, t + '.json'), cf = path.join(cdir, t + '.json')
    if (topicIds.length && !topicIds.includes(t)) say('错', cx, '业务', path.join(dir, '主题.json'), `${t} 不是全局图上的主题：文件夹的名字要写主题号`)
    if (exists(old)) say('错', cx, '业务', old, `主题 ${t} 已经有新写法的文件夹 模块业务/${t}/，这一份旧写法的文件拿掉：两样都在时页面只认文件夹`)
    if (exists(cf) && !Array.isArray(load(cf, cx, '业务')?.subs)) say('提醒', cx, '业务', cf, `主题 ${t} 是新写法：概念图由页面照成员文件（成员.json）算，这一份概念文件拿掉`)
    const r = checkTheme(dir)
    for (const e of r.errs) say('错', cx, '业务', path.join(dir, e.file), `${e.msg}〔${e.code}〕`)
    for (const w of r.warns) say('提醒', cx, '业务', path.join(dir, w.file), `${w.msg}〔${w.code}〕`)
    // 架构角色起的英文名（模型/<主题>/名字.json）：有这份文件才查；业务文件自己有错的先不查
    const nf = path.join(c, '模型', t, '名字.json')
    if (exists(nf) && !r.errs.length) {
      const names = load(nf, cx, '架构'), th = themes(path.join(c, '业务')).find((x) => x.topic === t)
      if (names && th) { const n = checkNames(th.data, names); for (const e of n.errs) say('错', cx, '架构', nf, e); for (const w of n.warns) say('提醒', cx, '架构', nf, w) }
    }
    const shared = [...new Set(sourced(t).flatMap((x) => codeIn(x.source)))].filter((p) => [...(srcTopics.get(p) ?? [])].some((o) => o !== t))
    if (shared.length) say('提醒', cx, '业务', path.join(dir, '问题空间解构.json'), `出处里写着的 ${shared.join('、')} 也在别的主题（${[...new Set(shared.flatMap((p) => [...srcTopics.get(p)]).filter((o) => o !== t))].join('、')}）的出处里：看一看是不是有一句目的或者约束放错了主题`)
  }
  // 跨主题对名字：一个主题的一步外部查询、外部命令指着同一个上下文里另一个照六个文件写的主题，那边要有叫这个名字的命令或者查询，并且标了给这边调用。只提醒：一次只读一个主题的检查查不到这里
  {
    const all = themes(path.join(c, '业务')).filter((x) => x.folder), byTitle = new Map(all.map((x) => [String(x.data.title ?? '').trim(), x]))
    const list = (x) => (Array.isArray(x) ? x : [])
    for (const th of all) {
      const me = String(th.data.title ?? '').trim(), af = path.join(mdir, th.topic, '应用层.json')
      for (const k of ['commands', 'queries', 'handlers', 'scheduled-sys-jobs']) for (const o of list(th.data[k])) list(o?.steps).forEach((s, i) => {
        if (!s || (s.kind !== '外部查询' && s.kind !== '外部命令') || typeof s.ref?.topic !== 'string') return
        const other = byTitle.get(s.ref.topic.trim()); if (!other || other.topic === th.topic) return
        const hit = [...list(other.data.commands), ...list(other.data.queries)].find((x) => x?.name === s.ref.title)
        const where = `${o.id}「${o.name ?? ''}」第 ${i + 1} 步指着主题 ${other.topic}「${s.ref.topic}」的「${s.ref.title ?? ''}」`
        if (!hit) say('提醒', cx, '业务', af, `${where}：那个主题里没有叫这个名字的命令或者查询。两边的名字要一字不差，对一下是哪一边写得不对`)
        else if (!list(hit['exposed-to']).includes(me)) say('提醒', cx, '业务', af, `${where}：那边的 ${hit.id} 没有在 exposed-to 里写「${me}」，还没有标成给这个主题调用`)
      })
    }
  }
  // 一个主题的文件夹名只认名字文件的 module：结构设计里写的不一样的提醒
  const stFile = path.join(c, '代码', '规范', '结构设计.json')
  if (exists(stFile)) for (const m of Array.isArray(load(stFile, cx, '架构')?.modules) ? load(stFile, cx, '架构').modules : []) {
    const nf = m?.topic ? path.join(c, '模型', String(m.topic), '名字.json') : null, mod = nf && exists(nf) ? load(nf, cx, '架构')?.module : null
    if (typeof mod === 'string' && mod.trim() && m.dir !== mod) say('提醒', cx, '架构', stFile, `modules 里主题 ${m.topic} 的文件夹写的是「${m.dir ?? ''}」，这个主题的名字文件里 module 是「${mod}」：页面算每一样该放在哪只认名字文件的 module，这里照它写`)
  }
  // 架构角色读代码以后写的对照（代码/对照.json）：有这份文件才查
  const mapFile = path.join(c, '代码', '对照.json')
  if (exists(mapFile)) {
    let map = load(mapFile, cx, '架构'); const index = {}
    // 业务文件有错的主题不算它的目标代码结构（上面已经报了错），对照里指着它的不查
    for (const th of themes(path.join(c, '业务')).filter((x) => x.folder && !checkTheme(path.join(mdir, x.topic)).errs.length)) { const nf = path.join(c, '模型', th.topic, '名字.json'), names = exists(nf) ? load(nf, cx, '架构') : null; index[th.topic] = names ? new Set(unitsByName(targetOf(th.data, names).mid).keys()) : null }
    const broken = new Set(themeDirs.filter((t) => !(t in index)))
    if (map && Array.isArray(map.files)) map = { ...map, files: map.files.filter((e) => !(Array.isArray(e?.is) && e.is.some((x) => broken.has(x?.topic)))) }
    if (map) { const r = checkMap(map, index); for (const e of r.errs) say('错', cx, '架构', mapFile, e); for (const w of r.warns) say('提醒', cx, '架构', mapFile, w) }
  }
  for (const { name, file } of jsonIn(mdir)) if (!themeDirs.includes(name)) say('提醒', cx, '业务', file, '这个主题还是旧写法，要照新结构改写：一个主题一个文件夹 模块业务/<主题>/，里面固定六个文件')

  // —— 界面 ——
  for (const { name, file } of jsonIn(path.join(c, '界面'))) {
    const d = load(file, cx, '界面'); if (!d) continue
    const req = d.req ?? name, folder = path.join(c, '界面', req)
    const screens = (d.views ?? []).flatMap((v) => v.screens ?? []), ids = screens.map((s) => s.id)
    for (const x of dups(ids)) say('错', cx, '界面', file, `屏号重复：${x}`)
    for (const x of dups(screens.flatMap((s) => (s.asks ?? []).map((a) => a.id)))) say('错', cx, '界面', file, `问题号重复：${x}`)
    // 这条需求对着哪个主题写在 topic 上（一个，或者几个写成数组）；屏的 step 指着那个主题里的一步。还写着 flow 的是旧写法，只提醒，它的 step 不查
    const old = d.flow != null
    if (old) say('提醒', cx, '界面', file, 'flow 是旧写法（指着 业务/流程/ 下的流程文件）：改成 topic 写这条需求对着的主题号，屏的 step 写主题的树上那一步的目的号（写了谁来办的那一句），没有这样一句的写命令或者查询的号')
    const topics = d.topic == null ? [] : [].concat(d.topic), multi = Array.isArray(d.topic)
    for (const t of topics) if (!IDX[cx].themes[t]) say('错', cx, '界面', file, `topic 写的主题「${t}」在 业务/模块业务/ 下没有照新结构写的文件夹`)
    const stepCheck = (sc) => {
      let t = multi ? null : topics[0], no = String(sc.step)
      if (multi) { const k = no.indexOf('/'); if (k > 0) { t = no.slice(0, k); no = no.slice(k + 1) } else return say('错', cx, '界面', file, `屏 ${sc.id} 的 step「${sc.step}」：topic 是几个主题时要写成「主题号/号」`) }
      else if (no.includes('/')) return say('错', cx, '界面', file, `屏 ${sc.id} 的 step「${sc.step}」：topic 只有一个主题时 step 只写号，不带主题号（带了，页面上这一屏就标不出对着哪一步）`)
      if (!topics.length) return say('错', cx, '界面', file, `屏 ${sc.id} 写了 step，这一份却没写 topic`)
      if (!topics.includes(t)) return say('错', cx, '界面', file, `屏 ${sc.id} 的 step 指的主题「${t}」不在这一份的 topic 里`)
      const th = IDX[cx].themes[t]
      if (!th) return
      if (/^g-/.test(no)) { if (!th.steps.has(no)) say('错', cx, '界面', file, `屏 ${sc.id} 对着的 ${no}：主题 ${t} 的树上${th.goals.has(no) ? '这一句没有写谁来办（who），不是有人办的一步' : '没有这一句目的'}（屏对着的是功能那一层、或者有人去查的查询那一句；没有这样一句的，写命令或者查询的号）`) }
      else if (!th.acts.has(no)) say('错', cx, '界面', file, `屏 ${sc.id} 对着的「${no}」：主题 ${t} 里没有这个号的命令或者查询`)
    }
    const used = new Set()
    for (const sc of screens) {
      const html = path.join(folder, sc.file ?? sc.id + '.html')
      used.add(path.basename(html))
      if (!exists(html)) say('错', cx, '界面', file, `屏 ${sc.id} 的小样文件不在：${rel(html)}`)
      for (const dd of sc.does ?? []) if (dd.to !== '完' && !ids.includes(dd.to)) say('错', cx, '界面', file, `屏 ${sc.id} 的「${dd.act}」指到的屏 ${dd.to} 这一份里没有`)
      if (sc.step != null && !old) stepCheck(sc)
      if (exists(html)) {
        const marked = [...fs.readFileSync(html, 'utf8').matchAll(/data-ask="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/).filter(Boolean))
        const asks = (sc.asks ?? []).map((a) => a.id)
        for (const x of new Set(marked)) if (!asks.includes(x)) say('错', cx, '界面', html, `小样里标着 data-ask="${x}"，这一屏的 asks 里没有这条问题`)
      }
    }
    if (exists(folder)) for (const f of fs.readdirSync(folder)) if (f.endsWith('.html') && !used.has(f)) say('提醒', cx, '界面', path.join(folder, f), '哪一屏都没用到这份小样文件')
  }

}
// 项目根下的几份
for (const f of ['上下文图.json', '现场.json', path.join('项目管理', '需求.json'), path.join('项目管理', '日程.json'), path.join('代码', '规范', '全局结构.json'), path.join('共享内核', '业务', '概念.json')]) if (exists(path.join(P, f))) load(path.join(P, f))

// —— 印出来：一个上下文一段，里面按业务、界面、架构排，同一份文件的摆在一起 ——
const errs = found.filter((x) => x.level === '错'), notes = found.filter((x) => x.level === '提醒')
for (const cx of [...new Set(found.map((x) => x.cx))]) {
  console.log(`「${cx}」`)
  for (const part of ['全部', '业务', '界面', '架构']) {
    const rows = found.filter((x) => x.cx === cx && x.part === part)
    for (const file of [...new Set(rows.map((x) => x.file))]) {
      console.log(`  ${part === '全部' ? '' : part + ' · '}${file}`)
      for (const x of rows.filter((y) => y.file === file)) console.log(`    ${x.level}：${x.text}`)
    }
  }
}
console.log(found.length ? `${errs.length} 处错，${notes.length} 处提醒` : '没查出毛病')
process.exit(errs.length ? 1 : 0)
