// 从一个主题的业务模型算出两棵树和它们之间的线：左边是目的的树（一路到成员的行为、属性），中间是目标代码结构。
// 目标代码结构不另写文件：照合成一份的主题、整个上下文的领域核心和固定的规矩（DDD 加六边形，只看应用层、领域层和端口）排出来。
// 规矩：一个上下文一个模块（2026-12-14 人定的，原来是一个主题一个）。application 是对外的入口；ports/ 只对别的上下文和外面的系统，一个对方一个（同一个上下文里主题之间没有端口）；
// 领域层照成员放、不分主题：聚合（聚合根、实体、值对象、错误、仓储接口）、事件（领域核心的和各个主题发出的都在 domain/events/）、领域服务；
// 应用层照主题分：application/<主题的文件夹>/ 下面先按业务事项分，事项下面每一段（树上写 stage: true 的那一句）一个文件夹，不管这一段有几步；里面分命令、查询、事件响应、错误。
// 没有分段的事项，这几样直接放在事项下面。定时任务在主题文件夹下面的 system-function。只有一个主题的上下文也套一层主题文件夹。
// 错误照名字认，同一个名字是同一个错误；由几处发出的只排一次，排在这几处最近的共同上一层的 errors 下（几项领域服务共用的在 domain/services/errors/，几个聚合共用的在 domain/aggregates/errors/，
// 聚合和领域服务共用的在 domain/errors/，一个事项里几段共用的在事项那一层，跨了事项的在主题那一层 application/<主题的文件夹>/errors/；领域层和应用层都发出的排在领域层里）。
// 领域层的「最近的共同上一层」在整个上下文里算；应用层的错误只在一个主题里合，两个主题的命令发出同名的错误各排各的。
// 一次算一个主题的样子（view）：中间那棵树是整个上下文的模块，领域层、端口、对外的入口照整个上下文全列，应用层只展开这个主题，别的主题各一行（kind「别的主题」）。
// 中间每一行带 of：它的英文名起在哪一份名字文件里——CORE（「领域核心」，上下文一层的：模块、成员、领域服务、领域层的错误、端口、仓储、对外的入口）或者主题号（应用层的东西和这个主题发出的事件）。
// 工作台的「架构与代码」页用它，检查在 pages/架构与代码/check.js。业务事项和派活的单位（itemsOf）、照一个派活的单位筛目标代码结构（unitTarget）也在这里，工作台、检查工具、tools/target.js 都用。
// 英文名：架构角色起的，存在两种名字文件里：上下文/<名>/模型/领域核心/名字.json（上下文一层，{ module, members, services, errors, ports }）、
//   上下文/<名>/模型/<主题>/名字.json（主题一层，{ folder, items, stages, features, events, errors }）。中间每一行就多出 en（英文名）和 path（放在哪个文件夹，从这个上下文的文件夹算起）。
// 成员（聚合根、实体、值对象）和领域服务那几行另带 attrs、methods：类里的属性和方法，各带英文名；方法带入参的中文和发出的错误（throws）。入参不起英文名，属性的类型不定，由软件工程师照规范定。
// targetOf(t, names?, ctx?)：t 是合成一份的主题（问题/<主题>/、它的应用层和它用到的领域核心合在一起，lib/project.js 的 themes() 给的 data）；
//   names 是 { core: 领域核心那一份, topic: 这个主题那一份, others: { 主题号: 那个主题的那一份 } }，哪一份没有就是 null；
//   ctx 是整个上下文：{ name, members, services, topics: [{ topic, title, data }] }（领域核心里全部的成员、领域服务，和每个主题合成的那一份）。不给 ctx 的，当这个上下文只有这一个主题、领域核心只有 t 里的成员
//   → { left, mid, links: [[左边的行, 中间的行]], sum: { units, 各种的数 } }
//   一行：{ id, label, kind, kids, code?, name?, note?, of? }
const brief = (s, n) => (String(s ?? '').length > n ? String(s).slice(0, n - 1) + '…' : String(s ?? ''))
const N = (id, label, kind, kids = [], extra = {}) => ({ id, label, kind, kids: kids.filter(Boolean), ...extra })
const arr = (x) => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x])
// 中间算作一样东西的那几种（每一样在代码里是一个类或者一个行为）；文件夹、层不算
const UNIT_KINDS = ['对外的入口', '端口', '聚合根', '实体', '值对象', '错误', '仓储接口', '事件', '领域服务', '命令', '查询', '事件响应', '定时任务']
// 目标里排到属性和方法的那几种类：成员（聚合根、实体、值对象）和领域服务。中间这几种行带 attrs、methods；对照里对着它们的文件写 has
const CLASS_KINDS = ['聚合根', '实体', '值对象', '领域服务']

// 名字的写法：类是大写开头连着写，方法是小写开头连着写，文件夹是小写加连字符
const RE = { cls: /^[A-Z][A-Za-z0-9]*$/, fn: /^[a-z][A-Za-z0-9]*$/, dir: /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/ }
// 文件夹名从类名来：去掉种类后缀（命名规范让类名带后缀的项目，文件夹不带），再变成小写加连字符
const kebab = (s) => String(s).replace(/(AggregateRoot|Aggregate|Service)$/, (m, x, i) => (i ? '' : m)).replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase()
const str = (x) => (typeof x === 'string' && x.trim() ? x.trim() : null)
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
// 上下文一层的名字文件放在 模型/领域核心/名字.json；对照的 is 里指着上下文一层的东西，topic 也写它
const CORE = '领域核心'
// 一个空的主题：只算整个上下文一层的那一部分时用（领域核心那一份名字文件的检查）
const EMPTY_TOPIC = () => ({ topic: '', goals: [], commands: [], queries: [], handlers: [], 'scheduled-sys-jobs': [], events: [], members: [], services: [], mapping: { goals: [], constraints: [] } })

// 把名字贴到中间的每一行上：en 是英文名，path 是照定好的模块结构它放在哪个文件夹（文件叫什么照各个项目定下的文件命名规范，这里不算）；要起名却没有起的标 unnamed。
// 路径只有上面各级文件夹的名字都起了才算得出来。每一行另标 of：它的英文名该起在哪一份名字文件里（CORE 或者主题号）。
// 回 { <of>: 这一份里还有几样没起名 }（类里的属性、方法也算）
function applyNames(mid, t, names) {
  const own = t.topic ?? ''
  const nc = obj(names?.core), nt = obj(names?.topic), others = obj(names?.others)
  const mem = obj(nc.members), svc = obj(nc.services), ports = obj(nc.ports)
  // 领域层里同一个错误由几处发出的，只在其中一处起名就够：先找它排在的那一处自己的表，找不到再照错误的名字到领域核心那一份的别的表里找
  const errEn = {}
  for (const tb of [...Object.values(mem).map((v) => obj(v).errors), ...Object.values(svc).map((v) => obj(v).errors), nc.errors]) for (const [k, v] of Object.entries(obj(tb))) if (str(v) && !(k in errEn)) errEn[k] = str(v)
  const kindDir = { 命令: 'commands', 查询: 'queries', 事件响应: 'handlers' }
  const unnamed = {}
  const miss = (of) => { unnamed[of] = (unnamed[of] ?? 0) + 1 }
  const folder = (p) => (p.replace(/[^/]*\.ts$/, '') || './')
  const set = (n, en, p) => { if (en) { n.en = en; if (p) n.path = folder(p) } else { n.unnamed = true; miss(n.of) } }
  const join = (dir, x) => (dir === null || !x ? null : dir + x)
  // 聚合根那一行的说明照旧列行为和它的英文名（页面画它）；没起名的数在下面的方法里
  const behNote = (m) => {
    const bs = m.behaviors ?? []; if (!bs.length) return null
    const table = obj(obj(mem[m.name]).behaviors)
    return '行为：' + bs.map((b) => { const en = str(table[b.id]); return b.name + (en ? ' ' + en : '（没起名）') }).join('、')
  }
  // 类里的属性和方法：en 是英文名，没起的标 unnamed、算进没起名的数（类都在领域层，算在领域核心那一份上）；方法的 throws 是它发出的错误的英文名，错误还没起名的照中文
  const nameRows = (rows, table) => { for (const r of rows ?? []) { const en = str(obj(table)[r.key ?? r.id]); if (en) { r.en = en; delete r.unnamed } else { delete r.en; r.unnamed = true; miss(CORE) } } }
  const throwsOf = (rows) => { for (const r of rows ?? []) r.throws = r.errors.map((e) => errEn[e] ?? e) }
  const APP = { of: own, layer: 'app' }
  const walk = (n, dir, ctx) => {
    const i = n.id.indexOf(':'), pre = i < 0 ? n.id : n.id.slice(0, i), rest = i < 0 ? '' : n.id.slice(i + 1)
    let kidDir = dir, kctx = ctx
    n.of = ctx.of
    if (n.id === 'mod') { n.of = CORE; const d = str(nc.module); if (d) { n.en = d; n.path = d + '/' } else { n.unnamed = true; miss(CORE) } kidDir = '' }
    else if (n.id === 'app') { n.en = 'Application'; n.path = './' }
    else if (n.id === 'ports') kidDir = join(dir, 'ports/')
    else if (pre === 'port') { const en = str(obj(ports[rest]).name); set(n, en, en && join(dir, kebab(en) + '.ts')); kctx = { ...ctx, port: rest } }
    else if (pre === 'portm') { const title = n.label.replace(/^[查办]：/, ''); set(n, str(obj(obj(ports[ctx.port]).methods)[title])) }
    else if (n.id === 'dom') { kidDir = join(dir, 'domain/'); kctx = { of: CORE, layer: 'dom' } }
    else if (n.id === 'aggs') kidDir = join(dir, 'aggregates/')
    else if (pre === 'agg') { const en = str(obj(mem[rest]).name); kidDir = en ? join(dir, kebab(en) + '/') : null; if (kidDir) n.path = kidDir; kctx = { ...ctx, member: rest, root: en } }
    else if (pre === 'root') { set(n, ctx.root, ctx.root && join(dir, kebab(ctx.root) + '.ts')); const m = n.member, note = m && behNote(m); delete n.member; if (note) n.note = note; nameRows(n.attrs, obj(mem[rest]).attrs); nameRows(n.methods, obj(mem[rest]).behaviors); throwsOf(n.methods) }
    else if (pre === 'ent') kidDir = join(dir, 'entities/')
    else if (pre === 'vo') kidDir = join(dir, 'value-objects/')
    else if (pre === 'kid') { const en = str(obj(obj(mem[ctx.member]).children)[n.label]); set(n, en, en && join(dir, kebab(en) + '.ts')); nameRows(n.attrs, obj(mem[ctx.member]).attrs) }
    else if (pre === 'errs' || n.id.endsWith(':错误')) kidDir = join(dir, 'errors/')
    else if (pre === 'err') {
      // 应用层的错误只认这个主题那一份的 errors；领域层的认领域核心那一份
      const table = ctx.layer === 'app' ? nt.errors : ctx.member ? obj(mem[ctx.member]).errors : ctx.service ? obj(svc[ctx.service]).errors : nc.errors
      const en = str(obj(table)[n.label]) ?? (ctx.layer === 'app' ? null : errEn[n.label]); set(n, en, en && join(dir, kebab(en) + '.ts'))
    }
    else if (pre === 'repo') { if (ctx.root) { n.en = ctx.root + 'Repository'; n.path = dir } }
    else if (n.id === 'evs') kidDir = join(dir, 'events/')
    else if (pre === 'ev') {
      // 事件放在 domain/events/，名字起在发出它的那个主题的名字文件里；别的主题的事件 id 是 ev:<主题>/<号>
      // 领域核心的事件（行为产生的，号 de-N）id 是 ev:<号>，名字起在领域核心那一份的 events 里
      const k = rest.indexOf('/'), T = n.core ? CORE : k < 0 ? own : rest.slice(0, k), id = k < 0 ? rest : rest.slice(k + 1)
      n.of = T
      const en = str(obj(T === CORE ? nc.events : T === own ? nt.events : obj(others[T]).events)[id]); set(n, en, en && join(dir, kebab(en) + '.ts'))
    }
    else if (n.id === 'svcs') kidDir = join(dir, 'services/')
    else if (pre === 'svcd') { const en = str(obj(svc[rest]).name); kidDir = en ? join(dir, kebab(en) + '/') : null; if (kidDir) n.path = kidDir; kctx = { ...ctx, service: rest } }
    else if (pre === 'svc') { const en = str(obj(svc[rest]).name); set(n, en, en && join(dir, kebab(en) + '.ts')); nameRows(n.methods, { [rest]: obj(svc[rest]).method }); throwsOf(n.methods) }
    else if (n.id === 'appl') kidDir = join(dir, 'application/')
    else if (pre === 'topic') { n.of = own; const d = str(nt.folder); set(n, d, d && join(dir, d + '/')); kidDir = d ? join(dir, d + '/') : null; kctx = APP }
    else if (pre === 'otopic') { n.of = rest; const d = str(obj(others[rest]).folder); set(n, d, d && join(dir, d + '/')) }
    else if (n.kind === '事项') { const d = str(obj(nt.items)[rest]); set(n, d, d && join(dir, d + '/')); kidDir = d ? join(dir, d + '/') : null; kctx = APP }
    else if (n.kind === '段') { const d = str(obj(nt.stages)[rest]); set(n, d, d && join(dir, d + '/')); kidDir = d ? join(dir, d + '/') : null }
    else if (n.id === 'sys') { kidDir = join(dir, 'system-function/'); n.path = kidDir; kctx = APP }
    else if (n.id === 'loose') kctx = APP
    else if (n.kind === '夹' && kindDir[n.label]) kidDir = join(dir, kindDir[n.label] + '/')
    else if (pre === 'feat') { const en = str(obj(nt.features)[rest]); set(n, en, en && join(dir, kebab(en) + '.ts')) }
    n.kids.forEach((k) => walk(k, kidDir, kctx))
  }
  walk(mid, '', { of: CORE })
  return unnamed
}

// 名字文件对不对：指着的东西业务模型里有没有、写法对不对、重没重。交回 { errs: [句子], warns: [句子] }，tools/check.js 用。
// 名字文件有两种，各查各的：checkCoreNames 查 模型/领域核心/名字.json（整个上下文一份），checkTopicNames 查 模型/<主题>/名字.json（一个主题一份）。
// 两种都拿 names（{ core, topic, others }，形状同 targetOf）和 ctx（整个上下文，形状同 targetOf）：查一份时要看另一份里起了什么，免得跨文件重名
const FLOWS_GONE = 'flows 这一栏没有了：应用层的文件夹是事项一层、段一层，段的文件夹名写在 stages 里（键是事项下面写 stage: true 的那一句的号）；没有分段的事项只在 items 里起名。'
const CORE_KEYS = ['module', 'members', 'services', 'events', 'errors', 'ports'], TOPIC_KEYS = ['folder', 'items', 'stages', 'features', 'events', 'errors']
// 一组查名字的小函数：类名、方法名、文件夹名的写法和重名；错误照名字认，同一个名字几处都写了的英文名要一样
function namer(errs, scope) {
  const classes = new Map()
  const cls = (en, what) => {
    if (!str(en)) return errs.push(what + '的名字空着。')
    if (!RE.cls.test(en)) errs.push(what + '的名字「' + en + '」写法不对：类的名字大写开头、连着写，比如 FundAccount。')
    else if (classes.has(en)) errs.push(what + '和' + classes.get(en) + '都叫 ' + en + '。' + scope + '里类的名字不重。')
    else classes.set(en, what)
  }
  const fn = (en, what) => { if (!str(en) || !RE.fn.test(en)) errs.push(what + '的名字「' + (en ?? '') + '」写法不对：方法的名字小写开头、连着写，比如 deduct。') }
  const dirs = (table, what, has, miss = ' 业务模型里没有。', group = () => '') => {
    const seen = new Map()
    for (const [k, d] of Object.entries(obj(table))) {
      if (!has(k)) { errs.push(what + ' ' + k + miss); continue }
      const key = group(k) + '/' + d
      if (!str(d) || !RE.dir.test(d)) errs.push(what + ' ' + k + ' 的文件夹名「' + (d ?? '') + '」写法不对：小写、词之间用连字符，比如 fund-deduction。')
      else if (seen.has(key)) errs.push(what + ' ' + k + ' 和 ' + seen.get(key) + ' 的文件夹都叫 ' + d + '。')
      else seen.set(key, k)
    }
  }
  const errEnSeen = new Map()
  const errCls = (e, en, where) => {
    const had = errEnSeen.get(e)
    if (!had) { errEnSeen.set(e, { en, where }); return cls(en, '错误「' + e + '」') }
    if (had.en !== en) errs.push('错误「' + e + '」在' + had.where + '和' + where + '下面起了两个英文名：' + had.en + '、' + en + '。同一个错误由几处发出的，目标代码结构里只排一次，只起一个名字：写在其中一处就够，几处都写的写成一样。')
  }
  return { classes, cls, fn, dirs, errCls }
}
const errNamesOf = (hosts) => new Set(hosts.flatMap((h) => arr(h?.steps).filter((s) => s && s.kind === '规则的检查' && str(s.error)).map((s) => s.error.trim())))
const featsOf = (t) => [...arr(t?.commands), ...arr(t?.queries), ...arr(t?.handlers), ...arr(t?.['scheduled-sys-jobs'])].filter((o) => o && typeof o === 'object')
// 整个上下文：没给 ctx 的，当这个上下文只有 t 这一个主题
const ctxOr = (t, ctx) => ctx ?? { members: arr(t?.members), services: arr(t?.services), events: arr(t?.events).filter((e) => e?.core), topics: t?.topic ? [{ topic: t.topic, title: t.title ?? t.topic, data: t }] : [] }
// 领域核心那一份里起了的类名（成员、装着的实体和值对象、仓储、领域服务、领域层的错误、端口，和对外的入口 Application）：主题那一份的类不和它们重名
function coreClassNames(core) {
  const out = new Map([['Application', '对外的入口']]), nc = obj(core)
  for (const [m, v] of Object.entries(obj(nc.members))) {
    if (str(obj(v).name)) { out.set(str(v.name), '成员「' + m + '」'); out.set(str(v.name) + 'Repository', '成员「' + m + '」的仓储') }
    for (const [c, en] of Object.entries(obj(obj(v).children))) if (str(en)) out.set(str(en), '成员「' + m + '」下面的「' + c + '」')
    for (const [e, en] of Object.entries(obj(obj(v).errors))) if (str(en)) out.set(str(en), '错误「' + e + '」')
  }
  for (const v of Object.values(obj(nc.services))) { if (str(obj(v).name)) out.set(str(v.name), '领域服务 ' + v.name); for (const [e, en] of Object.entries(obj(obj(v).errors))) if (str(en)) out.set(str(en), '错误「' + e + '」') }
  for (const [e, en] of Object.entries(obj(nc.errors))) if (str(en)) out.set(str(en), '错误「' + e + '」')
  for (const [k, v] of Object.entries(obj(nc.ports))) if (str(obj(v).name)) out.set(str(v.name), '端口「' + k + '」')
  for (const [k, en] of Object.entries(obj(nc.events))) if (str(en)) out.set(str(en), '领域核心的事件 ' + k)
  return out
}

// 领域核心那一份：{ module, members, services, events, errors, ports }
function checkCoreNames(names, ctx) {
  const errs = [], warns = [], nm = obj(names?.core), C = ctxOr(null, ctx)
  const members = arr(C.members).filter((m) => m && typeof m === 'object'), services = arr(C.services).filter((s) => s && typeof s === 'object')
  for (const k of Object.keys(nm)) {
    if (CORE_KEYS.includes(k)) continue
    errs.push(k === 'flows' ? FLOWS_GONE : TOPIC_KEYS.includes(k) ? '「' + k + '」不写在这一份：事项、段、命令和查询、主题自己的事件、应用层的错误、主题的文件夹名照主题分，写在 模型/<主题>/名字.json。' : '不认识的键「' + k + '」。领域核心的名字文件只有 module、members、services、events、errors、ports 这几栏。')
  }
  const { cls, fn, errCls } = namer(errs, '一个上下文的领域层（连端口）')
  // 领域核心的事件（答案/领域核心/事件.json，行为产生的）：名字起在这一份；事件都放在 domain/events/，不和哪个主题自己的事件重名
  for (const [id, en] of Object.entries(obj(nm.events))) {
    const e = arr(C.events).find((x) => x?.id === id)
    if (!e) { errs.push('事件 ' + id + ' 领域核心里没有（答案/领域核心/事件.json 里没有这个号；主题自己的事件，名字起在那个主题的名字文件里）。'); continue }
    cls(en, '事件「' + e.name + '」')
    for (const [T, v] of Object.entries(obj(names?.others))) for (const [oid, oen] of Object.entries(obj(obj(v).events))) if (oen === en) errs.push('事件「' + e.name + '」和主题 ' + T + ' 的事件 ' + oid + ' 都叫 ' + en + '。事件都放在这个上下文的 domain/events/ 里，一个上下文里不重名。')
  }
  if (nm.module !== undefined && (!str(nm.module) || !RE.dir.test(nm.module))) errs.push('module（这个上下文的文件夹名）「' + nm.module + '」写法不对：小写、词之间用连字符。')
  for (const [name, v] of Object.entries(obj(nm.members))) {
    const m = members.find((x) => x.name === name), say = '成员「' + name + '」'
    if (!m) { errs.push(say + '业务模型里没有（答案/领域核心/ 里没有这个根成员）。'); continue }
    cls(obj(v).name, say)
    const seen = new Map()
    for (const [id, en] of Object.entries(obj(obj(v).behaviors))) {
      const b = arr(m.behaviors).find((x) => x?.id === id)
      if (!b) { errs.push(say + '没有行为 ' + id + '。'); continue }
      fn(en, say + '的行为「' + b.name + '」')
      if (seen.has(en)) errs.push(say + '的行为「' + b.name + '」和「' + seen.get(en) + '」都叫 ' + en + '。'); else seen.set(en, b.name)
    }
    for (const [c, en] of Object.entries(obj(obj(v).children))) {
      if (!arr(m.children).some((x) => x?.name === c)) { errs.push(say + '下面没有「' + c + '」。'); continue }
      cls(en, say + '下面的「' + c + '」')
    }
    // 属性：根成员自己的写属性名，装着的实体、值对象的写「子概念名-属性名」。一个类里属性的名字不重
    const attrClass = new Map()
    for (const a of arr(m.attrs)) if (a && str(a.name)) attrClass.set(a.name, '')
    for (const c of arr(m.children)) for (const a of arr(c?.attrs)) if (a && str(a.name)) attrClass.set(c.name + '-' + a.name, c.name)
    const attrSeen = new Map()
    for (const [k, en] of Object.entries(obj(obj(v).attrs))) {
      if (!attrClass.has(k)) { errs.push(say + '没有属性「' + k + '」' + (k.includes('-') ? '（装着的实体、值对象的属性写成「子概念名-属性名」，两截都要和业务模型里的一样）。' : '（装着的实体、值对象的属性写成「子概念名-属性名」）。')); continue }
      if (!str(en) || !RE.fn.test(en)) { errs.push(say + '的属性「' + k + '」的名字「' + (en ?? '') + '」写法不对：属性的名字小写开头、连着写，比如 balance。'); continue }
      const where = attrClass.get(k), key = where + '/' + en
      if (attrSeen.has(key)) errs.push(say + (where ? '下面的「' + where + '」' : '') + '的属性「' + k + '」和「' + attrSeen.get(key) + '」都叫 ' + en + '。一个类里属性的名字不重。'); else attrSeen.set(key, k)
    }
    const es = errNamesOf(arr(m.behaviors))
    for (const [e, en] of Object.entries(obj(obj(v).errors))) {
      if (!es.has(e)) { errs.push(say + '的行为里没有哪一步检查发出错误「' + e + '」。'); continue }
      errCls(e, en, say)
    }
  }
  for (const [id, v] of Object.entries(obj(nm.services))) {
    const s = services.find((x) => x.id === id)
    if (!s) { errs.push('领域服务 ' + id + ' 业务模型里没有。'); continue }
    cls(obj(v).name, '领域服务「' + s.name + '」')
    // 一项领域服务是一个动作，只有一个方法
    if (obj(v).method !== undefined) fn(obj(v).method, '领域服务「' + s.name + '」的方法')
    const es = errNamesOf([s])
    for (const [e, en] of Object.entries(obj(obj(v).errors))) {
      if (!es.has(e)) { errs.push('领域服务「' + s.name + '」里没有哪一步检查发出错误「' + e + '」。'); continue }
      errCls(e, en, '领域服务「' + s.name + '」')
    }
  }
  // 最外面的 errors：领域层发出的错误（几处共用的排在 domain/errors/、domain/aggregates/errors/、domain/services/errors/ 的，也可以写在这里）
  const domErrs = errNamesOf([...members.flatMap((m) => arr(m.behaviors)), ...services])
  for (const [e, en] of Object.entries(obj(nm.errors))) {
    if (!domErrs.has(e)) { errs.push('成员的行为、领域服务里没有哪一步检查发出错误「' + e + '」（只由命令、查询发出的错误写在那个主题的名字文件里）。'); continue }
    errCls(e, en, '最外面的 errors')
  }
  // 端口：整个上下文的命令、查询、响应、定时任务里向它查、叫它办的
  const ext = {}
  for (const x of arr(C.topics)) for (const o of featsOf(x?.data)) for (const s of arr(o.steps)) if (s && (s.kind === '外部查询' || s.kind === '外部命令') && s.ref?.topic) (ext[s.ref.topic] ??= new Set()).add(s.ref.title ?? '')
  for (const [topic, v] of Object.entries(obj(nm.ports))) {
    if (!ext[topic]) { errs.push('端口「' + topic + '」：这个上下文没有哪一步向它查、叫它办。'); continue }
    cls(obj(v).name, '端口「' + topic + '」')
    for (const [title, en] of Object.entries(obj(obj(v).methods))) {
      if (!ext[topic].has(title)) { errs.push('端口「' + topic + '」上没有「' + title + '」这一样。'); continue }
      fn(en, '端口「' + topic + '」的「' + title + '」')
    }
  }
  if (!errs.length) { const n = targetOf(EMPTY_TOPIC(), { core: nm, topic: null, others: obj(names?.others) }, C).sum.unnamedCore; if (n) warns.push('目标代码结构里整个上下文一层的还有 ' + n + ' 样没有起英文名（模块、成员和它们的属性、方法、领域服务和它的方法、行为产生的事件、领域层的错误、端口都算在里面；跑 node tools/target.js <工作区> <上下文> <主题> 印出来，标着「没起名」的就是；工作台「架构与代码」页中间那一栏也标着）。') }
  return { errs, warns }
}

// 一个主题那一份：{ folder, items, stages, features, events, errors }
function checkTopicNames(t, names, ctx) {
  const errs = [], warns = [], nm = obj(names?.topic), C = ctxOr(t, ctx), own = t.topic ?? ''
  for (const k of Object.keys(nm)) {
    if (TOPIC_KEYS.includes(k)) continue
    errs.push(k === 'flows' ? FLOWS_GONE
      : k === 'module' ? 'module 不写在这一份：一个上下文一个模块，模块的文件夹名写在 模型/领域核心/名字.json 的 module；这个主题在 application/ 下面的文件夹名写 folder。'
      : CORE_KEYS.includes(k) ? '「' + k + '」不写在这一份：成员、领域服务、领域层的错误、端口归整个上下文，名字写在 模型/领域核心/名字.json。'
      : '不认识的键「' + k + '」。主题的名字文件只有 folder、items、stages、features、events、errors 这几栏。')
  }
  const { classes, cls, dirs, errCls } = namer(errs, '一个主题的应用层（连它的事件）')
  if (nm.folder !== undefined && (!str(nm.folder) || !RE.dir.test(nm.folder))) errs.push('folder（这个主题在 application/ 下面的文件夹名）「' + nm.folder + '」写法不对：小写、词之间用连字符。')
  const others = Object.entries(obj(names?.others)).filter(([T, v]) => T !== own && v)
  for (const [T, v] of others) if (str(nm.folder) && str(obj(v).folder) === str(nm.folder)) errs.push('folder「' + nm.folder + '」和主题 ' + T + ' 的一样：一个上下文里每个主题在 application/ 下面各有一个文件夹，名字不重。')
  for (const [id, en] of Object.entries(obj(nm.events))) {
    const e = arr(t.events).find((x) => x?.id === id && !x.core && !(x.by && typeof x.by === 'object' && !Array.isArray(x.by)))
    if (!e) { errs.push(arr(C.events).some((x) => x?.id === id) ? '事件 ' + id + ' 是领域核心的事件（行为产生的，整个上下文一份）：英文名写在 模型/领域核心/名字.json 的 events 里，不写在主题这一份。' : '事件 ' + id + ' 业务模型里没有（别的主题发出的事件，名字起在那个主题的名字文件里）。'); continue }
    cls(en, '事件「' + e.name + '」')
    // 事件都放在 domain/events/：一个上下文里各个主题的事件不重名
    for (const [T, v] of others) for (const [oid, oen] of Object.entries(obj(obj(v).events))) if (oen === en) errs.push('事件「' + e.name + '」和主题 ' + T + ' 的事件 ' + oid + ' 都叫 ' + en + '。事件都放在这个上下文的 domain/events/ 里，一个上下文里不重名。')
  }
  const feats = featsOf(t)
  for (const [id, en] of Object.entries(obj(nm.features))) {
    const o = feats.find((x) => x.id === id)
    if (!o) { errs.push('命令、查询、响应、定时任务里没有 ' + id + '。'); continue }
    cls(en, '「' + o.name + '」（' + id + '）')
  }
  // 应用层的错误：这个主题的命令、查询发出的。领域层也发出的排在领域层里，名字起在领域核心那一份
  const appErrs = errNamesOf(feats), domErrs = errNamesOf([...arr(C.members).flatMap((m) => arr(m?.behaviors)), ...arr(C.services)])
  for (const [e, en] of Object.entries(obj(nm.errors))) {
    if (!appErrs.has(e)) { errs.push('命令、查询里没有哪一步检查发出错误「' + e + '」（行为、领域服务发出的错误写在 模型/领域核心/名字.json 里那个成员、那项领域服务下面）。'); continue }
    if (domErrs.has(e)) { errs.push('错误「' + e + '」成员的行为或者领域服务也发出，排在领域层里：英文名写在 模型/领域核心/名字.json（那个成员、那项领域服务下面，或者最外面的 errors）。'); continue }
    errCls(e, en, '最外面的 errors')
  }
  // 一个上下文一个模块：应用层的类和领域核心那一份里的类不重名
  const coreCls = coreClassNames(names?.core)
  for (const [en, what] of classes) if (coreCls.has(en)) errs.push(what + '和' + coreCls.get(en) + '（领域核心的名字文件里）都叫 ' + en + '。一个上下文一个模块，应用层的类不和领域层、端口的重名。')
  dirs(nm.items, '业务事项', (k) => arr(t.goals).some((g) => g?.id === k))
  // 段：事项下面写 stage: true 的那一句。同一个事项下面的几段文件夹名不重；不同事项下面的段可以同名
  const stageItem = {}; for (const g of arr(t.goals)) for (const s of stagesOf(g)) stageItem[s.id] = g.id
  dirs(nm.stages, '段', (k) => k in stageItem, ' 不是事项下面写 stage: true 的那一句（只有事项下面的段有自己的文件夹；段里面再分的段、路线、分路不另起文件夹）。', (k) => stageItem[k])
  if (!errs.length) { const n = targetOf(t, { core: names?.core ?? null, topic: nm, others: obj(names?.others) }, ctx).sum.unnamedTopic; if (n) warns.push('这个主题的应用层和它发出的事件还有 ' + n + ' 样没有起英文名（主题的文件夹、事项、段、命令、查询、响应、定时任务、应用层的错误、事件；跑 node tools/target.js <工作区> <上下文> <主题> 印出来，标着「没起名」的就是；工作台「架构与代码」页中间那一栏也标着）。') }
  return { errs, warns }
}

// 一个事项下面的段：挂在事项下面、写 stage: true 的那几句，照树上的先后。段里面再分的段不另算
const stagesOf = (item) => arr(item?.['sub-goals']).filter((g) => g && g.stage === true)

// ---------- 业务事项和派活的单位 ----------
// 只列了的业务事项：树最上面一层的一句，addressed、plan、sub-goals、stop 一样都没有写（开局业务建模只列了它的名字、一句话和场景，还没有往下写）
const isListed = (g) => !!g && typeof g === 'object' && ['addressed', 'plan', 'sub-goals', 'stop'].every((k) => g[k] === undefined)
const CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const cnNum = (n) => (n <= 10 ? CN[n] : n < 20 ? '十' + CN[n - 10] : CN[Math.floor(n / 10)] + '十' + (n % 10 ? CN[n % 10] : ''))
// 一个主题的业务事项，各带它的派活的单位。派活的单位有两种：事项下面第一层的一段（kind「段」）；事项本身（kind「事项」）——没有分段的事项整个算一个（whole: true），
// 分了段的事项下面还有不在哪一段里的句子的，这几句合起来也算一个，用事项的号认，名字叫「不在哪一段里的几步」。只列了的事项还没有派活的单位。
// 段没写 name 的（老树），照它在事项下面的先后叫「段一」「段二」。
//   → [{ id, name, desc, listed, units: [{ id, kind, name, whole? }] }]
function itemsOf(t) {
  return arr(t?.goals).filter((g) => g && typeof g === 'object' && str(g.id)).map((g) => {
    const listed = isListed(g), stages = stagesOf(g), name = str(g.name) ?? brief(g.desc, 16)
    const loose = arr(g['sub-goals']).some((x) => x && typeof x === 'object' && x.stage !== true)
    const units = listed ? [] : [
      ...stages.filter((s) => str(s.id)).map((s, i) => ({ id: s.id, kind: '段', name: str(s.name) ?? '段' + cnNum(i + 1) })),
      ...(!stages.length ? [{ id: g.id, kind: '事项', name, whole: true }] : loose ? [{ id: g.id, kind: '事项', name: '不在哪一段里的几步' }] : []),
    ]
    return { id: g.id, name, desc: String(g.desc ?? ''), listed, units }
  })
}
// 一个派活的单位里有哪几句目的的号：段是那一段自己和它下面的每一句；事项那一种是事项自己和它下面不在哪一段里的每一句
function unitGoalIds(t, unitId) {
  const out = new Set(), walk = (g) => { if (g && typeof g === 'object') { if (str(g.id)) out.add(g.id); arr(g['sub-goals']).forEach(walk) } }
  for (const g of arr(t?.goals)) {
    if (!g || typeof g !== 'object') continue
    if (g.id === unitId) { out.add(g.id); for (const k of arr(g['sub-goals'])) if (k && k.stage !== true) walk(k); return out }
    const s = stagesOf(g).find((x) => x.id === unitId)
    if (s) { walk(s); return out }
  }
  return out
}

function targetOf(t, names, ctx) {
  const links = []
  const own = t.topic ?? ''
  const C = ctxOr(t, ctx)
  // 领域层照整个上下文排：领域核心里全部的成员、领域服务；左边、错误、端口照这个主题的
  const members = arr(C.members).filter((m) => m && typeof m === 'object' && str(m.name)), services = arr(C.services).filter((s) => s && typeof s === 'object' && str(s.id))
  const goals = t.goals ?? []
  const mapping = t.mapping ?? {}, mGoals = mapping.goals ?? [], mCons = mapping.constraints ?? []
  const feats = [...(t.commands ?? []).map((o) => ({ o, type: '命令' })), ...(t.queries ?? []).map((o) => ({ o, type: '查询' })), ...(t.handlers ?? []).map((o) => ({ o, type: '事件响应' })), ...(t['scheduled-sys-jobs'] ?? []).map((o) => ({ o, type: '定时任务' }))]
  const featOf = Object.fromEntries(feats.map((f) => [f.o.id, f]))
  const memberOfBeh = {}, behOf = {}
  for (const m of members) for (const b of m.behaviors ?? []) { memberOfBeh[b.id] = m.name; behOf[b.id] = b }
  // 别的主题发来的事件只引用，不在这边定义
  const outer = (e) => e.by && typeof e.by === 'object' && !Array.isArray(e.by)
  // 这个上下文里的各个主题（这个主题自己用 t），照主题号排；空主题（只算上下文一层时）不算
  const allT = [...(own ? [{ topic: own, title: t.title ?? own, data: t, own: true }] : []), ...arr(C.topics).filter((x) => x && str(x.topic) && x.topic !== own)].sort((a, b) => (a.topic < b.topic ? -1 : a.topic > b.topic ? 1 : 0))
  const titleOf = (x) => x.title ?? x.data?.title ?? x.topic

  // ---------- 应用层的命令、查询放在哪个文件夹：事项一层，段一层。事项下面每一段（写 stage: true 的那一句）一个文件夹，不管它有几步；一条命令、查询放在它那一句所在的段下面，不在哪一段里的直接放在事项下面。
  //            不是段、但写了 flow 的句子（段里面再分的路线、分路）和段里面再分的段不另起文件夹 ----------
  const goalAt = {}
  ;(function walk(list, root, stage) { for (const g of list) { const s = stage ?? (root && goalAt[root].g['sub-goals'].includes(g) && g.stage === true ? g.id : null); goalAt[g.id] = { g, root: root ?? g.id, flow: s }; walk(g['sub-goals'] ?? [], root ?? g.id, s) } })(goals, null, null)
  const mg = Object.fromEntries(mGoals.map((x) => [x.goal, x]))
  const rootOfFeat = {}, flowOfFeat = {}
  for (const x of mGoals) if (x.feature && goalAt[x.goal]) { rootOfFeat[x.feature] ??= goalAt[x.goal].root; if (goalAt[x.goal].flow) flowOfFeat[x.feature] ??= goalAt[x.goal].flow }
  // 给命令备料、树上没有哪一句对着的查询，和挂在命令发的事件上的响应：跟着用它的那条命令放
  for (let again = true; again;) {
    again = false
    const follow = (id, host) => { if (featOf[id] && !rootOfFeat[id] && rootOfFeat[host]) { rootOfFeat[id] = rootOfFeat[host]; if (flowOfFeat[host]) flowOfFeat[id] = flowOfFeat[host]; again = true } }
    for (const { o } of feats) for (const s of arr(o.steps)) if (s && s.kind === '用查询') follow(s.ref, o.id)
    for (const { o, type } of feats) if (type === '事件响应') for (const e of arr(o.listen)) for (const by of arr((t.events ?? []).find((x) => x.id === e && !outer(x))?.by)) follow(o.id, by)
  }
  const stageOfFeat = (id) => { const r = rootOfFeat[id], st = flowOfFeat[id]; return r && st && stagesOf(goalAt[r]?.g).some((f) => f.id === st) ? st : null }

  // ---------- 错误：规则的检查拦下时发出的；同一个名字是同一个错误 ----------
  // 一步检查属于谁（scope）：行为上的归那个聚合，领域服务上的归那项领域服务，命令、查询上的归应用层它所在的文件夹。
  // 同一个错误由几处发出的只排一次，排在这几处最近的共同上一层的错误文件夹里：几项领域服务共用的在 domain/services/errors/，
  // 几个聚合共用的在 domain/aggregates/errors/，聚合和领域服务共用的在 domain/errors/，一个事项里几段共用的在事项那一层的 errors/，跨了事项的在主题那一层的 errors/。
  // 领域层和应用层都发出的，排在领域层里（应用层能引用领域层，反过来不行）：照领域层那几处的共同上一层排。领域层的几处照整个上下文算，所以每个主题看到的领域层一样
  const placeOf = {} // 宿主号 → 它在中间那棵树上的位置（从上往下的几级）
  for (const m of members) for (const b of m.behaviors ?? []) placeOf[b.id] = ['dom', 'aggs', 'agg:' + m.name]
  for (const s of services) placeOf[s.id] = ['dom', 'svcs', 'svcd:' + s.id]
  for (const { o, type } of feats) { const r = rootOfFeat[o.id], st = stageOfFeat(o.id); placeOf[o.id] = type === '定时任务' ? ['appl', 'topic', 'sys'] : !r ? ['appl', 'topic', 'loose'] : st ? ['appl', 'topic', 'item:' + r, 'stage:' + st] : ['appl', 'topic', 'item:' + r] }
  const errName = (s) => (s && s.kind === '规则的检查' && typeof s.error === 'string' && s.error.trim() ? s.error.trim() : null)
  const emitters = new Map() // 错误的名字 → [{ host, place }]
  for (const h of [...members.flatMap((m) => m.behaviors ?? []), ...services, ...feats.map((f) => f.o)]) for (const s of arr(h.steps)) { const e = errName(s); if (e && placeOf[h.id]) (emitters.get(e) ?? emitters.set(e, []).get(e)).push({ host: h.id, place: placeOf[h.id] }) }
  const scopeOf = (place) => { const last = place.at(-1) ?? ''; const fixed = { aggs: 'aggs', svcs: 'svcs', dom: 'dom', topic: 'app' }; if (fixed[last]) return fixed[last]; if (last.startsWith('agg:')) return 'agg/' + last.slice(4); if (last.startsWith('svcd:')) return 'svc/' + last.slice(5); return 'app/' + last }
  const common = (ps) => ps.reduce((a, p) => { let i = 0; while (i < a.length && i < p.length && a[i] === p[i]) i++; return a.slice(0, i) })
  const home = new Map() // 错误的名字 → { scope, hosts }：它排在哪
  for (const [e, list] of emitters) {
    const ps = list.map((x) => x.place), dom = ps.filter((p) => p[0] === 'dom')
    const at = dom.length && dom.length < ps.length ? common(dom) : common(ps)
    home.set(e, { scope: scopeOf(at), hosts: [...new Set(list.map((x) => x.host))], places: new Set(ps.map((p) => p.join('/'))).size })
  }
  const errId = {} // '<宿主号>#<第几步>' → 错误那一行的 id
  for (const h of [...members.flatMap((m) => m.behaviors ?? []), ...services, ...feats.map((f) => f.o)]) arr(h.steps).forEach((s, i) => { const e = errName(s); if (e && home.has(e)) errId[h.id + '#' + (i + 1)] = 'err:' + home.get(e).scope + ':' + e })
  const sharedNote = (e) => { const x = home.get(e); return x && x.places > 1 ? { note: x.hosts.join('、') + ' 都发出这个错误，只排在这一处' } : {} }
  // 排在 scope 这一处的错误：这里的几处宿主发出的、家就在这里的，加上家在这里、由下面几处一起发出的
  const errNodes = (scope, hosts) => {
    const seen = new Map()
    for (const h of hosts) arr(h.steps).forEach((s, i) => {
      if (!s || s.kind !== '规则的检查') return
      const name = errName(s)
      if (name && home.get(name)?.scope !== scope) return
      const key = name ?? h.id + '#' + (i + 1)
      const id = 'err:' + scope + ':' + key
      if (!name) errId[h.id + '#' + (i + 1)] = id
      if (!seen.has(key)) seen.set(key, N(id, name ?? brief(String(s.rule ?? s.short ?? '').split(/[；。]/)[0], 26), '错误', [], name ? sharedNote(name) : { note: '这一步检查还没有写错误的名字，先用它的头一句顶着' }))
    })
    for (const [e, x] of home) if (x.scope === scope && !seen.has(e)) seen.set(e, N('err:' + scope + ':' + e, e, '错误', [], sharedNote(e)))
    return [...seen.values()]
  }
  const errFolder = (scope, id) => { const xs = errNodes(scope, []); return xs.length ? N(id, '错误', '夹', xs) : null }

  // ---------- 中间：领域层（整个上下文的） ----------
  // 类里的属性和方法：成员（聚合根、实体、值对象）的属性，聚合根的方法（成员的行为），领域服务的方法（一项领域服务是一个动作，一个方法）。
  // 属性的 key 是名字文件 attrs 里的键：根成员自己的属性写属性名，装着的实体、值对象的属性写「子概念名-属性名」（和业务模型里副作用写的一样）。
  // 方法带入参的中文（不起英文名）和它的检查发出的错误的名字。属性和方法不算进 units：页面照旧画，tools/target.js 照它们印
  const attrRows = (list, prefix, m) => arr(list).filter((a) => a && str(a.name)).map((a) => {
    const kid = !prefix && (m.children ?? []).find((c) => c.name === a.name)
    const to = a.to && typeof a.to === 'object' ? (a.to.member ? [a.to.member, a.to.inner] : [a.to.topic, a.to.title]).filter(Boolean).join(' / ') : null
    return { key: prefix + a.name, name: a.name, cls: a.class ?? '', ...(to ? { to } : {}), ...(kid ? { holds: kid.kind } : {}), ...(a.many ? { many: true } : {}) }
  })
  const inOf = (h) => arr(h.in).map((x) => (typeof x === 'string' ? x : x?.name)).filter(Boolean)
  const errsOf = (h) => [...new Set(arr(h.steps).map(errName).filter(Boolean))]
  const aggs = members.map((m) => {
    const errs = errNodes('agg/' + m.name, m.behaviors ?? [])
    const kids = (k) => (m.children ?? []).filter((c) => c.kind === k).map((c) => N('kid:' + m.name + '/' + c.name, c.name, k, [], { attrs: attrRows(c.attrs, c.name + '-', m), methods: [] }))
    const behs = (m.behaviors ?? []).map((b) => b.name + (b.kind === '查询的行为' ? '（查询）' : ''))
    const methods = (m.behaviors ?? []).filter((b) => b && str(b.id)).map((b) => ({ id: b.id, name: b.name ?? '', in: inOf(b), errors: errsOf(b), ...(b.kind === '查询的行为' ? { query: true } : {}) }))
    return N('agg:' + m.name, m.name, '聚合', [
      N('root:' + m.name, m.name, '聚合根', [], { ...(behs.length ? { note: '行为：' + behs.join('、') } : {}), attrs: attrRows(m.attrs, '', m), methods, member: m }),
      kids('实体').length ? N('ent:' + m.name, '实体', '夹', kids('实体')) : null,
      kids('值对象').length ? N('vo:' + m.name, '值对象', '夹', kids('值对象')) : null,
      errs.length ? N('errs:' + m.name, '错误', '夹', errs) : null,
      N('repo:' + m.name, m.name + ' 的仓储', '仓储接口'),
    ])
  })
  const svcs = services.map((s) => { const errs = errNodes('svc/' + s.id, [s]); return N('svcd:' + s.id, s.name, '夹', [N('svc:' + s.id, s.name, '领域服务', [], { code: s.id, attrs: [], methods: [{ id: s.id, name: s.name ?? '', in: inOf(s), errors: errsOf(s) }] }), errs.length ? N('errs:svc/' + s.id, '错误', '夹', errs) : null]) })
  // 事件：领域核心的（行为产生的）和各个主题自己发出的都放在 domain/events/。领域核心的 id 是 ev:<号>（de-N，整个上下文不重复）；
  // 主题自己的：这个主题的 id 是 ev:<号>，别的主题的是 ev:<主题>/<号>（号只在一个主题里不重复）
  const coreEvs = arr(C.events).filter((e) => e && str(e.id)).map((e) => N('ev:' + e.id, e.name, '事件', [], { code: e.id, core: true, note: '领域核心的事件：行为产生，调用了那个行为的命令把它发出去' }))
  const evs = coreEvs.concat(allT.flatMap((x) => arr(x.data?.events).filter((e) => e && str(e.id) && !e.core && !outer(e)).map((e) => N(x.own ? 'ev:' + e.id : 'ev:' + x.topic + '/' + e.id, e.name, '事件', [], { code: e.id, note: '主题「' + titleOf(x) + '」发出的' }))))

  // ---------- 中间：端口，只对别的上下文和外面的系统，一个对方一个，下面是这个上下文要用的方法（各个主题的合在一起） ----------
  const ports = {}
  for (const x of allT) for (const o of featsOf(x.data)) for (const s of arr(o.steps)) if (s && (s.kind === '外部查询' || s.kind === '外部命令') && s.ref?.topic) (ports[s.ref.topic] ??= new Set()).add((s.kind === '外部查询' ? '查：' : '办：') + (s.ref.title ?? ''))
  const portNodes = Object.entries(ports).map(([topic, set]) => N('port:' + topic, topic, '端口', [...set].map((x, i) => N('portm:' + topic + '#' + i, x, '方法'))))

  // ---------- 中间：应用层（命令、查询放在哪个文件夹，上面「错误」之前已经算好）。只展开这个主题，别的主题一行 ----------
  const featNode = ({ o, type }) => N('feat:' + o.id, o.name, type, [], { code: o.id })
  const kindsIn = (list, idp) => {
    const out = ['命令', '查询', '事件响应'].map((k) => { const xs = list.filter((f) => f.type === k); return xs.length ? N(idp + ':' + k, k, '夹', xs.map(featNode)) : null })
    const errs = errNodes('app/' + idp, list.map((f) => f.o))
    return [...out, errs.length ? N(idp + ':错误', '错误', '夹', errs) : null]
  }
  const items = goals.map((g) => {
    const mine = feats.filter((f) => rootOfFeat[f.o.id] === g.id && f.type !== '定时任务')
    const myFlows = stagesOf(g)
    return N('item:' + g.id, g.name ?? brief(g.desc, 16), '事项', [
      // 段没有名字，显示它那一整句：架构对着整句起文件夹名
      ...myFlows.map((f) => N('stage:' + f.id, f.name ?? String(f.desc ?? ''), '段', kindsIn(mine.filter((x) => flowOfFeat[x.o.id] === f.id), 'stage:' + f.id), { code: f.id })),
      ...kindsIn(mine.filter((x) => !myFlows.some((f) => f.id === flowOfFeat[x.o.id])), 'item:' + g.id),
    ], { code: g.id })
  })
  const loose = feats.filter((f) => !rootOfFeat[f.o.id] && f.type !== '定时任务')
  const jobs = feats.filter((f) => f.type === '定时任务')
  const topicCards = allT.map((x) => (x.own
    ? N('topic:' + own, titleOf(x), '主题', [...items, loose.length ? N('loose', '还没有归到哪个事项的', '夹', kindsIn(loose, 'loose')) : null, jobs.length ? N('sys', 'system-function', '夹', [...jobs.map(featNode), ...errNodes('app/sys', jobs.map((f) => f.o))]) : null, errFolder('app', 'errs:app')], { code: own })
    : N('otopic:' + x.topic, titleOf(x), '别的主题', [], { code: x.topic, note: '这个上下文里的另一个主题：它的应用层在左边栏选它看' })))
  // 对外的入口：整个上下文放给别的上下文、外面的系统调用的命令、查询
  const exposed = allT.flatMap((x) => featsOf(x.data).filter((o) => arr(o['exposed-to']).length).map((o) => (x.own ? N('exp:' + o.id, o.name, '放给外面的', [], { note: '给 ' + arr(o['exposed-to']).join('、') + ' 调用' }) : N('exp:' + x.topic + '/' + o.id, o.name, '放给外面的', [], { note: '主题「' + titleOf(x) + '」的，给 ' + arr(o['exposed-to']).join('、') + ' 调用' }))))
  const mid = N('mod', C.name ?? t.title ?? t.topic ?? '', '模块', [
    N('app', 'application', '对外的入口', exposed, exposed.length ? {} : { note: '这个上下文现在没有标成给外面调用的命令、查询' }),
    portNodes.length ? N('ports', '端口', '夹', portNodes) : null,
    N('dom', '领域层', '层', [aggs.length ? N('aggs', '聚合', '夹', [...aggs, errFolder('aggs', 'errs:aggs')]) : null, evs.length ? N('evs', '事件', '夹', evs) : null, svcs.length ? N('svcs', '领域服务', '夹', [...svcs, errFolder('svcs', 'errs:svcs')]) : null, errFolder('dom', 'errs:dom')]),
    N('appl', '应用层', '层', topicCards),
  ])
  const midIds = new Set(); (function w(n) { midIds.add(n.id); n.kids.forEach(w) })(mid)
  const link = (a, b) => { if (midIds.has(b)) links.push([a, b]) }

  // ---------- 左边：目的的树，每一句最下面落到成员的哪个行为、哪一栏属性 ----------
  // 一栏属性写成「成员-属性」或者「成员-子概念-属性」：落在子概念上的连到那个实体、值对象，别的连到聚合根
  const factTarget = (f) => {
    const m = members.find((x) => String(f).startsWith(x.name + '-')); if (!m) return null
    const rest = String(f).slice(m.name.length + 1), kid = (m.children ?? []).find((c) => rest === c.name || rest.startsWith(c.name + '-'))
    return kid ? 'kid:' + m.name + '/' + kid.name : 'root:' + m.name
  }
  const kindOf = (g) => (g.addressed === 'feature' ? '步骤' : g.addressed === 'service' ? '领域服务' : g.addressed === 'action' || g.addressed === 'fact' ? '最下面的' : '目的')
  const goalNode = (g, depth) => {
    const id = 'goal:' + g.id, m = mg[g.id] ?? {}, subs = g['sub-goals'] ?? []
    if (!depth) link(id, 'item:' + g.id)
    link(id, 'stage:' + g.id)
    if (m.feature) link(id, 'feat:' + m.feature)
    if (m.service) link(id, 'svc:' + m.service)
    const below = []
    // 停在叫别的上下文、外面的系统办的那一步：落在对着它的端口上
    if (m.external) {
      link(id, 'feat:' + m.external.in)
      const ref = featOf[m.external.in]?.o.steps?.[m.external.step - 1]?.ref, xid = 'ext:' + g.id
      if (ref?.topic) { below.push(N(xid, ref.topic + ' · ' + (ref.title ?? ''), '叫别的主题办')); link(xid, 'port:' + ref.topic) }
    }
    // 约束：拦下的连到那一步检查发出的错误
    for (const c of g.constraints ?? []) {
      const cid = 'con:' + c.id, mc = mCons.find((x) => x.constraint === c.id)
      below.push(N(cid, c.desc ?? '', '约束', [], { code: c.id, note: mc?.way ?? '' }))
      if (mc && typeof mc.rule !== 'string') for (const r of arr(mc.rule)) if (r?.in && errId[r.in + '#' + r.step]) link(cid, errId[r.in + '#' + r.step])
    }
    if (m.action?.ref) {
      const b = behOf[m.action.ref], mem = memberOfBeh[m.action.ref], aid = 'act:' + g.id
      below.push(N(aid, (mem ?? '?') + ' · ' + (b?.name ?? m.action.ref), '行为', [], { code: m.action.ref }))
      if (mem) link(aid, 'root:' + mem)
    } else if (!subs.length) {
      arr(m.fact).forEach((f, i) => { const fid = 'fact:' + g.id + '#' + i, to = factTarget(f); below.push(N(fid, String(f).split('-').join(' · '), '属性')); if (to) link(fid, to) })
    }
    return N(id, g.desc ?? '', depth ? kindOf(g) : '事项', [...below, ...subs.map((k) => goalNode(k, depth + 1))], { code: g.id, name: depth ? '' : g.name ?? '' })
  }
  const left = N('tree', '目的的树', '模块', goals.map((g) => goalNode(g, 0)))

  const unnamed = applyNames(mid, t, names)

  // ---------- 数一数 ----------
  const linked = new Set(links.map((l) => l[1]))
  const count = (n, f) => (f(n) ? 1 : 0) + n.kids.reduce((a, k) => a + count(k, f), 0)
  const sumOf = (n, f) => f(n) + n.kids.reduce((a, k) => a + sumOf(k, f), 0)
  const isUnit = (n) => UNIT_KINDS.includes(n.kind)
  const usedSvc = new Set(arr(t.services).map((s) => s?.id))
  // 中间的一样有没有被左边连到：聚合里的仓储、错误夹之类跟着聚合根算，不单数
  const sum = {
    // units 是这一份里一共几样（整个上下文一层的、这个主题的，别的主题发出的事件也在里面）；core、mine 分开数上下文一层的、这个主题的
    units: count(mid, isUnit), core: count(mid, (n) => isUnit(n) && n.of === CORE), mine: count(mid, (n) => isUnit(n) && n.of === own),
    // 要起英文名却还没有起的（类、文件夹、行为、端口上的方法都算）：unnamedCore 在领域核心那一份上，unnamedTopic 在这个主题那一份上，unnamed 是两样合起来（别的主题的不算）；
    // named 是两份名字文件有没有一份，namedCore、namedTopic 各是哪一份有没有
    named: !!(names?.core || names?.topic), namedCore: !!names?.core, namedTopic: !!names?.topic,
    unnamedCore: unnamed[CORE] ?? 0, unnamedTopic: own ? unnamed[own] ?? 0 : 0, unnamed: (unnamed[CORE] ?? 0) + (own ? unnamed[own] ?? 0 : 0),
    byKind: Object.fromEntries(UNIT_KINDS.map((k) => [k, count(mid, (n) => n.kind === k)]).filter(([, n]) => n)),
    // 类里的属性、方法各有几个（成员的属性和方法，领域服务的方法），不算在 units 里
    attrs: sumOf(mid, (n) => (n.attrs ?? []).length), methods: sumOf(mid, (n) => (n.methods ?? []).length),
    leaves: count(left, (n) => !n.kids.length),
    // 左边最下面没有落到行为、属性上的目的（没有回答，或者只对着命令、段）
    loose: count(left, (n) => !n.kids.length && n.kind !== '行为' && n.kind !== '属性' && n.kind !== '约束' && n.kind !== '叫别的主题办'),
    // 这个主题的命令、查询、事件响应，和它用到的领域服务，左边没有哪一句连着的
    unasked: count(mid, (n) => ((['命令', '查询', '事件响应'].includes(n.kind) && n.of === own) || (n.kind === '领域服务' && usedSvc.has(n.code))) && !linked.has(n.id)),
  }
  return { left, mid, links, sum }
}

// ---------- 现有的代码连到目标上 ----------
// 对照：架构角色读代码以后写的 上下文/<名>/代码/对照.json，{ base?, files: [{ path, is?: [{ topic, name }], has?: { attrs?, methods? }, infra?, note? }] }
//   files 是代码库里文件的全单子：架构一个不落地列进来，页面右边就照它列。
//   is 是这个文件实现的是哪一样：{ topic, name }，name 是名字文件里起的英文名，topic 是这个名字起在哪一份名字文件里——
//   上下文一层的（模块里的成员、装着的实体和值对象、仓储 <聚合根>Repository、领域服务、领域层的错误、端口、对外的入口 Application）写「领域核心」，
//   主题一层的（命令、查询、响应、定时任务、应用层的错误、这个主题发出的事件）写主题号；
//   has 写在对着成员、领域服务的文件上：类里对外的每个属性、每个方法一项 { code, is?, of? }，code 是代码里的名字，is 是认到的目标里的那一样
//   （属性写目标里的属性名，方法写行为的号或者领域服务的号），认不到的不写 is；文件对着几个类的，每一项用 of（英文类名）说是哪一个类的。
//   成员和领域服务整个上下文只有一份，has 里不写 topic。
//   linkCode 照它算一个类对得怎么样（fits，也写在中间那一行的 fit 上）：目标里有、代码里缺的属性和方法，代码里有、目标里没有的；没写 has 的文件列在 unwritten 里，这时缺的不算数；
//   infra 是不看的（基础设施、前端、入口和接线）；两样都没有的是认不出，note 写一句它是什么。
//   base 是 path 从哪算起，从工作区的根算起（代码在项目自己的代码库里时，比如 ../packages）；不写就是 上下文/<名>/代码
const isTest = (p) => /\.(test|spec)\.[A-Za-z]+$/.test(p)
const eachNode = (n, f) => { f(n); n.kids.forEach((k) => eachNode(k, f)) }
// 一份名字文件里能被文件指着的英文名 → 中间的那一行。of 是哪一份（CORE 或者主题号），不写就是整棵树
function unitsByName(mid, of) {
  const out = new Map()
  eachNode(mid, (n) => { if (n.en && UNIT_KINDS.includes(n.kind) && (of === undefined || n.of === of) && !out.has(n.en)) out.set(n.en, n) })
  return out
}
// linkCode(T, topic, map)：T 是 targetOf 的结果（会在中间的行上标 st）。
//   is 里写这个主题、写「领域核心」的都算这个主题看得到的（领域层是整个上下文的，每个主题都看得到），只写了别的主题的是别的主题的。
//   → { code: 右边的树（文件带 st：ok 对上了、other 属于别的主题、infra 不看、unknown 认不出；对着成员、领域服务又写了 has 的文件带着 has）,
//       links2: [[中间的行, 文件的行]], moves: [{ name, label, from, to }], csum,
//       fits: [{ id, label, kind, en, files, unwritten, missing: { attrs: [属性名], methods: [号] }, extra: { attrs: [{ code, path }], methods: [{ code, path }] } }] }
//   中间的类里每个属性、方法带 inCode（代码里认到它的名字）。代码里没有的类不进 fits
//   中间每一样的 st：none 代码里没有、ok 对上了、split 散在几处、misplaced 对上了但不在该放的文件夹。测试文件连线，不算一处。
//   没有对照文件（map 是 null）时右边是空的，中间什么都不标
function linkCode(T, topic, map) {
  const entries = (Array.isArray(map?.files) ? map.files : []).filter((e) => e && typeof e.path === 'string')
  // 还没有名字文件的那一份连不了：领域核心那一份没有，领域层、端口什么都不标；这个主题那一份没有，应用层什么都不标
  const byName = new Map(), links2 = [], places = new Map(), dirs = {}, fitAcc = new Map()
  if (map) for (const [of, ok] of [[CORE, T.sum.namedCore], [topic, T.sum.namedTopic]]) if (ok) for (const [en, n] of unitsByName(T.mid, of)) byName.set(of + '\n' + en, n)
  const csum = { files: entries.length, linked: !!map, ok: 0, other: 0, infra: 0, unknown: 0, units: { ok: 0, none: 0, split: 0, misplaced: 0 } }
  for (const e of [...entries].sort((a, b) => a.path.localeCompare(b.path))) {
    const p = e.path, parts = p.split('/'), dir = parts.slice(0, -1).join('/'), id = 'file:' + p
    const is = Array.isArray(e.is) ? e.is.filter((x) => x && typeof x === 'object') : [], mine = is.filter((x) => x.topic === topic || x.topic === CORE), others = [...new Set(is.filter((x) => !mine.includes(x)).map((x) => x.topic))]
    const st = e.infra ? 'infra' : mine.length ? 'ok' : others.length ? 'other' : 'unknown'
    csum[st]++
    let kind = st === 'infra' ? '' : isTest(p) ? '测试' : '', shownHas = null   // 不看的那种行尾有记号，这里不再写
    for (const x of mine) {
      const n = byName.get(x.topic + '\n' + x.name); if (!n) continue
      if (!kind) kind = n.kind
      links2.push([n.id, id])
      if (!isTest(p)) (places.get(n.id) ?? places.set(n.id, []).get(n.id)).push(p)
    }
    // 对着成员、领域服务的文件：把 has 里认到这个类上的属性和方法收起来，下面算缺的和多的。测试文件、不看的文件不算
    if (!isTest(p) && !e.infra) {
      const classes = [...new Set(mine.map((x) => byName.get(x.topic + '\n' + x.name)))].filter((n) => n && CLASS_KINDS.includes(n.kind))
      const has = e.has && typeof e.has === 'object' && !Array.isArray(e.has) ? e.has : null
      if (has && classes.length) shownHas = has
      for (const n of classes) {
        const acc = fitAcc.get(n.id) ?? fitAcc.set(n.id, { n, files: [], unwritten: [], attrs: [], methods: [] }).get(n.id)
        acc.files.push(p)
        if (!has) { acc.unwritten.push(p); continue }
        // 一个文件对着几个类的，每一项用 of 说是哪个类；只对着一个类的不用写 of
        const mineRow = (r) => r && typeof r === 'object' && str(r.code) && (str(r.of) ? r.of === n.en : classes.length === 1)
        for (const r of arr(has.attrs).filter(mineRow)) acc.attrs.push({ code: r.code, is: str(r.is), path: p })
        for (const r of arr(has.methods).filter(mineRow)) acc.methods.push({ code: r.code, is: str(r.is), path: p })
      }
    }
    const note = [st === 'other' ? '属于主题 ' + others.join('、') : '', e.note ?? ''].filter(Boolean).join('；')
    ;(dirs[dir] ??= []).push(N(id, parts.at(-1), kind, [], { st, path: p, ...(shownHas ? { has: shownHas } : {}), ...(note ? { note } : {}) }))
  }
  const moves = [], mod = T.mid.en
  if (map) for (const n of byName.values()) {
    const ps = places.get(n.id) ?? []
    if (!ps.length) n.st = 'none'
    else if (ps.length > 1) { n.st = 'split'; n.places = ps.length }
    else {
      // 该放的文件夹：<模块的文件夹（上下文一层的 module）>/<这一样的文件夹>；现有的路径前面可以多几级（src/、src/modules/）。模块还没起名的不算位置对不对
      const want = mod && n.path ? mod + '/' + (n.path === './' ? '' : n.path) : null, have = ps[0].split('/').slice(0, -1).join('/') + '/'
      if (want && have !== want && !have.endsWith('/' + want)) { n.st = 'misplaced'; moves.push({ name: n.en, label: n.label, from: ps[0], to: want }) } else n.st = 'ok'
    }
    csum.units[n.st]++
  }
  // 一个类对得怎么样：几个文件的 has 合起来算（一个成员散在几个文件里的，各个文件各写自己里面的）
  const fits = []
  for (const { n, files, unwritten, attrs, methods } of fitAcc.values()) {
    const aNames = new Set((n.attrs ?? []).map((a) => a.name)), mIds = new Set((n.methods ?? []).map((m) => m.id))
    for (const a of n.attrs ?? []) a.inCode = [...new Set(attrs.filter((r) => r.is === a.name).map((r) => r.code))]
    for (const m of n.methods ?? []) m.inCode = [...new Set(methods.filter((r) => r.is === m.id).map((r) => r.code))]
    n.fit = {
      files, unwritten,
      missing: { attrs: (n.attrs ?? []).filter((a) => !a.inCode.length).map((a) => a.name), methods: (n.methods ?? []).filter((m) => !m.inCode.length).map((m) => m.id) },
      extra: { attrs: attrs.filter((r) => !aNames.has(r.is)).map(({ code, path }) => ({ code, path })), methods: methods.filter((r) => !mIds.has(r.is)).map(({ code, path }) => ({ code, path })) },
    }
    fits.push({ id: n.id, label: n.label, kind: n.kind, en: n.en, ...n.fit })
  }
  csum.fit = { classes: fits.length, unwritten: fits.reduce((a, f) => a + f.unwritten.length, 0), missing: fits.reduce((a, f) => a + f.missing.attrs.length + f.missing.methods.length, 0), extra: fits.reduce((a, f) => a + f.extra.attrs.length + f.extra.methods.length, 0) }
  const code = N('code', '现有的代码', '模块', Object.keys(dirs).sort().map((d) => N('dir:' + d, (d || '.') + '/', '夹', dirs[d])), { files: entries.length })
  return { code, links2, moves, csum, fits }
}

// ---------- 照一个派活的单位筛目标代码结构 ----------
// unitTarget(t, T, names, unitId)：t 是合成一份的主题，T 是 targetOf(t, names, ctx) 的结果（跑过 linkCode 的也行，中间的行上带着状态），names 是同一份 { core, topic, others }，unitId 是段的号或者事项的号。
// 只留这个派活的单位要写的那几样，上面的文件夹照旧留着：
//   应用层：这个单位的文件夹里的命令、查询、响应、定时任务和它们的错误（段那一种是那一段的文件夹；事项那一种只算直接放在事项那一层的，不算各段文件夹里的）；
//   领域层和端口：这几条命令、查询、响应调用到的行为（连同它的成员：聚合根、装着的实体和值对象、仓储接口）、领域服务、它们发出的错误，发出的事件，用到的查询，
//   对着别的上下文、外面的系统的端口和端口上用到的方法；这几条里有放给外面调用的，对外的入口那一行也留着。模块那一行总是留着（它的名字也要起）。
// 聚合根那一行的说明只列这个单位调用到的行为，方法也只留这几个（allMethods 记着这个类一共几个）；属性是整个类的，照整个类留。
//   → { unit: { id, kind, name, item, itemName }, mid: 筛过的中间那棵树, unnamed: 还要起英文名却没有起的几样 }；号不是这个主题里的一个派活的单位的，回 { error, units: [{ id, kind, name, item, itemName }] }
function unitTarget(t, T, names, unitId) {
  const all = itemsOf(t).flatMap((it) => it.units.map((u) => ({ ...u, item: it.id, itemName: it.name })))
  const unit = all.find((u) => u.id === unitId)
  if (!unit) return { error: '「' + unitId + '」不是这个主题里的一个派活的单位', units: all }
  const byId = new Map(); eachNode(T.mid, (n) => byId.set(n.id, n))
  const keep = new Set(), addTree = (n) => { if (n) eachNode(n, (x) => keep.add(x.id)) }
  // 应用层里这个单位的文件夹
  const home = byId.get((unit.kind === '段' ? 'stage:' : 'item:') + unit.id)
  if (home) for (const k of home.kids) if (!(unit.kind === '事项' && k.kind === '段')) addTree(k)
  if (unit.kind === '段' && home) keep.add(home.id)
  const featIds = [...keep].filter((id) => id.startsWith('feat:')).map((id) => id.slice(5))
  // 从这几条往下找调用到的东西
  const feats = [...arr(t.commands), ...arr(t.queries), ...arr(t.handlers), ...arr(t['scheduled-sys-jobs'])].filter((o) => o && o.id)
  const featOf = Object.fromEntries(feats.map((o) => [o.id, o])), svcOf = Object.fromEntries(arr(t.services).filter((s) => s && s.id).map((s) => [s.id, s]))
  const behOf = {}, memOf = {}; for (const m of arr(t.members)) for (const b of arr(m?.behaviors)) if (b?.id) { behOf[b.id] = b; memOf[b.id] = m.name }
  const errNode = (h, s, i) => { const e = typeof s?.error === 'string' && s.error.trim() ? s.error.trim() : null; for (const n of byId.values()) if (n.kind === '错误' && (e ? n.label === e && !n.id.includes('#') : n.id.endsWith(':' + h.id + '#' + (i + 1)))) return n.id; return null }
  const called = {} // 成员 → 这个单位调用到的行为号
  const seen = new Set()
  const visit = (h) => {
    if (!h || seen.has(h.id)) return; seen.add(h.id)
    arr(h.steps).forEach((s, i) => {
      if (!s || typeof s !== 'object') return
      if (s.kind === '规则的检查') { const e = errNode(h, s, i); if (e) keep.add(e) }
      else if (s.kind === '调用行为' && typeof s.ref === 'string') {
        if (svcOf[s.ref]) { keep.add('svc:' + s.ref); visit(svcOf[s.ref]) }
        else if (behOf[s.ref]) { const m = memOf[s.ref]; (called[m] ??= new Set()).add(s.ref); for (const id of byId.keys()) if (id === 'root:' + m || id === 'repo:' + m || id.startsWith('kid:' + m + '/')) keep.add(id); visit(behOf[s.ref]) }
      } else if (s.kind === '用查询' && typeof s.ref === 'string' && featOf[s.ref]) { keep.add('feat:' + s.ref); visit(featOf[s.ref]) }
      else if (s.kind === '发出事件' && typeof s.ref === 'string') keep.add('ev:' + s.ref)
      else if ((s.kind === '外部查询' || s.kind === '外部命令') && s.ref?.topic) {
        const want = (s.kind === '外部查询' ? '查：' : '办：') + (s.ref.title ?? '')
        const port = byId.get('port:' + s.ref.topic); if (port) { keep.add(port.id); for (const k of port.kids) if (k.label === want) keep.add(k.id) }
      }
    })
  }
  for (const id of featIds) visit(featOf[id])
  for (const id of featIds) if (byId.has('exp:' + id)) keep.add('exp:' + id)
  // 剪：留下要的那几行和它们上面的文件夹
  const mem = obj(obj(names?.core).members)
  let unnamed = 0
  const prune = (n) => {
    const kids = n.kids.map(prune).filter(Boolean)
    if (n.id !== 'mod' && !keep.has(n.id) && !kids.length) return null
    const out = { ...n, kids }
    if (n.unnamed) unnamed++
    if (n.id.startsWith('root:')) {
      const m = n.id.slice(5), table = obj(obj(mem[m]).behaviors), bs = [...(called[m] ?? [])]
      if (bs.length) out.note = '行为：' + bs.map((b) => { const en = str(table[b]); return (behOf[b]?.name ?? b) + (en ? ' ' + en : '（没起名）') }).join('、'); else delete out.note
      // 方法只留这个单位调用到的；allMethods 是这个类一共有几个方法
      if (n.methods) { out.methods = n.methods.filter((x) => called[m]?.has(x.id)); out.allMethods = n.methods.length }
    }
    // 类里的属性是整个类的，照整个类留；没起名的属性和留下的方法算进这个单位没起名的数
    for (const r of [...(out.attrs ?? []), ...(out.methods ?? [])]) if (r.unnamed) unnamed++
    return out
  }
  const mid = prune(T.mid)
  return { unit, mid, unnamed }
}

// 对照文件对不对。index：名字文件那一份（CORE，或者主题号）→ 那一份里能指的英文名到中间那一行（unitsByName(mid, of) 给的 Map）；
// 那一份名字文件还没有的是 null，不是新写法主题的没有这个键（CORE 这个键在上下文里有照新写法写的主题时就有）
// has：形状对不对；is 指着的属性、方法目标里那个类有没有；对着几个类时每一项写没写 of。对着成员或者领域服务的文件没写 has 的只提醒；测试文件、别的文件不写 has
function checkMap(map, index) {
  const errs = [], warns = [], files = map?.files
  if (!Array.isArray(files)) return { errs: ['对照文件写成 { base?, files: [{ path, is?, infra?, note? }] }，现在没有 files 这一栏。'], warns }
  for (const k of Object.keys(map)) if (!['base', 'files'].includes(k)) errs.push('不认识的键「' + k + '」。对照文件最外面只有 base 和 files。')
  if (map.base !== undefined && !str(map.base)) errs.push('base（文件的路径从哪算起）要写成一个路径，比如 ../packages。')
  const seen = new Set()
  const CORE_WHAT = '（上下文一层的：成员、装着的实体和值对象、仓储 <聚合根的名字>Repository、领域服务、领域层的错误、端口、对外的入口 Application）'
  for (const e of files) {
    if (!e || typeof e !== 'object' || !str(e.path)) { errs.push('有一项没有写 path（文件的路径）。'); continue }
    const say = '文件 ' + e.path
    if (seen.has(e.path)) errs.push(say + ' 列了两次。'); seen.add(e.path)
    for (const k of Object.keys(e)) if (!['path', 'is', 'has', 'infra', 'note'].includes(k)) errs.push(say + ' 有不认识的键「' + k + '」。')
    const is = e.is === undefined ? [] : Array.isArray(e.is) ? e.is : null
    if (!is) { errs.push(say + ' 的 is 写成数组：[{ topic, name }]。'); continue }
    if (e.infra && is.length) errs.push(say + ' 又标了不看（infra）、又写了它实现的是什么（is），只留一样。')
    if (!e.infra && !is.length && !str(e.note)) errs.push(say + ' 认不出的话，在 note 里写一句它是什么。')
    const classes = [], isSeen = new Set() // 这个文件对着的成员、领域服务：中间那一行
    for (const x of is) {
      if (!x || !str(x.topic) || !str(x.name)) { errs.push(say + ' 的 is 里有一项没有写全 topic 和 name（topic 写这个名字起在哪一份名字文件里：上下文一层的写「' + CORE + '」，主题一层的写主题号）。'); continue }
      const key = x.topic + '/' + x.name
      if (isSeen.has(key)) { errs.push(say + ' 的 is 里 ' + x.topic + ' 的 ' + x.name + ' 写了两次。'); continue } isSeen.add(key)
      if (x.topic === CORE) {
        if (!(CORE in index)) errs.push(say + ' 指着领域核心的 ' + x.name + '，可这个上下文还没有照新写法写的主题。')
        else if (!index[CORE]) errs.push(say + ' 指着领域核心的 ' + x.name + '，可这个上下文还没有领域核心的名字文件（模型/' + CORE + '/名字.json），先起英文名。')
        else if (!index[CORE].has(x.name)) errs.push(say + ' 指着的 ' + x.name + ' 不是领域核心的名字文件里起的名字' + CORE_WHAT + '。' + (Object.entries(index).some(([k, m]) => k !== CORE && m?.has(x.name)) ? '它是主题一层的，topic 写那个主题的号。' : ''))
        else { const n = index[CORE].get(x.name); if (n && CLASS_KINDS.includes(n.kind)) classes.push(n) }
        continue
      }
      if (!(x.topic in index)) errs.push(say + ' 指着的主题 ' + x.topic + ' 不是照新写法写的主题（上下文一层的东西 topic 写「' + CORE + '」）。')
      else if (!index[x.topic]) errs.push(say + ' 指着主题 ' + x.topic + ' 的 ' + x.name + '，可这个主题还没有名字文件，先起英文名。')
      else if (!index[x.topic].has(x.name)) errs.push(say + ' 指着的 ' + x.name + ' 不是主题 ' + x.topic + ' 的名字文件里起的名字（主题一层的：命令、查询、响应、定时任务、应用层的错误、这个主题发出的事件）。' + (index[CORE]?.has(x.name) ? '它是领域核心的名字文件里起的' + CORE_WHAT + '，topic 写「' + CORE + '」。' : ''))
    }
    // has：类里的属性和方法各认到目标的哪一样
    if (e.has === undefined) {
      if (classes.length && !e.infra && !isTest(e.path)) warns.push(say + ' 对着' + classes.map((n) => n.kind + ' ' + n.en).join('、') + '，没有写 has：把这个类在代码里对外的每个属性、每个方法写进去，各认到目标里的哪一样，工具才算得出这个类缺什么、多什么。')
      continue
    }
    if (isTest(e.path)) { errs.push(say + ' 是测试文件，不写 has：类里的属性和方法照实现它的那个文件认。'); continue }
    if (!classes.length) { errs.push(say + ' 写了 has，可它没有对着成员或者领域服务：has 只写在对着成员（聚合根、实体、值对象）或者领域服务的文件上。'); continue }
    if (!e.has || typeof e.has !== 'object' || Array.isArray(e.has)) { errs.push(say + ' 的 has 写成 { attrs: [{ code, is?, of? }], methods: [{ code, is?, of? }] }。'); continue }
    for (const k of Object.keys(e.has)) if (!['attrs', 'methods'].includes(k)) errs.push(say + ' 的 has 里有不认识的键「' + k + '」：只有 attrs 和 methods。')
    for (const [k, what] of [['attrs', '属性'], ['methods', '方法']]) {
      if (e.has[k] === undefined) continue
      if (!Array.isArray(e.has[k])) { errs.push(say + ' 的 has.' + k + ' 写成数组：[{ code, is? }]。'); continue }
      const seen = new Set()
      for (const r of e.has[k]) {
        if (!r || typeof r !== 'object' || !str(r.code)) { errs.push(say + ' 的 has.' + k + ' 里有一项没有写 code（代码里的名字）。'); continue }
        // 成员、领域服务整个上下文只有一份：不再写 topic（原来几个主题各算一份同名的类时才写）
        if (r.topic !== undefined) { errs.push(say + ' 的' + what + ' ' + r.code + ' 写了 topic：成员和领域服务归整个上下文，一个类只有一份，has 里不写 topic，拿掉它。'); continue }
        for (const kk of Object.keys(r)) if (!['code', 'is', 'of'].includes(kk)) errs.push(say + ' 的' + what + ' ' + r.code + ' 有不认识的键「' + kk + '」：只有 code、is、of。')
        let n = null
        if (r.of !== undefined) { n = classes.find((c) => c.en === r.of); if (!n) { errs.push(say + ' 的' + what + ' ' + r.code + ' 写的 of「' + r.of + '」不是这个文件对着的类（' + classes.map((c) => c.en).join('、') + '）。'); continue } }
        else if (classes.length > 1) { errs.push(say + ' 对着 ' + classes.length + ' 个类（' + classes.map((c) => c.en).join('、') + '），' + what + ' ' + r.code + ' 要写 of 说是哪一个类的。'); continue }
        else n = classes[0]
        const key = n.en + '/' + r.code
        if (seen.has(key)) errs.push(say + ' 的' + what + ' ' + r.code + '（' + n.en + '）列了两次。'); seen.add(key)
        if (r.is === undefined) continue
        const ok = k === 'attrs' ? (n.attrs ?? []).some((a) => a.name === r.is) : (n.methods ?? []).some((m) => m.id === r.is)
        if (!ok) errs.push(say + ' 的' + what + ' ' + r.code + ' 认到的「' + r.is + '」不是 ' + n.en + ' 在目标里的' + what + (k === 'attrs' ? '（写目标里印的属性名；装着的实体、值对象的属性认到那个实体、值对象的类上）' : '（写行为的号，领域服务写它自己的号）') + '；认不到目标上的不写 is。')
      }
    }
  }
  return { errs, warns }
}

module.exports = { CORE, EMPTY_TOPIC, targetOf, checkCoreNames, checkTopicNames, linkCode, checkMap, unitsByName, UNIT_KINDS, CLASS_KINDS, itemsOf, unitGoalIds, unitTarget, stagesOf, isListed }
