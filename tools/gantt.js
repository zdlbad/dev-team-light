// 路线甘特图：人定一条路线（可以跨业务事项、跨模块），业务建模写一份路线文件，这里从树上摘出经过的事项、段、步骤，
// 排出先后，出一个自带全部内容的 html：看顺序（谁先谁后、哪几件可以同时走）、看交互（每一步谁来办、在哪里换人换模块）、看依赖（谁等谁）。
// 用法：node tools/gantt.js <工作区> <路线.json> [输出.html]   不写输出的只查不写：出得了图就印一行、不留文件（工作台会照现在的树现出图，路线文件旁边不用留 html）
// 路线文件（上下文/<名>/业务/路线/<名字>.json）：{ title, say, scene, goal, context, items: ["<模块>/<号>"], waits: [{ before, text }], deps: [{ from, to, why }], example: { "<模块>/<号>": "举例的日子" }, dates, phases }
//   items 是人定的，一项可以是一个业务事项、一段或者一步；waits 是办一步之前要等系统外面的什么事；deps 是业务建模照场景判断的依赖，每条带一句原因。
//   调用别的模块的命令和查询、响应听了事件以后的调用，这几种依赖树上记着，这里自己摘，不用写。
//   还是主题的摆法的上下文（业务/问题、业务/答案 两个文件夹还在）出不了图，说一句要先搬成模块。
const fs = require('fs')
const { ganttHtml } = require('../lib/gantt.js')
const [workspace, routeFile, outArg] = process.argv.slice(2)
if (!workspace || !routeFile) { console.error('用法：node tools/gantt.js <工作区> <路线.json> [输出.html]'); process.exit(1) }
try {
  const made = ganttHtml(workspace, JSON.parse(fs.readFileSync(routeFile, 'utf8')))
  if (outArg) fs.writeFileSync(outArg, made.html)
  console.log(outArg ? '出了 ' + outArg : '出得了图（没有写文件；要留一份的在后面写上输出的路径）', '：', made.items, '行，', made.slots, '格，', made.edges, '条线')
} catch (e) { console.error(e.message); process.exit(1) }
