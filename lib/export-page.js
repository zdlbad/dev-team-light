// 把业务页导成一个自带全部内容的 html 文件，给没有工作台的人看：页面、lib/shell.css、lib/shell.js、数据都写在这一个文件里，不引用任何外面的文件。
// 范围两种：一个上下文的整个业务，或者其中一个主题；不做跨上下文的导出。
// 页面上的「导出」按钮（workbench.js 的 /<项目目录名>/导出/业务）和命令行（tools/export-page.js）都调这里的 exportBusiness。
// 导出的文件里页面认的是 DATA.EXPORT：有它就是导出的一份，只能看、不能答，顶上写明什么时候导出的、导的是哪一块。
const fs = require('node:fs')
const path = require('node:path')
const { pageData, localNow } = require('./project.js')

const ROOT = path.join(__dirname, '..')
const PAGE = path.join(ROOT, 'pages', '业务', '小样.html')
// 页面里写死的样例夹在这两句注释之间（可以有几段）；导出时整段拿掉，换成空的，免得别人的文件里带着样例的内容
const SAMPLE_BEGIN = '// 写死的样例：开始', SAMPLE_END = '// 写死的样例：结束'

/** 从业务页的数据里只留选中的范围：一个上下文，给了主题就只留这一个主题。旧写法的主题只留主题号和名字 */
function exportData(dir, { context, topic = null, now } = {}) {
  const all = pageData(dir, '业务', now ? { now } : {})
  const biz = all.BIZ?.[context]
  if (!biz) throw new Error(`上下文「${context}」没有业务，没有可导出的。有业务的上下文：${Object.keys(all.BIZ ?? {}).join('、') || '一个也没有'}`)
  const mods = biz.MODULES ?? {}
  if (topic !== null) {
    if (!mods[topic]) throw new Error(`上下文「${context}」里没有主题 ${topic} 的业务。有业务的主题：${Object.keys(mods).join('、') || '一个也没有'}`)
    if (!mods[topic].folder) throw new Error(`主题 ${topic} 还是旧写法（模块业务是一个主题一个文件），不能导出；先照新结构改写成 问题/<主题>/ 和 答案/ 下面的文件`)
  }
  const keep = (id) => topic === null || id === topic
  const MODULES = {}
  for (const [id, m] of Object.entries(mods)) {
    if (!keep(id)) continue
    if (!m.folder) { MODULES[id] = { topic: id, title: m.title ?? id }; continue }
    // locked（哪个角色正在改）和待定上的 sig（答的时候核对是不是这一版）只在工作台里有用
    const { locked, ...rest } = m
    MODULES[id] = { ...rest, asks: (m.asks ?? []).map(({ sig, ...a }) => a) }
  }
  const old = new Set(Object.keys(MODULES).filter((id) => !MODULES[id].folder))
  const topicOfKey = (k) => k.split('/')[0]
  const CONCEPTS = Object.fromEntries(Object.entries(biz.CONCEPTS ?? {}).filter(([k]) => keep(topicOfKey(k)) && !old.has(topicOfKey(k))))
  const map = biz.MAP ?? { topics: [], edges: [] }
  let topics = (map.topics ?? []).filter((t) => keep(t.id))
  if (topic !== null && !topics.length) topics = [{ id: topic, title: MODULES[topic].title ?? topic, c: 1, x: 0, y: 0, does: [], concepts: [] }]
  const MAP = { ...map, topics, edges: topic === null ? (map.edges ?? []) : [] }
  const cx = (all.PROJECT?.contexts ?? []).find((c) => c.name === context) ?? { id: context, name: context, role: '', c: 1 }
  const title = topic === null ? null : (topics[0].title ?? MODULES[topic].title ?? topic)
  return {
    CONTEXTS: [context],
    BIZ: { [context]: { MAP, CONCEPTS, FLOWS: [], MODULES } },
    PROJECT: { name: all.PROJECT?.name ?? path.basename(path.resolve(dir)), contexts: [cx], kernel: { concepts: [] } },
    EDGES: [], USES: { [cx.id]: [] }, PROGRESS: {},
    OPEN: Object.fromEntries(Object.entries(all.OPEN ?? {}).filter(([k]) => { const [c, kind, id] = k.split('/'); return c === context && kind === 'module' && keep(id) && !old.has(id) })),
    EXPORT: { at: now ?? localNow(), project: all.PROJECT?.name ?? path.basename(path.resolve(dir)), context, topic, title },
  }
}

// 写进 <script> 里的 JSON：「<」一律转掉，</script、<!-- 就都断不了脚本；行分隔符、段分隔符（十六进制 2028、2029）在旧浏览器的脚本里算换行，也转掉
const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029)
const jsonForScript = (data) => JSON.stringify(data).split('<').join('\\u003c').split(LS).join('\\u2028').split(PS).join('\\u2029')
const escHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
// 文件名里不能有的字符换成「-」
const safeName = (s) => String(s).replace(/[\\/:*?"<>|\s]+/g, '-')

function once(html, find, put, what) {
  const n = html.split(find).length - 1
  if (n !== 1) throw new Error(`业务页里${what}找到 ${n} 处，应该正好一处`)
  return html.replace(find, () => put)
}
/** 拿掉页面里写死的样例：每一段「开始」到「结束」之间声明的 SAMPLE_… 常量，换成一句都是空的 */
function dropSamples(html) {
  const names = []
  let out = '', rest = html, cut = 0
  for (;;) {
    const i = rest.indexOf(SAMPLE_BEGIN)
    if (i < 0) break
    const j = rest.indexOf(SAMPLE_END, i)
    if (j < 0) throw new Error('业务页里写死的样例有「开始」没有「结束」')
    for (const m of rest.slice(i, j).matchAll(/^const (SAMPLE_\w+) =/gm)) names.push(m[1])
    out += rest.slice(0, i) + '// （写死的样例导出时拿掉了）' + (cut++ === 0 ? '\n/*SAMPLES*/' : '')
    rest = rest.slice(j + SAMPLE_END.length)
  }
  if (!names.length) throw new Error('业务页里找不到写死的样例那一段')
  return (out + rest).replace('/*SAMPLES*/', () => 'const ' + names.map((n) => n + ' = {}').join(', '))
}

/** 导出：回 { html, name, data }。name 是建议的文件名 */
function exportBusiness(dir, { context, topic = null, now } = {}) {
  const data = exportData(dir, { context, topic, now })
  const E = data.EXPORT
  let html = fs.readFileSync(PAGE, 'utf8')
  html = dropSamples(html)
  // 数据放在页面脚本前面；然后把两处引 lib/ 的换成写在文件里的
  // 地址带 ?view=<视图> 的，先写进 location.hash：不开窗口截图时地址里的 # 带不过来
  const VIEW = "try { const v = new URLSearchParams(location.search).get('view'); if (v) location.hash = v } catch {}"
  html = once(html, '<script>', `<script>window.DATA = ${jsonForScript(data)}\n${VIEW}</script>\n<script>`, '页面脚本的开头')
  // lib/shell.css 开头从网上引字体的那一句拿掉：导出的文件不联网，字照样式里排在后面的本机字体显示
  const css = fs.readFileSync(path.join(ROOT, 'lib', 'shell.css'), 'utf8').replace(/^@import[^\n]*\n/gm, ''), js =fs.readFileSync(path.join(ROOT, 'lib', 'shell.js'), 'utf8')
  if (/<\/style/i.test(css) || /<\/script/i.test(js)) throw new Error('lib/shell.css 或 lib/shell.js 里有会把标签断开的字，不能原样写进一个文件')
  html = once(html, '<link rel="stylesheet" href="../../lib/shell.css">', `<style>\n${css}\n</style>`, '引 lib/shell.css 的那一句')
  html = once(html, '<script src="../../lib/shell.js"></script>', `<script>\n${js}\n</script>`, '引 lib/shell.js 的那一句')
  const what = E.topic === null ? `${E.context} 的整个业务` : `${E.context} · ${E.title}`
  html = html.replace(/<title>[^<]*<\/title>/, () => `<title>业务 · ${escHtml(what)}（${escHtml(E.at)} 导出）</title>`)
  const stamp = E.at.replace(/[^\d]/g, '').replace(/^(\d{8})(\d{4}).*$/, '$1-$2')
  const name = safeName(`业务-${E.context}${E.topic === null ? '' : '-' + E.title}-${stamp}`) + '.html'
  return { html, name, data }
}

module.exports = { exportBusiness, exportData, jsonForScript, SAMPLE_BEGIN, SAMPLE_END }
