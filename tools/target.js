// 把一个主题的目标代码结构印成文字：角色没有浏览器，照这个看；人在工作台「架构与代码」页中间和右边两栏看到的是同一份（都是 lib/project.js 的 pageData 算的）。只读，不写任何文件。
// 用法：node tools/target.js <工作区> [<上下文名>] [<主题号>]
//   不写上下文就印每个上下文，不写主题就印这个上下文里每个照六个文件写的主题。
// 印三段：
//   目标代码结构  一行一样：〔种类〕业务里的名字 号 = 英文名  放在 <文件夹>（从这个主题的文件夹算起）  〔状态〕  // 说明
//                 没起名的标「没起名」；状态是照架构写的对照算的：代码里没有、对上了、对上了但位置不对、散在几处；还没有对照的不标
//   搬家的单子    对上了但不在该放的文件夹的文件，从哪挪到哪
//   现有的代码    对照里列着的每个文件：它认成的那一种，认出来了、别的主题的、基础设施、还是认不出，后面是对照里写的说明
const path = require('path')
const { pageData } = require(path.join(__dirname, '..', 'lib', 'project.js'))

const ST = { none: '代码里没有', ok: '对上了', misplaced: '对上了，位置不对', infra: '基础设施，不看', other: '别的主题的', unknown: '认不出' }
// 右边的文件：ok 是认到这个主题的哪一样上了
const FILE_ST = { ...ST, ok: '认出来了' }
const stOf = (n) => (n.st ? '  〔' + (n.st === 'split' ? '散在 ' + n.places + ' 处' : ST[n.st]) + '〕' : '')
const FOLDER = new Set(['夹', '层', '模块'])

// 交回 { lines: [一行行字], found: 印了几个主题, error?: 找不到时的一句话 }
function render(dir, cxWant, topicWant) {
  const d = pageData(path.resolve(dir), '架构与代码'), all = d.TARGET ?? {}, lines = []
  if (cxWant && !all[cxWant]) return { lines, found: 0, error: '上下文「' + cxWant + '」里没有照六个文件写的主题' + (Object.keys(all).length ? '；有主题的上下文：' + Object.keys(all).join('、') : '') + '。' }
  let found = 0
  const mid = (n, i) => {
    lines.push('  '.repeat(i) + (FOLDER.has(n.kind) ? '' : '〔' + n.kind + '〕') + n.label + (FOLDER.has(n.kind) && !/\/$/.test(n.label) ? '/' : '') + (n.code ? ' ' + n.code : '') + (n.en ? ' = ' + n.en : '') + (n.unnamed ? '（没起名）' : '') + (n.path && n.kind !== '夹' ? '  放在 ' + n.path : '') + stOf(n) + (n.note ? '  // ' + n.note : ''))
    n.kids.forEach((k) => mid(k, i + 1))
  }
  for (const [cx, v] of Object.entries(all)) {
    if (cxWant && cx !== cxWant) continue
    const themes = v.themes.filter((t) => !topicWant || t.id === topicWant)
    if (cxWant && topicWant && !themes.length) return { lines, found: 0, error: '上下文「' + cx + '」里没有主题 ' + topicWant + '；有：' + v.themes.map((t) => t.id).join('、') + '。' }
    for (const th of themes) {
      found++
      const s = th.sum
      lines.push('', '===== ' + cx + ' / ' + th.id + ' ' + th.title)
      lines.push('目标里要有 ' + s.units + ' 样。' + (s.named ? (s.unnamed ? '还没起英文名的 ' + s.unnamed + ' 样，下面标着「没起名」。' : '英文名都起了。') : '这个主题还没有名字文件，下面都没有英文名。') + (th.csum.linked ? '' : '这个上下文还没有对照文件，下面不标代码里有没有。'))
      lines.push('', '--- 目标代码结构（「放在」后面的文件夹从这个主题的文件夹' + (th.mid.en ? ' ' + th.mid.en + '/ ' : '') + '算起）')
      mid(th.mid, 0)
      lines.push('', '--- 搬家的单子（' + th.moves.length + ' 个文件对上了，但不在该放的文件夹；散在几处的不在这里）')
      for (const m of th.moves) lines.push(m.label + ' ' + m.name + '：' + m.from + ' → ' + m.to)
      lines.push('', '--- 现有的代码（对照里列着 ' + th.csum.files + ' 个文件）')
      for (const folder of th.code.kids) for (const f of folder.kids) lines.push(f.path + (f.kind ? '  ' + f.kind : '') + '  〔' + FILE_ST[f.st] + '〕' + (f.note ? '  // ' + f.note : ''))
    }
  }
  return { lines, found }
}

if (require.main === module) {
  const [, , dir, cx, topic] = process.argv
  if (!dir) { console.log('用法：node tools/target.js <工作区> [<上下文名>] [<主题号>]'); process.exit(1) }
  const r = render(dir, cx, topic)
  if (r.error) { console.error(r.error); process.exit(1) }
  if (!r.found) { console.error('这个工作区里没有照六个文件写的主题。'); process.exit(1) }
  console.log(r.lines.join('\n'))
}

module.exports = { render }
