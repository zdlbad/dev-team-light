// 导出业务页（lib/export-page.js、tools/export-page.js、工作台的 /<项目目录名>/导出/业务）的检查。
// 在临时目录里起一个两个上下文的小项目导几份，看：文件里没有外面的引用；数据只含选中的范围、不含别的上下文；不能答；写着导出的时间；
// 再把导出的文件当页面跑一遍（装个假的 document），有浏览器的话真打开一次，看图画得出来、窗口点得开。
// 用法：node tools/export-page.check.js   （全过退出码 0；有不过的列出来、退出码 1）
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const { exportBusiness, exportData, jsonForScript } = require('../lib/export-page.js')

const ROOT = path.join(__dirname, '..')
const P = fs.mkdtempSync(path.join(os.tmpdir(), 'export-check-'))
const write = (rel, data) => { const p = path.join(P, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data, null, 2)); return p }
const fails = []
let n = 0
function check(name, ok, detail) { n++; if (!ok) fails.push(name + (detail ? '\n    ' + JSON.stringify(detail).slice(0, 400) : '')) }
const throws = (f) => { try { f(); return '' } catch (e) { return e.message } }

// 小项目：上下文「后台」有三个模块（「开户」「记账」写了业务，「对账」只在全局图上留了框），上下文「前台」有一个模块。每一块各有一个别处没有的词
const A = '上下文/后台/业务/', B = '上下文/前台/业务/'
write('项目.json', { name: '检查用的项目', contexts: [{ id: 'c1', name: '后台', role: '管账', c: 2, ends: ['网页'] }, { id: 'c2', name: '前台', role: '接待', c: 3, ends: ['网页'] }] })
write(A + '全局图.json', { background: '后台的背景', modules: [{ id: '开户', c: 1, x: 0, y: 0, does: [], members: ['账户'] }, { id: '记账', c: 2, x: 1, y: 0, does: [], members: [] }, { id: '对账', c: 3, x: 2, y: 0, does: [], members: [], note: '只留了框的对账' }], edges: [{ from: '开户', to: '记账', label: '开了户才记账' }] })
write(A + '共享内核/概念.json', { concepts: [{ name: '共用的甲词', desc: '', attrs: [] }] })
// 模块的概述里放一段会把脚本断开的字，看转没转掉
write(A + '模块/开户/问题/模块.json', { title: '开户', summary: '开户独有的词 </script><!-- <b>', intro: { context: '', duty: [] } })
write(A + '模块/开户/答案/领域核心/账户.json', { name: '账户', desc: '一个账户', attrs: [{ name: '户号', class: '标识', desc: '' }], behaviors: [] })
write(A + '模块/开户/问题/待定.json', { asks: [{ id: 'ask-1', q: '户号几位？', lean: '八位', options: ['八位', '十位'], about: { attr: '账户-户号' } }, { id: 'ask-2', q: '答过的一条', answer: '好', answeredAt: '2026-11-30' }] })
write(A + '模块/记账/问题/模块.json', { title: '记账', summary: '记账独有的词', intro: { context: '', duty: [] } })
write(B + '全局图.json', { background: '前台的背景', modules: [{ id: '接待', c: 1, x: 0, y: 0, does: [], members: [] }], edges: [] })
write(B + '模块/接待/问题/模块.json', { title: '接待', summary: '前台独有的词', intro: { context: '', duty: [] } })
// 角色正在改「开户」：工作台上会带 locked，导出的一份不带
write('现场.json', { now: [{ role: '业务建模', context: '后台', step: '补约束', since: '2026-01-01 09:00', writes: [A + '模块/开户'] }], waiting: [] })

const NOW = '2026-12-01 09:30'
const whole = exportBusiness(P, { context: '后台', now: NOW }), one = exportBusiness(P, { context: '后台', module: '开户', now: NOW })
const scriptsOf = (html) => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])

// ---- 一个文件，不引用外面的 ----
for (const [what, x] of [['整个业务', whole], ['一个模块', one]]) {
  const h = x.html
  check(`${what}：没有引外面的样式、脚本、图片、字体`, !/<link\b/i.test(h) && !/<script[^>]+src=/i.test(h) && !/<(img|video|audio|source|object|embed)\b/i.test(h) && !/<iframe\b/i.test(h) && !/@import/.test(h) && !/url\(\s*['"]?(https?:|\/\/|\.\.?\/|data:)/.test(h) && !h.includes('../../lib/'))
  check(`${what}：没有网上的地址`, !/https?:\/\/(?!www\.w3\.org\/)/.test(h), (h.match(/https?:\/\/[^\s"'<)]{0,60}/g) ?? []).slice(0, 3))
  check(`${what}：lib/shell.css、lib/shell.js 写在文件里`, h.includes('.topbar {') && h.includes('root.Shell = Shell'))
  check(`${what}：正好三段脚本（数据、框架、页面），模块里那段会断开脚本的字转掉了`, scriptsOf(h).length === 3 && h.split('</script>').length - 1 === 3 && h.includes('开户独有的词 \\u003c/script>\\u003c!-- \\u003cb>'))
  check(`${what}：页面里写死的样例拿掉了`, !h.includes('AgedCareProvider') && !h.includes('聊天 app') && h.includes('const SAMPLE_DATA = {}') && !h.includes('她名下的钱'))
  check(`${what}：写着导出的时间，标题也写了`, x.data.EXPORT.at === NOW && h.includes('"at":"2026-12-01 09:30"') && /<title>业务 · 后台[^<]*（2026-12-01 09:30 导出）<\/title>/.test(h))
}
check('建议的文件名带上下文、模块名和时间', whole.name === '业务-后台-20261201-0930.html' && one.name === '业务-后台-开户-20261201-0930.html', [whole.name, one.name])
check('数据写进脚本时「<」和行分隔符都转掉，读回来还是原样', (() => { const d = { a: '</script><!--' + String.fromCharCode(0x2028) + String.fromCharCode(0x2029) }, s = jsonForScript(d); return !s.includes('<') && !s.includes(String.fromCharCode(0x2028)) && !s.includes(String.fromCharCode(0x2029)) && JSON.parse(s).a === d.a })())

// ---- 只含选中的范围 ----
const W = whole.data, O = one.data
check('整个业务：只有这一个上下文，写了业务的模块都在', JSON.stringify(W.CONTEXTS) === '["后台"]' && JSON.stringify(Object.keys(W.BIZ)) === '["后台"]' && Object.keys(W.BIZ.后台.MODULES).join() === '开户,记账' && whole.html.includes('开户独有的词') && whole.html.includes('记账独有的词'))
check('整个业务：全局图的模块（连只留了框的）和线都在，共享内核的概念、模块的卡片也在', W.BIZ.后台.MAP.modules.length === 3 && W.BIZ.后台.MAP.edges.length === 1 && W.BIZ.后台.MAP.background === '后台的背景' && W.BIZ.后台.KERNEL.length === 1 && Object.keys(W.BIZ.后台.CARDS).length === 3, [W.BIZ.后台.MAP.modules.length, Object.keys(W.BIZ.后台.CARDS)])
check('整个业务：不含别的上下文的东西，也不含上下文之间的线', !whole.html.includes('前台') && !whole.html.includes('跨上下文的线') && W.PROJECT.contexts.length === 1 && W.EDGES.length === 0)
check('一个模块：只有这个模块，别的模块的内容不在', JSON.stringify(Object.keys(O.BIZ.后台.MODULES)) === '["开户"]' && one.html.includes('开户独有的词') && !one.html.includes('记账独有的词') && !one.html.includes('只留了框的对账') && !one.html.includes('前台'))
check('一个模块：全局图上只剩这个模块，没有线；卡片只留它的', O.BIZ.后台.MAP.modules.length === 1 && O.BIZ.后台.MAP.modules[0].id === '开户' && O.BIZ.后台.MAP.edges.length === 0 && O.EXPORT.module === '开户' && O.EXPORT.title === '开户' && Object.keys(O.BIZ.后台.CARDS).join() === '开户')
check('没答的条数只数导出的模块', JSON.stringify(W.OPEN) === '{"后台/module/开户":1}' && JSON.stringify(O.OPEN) === '{"后台/module/开户":1}', W.OPEN)
check('只在工作台里有用的不带：待定上核对版本的记号、哪个角色正在改', W.BIZ.后台.MODULES.开户.asks.length === 2 && W.BIZ.后台.MODULES.开户.asks.every((a) => !('sig' in a)) && !('locked' in W.BIZ.后台.MODULES.开户) && !whole.html.includes('"sig"') && !whole.html.includes('"locked"'))
check('没有工作台才有的那一份（WB）', !('WB' in W) && !('WB' in O))
// ---- 导不了的说清楚 ----
check('没有业务的上下文：说有哪些上下文可以导', throws(() => exportData(P, { context: '没有的' })).includes('有业务的上下文：后台、前台'))
check('没有的模块：说有哪些模块', throws(() => exportData(P, { context: '后台', module: '没有的' })).includes('有业务的模块：开户、记账'))
check('只留了框、还没有写业务的模块不能单独导出', throws(() => exportData(P, { context: '后台', module: '对账' })).includes('有业务的模块：开户、记账'))
{
  // 还是主题的摆法的工作区：不照旧的读，说要先搬成模块
  const OLD = fs.mkdtempSync(path.join(os.tmpdir(), 'export-check-old-'))
  const w = (rel, data) => { const p = path.join(OLD, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(data)) }
  w('项目.json', { name: '旧的', contexts: [{ id: 'c1', name: '后台' }] })
  w('上下文/后台/业务/问题/g1/主题.json', { title: '开户' })
  const m = throws(() => exportData(OLD, { context: '后台' }))
  check('还是主题的摆法的上下文：不导出，说要先搬成模块', m.includes('照主题摆的') && m.includes('先搬成模块'), m)
  fs.rmSync(OLD, { recursive: true, force: true })
}

// ---- 把导出的文件当页面跑一遍：装个假的 document，三段脚本照顺序跑 ----
function runFile(html, { hash = '', search = '' } = {}) {
  const els = {}
  const el = (id) => (els[id] ??= { innerHTML: '', hidden: false, on: {}, addEventListener(k, f) { (this.on[k] ??= []).push(f) }, dataset: {}, className: '', style: {} })
  const keep = ['window', 'document', 'location', 'innerWidth', 'innerHeight', 'Shell', 'fetch'].map((k) => [k, Object.getOwnPropertyDescriptor(global, k)])
  let asked = 0
  global.document = { getElementById: el, querySelector: el, addEventListener() {} }
  global.window = { addEventListener() {} }
  global.location = { hash, search }
  global.innerWidth = 1200; global.innerHeight = 800
  global.fetch = () => { asked++; return new Promise(() => {}) }
  try {
    const [data, shell, page] = scriptsOf(html)
    ;(0, eval)(data); (0, eval)(shell); global.Shell = global.window.Shell
    const tail = "\n;try { answerModule({ module: Object.keys(MODULES)[0], ask: 'ask-1', opt: '八位' }) } catch (e) { document.getElementById('main').innerHTML += '<!--答的时候抛了错-->' }"
    new Function(page + tail)()
    return { main: els.main?.innerHTML ?? '', biz: els['col-biz']?.innerHTML ?? '', top: els.topbar?.innerHTML ?? '', bar: els.expbar?.innerHTML ?? '', barHidden: els.expbar?.hidden, pop: els.pop && !els.pop.hidden ? els.pop.innerHTML : '', canvas: els.canvas?.innerHTML ?? '', asked, hash: global.location.hash }
  } finally { for (const [k, d] of keep) { if (d) Object.defineProperty(global, k, d); else delete global[k] } }
}
let r = runFile(one.html, { search: '?open=all' })
check('一个模块的那一份：一打开选中的就是这个模块，画布画着它', r.main.includes('<div class="ml" id="ml">') && r.canvas.includes('<h2 class="ttl">开户</h2>') && r.canvas.includes('<div class="mcd" data-card="开户">') && r.biz.includes('<div class="tr on" style="--d:1"><span class="tri" data-tg="mod:后台/开户"') && r.canvas.includes('开户独有的词 &lt;/script&gt;&lt;!-- &lt;b&gt;'), r.canvas.slice(0, 300))
check('顶上一条写明什么时候导出的、导的是哪一块', r.barHidden === false && r.bar.includes('<b>导出的一份快照</b>2026-12-01 09:30 导出') && r.bar.includes('项目「检查用的项目」系统「后台」的模块「开户」') && r.bar.includes('只能看，不能答'), r.bar)
check('顶栏只留业务，没有别的页的链接；右上角有「后退」「回到最上面一级」，没有「导出」', r.top.includes('<span class="on">业务</span>') && !r.top.includes('<a ') && !r.top.includes('总览') && r.top.includes('data-act="back"') && r.top.includes('data-act="home"') && !r.top.includes('<details class="acts"') && !r.top.includes('导出 ▾'), r.top)
check('待定看得到、不能答：没有答的按钮，写着在这里答了不会存下来', r.canvas.includes('data-ask-row="ask-1"') && r.canvas.includes('户号几位？') && r.canvas.includes('<i>答了</i><span><b>好</b>') && !r.canvas.includes('class="mbtn') && r.canvas.includes('这是导出的一份，只能看，不能在这里答：在这里答了不会存下来。'))
check('硬调答的函数：不发给后端，不抛错', r.asked === 0 && !r.main.includes('答的时候抛了错'))
check('「业务」一栏只有这一个系统、这一个模块', r.biz.split('data-go="sys:').length === 2 && r.biz.includes('data-go="sys:后台"') && r.biz.split('data-go="mod:').length === 2 && !r.biz.includes('记账'), r.biz)
r = runFile(whole.html, { hash: '#' + encodeURIComponent('后台/map') })
check('整个业务的那一份：系统那一级有背景和全局图，图画出来了，三个模块都在', r.canvas.includes('<h2 class="ttl">后台</h2>') && r.canvas.includes('后台的背景') && r.canvas.includes('<h3 class="msh">全局图') && r.canvas.includes('<svg') && ['开户', '记账', '对账'].every((g) => r.canvas.includes(`data-g="${g}"`)) && r.bar.includes('系统「后台」的整个业务'), r.canvas.slice(0, 300))
r = runFile(whole.html, { hash: '#cxmap' })
check('整个业务的那一份：地址写上下文地图的落到系统那一级（导出的一份里没有上下文地图）', r.canvas.includes('<h2 class="ttl">后台</h2>') && !r.canvas.includes('上下文地图'))
r = runFile(one.html, { search: '?pop=mem:0' })
check('成员的窗口点得开', r.pop.includes('data-win="mem:0"') && r.pop.includes('户号'), r.pop.slice(0, 200))
// 样板也导一遍：模块那一级的画布、后面接着的两块（待定、留言）、窗口里的看板都画得出来
{
  const s = exportBusiness(path.join(ROOT, 'sample'), { context: '样例系统', module: '她名下的钱', now: NOW })
  const a = runFile(s.html, { search: '?open=all&pop=mem:0' })
  check('样板的一个模块：模块那一级的画布画得出来，窗口里的看板也画出来了', a.main.includes('<div class="ml" id="ml">') && a.canvas.includes('<div class="mcd" data-card="她名下的钱">') && a.pop.includes('data-win="mem:0"'), a.canvas.slice(0, 300))
  const b = exportBusiness(path.join(ROOT, 'sample'), { context: '样例系统', now: NOW })
  check('样板的整个业务：写了业务的三个模块都在，比只导一个模块的大', Object.keys(b.data.BIZ.样例系统.MODULES).join() === '参与者档案,她名下的钱,服务与申报' && b.html.length > s.html.length, Object.keys(b.data.BIZ.样例系统.MODULES))
}

// ---- 命令行、工作台的地址：和上面是同一个函数 ----
const strip = (h) => h.replace(/"at":"[^"]*"/, '').replace(/<title>[^<]*<\/title>/, '')
{
  const out = path.join(P, '导出', '一个模块.html')
  const c = spawnSync(process.execPath, [path.join(__dirname, 'export-page.js'), P, '后台', '开户', out], { encoding: 'utf8' })
  check('命令行：导出一个模块，写到给的文件，说一句导了什么', c.status === 0 && fs.existsSync(out) && strip(fs.readFileSync(out, 'utf8')) === strip(one.html) && c.stdout.includes('后台 · 开户'), c.stderr || c.stdout)
  const out2 = path.join(P, '导出', '整个.html')
  const c2 = spawnSync(process.execPath, [path.join(__dirname, 'export-page.js'), P, '后台', out2], { encoding: 'utf8' })
  check('命令行：不写模块就导整个业务', c2.status === 0 && strip(fs.readFileSync(out2, 'utf8')) === strip(whole.html) && c2.stdout.includes('后台 的整个业务'), c2.stderr || c2.stdout)
  const c3 = spawnSync(process.execPath, [path.join(__dirname, 'export-page.js'), P, '后台', '对账', path.join(P, '导出', 'x.html')], { encoding: 'utf8' })
  check('命令行：导不了的退出码 1，说为什么，不留文件', c3.status === 1 && c3.stderr.includes('有业务的模块：开户、记账') && !fs.existsSync(path.join(P, '导出', 'x.html')))
  const c4 = spawnSync(process.execPath, [path.join(__dirname, 'export-page.js'), P], { encoding: 'utf8' })
  check('命令行：参数不够印用法', c4.status === 1 && c4.stderr.includes('用法：node tools/export-page.js <工作区> <上下文> [模块] <输出的文件>'))
}

// 有浏览器就真打开一次导出的文件（file://，不起工作台）：页面自己画得出来
function inBrowser() {
  const { exe } = require('./browser.js').findBrowser()
  if (!exe) { console.log('提醒：没找到浏览器，「真打开导出的文件」这一条没有跑'); return }
  const f = path.join(P, '导出', '样板.html')
  fs.writeFileSync(f, exportBusiness(path.join(ROOT, 'sample'), { context: '样例系统', module: '参与者档案', now: NOW }).html)
  let dom = ''
  try { dom = execFileSync(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--virtual-time-budget=2000', '--dump-dom', require('node:url').pathToFileURL(f).href + '?open=all&pop=mem:0'], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] }) } catch (e) { dom = '浏览器没跑成：' + e.message }
  // 样板里「参与者档案」这个模块的第一个成员带状态，窗口里才有状态怎么走的图。浏览器交回的整页里也带着三段脚本的原文，先拿掉，只看画出来的
  dom = dom.replace(/<script>[\s\S]*?<\/script>/g, '')
  check('浏览器真打开导出的文件：顶上那一条在，图画出来了，窗口开着，没有答的按钮', dom.includes('<b>导出的一份快照</b>2026-12-01 09:30 导出') && dom.includes('<div class="diagram wf"><svg') && dom.includes('data-win="mem:0"') && !dom.includes('class="mbtn') && dom.includes('这是导出的一份，只能看'), dom.slice(0, 300))
}
inBrowser()

// 工作台的地址：起一个工作台，取一次
function viaWorkbench() {
  return new Promise((done) => {
    const port = 4871 + Math.floor(Math.random() * 2000)
    const wb = spawn(process.execPath, [path.join(ROOT, 'workbench.js'), P, '--port', String(port), '--now', NOW], { stdio: ['ignore', 'pipe', 'pipe'] })
    const proj = encodeURIComponent(path.basename(P)), base = `http://127.0.0.1:${port}/${proj}/${encodeURIComponent('导出')}/${encodeURIComponent('业务')}`
    const get = (u) => new Promise((ok) => http.get(u, (res) => { let b = ''; res.setEncoding('utf8'); res.on('data', (c) => (b += c)); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: b })) }).on('error', (e) => ok({ status: 0, body: String(e) })))
    const end = () => { wb.kill(); done() }
    const timer = setTimeout(() => { check('工作台起得来', false); end() }, 15000)
    wb.stdout.once('data', async () => {
      clearTimeout(timer)
      const a = await get(`${base}?cx=${encodeURIComponent('后台')}&module=${encodeURIComponent('开户')}`)
      const a2 = await get(`${base}?cx=${encodeURIComponent('后台')}&topic=${encodeURIComponent('开户')}`)
      check('工作台的地址：只认 module=<模块>，写 topic=<模块> 的不认它，回的是整个业务的那一份', a2.status === 200 && a2.body !== one.html && a2.body === whole.html)
      check('工作台的地址：回的就是同一个函数导出的那一份，带着让浏览器存成文件的头和文件名', a.status === 200 && a.body === one.html && a.headers['content-disposition'] === `attachment; filename*=UTF-8''${encodeURIComponent('业务-后台-开户-20261201-0930.html')}`, [a.status, a.headers?.['content-disposition']])
      const b = await get(`${base}?cx=${encodeURIComponent('后台')}`)
      check('工作台的地址：不写模块回整个业务', b.status === 200 && b.body === whole.html)
      const c = await get(`${base}?cx=${encodeURIComponent('后台')}&module=${encodeURIComponent('对账')}`)
      check('工作台的地址：导不了的回一句为什么', c.status === 400 && c.body.includes('有业务的模块：开户、记账'), [c.status, c.body.slice(0, 80)])
      const p = await get(`http://127.0.0.1:${port}/${proj}/${encodeURIComponent('业务')}`)
      check('工作台里的业务页照旧是引 lib/ 的那一份，没有被换成导出的', p.status === 200 && p.body.includes('<script src="/lib/shell.js"></script>') && !p.body.includes('"EXPORT"'))
      end()
    })
  })
}
viaWorkbench().then(() => {
  fs.rmSync(P, { recursive: true, force: true })
  if (fails.length) { for (const f of fails) console.log('✗ ' + f); console.log(`${n} 条，${fails.length} 条不过`); process.exit(1) }
  console.log(`${n} 条，全过`)
})
