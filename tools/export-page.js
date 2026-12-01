#!/usr/bin/env node
// 把业务页导成一个自带全部内容的 html 文件，发给没有工作台的人看：双击就能开，不用联网，只能看、不能答。
// 用法：node tools/export-page.js <工作区> <上下文> [主题] <输出的文件>
//   不写主题：导这个上下文的整个业务（全局图和下面每个主题）；写主题号：只导这一个主题。不做跨上下文的导出。
//   旧写法的主题（模块业务是一个主题一个文件）不导出，文件里只列一句。
// 页面右上角的「导出」按钮走的是同一个函数（lib/export-page.js）。
const fs = require('node:fs')
const path = require('node:path')
const { exportBusiness } = require('../lib/export-page.js')

const args = process.argv.slice(2)
if (args.length < 3 || args.length > 4) { console.error('用法：node tools/export-page.js <工作区> <上下文> [主题] <输出的文件>'); process.exit(1) }
const [dir, context] = args, topic = args.length === 4 ? args[2] : null, out = path.resolve(args[args.length - 1])
if (!fs.existsSync(dir)) { console.error('没有这个工作区：' + dir); process.exit(1) }
let made
try { made = exportBusiness(dir, { context, topic }) } catch (e) { console.error(e.message); process.exit(1) }
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, made.html)
const old = Object.values(made.data.BIZ[context].MODULES).filter((m) => !m.folder)
console.log(`导出了 ${out}（${Math.round(fs.statSync(out).size / 1024)} K）：${context}${topic === null ? ' 的整个业务' : ' · ' + made.data.EXPORT.title}，${made.data.EXPORT.at}`)
if (old.length) console.log(`提醒：${old.length} 个主题还是旧写法，没有导出：${old.map((m) => m.title).join('、')}`)
