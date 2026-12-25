#!/usr/bin/env node
// 把业务页导成一个自带全部内容的 html 文件，发给没有工作台的人看：双击就能开，不用联网，只能看、不能答。
// 用法：node tools/export-page.js <工作区> <上下文> [模块] <输出的文件>
//   不写模块：导这个上下文的整个业务（全局图和下面每个模块）；写模块的名字：只导这一个模块。不做跨上下文的导出。
//   还是主题的摆法的上下文（业务/问题、业务/答案 两个文件夹还在）不导出，说一句要先搬成模块。
// 页面右上角的「导出」按钮走的是同一个函数（lib/export-page.js）。
const fs = require('node:fs')
const path = require('node:path')
const { exportBusiness } = require('../lib/export-page.js')

const args = process.argv.slice(2)
if (args.length < 3 || args.length > 4) { console.error('用法：node tools/export-page.js <工作区> <上下文> [模块] <输出的文件>'); process.exit(1) }
const [dir, context] = args, mod = args.length === 4 ? args[2] : null, out = path.resolve(args[args.length - 1])
if (!fs.existsSync(dir)) { console.error('没有这个工作区：' + dir); process.exit(1) }
let made
try { made = exportBusiness(dir, { context, module: mod }) } catch (e) { console.error(e.message); process.exit(1) }
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, made.html)
console.log(`导出了 ${out}（${Math.round(fs.statSync(out).size / 1024)} K）：${context}${mod === null ? ' 的整个业务' : ' · ' + made.data.EXPORT.title}，${made.data.EXPORT.at}`)
