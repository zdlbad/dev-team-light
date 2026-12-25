// 「架构与代码」页的检查：先看工作台给这一页的数据（lib/project.js 的 pageData）是不是页面要的形状，再给 document 装个假的，用这份数据把页面脚本跑一遍。
// 目标代码结构、名字文件、对照文件本身算得对不对，由 tools/target.check.js、tools/check.check.js 查，这里不重复。
// 样板的上下文「样例系统」有三个写了业务的模块；它没有共享内核的名字文件，全局的对照里只有一个入口文件，没有端的对照和端的规范。
// 所以拿样板的一份副本添上这几样（放在系统的临时文件夹里，跑完删掉），页面的用例用这一份的数据跑；样板原样的那一份放在最后看。
const fs = require('fs'), path = require('path'), os = require('os')
const ROOT = path.join(__dirname, '..', '..')
const { pageData } = require(path.join(ROOT, 'lib', 'project.js'))
const { copyDir } = require(path.join(ROOT, 'lib', 'copy.js'))
const SAMPLE = path.join(ROOT, 'sample'), CX = '样例系统', FUND = '她名下的钱', FILING = '参与者档案', CLAIM = '服务与申报', END = '网页', CONCEPT = 'My Aged Care 编号'
const D0 = pageData(SAMPLE, '架构与代码')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-page-check-'))
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }))
copyDir(SAMPLE, TMP)
const put = (p, j) => { const f = path.join(TMP, '上下文', CX, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(j, null, 2)) }
const KERNEL_FILE = 'src/shared-kernel/my-aged-care-id.ts', CLOCK_FILE = 'src/shared-kernel/clock.ts', SCREEN_FILE = 'web/src/features/fund/FundBalance.tsx'
put('模型/共享内核/名字.json', { concepts: { [CONCEPT]: { name: 'MyAgedCareId', attrs: { 编号: 'value' } } } })
put('代码/对照/全局.json', { files: [
  { path: 'src/app.ts', infra: true, note: '入口：把各样东西接起来' },
  { path: KERNEL_FILE, is: [{ name: 'MyAgedCareId' }], note: '共享内核的概念「My Aged Care 编号」' },
  { path: CLOCK_FILE, note: '取现在的时间，几个模块都用' } ] })
put('代码/对照/' + END + '.json', { files: [
  { path: 'web/src/main.tsx', infra: true, note: '入口' },
  { path: SCREEN_FILE, note: '看基金账户还能用多少的那一屏' } ] })
put('代码/规范/' + END + '/结构设计.json', JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', '结构设计-前端.json'), 'utf8')))
put('代码/规范/' + END + '/技术选型.json', { answers: { 框架和构建: 'React 加 Vite' }, asks: [{ q: '路由', text: '用 React Router 还是 TanStack Router，偏向前一个' }, { q: '取数', text: '要不要缓存', answer: '要', answeredAt: '2026-12-22' }] })
const D = pageData(TMP, '架构与代码')
const T0 = D0.TARGET[CX], T = D.TARGET[CX]
const modOf = (TT, id) => TT.themes.find((t) => t.id === id)
const fund0 = modOf(T0, FUND), fund = modOf(T, FUND)
const ids = (n, out = new Map()) => { out.set(n.id, n); n.kids.forEach((k) => ids(k, out)); return out }
const M = ids(fund.mid), C = ids(fund.code)
const has = (links, a, b) => links.some((l) => l[0] === a && l[1] === b)
const HOME = CX + '/' + FUND

// 页面：假的 document
const els = {}
const el = (id) => (els[id] ??= { id, innerHTML: '', handlers: {}, dataset: {}, className: '', addEventListener(k, f) { this.handlers[k] = f } })
global.Shell = require(path.join(ROOT, 'lib', 'shell.js')).Shell
global.document = { getElementById: el, querySelector: () => null, addEventListener() {} }
global.window = { DATA: { ...D, WB: { project: '样板', pages: ['总览', '架构与代码'], base: '/sample' } }, handlers: {}, addEventListener(k, fn) { this.handlers[k] = fn } }
global.location = { hash: '#' + encodeURIComponent(HOME), search: '' }
const html = fs.readFileSync(path.join(__dirname, '小样.html'), 'utf8')
const script = html.slice(html.indexOf('<script>', html.indexOf('</head>')) + 8, html.lastIndexOf('</script>'))
let pageErr = null
try { eval(script) } catch (e) { pageErr = e }
const main = () => els.main.innerHTML
// 换地址：页面听 hashchange 重画
const go = (h) => { global.location.hash = '#' + encodeURIComponent(h); global.window.handlers.hashchange() }
// 页面交给壳子的那几样（左边栏一个系统下面列什么、那一行右边的小字、等人答的条数）。壳子自己画的字不归这一页管，不在这里查
const navItems = () => global.Shell.page.items(CX)
// 点一下：closest 只认 sel
const click = (sel, btn) => els.main.handlers.click({ target: { closest: (s) => (s === sel ? btn : null) } })
// 假的 classList：页面按一下只在卡片上 toggle 一个 shut，在 #wrap 上 toggle 一个 only
const classes = (...init) => { const s = new Set(init); return { has: (c) => s.has(c), contains: (c) => s.has(c), add: (c) => s.add(c), remove: (c) => s.delete(c), toggle(c, f) { const on = f === undefined ? !s.has(c) : !!f; if (on) s.add(c); else s.delete(c); return on } } }
// 画布上真按一下：给 #wrap 装一个带 classList 的假元素（没有 getBoundingClientRect，所以页面不去画线），按完拿掉。
// 「全部收起」「全部展开」要问 #wrap 里有哪些卡片和组，照现在画出来的那一页现数，页面问的是哪一句选择器记在 asked 里
const press = (sel, btn) => {
  const h = main(), asked = [], cards = []
  for (const m of h.matchAll(/<div class="xc([^"]*)"><div class="xh" data-id="([^"]*)"/g)) cards.push({ card: true, top: / top\b/.test(m[1]), classList: classes(...m[1].trim().split(/\s+/).filter(Boolean)), dataset: {}, querySelector: () => ({ dataset: { id: unesc(m[2]) } }) })
  for (const m of h.matchAll(/<div class="xgp([^"]*)" data-gid="([^"]*)"/g)) cards.push({ card: false, classList: classes(...m[1].trim().split(/\s+/).filter(Boolean)), dataset: { gid: unesc(m[2]) } })
  const wrap = { classList: classes(...(/<div id="wrap" class="only"/.test(h) ? ['only'] : [])), querySelectorAll: (q) => { asked.push(q); return q === '.xc:not(.top), .xgp' ? cards.filter((c) => !c.top) : q === '.xc, .xgp' ? cards : [] } }
  els.wrap = wrap
  try { click(sel, btn) } finally { delete els.wrap }
  return { wrap, asked, cards }
}
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
// 重画一遍：去别的模块再回来（地址没变页面不重画）
const redraw = () => { go(CX + '/' + CLAIM); go(HOME); return main() }
// 画出来的那一页上，卡片、组各有几张，收着的各几张
const folded = (h) => ({ cards: (h.match(/<div class="xc[ "]/g) || []).length, shutCards: (h.match(/<div class="xc[^"]* shut"/g) || []).length, topShut: (h.match(/<div class="xc top[^"]* shut"/g) || []).length, groups: (h.match(/<div class="xgp[ "]/g) || []).length, shutGroups: (h.match(/<div class="xgp[^"]* shut"/g) || []).length })
// 换一份数据把页面脚本从头跑一遍（样板原样的、没有数据的）。跑过以后页面听的是新的那一份，所以这样的用例排在最后
const withData = (data, hash, f) => { const keep = global.window.DATA, keepHash = global.location.hash; global.window.DATA = data; global.location.hash = '#' + encodeURIComponent(hash); try { eval(script); return f() } finally { global.window.DATA = keep; global.location.hash = keepHash } }

const cases = [
  // ---------- 工作台给的数据 ----------
  ['一个模块一项：样板的三个模块，id 是模块的名字', () => T0.themes.map((t) => t.id).join() === [FILING, FUND, CLAIM].join() && T0.themes.every((t) => t.title === t.id)],
  ['样板的对照里列着的文件，代码里都有', () => { const dir = path.join(SAMPLE, '上下文', CX, '代码'), maps = fs.readdirSync(path.join(dir, '对照')); return maps.length === 3 && maps.every((f) => JSON.parse(fs.readFileSync(path.join(dir, '对照', f), 'utf8')).files.every((x) => fs.existsSync(path.join(dir, x.path)))) }],
  ['目标代码结构从 src 起：下面是 shared-kernel/ 和 modules/，modules/ 下面是这一个模块；每一行该放的文件夹从 src/ 算起', () => {
    const src = fund.mid
    return src.id === 'src' && src.kind === '代码' && src.kids.map((k) => k.id).join() === 'sk,mods' && M.get('sk').label === 'shared-kernel' && M.get('sk').path === 'shared-kernel/' && M.get('mods').kids.length === 1 && M.get('mods').kids[0].id === 'mod'
      && M.get('mod').kind === '模块' && M.get('mod').en === 'fund' && M.get('mod').path === 'modules/fund/' && M.get('root:基金账户').path === 'modules/fund/domain/aggregates/fund-account/' && M.get('feat:c-4').path === 'modules/fund/application/fund-deduction-and-balance/commands/'
  }],
  ['共享内核的概念排在 shared-kernel/ 下面，带着属性，每个模块看到的都一样；行上的 of 是「共享内核」', () => { const k = M.get('kc:' + CONCEPT), other = ids(modOf(T, CLAIM).mid).get('kc:' + CONCEPT); return k.kind === '共享内核的概念' && k.of === '共享内核' && k.attrs.length === 1 && k.en === 'MyAgedCareId' && other.en === k.en && M.get('root:基金账户').of === FUND }],
  ['模块里依次是对外的口、端口、adapters、领域层、应用层；对外的口下面是对外提供的命令和查询，adapters 不往下排', () => {
    const app = M.get('app')
    return M.get('mod').kids.map((k) => k.id).join() === 'app,ports,adapters,dom,appl' && app.label === '对外的口' && app.kind === '对外的入口' && app.en === 'Application' && app.kids.map((k) => k.id).join() === 'exp:c-5,exp:q-6' && app.kids.every((k) => k.kind === '对外提供的')
      && !M.get('adapters').kids.length && M.get('ports').kids[0].id === 'port:' + CLAIM && M.get('ports').kids[0].kids[0].kind === '方法'
  }],
  ['应用层直接是事项，事项下面是段或者命令、查询的文件夹；目标树里没有「主题」「别的主题」两种行', () => {
    const all = T.themes.flatMap((t) => [...ids(t.mid).values()])
    return M.get('appl').kids.every((k) => k.kind === '事项') && all.some((n) => n.kind === '段') && !all.some((n) => n.kind === '主题' || n.kind === '别的主题' || /^o?topic:/.test(n.id))
  }],
  ['sum 的新键：mine 加 kernel 是 units；named、namedKernel、unnamed、unnamedKernel 都在，旧的那几个键没有了；csum 里没有 other', () => {
    return T.themes.every((t) => { const s = t.sum; return s.mine + s.kernel === s.units && typeof s.named === 'boolean' && typeof s.namedKernel === 'boolean' && typeof s.unnamed === 'number' && typeof s.unnamedKernel === 'number' && !['core', 'unnamedCore', 'unnamedTopic', 'namedCore', 'namedTopic'].some((k) => k in s) && !('other' in t.csum) })
      && fund.sum.kernel === 1 && fund.sum.namedKernel && fund.sum.unnamedKernel === 0 && !fund0.sum.namedKernel && fund0.sum.unnamedKernel === 2
  }],
  ['样板原样：全局的对照里只有入口一个文件，端「网页」的对照是空的；规范只有后端的三样', () => T0.global.length === 1 && T0.global[0].infra && JSON.stringify(T0.ends) === JSON.stringify({ [END]: [] }) && Object.keys(D0.SPECS[CX]).join() === '结构设计,文件命名,技术选型' && !D0.SPECS_ENDS[CX] && JSON.stringify(D0.ENDS[CX]) === JSON.stringify([END])],
  ['添了东西的副本：全局的对照三个文件，认到共享内核的概念上的那一个放进了每个模块的那棵树、带 global、连着共享内核的那一行；端的对照两个文件；端的规范两样，没答的一条', () => {
    const f = C.get('file:' + KERNEL_FILE)
    return T.global.length === 3 && T.ends[END].length === 2 && !!f && f.global === true && f.st === 'ok' && has(fund.links2, 'kc:' + CONCEPT, 'file:' + KERNEL_FILE) && T.themes.every((t) => ids(t.code).get('file:' + KERNEL_FILE)?.global) && !C.has('file:' + CLOCK_FILE)
      && Object.keys(D.SPECS_ENDS[CX][END]).join() === '结构设计,技术选型' && D.OPEN[CX + '/规范/' + END + '/技术选型'] === 1 && !('结构设计-前端' in D.SPECS[CX])
  }],
  // ---------- 页面：一个模块 ----------
  ['页面脚本跑得通，按地址开「她名下的钱」：页头是模块的名字和它的文件夹，两部分对着摆', () => !pageErr && main().includes('<h1>' + FUND + ' <code>modules/fund/</code></h1>') && main().includes('<h2>目标代码结构</h2>') && main().includes('<h2>现有的代码</h2>') && main().includes('class="side l"') && main().includes('class="side r"')],
  ['页头上的条数照 sum 的新键画：目标里要有几样，这个模块的几样、共享内核的几样；两份名字文件各说一句', () => {
    const s = fund.sum, h = main()
    return h.includes('目标里要有的 <b>' + s.units + '</b> 样：这个模块的 <b>' + s.mine + '</b> 样，共享内核的 <b>' + s.kernel + '</b> 样') && s.unnamed > 0 && h.includes('这个模块还没起英文名的 <b>' + s.unnamed + '</b> 样') && h.includes('<span>共享内核的英文名都起了</span>')
      && h.includes('这个模块现有的代码 <b>7</b> 个文件') && h.includes('认不出 <b>2</b>') && h.includes('基础设施 <b>1</b>') && h.includes('全局的文件 <b>3</b>') && h.includes('「' + END + '」这个端的文件 <b>2</b>')
  }],
  ['画布里给人看的字不说「上下文」「主题」「业务模块」；页面交给左边栏的那几行也不说', () => { const bad = /上下文|主题|业务模块/; return !bad.test(main()) && !bad.test(navItems()) && !bad.test(global.Shell.page.badge(CX)) }],
  ['左边是一层套一层的卡片：src、shared-kernel、modules、模块、层、聚合、事项各是一张；「全部收起」时留着不收的那几层带 top', () => {
    const h = main(), head = (id, kind) => new RegExp('<div class="xc top[^"]*"><div class="xh" data-id="' + id + '"[^>]*><i class="xk">' + kind + '</i>').test(h)
    return head('src', '代码') && head('mods', '夹') && head('mod', '模块') && /<div class="xh" data-id="sk"[^>]*><i class="xk">夹<\/i><span class="t">shared-kernel<\/span>/.test(h) && /<div class="xh" data-id="dom"[^>]*><i class="xk">层<\/i>/.test(h) && /<i class="xk">聚合<\/i>/.test(h) && /<i class="xk">事项<\/i>/.test(h)
      && /<div class="xr" data-id="err:[^"]*"[^>]*><i class="xk">错误<\/i>/.test(h) && html.includes("shut ? '.xc:not(.top), .xgp' : '.xc, .xgp'") && !/<div class="xc top[^"]*"><div class="xh" data-id="dom"/.test(h)
  }],
  ['对外的口是一张卡片，写着英文名 Application，里面一行一样对外提供的命令、查询；代码里没有它，头上标出来', () => { const h = main(); return /<div class="xh" data-id="app" data-st="miss"[^>]*><i class="xk">对外的入口<\/i><span class="t">对外的口<\/span><span class="xe">Application<\/span>/.test(h) && /<div class="xr" data-id="exp:c-5" data-st="na"[^>]*><i class="xk">对外提供的<\/i><span>把分到的钱落到她名下的基金账户上<\/span>/.test(h) && h.includes('data-id="exp:q-6"') && h.includes('对外提供的查询') }],
  ['端口是一张卡片，向别的模块查的、叫它办的排在「方法」那一组里；adapters 是一张卡片，不往下排，里面写它的说明', () => { const h = main(); return new RegExp('<div class="xh" data-id="port:' + CLAIM + '"[^>]*><i class="xk">端口</i>').test(h) && h.includes('data-gid="port:' + CLAIM + '#gm"') && h.includes('data-id="portm:' + CLAIM + '#0"') && /<div class="xh" data-id="adapters"[^>]*>.*?<\/div><div class="xb"><div class="xn">端口和仓储的实现放在这里[^<]*由软件工程师/s.test(h) }],
  ['共享内核的概念是一张卡片，里面有「属性」一组；指着它的属性那一行，停上去说它是共享内核的哪个概念', () => { go(CX + '/' + FILING); const h = main(); go(HOME); return new RegExp('<div class="xh" data-id="kc:' + CONCEPT + '" data-st="ok"[^>]*><i class="xk">共享内核的概念</i>').test(h) && h.includes('data-gid="kc:' + CONCEPT + '#ga"') && h.includes('title="标识，是共享内核的概念「' + CONCEPT + '」"') }],
  ['图例上数着四种线，没有「别的主题的」那一种；行上标着对得怎么样，有搬家的单子', () => {
    const h = main(), n = (k) => +parseInt(h.split(k + ' <b>')[1]), F = fitOf(fund, ['file:' + CLOCK_FILE]), c = (k) => F.lines.filter((l) => l.kind === k).length
    return n('对得上') === c('ok') && n('名字不一样') === c('diff') && n('代码里没有') === c('miss') && n('目标里没有') === c('extra') && c('ok') > 0 && c('diff') > 0 && c('miss') > 0 && c('extra') > 0
      && h.includes('搬家的单子：' + fund.moves.length + ' 个文件') && fund.moves.length === 1 && h.includes('分在 2 个文件里') && h.includes('放的位置不对') && h.includes('不看：基础设施和接线') && !html.includes('别的主题') && !html.includes('c.other') && !html.includes("'other'")
  }],
  ['「只看对不上的」时，里面有对不上的行的组留着组名、点得开，别的组不画；鼠标停在收着的组名上，画到它上面的线亮起来', () => html.includes('#wrap.only .xgp:not(.bad){display:none}') && !html.includes('#wrap.only .xg{display:none}') && html.includes("closest?.('.xr,.xh,.xgp > .xg')") && html.includes('(a && idOf(a) === id) || (b && idOf(b) === id)')],
  ['类是一张卡片，里面分属性、方法两组，点组名可以收起这一组，每一行写业务上的名字和英文名；代码里没有的属性那一行标出来，名字不一样的两头都标', () => { const h = main(); return /data-id="root:基金账户"[^>]*>.*?<div class="xgp[^"]*" data-gid="root:基金账户#ga"><div class="xg">属性<small>.*?<div class="xgp[^"]*" data-gid="root:基金账户#gm"><div class="xg">方法<small>/s.test(h) && /data-id="root:基金账户#a1" data-st="miss"[^>]*><i class="xk"><\/i><span>她名下的基金<\/span><span class="xe">fund<\/span>/.test(h) && h.includes('data-id="root:基金账户#a0" data-st="diff"') && h.includes('data-id="file:src/fund/fund.ts#a0" data-st="diff"') && h.includes('data-id="root:基金账户#m0" data-st="ok"') }],
  ['里面有对不上的行的卡片带 bad，「只看对不上的」照它留；都对得上的不带', () => { const h = main(); return /<div class="xc bad"><div class="xh" data-id="root:基金账户"/.test(h) && new RegExp('<div class="xc"><div class="xh" data-id="kc:' + CONCEPT + '"').test(h) && html.includes('#wrap.only .xc:not(.bad){display:none}') }],
  // ---------- 页面：右边一份对照一块 ----------
  ['右边一份对照一块：这个模块的、全局的、每个端各一块，头上写着这一份对照存在哪；这几块在「全部收起」时不收', () => {
    const h = main(), at = (id) => h.indexOf('<div class="xh" data-id="' + id + '"')
    return at('blk:mod') > 0 && at('blk:global') > at('blk:mod') && at('blk:end:' + END) > at('blk:global') && h.includes('<i class="xk">对照</i><span class="t">这个模块</span><span class="xe">代码/对照/' + FUND + '.json</span>') && h.includes('<span class="t">全局</span><span class="xe">代码/对照/全局.json</span>') && h.includes('<span class="t">端 · ' + END + '</span><span class="xe">代码/对照/' + END + '.json</span>')
      && h.split('<div class="xc top').length === 1 + 3 + 3
  }],
  ['这个模块的那一块照它的对照列：写了属性和方法的文件是一张卡片，目标里没有的那一行标出来；认不出的文件标目标里没有；每个文件有「看全文」', () => { const h = main(); return h.includes('data-id="file:src/fund/fund.ts#a1" data-st="extra"') && h.includes('data-id="file:src/fund/events.ts" data-st="extra"') && h.includes('data-file="file:src/fund/fund.ts">看全文</a>') && h.includes('data-id="file:src/fund/in-memory-fund-repository.ts" data-st="na"') && C.get('file:src/fund/fund.ts').has.attrs.length === 2 && !C.get('file:src/fund/fund.test.ts').has }],
  ['全局那一块：认到共享内核的概念上的文件挪到这一块里，和左边 shared-kernel/ 下的那一行连线；认不出的标目标里没有；入口标不看', () => {
    const h = main(), at = (s) => h.indexOf(s), F = fitOf(fund, ['file:' + CLOCK_FILE])
    const k = at('data-id="file:' + KERNEL_FILE + '" data-st="ok"')
    return k > at('data-id="blk:global"') && k < at('data-id="blk:end:' + END + '"') && h.split('data-id="file:' + KERNEL_FILE + '"').length === 2 && F.lines.some((l) => l.a === 'kc:' + CONCEPT && l.b === 'file:' + KERNEL_FILE && l.kind === 'ok')
      && h.includes('data-id="file:' + CLOCK_FILE + '" data-st="extra"') && F.lines.some((l) => l.a === null && l.b === 'file:' + CLOCK_FILE && l.kind === 'extra') && /data-id="file:src\/app\.ts" data-st="na".*?不看：基础设施和接线/.test(h) && h.includes('<span class="t">src/shared-kernel/</span>')
  }],
  ['全局的对照里写了它是共享内核的哪一样、可是连不上的（共享内核还没有名字文件）：不连线，标一句没有连上', () => { const R = rightBlocks({ global: [{ path: 'src/shared-kernel/x.ts', is: [{ name: 'X' }] }], ends: {} }, fund0), f = R.blocks[1].nodes[0].kids[0]; return f.st === 'unlinked' && !R.unknown.length && rightNode(f).includes('没有连到共享内核的概念上') && rightNode(f).includes('data-st="na"') }],
  ['端的那一块：前端的文件只列出来，带着对照里的那一句说明，不标对得怎么样、不连线；入口标不看', () => {
    const h = main(), id = 'end:' + END + ':' + SCREEN_FILE, F = fitOf(fund, [])
    return h.includes('data-id="' + id + '" data-st="na"') && h.includes('看基金账户还能用多少的那一屏') && h.includes('data-file="' + id + '">看全文</a>') && !F.lines.some((l) => String(l.b).startsWith('end:')) && new RegExp('data-id="end:' + END + ':web/src/main.tsx" data-st="na".*?不看：基础设施和接线').test(h) && h.includes('<span class="t">web/src/features/fund/</span>')
  }],
  ['点右边一个文件，下面摆出它的路径，去取全文：模块的、全局的、端的文件都行', () => ['file:src/fund/fund.ts', 'file:' + CLOCK_FILE, 'end:' + END + ':' + SCREEN_FILE].every((id) => { showFile(id); const p = id.replace(/^file:|^end:[^:]*:/, ''); return els.codebox.innerHTML.includes('<code>' + p + '</code>') && els.codebox.innerHTML.includes('在取') })],
  ['还没有对照的模块（服务与申报）：这个模块的那一块说一句，顶上也说；全局和端的两块照样列', () => { go(CX + '/' + CLAIM); const h = main(); go(HOME); return h.includes('架构角色还没有读这个模块的代码，所以还没有这一份对照。') && h.includes('架构角色还没有读这个模块的代码（还没有 代码/对照/ 下面这个模块的那一份）') && h.includes('data-id="file:' + CLOCK_FILE + '"') && h.includes('data-id="end:' + END + ':' + SCREEN_FILE + '"') && !/data-id="(feat|stage|item)[^"]*"[^>]*data-st="(miss|diff)"/.test(h) }],
  ['没有名字文件的模块顶上说一句，它的行不一行行标「没起名」', () => { const s = fund.sum, keep = s.named; s.named = false; go(CX + '/' + CLAIM); go(HOME); const h = main(); s.named = keep; go(CX + '/' + CLAIM); go(HOME); return h.includes('这个模块还没有起英文名') && !h.includes('没起名</span>') && main().includes('没起名</span>') }],
  // ---------- 页面：左边栏和规范 ----------
  ['左边栏一个模块一项，当前的那个亮着；那一行右边写几个模块；最上面有全局结构', () => { const n = navItems(); return [FILING, FUND, CLAIM].every((m) => n.includes('>' + m + '</a>')) && new RegExp('class="sub on"[^>]*>' + FUND + '</a>').test(n) && global.Shell.page.badge(CX) === '3 个模块' && els.nav.innerHTML.includes('全局结构') }],
  ['左边栏的规范照后端和每个端分组，每组三样，没定的标模板；没有「（前端）」的说法', () => {
    const n = navItems(), back = n.indexOf('<div class="gn">规范 · 后端</div>'), end = n.indexOf('<div class="gn">规范 · ' + END + '</div>'), a = n.slice(back, end), b = n.slice(end)
    return back > 0 && end > back && ['>结构设计<', '>文件命名<', '>技术选型<'].every((k) => a.includes(k)) && b.includes('>结构设计<') && b.includes('>文件命名（模板）<') && b.includes('>技术选型<') && !n.includes('前端') && !html.includes('hasFront') && !html.includes('（前端）')
      && b.includes('href="#' + [CX, '规范', END, '结构设计'].map(encodeURIComponent).join('/') + '"') && a.includes('href="#' + [CX, '规范', '结构设计'].map(encodeURIComponent).join('/') + '"')
  }],
  ['后端的规范：技术选型是问答表，文件命名是文件结构小样，结构设计是图；各写明存在 代码/规范/后端/ 下面；全局结构还没定，画模板', () => {
    go(CX + '/规范/技术选型'); const a = main().includes('class="t qa"') && main().includes('代码/规范/后端/技术选型.json') && main().includes('<span class="sep">›</span>后端<span class="sep">›</span>技术选型')
    go(CX + '/规范/文件命名'); const b = main().includes('tree-sample') && main().includes('participant-file') && main().includes('代码/规范/后端/文件命名.json')
    go(CX + '/规范/结构设计'); const c = main().includes('<svg class="struct"') && !main().includes('struct front') && !main().includes('画的是模板') && main().includes('代码/规范/后端/结构设计.json；一个系统定一次')
    go('全局结构'); const d = main().includes('全局结构') && main().includes('<svg') && main().includes('画的是模板') && main().includes('一个系统一种颜色')
    go(HOME); return a && b && c && d
  }],
  ['一个端的规范：结构设计照前端的画，文件命名没定画前端的模板，各写明存在 代码/规范/<端>/ 下面；左边栏那一行亮着', () => {
    go(CX + '/规范/' + END + '/结构设计'); const a = main().includes('struct front') && main().includes('代码/规范/' + END + '/结构设计.json；一个端定一次') && main().includes('<span class="sep">›</span>' + END + '<span class="sep">›</span>结构设计') && !main().includes('画的是模板')
    const nav = navItems(), on = nav.indexOf('class="sub on"'), lit = on > nav.indexOf('规范 · ' + END) && nav.split('class="sub on"').length === 2
    go(CX + '/规范/' + END + '/文件命名'); const b = main().includes('tree-sample') && main().includes('代码/规范/' + END + '/文件命名.json') && main().includes('MessageList.tsx') && main().includes('还没定，画的是模板')
    go(CX + '/规范/' + END + '/技术选型'); const c = main().includes('class="t qa"') && main().includes('这个系统的「' + END + '」这个端的') && main().includes('React 加 Vite<span class="chip">改过</span>')
    go(HOME); return a && lit && b && c
  }],
  ['后端规范上拿不准的：没答的带一个框和「答」，左边栏那一样规范后面写几条待答、数进这个系统等人答的条数，按「答」发给工作台，不带 end；答过的写出答的，按「改答案」再答带 change', () => {
    const sp = global.window.DATA.SPECS[CX].技术选型, keepAsks = sp.asks, O = global.window.DATA.OPEN, sent = []
    const keepFetch = global.fetch; global.fetch = (u, o) => { sent.push([u, JSON.parse(o.body)]); return { then: () => ({ then: () => {} }) } }
    sp.asks = [{ q: '新的一问', text: '办法一还是办法二，偏向一' }, { q: '另一问', text: '甲还是乙', answer: '甲', answeredAt: '2026-12-13' }]; O[CX + '/规范/技术选型'] = 1
    go(CX + '/规范/技术选型')
    const h = main(), a = h.includes('data-ans="0"') && !h.includes('data-ans="1"') && h.includes('答的（2026-12-13）：<b>甲</b>') && h.includes('data-re="1"') && /技术选型<i class="open"[^>]*>1 条待答<\/i>/.test(navItems().split('规范 · ' + END)[0]) && global.Shell.page.todo(CX) === 2
    click('button[data-ans]', { dataset: { ans: '0' }, parentNode: { querySelector: () => ({ value: ' 照偏向 ' }) } })
    click('button[data-re]', { dataset: { re: '1' } })
    const b = main().includes('data-ans="1" data-change="1"') && main().includes('不改了')
    click('button[data-ans]', { dataset: { ans: '1', change: '1' }, parentNode: { querySelector: () => ({ value: '乙' }) } })
    click('button[data-re]', { dataset: { re: '1' } }); sp.asks = keepAsks; delete O[CX + '/规范/技术选型']; global.fetch = keepFetch; go(HOME)
    return a && b && sent.length === 2 && sent[0][0] === 'api/答' && sent[0][1].context === CX && sent[0][1].spec === '技术选型' && !('end' in sent[0][1]) && sent[0][1].index === 0 && sent[0][1].q === '新的一问' && sent[0][1].text === '照偏向' && !sent[0][1].change && sent[1][1].change === true && sent[1][1].text === '乙'
  }],
  ['一个端的规范上拿不准的：没答的条数读 <系统>/规范/<端>/<哪一样>，写在这个端那一组的那一行后面；按「答」带上 end；改答案也带', () => {
    const sent = [], keepFetch = global.fetch; global.fetch = (u, o) => { sent.push([u, JSON.parse(o.body)]); return { then: () => ({ then: () => {} }) } }
    go(CX + '/规范/' + END + '/技术选型')
    const h = main(), nav = navItems(), a = h.includes('拿不准：用 React Router 还是 TanStack Router，偏向前一个') && h.includes('data-ans="0"') && !h.includes('data-ans="1"') && h.includes('答的（2026-12-22）：<b>要</b>') && /技术选型<i class="open"[^>]*>1 条待答<\/i>/.test(nav.split('规范 · ' + END)[1]) && !nav.split('规范 · ' + END)[0].includes('条待答') && global.Shell.page.todo(CX) === 1
    click('button[data-ans]', { dataset: { ans: '0' }, parentNode: { querySelector: () => ({ value: '照偏向' }) } })
    click('button[data-re]', { dataset: { re: '1' } })
    const b = main().includes('data-ans="1" data-change="1"')
    click('button[data-ans]', { dataset: { ans: '1', change: '1' }, parentNode: { querySelector: () => ({ value: '不要' }) } })
    click('button[data-re]', { dataset: { re: '1' } }); global.fetch = keepFetch
    // 后端的同一样规范上，同一个位置的那一条不跟着进「改答案」
    go(CX + '/规范/技术选型'); const c = !main().includes('data-change="1"'); go(HOME)
    return a && b && c && sent.length === 2 && sent[0][1].end === END && sent[0][1].spec === '技术选型' && sent[0][1].q === '路由' && sent[0][1].index === 0 && sent[1][1].end === END && sent[1][1].change === true && sent[1][1].q === '取数'
  }],
  ['一个端的结构设计里功能管的屏写一屏的全称：工作台里点过去是界面页上的那一屏；不是四截的认不出，只摆出来、不带链接', () => {
    const h = frontView({ features: [{ dir: 'expense-review', holds: '审报销单', screens: ['报销系统/报销/g-1.2/todo', '报销系统/报销/g-1.2/approve', 'N-01/list'] }], layers: [{ name: 'components' }] })
    return h.includes('<li><b>expense-review/</b> 的屏：<a class="scr" href="/sample/' + encodeURIComponent('界面') + '#' + ['报销系统', '报销', 'g-1.2', 'todo'].map(encodeURIComponent).join('/') + '" title="到界面页看这一屏"><code>报销系统/报销/g-1.2/todo</code></a>、<a class="scr" href="/sample/')
      && h.includes('<code>报销系统/报销/g-1.2/approve</code></a>、<code>N-01/list</code></li>') && h.includes('>3 屏<')
  }],
  // ---------- 真按一次：收起、展开、只看对不上的 ----------
  ['点属性那一组的组名：这一组收起，重画以后还收着，方法那一组和卡片不跟着收；再点一次展开', () => {
    const gid = 'root:基金账户#ga', g = { classList: classes('xgp', 'bad'), dataset: { gid } }, name = { parentElement: g }
    const open = (h, id) => new RegExp('<div class="xgp[^"]*" data-gid="' + id + '"').test(h), shut = (h, id) => new RegExp('<div class="xgp[^"]* shut" data-gid="' + id + '"').test(h)
    const a = open(main(), gid) && !shut(main(), gid)
    press('.xgp > .xg', name); const h1 = redraw()
    const b = g.classList.has('shut') && shut(h1, gid) && !shut(h1, 'root:基金账户#gm') && !/<div class="xc[^"]* shut"><div class="xh" data-id="root:基金账户"/.test(h1) && folded(h1).shutGroups === 1 && folded(h1).shutCards === 0
    press('.xgp > .xg', name); const h2 = redraw()
    return a && b && !g.classList.has('shut') && !shut(h2, gid) && folded(h2).shutGroups === 0
  }],
  ['点方法那一组的组名：只收方法那一组；右边文件卡片里的组也一样点得收', () => {
    const one = (gid) => { const g = { classList: classes('xgp'), dataset: { gid } }, name = { parentElement: g }; press('.xgp > .xg', name); const h = redraw(), f = folded(h), hit = new RegExp('<div class="xgp[^"]* shut" data-gid="' + gid.replace(/[.\/]/g, '\\$&') + '"').test(h); press('.xgp > .xg', name); return hit && f.shutGroups === 1 && folded(redraw()).shutGroups === 0 }
    return one('root:基金账户#gm') && one('file:src/fund/fund.ts#ga')
  }],
  ['点一张卡片的头：这张卡片收起，重画以后还收着，别的卡片不动；再点一次展开', () => {
    const id = 'root:基金账户', c = { classList: classes('xc', 'bad') }, head = { parentElement: c, dataset: { id } }
    press('.xh', head); const h1 = redraw(), f1 = folded(h1)
    const a = c.classList.has('shut') && /<div class="xc bad shut"><div class="xh" data-id="root:基金账户"/.test(h1) && f1.shutCards === 1 && f1.shutGroups === 0
    press('.xh', head); const h2 = redraw()
    return a && !c.classList.has('shut') && /<div class="xc bad"><div class="xh" data-id="root:基金账户"/.test(h2) && folded(h2).shutCards === 0
  }],
  ['勾「只看对不上的」：#wrap 带上 only，重画以后勾还在；去掉勾就拿掉', () => {
    const a = !main().includes('<div id="wrap" class="only">') && !/id="only" checked/.test(main())
    const p1 = press('#only', { checked: true }), h1 = redraw()
    const b = p1.wrap.classList.has('only') && h1.includes('<div id="wrap" class="only">') && /<input type="checkbox" id="only" checked>/.test(h1)
    const p2 = press('#only', { checked: false }), h2 = redraw()
    return a && b && !p2.wrap.classList.has('only') && h2.includes('<div id="wrap">') && !/id="only" checked/.test(h2)
  }],
  ['「全部收起」：带 top 的那几层（src、modules、这个模块、右边一份对照一块）不收，别的卡片和每一组都收，重画以后照样；「全部展开」全都展开', () => {
    const f0 = folded(main()), tops = (main().match(/<div class="xc top/g) || []).length
    const p1 = press('[data-fold]', { dataset: { fold: 'shut' } }), h1 = redraw(), f1 = folded(h1)
    const a = p1.asked.join('|') === '.xc:not(.top), .xgp' && p1.cards.filter((c) => !c.top).every((c) => c.classList.has('shut')) && p1.cards.filter((c) => c.top).every((c) => !c.classList.has('shut'))
      && tops >= 5 && f0.shutCards === 0 && f0.shutGroups === 0 && f1.cards === f0.cards && f1.shutCards === f0.cards - tops && f1.topShut === 0 && f1.groups > 4 && f1.shutGroups === f1.groups
    const p2 = press('[data-fold]', { dataset: { fold: 'open' } }), f2 = folded(redraw())
    return a && p2.asked.join('|') === '.xc, .xgp' && p2.cards.every((c) => !c.classList.has('shut')) && f2.shutCards === 0 && f2.shutGroups === 0
  }],
  ['先收起一组再「全部展开」：这一组也展开；「全部收起」以后点一组的组名，只展开这一组', () => {
    const gid = 'root:基金账户#ga'
    press('.xgp > .xg', { parentElement: { classList: classes('xgp'), dataset: { gid } } }); const a = folded(redraw()).shutGroups === 1
    press('[data-fold]', { dataset: { fold: 'open' } }); const b = folded(redraw()).shutGroups === 0
    press('[data-fold]', { dataset: { fold: 'shut' } }); const f = folded(redraw())
    press('.xgp > .xg', { parentElement: { classList: classes('xgp', 'shut'), dataset: { gid } } }); const g = folded(redraw())
    press('[data-fold]', { dataset: { fold: 'open' } }); redraw()
    return a && b && g.shutGroups === f.shutGroups - 1 && g.shutCards === f.shutCards
  }],
  // ---------- 旧自检里页面这一半 ----------
  ['分了段的模块：段也是一张卡片；一行放不下就换行，行和卡片头的样式里没有写不换行', () => { go(CX + '/' + CLAIM); const h = main(); go(HOME); return /<div class="xh" data-id="stage:g-1\.1"[^>]*><i class="xk">段<\/i>/.test(h) && /<i class="xk">事项<\/i>/.test(h) && !html.includes('.xr{white-space:nowrap') && !html.includes('.xh{white-space:nowrap') }],
  ['几处共用的错误在页面上只画一行，排在领域服务那一层的错误夹里，后面带着是哪几处发出的', () => {
    const P = require(path.join(ROOT, 'lib', 'project.js')), { targetOf } = require(path.join(ROOT, 'lib', 'target.js'))
    const dir = path.join(TMP, '上下文', CX), mods = P.modules(path.join(dir, '业务')), t = JSON.parse(JSON.stringify(mods.find((m) => m.module === FUND).data)), FROZEN = '基金账户已经冻结'
    for (const s of t.services) s.steps.unshift({ kind: '规则的检查', rule: '冻结了的基金账户不能动。', short: '冻结了的基金账户不能动。', error: FROZEN })
    const names = JSON.parse(JSON.stringify(P.namesFor(P.namesIn(dir, mods.map((m) => m.module)), FUND))); names.own.services['ds-1'].errors = { [FROZEN]: 'FundAccountFrozen' }
    const keep = fund.mid; fund.mid = targetOf(t, names, P.ctxOf(CX, path.join(dir, '业务'))).mid
    let h; try { h = redraw() } finally { fund.mid = keep; redraw() }
    return h.split('>' + FROZEN + '<').length === 2 && /<div class="xr" data-id="err:svcs:基金账户已经冻结"/.test(h) && h.includes('ds-1、ds-2') && h.includes('FundAccountFrozen') && !main().includes(FROZEN)
  }],
  // ---------- 换一份数据从头跑的，排在最后 ----------
  ['样板原样：共享内核还没有名字文件，顶上说一句，共享内核的概念那一行不标对得怎么样；全局那一块只有入口；端的那一块说还没有对照；左边栏端的三样都标模板', () => withData({ ...D0, WB: global.window.DATA.WB }, HOME, () => {
    const h = main(), n = global.Shell.page.items(CX).split('规范 · ' + END)[1]
    return h.includes('共享内核还没有起英文名') && new RegExp('<div class="xh" data-id="kc:' + CONCEPT + '" data-st=""').test(h) && !/data-id="kc:[^"]*"[^>]*>(?:(?!<\/div>).)*没起名/.test(h) && h.includes('全局的文件 <b>1</b>') && !h.includes('这个端的文件') && h.includes('data-id="file:src/app.ts" data-st="na"') && h.includes('还没有这个端的对照，或者里面没有列文件。')
      && n.includes('结构设计（模板）') && n.includes('文件命名（模板）') && n.includes('技术选型（模板）') && h.includes('目标里要有的 <b>19</b> 样：这个模块的 <b>18</b> 样，共享内核的 <b>1</b> 样')
  })],
  ['没有数据的时候说一句去工作台看', () => withData({}, '', () => main().includes('在工作台里打开'))],
  ['单开时（没有工作台）：顶栏写死四页；功能管的屏只摆出来，不带链接', () => withData({}, '', () => {
    // 这一次 eval 是在 withData 里面跑的，页面里的函数拿不出来；功能管的屏带不带链接看的是 LIVE，另跑一遍拿
    return els.topbar.innerHTML.includes('<span>总览</span><span>业务</span><span>界面</span><span class="on">架构与代码</span>') && !els.topbar.innerHTML.includes('项目管理')
  }) && (() => { const keep = global.window.DATA; global.window.DATA = {}; let h = ''; try { eval(script); h = frontView({ features: [{ dir: 'expense-review', screens: ['报销系统/报销/g-1.2/todo'] }], layers: [] }) } finally { global.window.DATA = keep } return h.includes('的屏：<code>报销系统/报销/g-1.2/todo</code></li>') && !h.includes('class="scr"') })()],
]
let bad = 0
for (const [name, f] of cases) { let ok = false; try { ok = f() } catch (e) { console.log('  出错：' + e.message) } if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${name}`) }
if (pageErr) console.log(pageErr)
console.log(bad ? `${bad} 条不过` : `${cases.length} 条，全过`)
process.exit(bad ? 1 : 0)
