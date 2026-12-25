#!/usr/bin/env node
// 指挥的工作台：一个地址，可以开好几个项目；每个项目四页（总览、业务、界面、架构与代码）。总览页左边栏最上面的「所有项目」把开着的项目一页列全。
// 页面代码在 pages/<页名>/小样.html，数据从项目目录读出来注进去。
// 用法：node workbench.js <项目目录> [<项目目录>…] [--port 4870] [--now "2026-11-09 16:20"]
// 地址：/<项目目录名>/<页>；/ 跳到第一个项目的「总览」。小样里 const X = DATA.X ?? …：单开时 DATA 是空的、用写死的；工作台里 DATA 由 data/<页>.js 先定义。
// 按「定下」「答」、留言、填做不做和先后是 POST <项目目录名>/api/<动作>（小样里写的是相对地址 api/…），写回那个项目的文件；动作有 定下、答、模块留言（对着一个模块留言）、界面留言、做不做，各自的参数写在 lib/project.js 的 applyAction 前面。
// 业务页右上角的「导出」是 GET <项目目录名>/导出/业务?cx=<上下文>[&module=<模块>]：回一个自带全部内容的 html（lib/export-page.js）。
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const { pageDataKept, codeText, applyAction, prototypes } = require('./lib/project.js')
const { exportBusiness } = require('./lib/export-page.js')
const layout = require('./lib/layout.js')
const { ganttHtml } = require('./lib/gantt.js')

const args = process.argv.slice(2)
const flagAt = (f) => args.indexOf(f)
const dirs = args.filter((a, i) => !a.startsWith('--') && !['--port', '--now'].includes(args[i - 1]))
if (!dirs.length || dirs.some((d) => !fs.existsSync(d))) { console.error('用法：node workbench.js <项目目录> [<项目目录>…] [--port 4870] [--now "…"]'); process.exit(1) }
// 项目目录名 → 绝对路径；地址里用目录名
const PROJECTS = {}
for (const d of dirs) PROJECTS[path.basename(path.resolve(d))] = path.resolve(d)
const FIRST = Object.keys(PROJECTS)[0]
const PORT = flagAt('--port') >= 0 ? Number(args[flagAt('--port') + 1]) : 4870
// --now '2026-11-09 16:20'：把「现在」钉在某个时刻，对着样板项目看页面用；平时不传。dirs 给总览页的「所有项目」列开着的每个项目
const OPTS = { ...(flagAt('--now') >= 0 ? { now: args[flagAt('--now') + 1] } : {}), dirs: Object.values(PROJECTS) }

// 四页；地址栏用页名，页面代码在 pages/<页名>/小样.html
const PAGES = Object.fromEntries(['总览', '业务', '界面', '架构与代码'].map((p) => [p, p]))
const samplePath = (page) => path.join(__dirname, 'pages', PAGES[page], '小样.html')
// 一个项目里有上下文的业务还是照主题摆的（业务/问题、业务/答案 两个文件夹还在）：不照旧的读，回一句话说要先搬成模块；没有就回 null
function oldLayoutOf(dir) {
  let pj
  try { pj = JSON.parse(fs.readFileSync(path.join(dir, '项目.json'), 'utf8')) } catch { return null }
  const old = (pj.contexts ?? []).map((c) => c.name).filter((n) => typeof n === 'string' && layout.isThemed(path.join(dir, '上下文', n, '业务')))
  return old.length ? `上下文「${old.join('」「')}」的业务还是照主题摆的（业务/问题、业务/答案 两个文件夹还在）。现在一个上下文里面分模块，文件在 业务/模块/<模块>/问题、答案 下面：这个工作区要先搬成模块的摆法，工作台才打得开它。` : null
}

// 小样 → 工作台页面：小样引的 ../../lib/ 改成 /lib/，<script> 前插一个 data/<页>.js（相对地址，跟着项目前缀走）；顶栏、左边栏由 lib/shell.js 画
// ?view=<hash> 是给无头截图用的（截图时地址里的 # 带不过去）：页面脚本跑之前先把它写进 location.hash
function renderPage(page, view, file = samplePath(page)) {
  let html = fs.readFileSync(file, 'utf8')
  html = html.split('../../lib/').join('/lib/')
  const pre = view ? `<script>location.hash = ${JSON.stringify(view)}</script>\n` : ''
  html = html.replace('<script>', `${pre}<script src="data/${encodeURIComponent(page)}.js"></script>\n<script>`)
  return html
}
// 原型开没开：对地址探一下，半秒不回就算没开；结果记几秒，翻页不用每次都等
const probed = new Map()
function probe(url) {
  const hit = probed.get(url)
  if (hit && Date.now() - hit.at < 5000) return hit.up
  const up = new Promise((ok) => {
    const req = http.get(url, { timeout: 500 }, (res) => { res.resume(); ok(true) })
    req.on('timeout', () => { req.destroy(); ok(false) })
    req.on('error', () => ok(false))
  })
  probed.set(url, { at: Date.now(), up })
  return up
}
const protosFor = async (proj) => Promise.all(prototypes(PROJECTS[proj]).map(async (p) => ({ ...p, up: await probe(p.url) })))
// 页面数据外加 WB：项目名、四页、这一页、地址前缀、各上下文的原型；shell 拿它画顶栏的真链接和「原型」入口
const dataFor = async (proj, page) => ({ ...pageDataKept(PROJECTS[proj], page, OPTS), WB: { project: projectName(proj), pages: Object.keys(PAGES), current: page, base: '/' + encodeURIComponent(proj), protos: await protosFor(proj),
  // 开着的每个系统：左边栏把它们并排各列一行，别的系统那一行点了去它的同一页
  systems: Object.keys(PROJECTS).map((k) => ({ dir: k, name: projectName(k), href: '/' + encodeURIComponent(k) + '/' + encodeURIComponent(page), current: k === proj })) } })
function projectName(proj) {
  try { return JSON.parse(fs.readFileSync(path.join(PROJECTS[proj], '项目.json'), 'utf8')).name ?? proj } catch { return proj }
}

const send = (res, code, body, type = 'text/html; charset=utf-8') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body) }
const redirect = (res, to) => { res.writeHead(302, { location: to }); res.end() }
const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => ok(b)) })
const text = 'text/plain; charset=utf-8'

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const segs = url.pathname.slice(1).split('/').map(decodeURIComponent)
  try {
    // 框架文件
    if (req.method === 'GET' && segs[0] === 'lib' && segs.length === 2 && /^[\w.-]+\.(js|css)$/.test(segs[1])) {
      const p = path.join(__dirname, 'lib', segs[1])
      if (!fs.existsSync(p)) return send(res, 404, 'not found', text)
      return send(res, 200, fs.readFileSync(p, 'utf8'), (segs[1].endsWith('.css') ? 'text/css' : 'text/javascript') + '; charset=utf-8')
    }
    // 首页：第一个项目的「总览」
    if (req.method === 'GET' && segs[0] === '') return redirect(res, `/${encodeURIComponent(FIRST)}/${encodeURIComponent("总览")}`)
    // 一个项目：/<目录名>/<页>、/<目录名>/data/<页>.js、POST /<目录名>/api/<动作>
    const proj = segs[0]
    if (!PROJECTS[proj]) return send(res, 404, '没有这个项目：' + proj, text)
    if (req.method === 'GET' && segs.length === 1) return redirect(res, `/${encodeURIComponent(proj)}/${encodeURIComponent("总览")}`)
    // 总览原来叫「谁在干什么」：旧地址、旧书签跳过去，后面的 # 由浏览器带着
    if (req.method === 'GET' && segs.length === 2 && segs[1] === '谁在干什么') return redirect(res, `/${encodeURIComponent(proj)}/${encodeURIComponent('总览')}${url.search}`)
    { const old = oldLayoutOf(PROJECTS[proj]); if (old) return send(res, 400, old, text) }
    if (req.method === 'GET' && segs.length === 2 && (segs[1] === '' || PAGES[segs[1]])) return send(res, 200, renderPage(segs[1] || '总览', url.searchParams.get('view')))
    // 业务页左边栏最下面的「路线甘特图」：/<目录名>/路线?cx=<上下文>&file=<路线文件的名字>，照现在的树现出一张图。和 tools/gantt.js 是同一个函数
    if (req.method === 'GET' && segs.length === 2 && segs[1] === '路线') {
      // 带 item=<模块>/<号> 的不读路线文件：只画这一个业务事项或者这一段，业务页选中事项、段的时候画布上嵌的就是它
      const item = url.searchParams.get('item')
      if (item) { try { return send(res, 200, ganttHtml(PROJECTS[proj], { title: item, context: url.searchParams.get('cx') ?? '', items: [item] }).html) } catch (e) { return send(res, 400, '出不了图：' + e.message, text) } }
      const file = url.searchParams.get('file') ?? '', cx = url.searchParams.get('cx') ?? ''
      const p = path.join(PROJECTS[proj], '上下文', cx, '业务', '路线', file + '.json')
      if (!cx || !file || /[\\/]/.test(cx + file) || (cx + file).includes('..') || !fs.existsSync(p)) return send(res, 404, '没有这条路线：' + cx + ' ' + file, text)
      try { return send(res, 200, ganttHtml(PROJECTS[proj], JSON.parse(fs.readFileSync(p, 'utf8'))).html) } catch (e) { return send(res, 400, '这条路线出不了图：' + e.message, text) }
    }
    // 业务页右上角的「导出」：/<目录名>/导出/业务?cx=<上下文>[&module=<模块>]，回一个自带全部内容的 html，浏览器存成文件。和 tools/export-page.js 是同一个函数
    if (req.method === 'GET' && segs.length === 3 && segs[1] === '导出' && segs[2] === '业务') {
      let made
      try { made = exportBusiness(PROJECTS[proj], { context: url.searchParams.get('cx') ?? '', module: url.searchParams.get('module') || null, now: OPTS.now }) } catch (e) { return send(res, 400, e.message, text) }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(made.name)}` })
      return res.end(made.html)
    }
    if (req.method === 'GET' && segs[1] === 'data' && segs.length === 3 && segs[2].endsWith('.js')) {
      const page = segs[2].slice(0, -3)
      if (!PAGES[page]) return send(res, 404, 'no such page', text)
      return send(res, 200, `window.DATA = ${JSON.stringify(await dataFor(proj, page))}`, 'text/javascript; charset=utf-8')
    }
    // 架构与代码页点开一个文件：/<目录名>/code?cx=<上下文>&path=<文件>，只给对照（代码/对照/ 下面的几份）里列着的
    if (req.method === 'GET' && segs.length === 2 && segs[1] === 'code') {
      const t = codeText(PROJECTS[proj], url.searchParams.get('cx') ?? '', url.searchParams.get('path') ?? '')
      return t === null ? send(res, 404, 'no such file', text) : send(res, 200, t, text)
    }
    if (req.method === 'POST' && segs[1] === 'api' && segs.length === 3) {
      const out = applyAction(PROJECTS[proj], segs[2], JSON.parse((await readBody(req)) || '{}'), OPTS)
      return send(res, 200, JSON.stringify(out), 'application/json; charset=utf-8')
    }
    send(res, 404, 'not found', text)
  } catch (e) {
    if (e.oldLayout) return send(res, 400, e.message, text)
    console.error(e)
    send(res, 500, String(e.stack ?? e), text)
  }
}).listen(PORT, '127.0.0.1', () => console.log(`工作台 http://localhost:${PORT}  项目 ${Object.values(PROJECTS).join('  ')}`))
