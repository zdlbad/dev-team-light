// 把一个模块的卡片印成文字：它的职责、管什么、不管什么、归它的成员、对外提供的命令和查询、对外发布的事件、依赖的模块、依赖它的模块、它所在的业务路线和它是其中的第几个环节。
// 角色碰到别的模块只读这一张，不进它的文件夹。卡片每次现算（lib/card.js），不存成文件；只读，不写任何文件。
// 用法：node tools/module.js <工作区> <上下文> [<模块>]
//   不写模块就印这个上下文里的每一个（全局图上只留了框、还没有文件夹的也印，标着还没有写）。
//   上下文、模块找不到的，说一句、列出有哪几个，退出码 1。还是主题的摆法的上下文说一句要先搬成模块，退出码 1。
const path = require('path')
const { moduleCard, modules, mapOf, project } = require(path.join(__dirname, '..', 'lib', 'project.js'))
const { cardLines } = require(path.join(__dirname, '..', 'lib', 'card.js'))

// 交回 { lines: [一行行字], error?: 一句话 }
function render(dir, cx, m) {
  const P = path.resolve(dir), lines = []
  try {
    let names = m ? [m] : null
    if (!names) {
      const proj = project(P)
      if (!proj.names.includes(cx)) return { lines, error: '没有上下文「' + cx + '」' + (proj.names.length ? '；有：' + proj.names.join('、') : '') + '。' }
      const b = path.join(proj.cx(cx), '业务')
      names = [...new Set([...modules(b).map((x) => x.module), ...mapOf(b).modules.map((x) => x.id).filter((x) => typeof x === 'string')])]
      if (!names.length) return { lines, error: '上下文「' + cx + '」里还没有模块。' }
    }
    for (const name of names) {
      const r = moduleCard(P, cx, name)
      if (r.error) return { lines, error: r.error }
      if (lines.length) lines.push('')
      lines.push(...cardLines(r.card))
    }
  } catch (e) { if (e.oldLayout) return { lines, error: e.message }; throw e }
  return { lines }
}

if (require.main === module) {
  const [, , dir, cx, m] = process.argv
  if (!dir || !cx) { console.log('用法：node tools/module.js <工作区> <上下文> [<模块>]'); process.exit(1) }
  const r = render(dir, cx, m)
  if (r.error) { console.error(r.error); process.exit(1) }
  console.log(r.lines.join('\n'))
}

module.exports = { render }
