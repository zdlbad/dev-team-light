// 把一个主题的目标代码结构印成文字：角色没有浏览器，照这个看；人在工作台「架构与代码」页中间和右边两栏看到的是同一份（都是 lib/project.js 的 pageData 算的）。只读，不写任何文件。
// 用法：node tools/target.js <工作区> [<上下文名>] [<主题号>] [<号>]
//   不写上下文就印每个上下文，不写主题就印这个上下文里每个照新结构写的主题。
//   一个上下文一个模块：印一个主题时，中间那棵树是整个上下文的模块——领域层、端口、对外的入口照整个上下文全印（每个主题印的都一样），应用层只展开这个主题，别的主题各一行。
//   写了号（一段的号，或者事项的号）：只印这一个派活的单位要写的那几样（软件工程师照段写代码时看）——
//     这个单位的文件夹里的命令、查询、响应、定时任务和它们的错误（事项那一种只算直接放在事项那一层的，不算各段文件夹里的）；
//     这几条调用到的行为（连同它的成员）、领域服务、它们发出的错误，发出的事件，用到的查询，对着别的上下文、外面的系统的端口和端口上用到的方法。
//     成员下面的属性照整个类印，方法只印这个单位调用到的，并说一句这个类一共几个。
//     最后一行数这个派活的单位还有几样没起名。号不是这个主题里的一个派活的单位的，说一句、列出这个主题里有哪几个，退出码 1。
// 印三段：
//   目标代码结构  一行一样：〔种类〕业务里的名字 号 = 英文名  放在 <文件夹>（从这个上下文的模块的文件夹算起）  〔状态〕  // 说明
//                 同一个错误由几处发出的只印一次，在它排的那一处，后面的说明写着是哪几处发出的
//                 成员（聚合根、实体、值对象）和领域服务下面另印「属性/」「方法/」两组：属性 = 英文名 〔指着谁，或者它是哪一种属性〕；
//                 方法 号 = 英文名（入参的中文，不起英文名）不成立时抛 <错误的英文名>。属性的类型、入参怎么拆由软件工程师照规范定，这里不印
//                 照对照的 has 核过的类，缺的属性和方法标「代码里没有」，代码里名字不一样的标「代码里叫 …」，代码里多的列在这个类的最后一行；
//                 对着它的文件有没写 has 的，说一句还没有核
//                 没起名的标「没起名」（起在哪一份名字文件里由那一行是上下文一层的还是主题一层的定）；状态是照架构写的对照算的：代码里没有、对上了、对上了但位置不对、散在几处；还没有对照的不标
//   搬家的单子    对上了但不在该放的文件夹的文件，从哪挪到哪
//   现有的代码    对照里列着的每个文件：它认成的那一种，认出来了、别的主题的、基础设施、还是认不出，后面是对照里写的说明
const path = require('path')
const { pageData, themes, namesIn, namesFor } = require(path.join(__dirname, '..', 'lib', 'project.js'))
const { unitTarget } = require(path.join(__dirname, '..', 'lib', 'target.js'))

const ST = { none: '代码里没有', ok: '对上了', misplaced: '对上了，位置不对', infra: '基础设施，不看', other: '别的主题的', unknown: '认不出' }
// 右边的文件：ok 是认到这个主题的哪一样上了
const FILE_ST = { ...ST, ok: '认出来了' }
const stOf = (n) => (n.st ? '  〔' + (n.st === 'split' ? '散在 ' + n.places + ' 处' : ST[n.st]) + '〕' : '')
const FOLDER = new Set(['夹', '层', '模块'])

// 读这个上下文的主题（合成的那一份）和名字文件（领域核心那一份、这个主题那一份、别的主题的）
const themesOf = (dir, cx) => themes(path.join(path.resolve(dir), '上下文', cx, '业务'))
const readNames = (dir, cx, topic) => { const ts = themesOf(dir, cx).filter((x) => x.folder).map((x) => x.topic); return namesFor(namesIn(path.join(path.resolve(dir), '上下文', cx), ts), topic) }

// 交回 { lines: [一行行字], found: 印了几个主题, error?: 找不到时的一句话 }。unitWant 是派活的单位的号，要和上下文、主题一起写
function render(dir, cxWant, topicWant, unitWant) {
  const d = pageData(path.resolve(dir), '架构与代码'), all = d.TARGET ?? {}, lines = []
  if (unitWant && !(cxWant && topicWant)) return { lines, found: 0, error: '照一个派活的单位印，要连上下文、主题一起写：node tools/target.js <工作区> <上下文> <主题> <号>。' }
  if (cxWant && !all[cxWant]) return { lines, found: 0, error: '上下文「' + cxWant + '」里没有照新结构写的主题' + (Object.keys(all).length ? '；有主题的上下文：' + Object.keys(all).join('、') : '') + '。' }
  let found = 0
  const mid = (n, i) => {
    // 成员和领域服务那几行：行为不再挤在行尾的说明里，印在下面的「方法/」里
    const cls = Array.isArray(n.methods)
    lines.push('  '.repeat(i) + (FOLDER.has(n.kind) ? '' : '〔' + n.kind + '〕') + n.label + (FOLDER.has(n.kind) && !/\/$/.test(n.label) ? '/' : '') + (n.code ? ' ' + n.code : '') + (n.en ? ' = ' + n.en : '') + (n.unnamed ? '（没起名）' : '') + (n.path && n.kind !== '夹' ? '  放在 ' + n.path : '') + stOf(n) + (n.note && !cls ? '  // ' + n.note : ''))
    if (cls) members(n, i + 1)
    n.kids.forEach((k) => mid(k, i + 1))
  }
  // 一个类里的属性和方法。照对照的 has 核过的（这个类在代码里有、对着它的文件都写了 has），缺的标「代码里没有」，代码里名字不一样的标出来，代码里多的列在最后
  const members = (n, i) => {
    const pad = '  '.repeat(i), fit = n.fit, checked = fit && !fit.unwritten.length && n.st && n.st !== 'none'
    const mark = (r) => (!checked ? '' : !r.inCode?.length ? '  〔代码里没有〕' : r.en && !r.inCode.includes(r.en) ? '  〔代码里叫 ' + r.inCode.join('、') + '〕' : '')
    const named = (r) => (r.en ? ' = ' + r.en : '（没起名）')
    if (n.attrs?.length) {
      lines.push(pad + '属性/')
      for (const a of n.attrs) lines.push(pad + '  ' + a.name + named(a) + '  〔' + (a.to ? '指着 ' + a.to : a.holds ? '装着的' + a.holds : a.cls || '属性') + (a.many ? '，多个' : '') + '〕' + mark(a))
    }
    const all = n.allMethods ?? n.methods.length
    if (n.methods.length || all) {
      lines.push(pad + '方法/' + (n.methods.length < all ? '（只列这个派活的单位调用到的 ' + n.methods.length + ' 个；这个类一共 ' + all + ' 个，别的由别的派活的单位写）' : ''))
      // 领域服务的方法就是这项领域服务本身，名字不再重复印
      for (const m of n.methods) lines.push(pad + '  ' + (m.name && m.name !== n.label ? m.name + ' ' : '') + m.id + named(m) + '（' + m.in.join('；') + '）' + (m.query ? '  〔查询的行为〕' : '') + (m.throws?.length ? '  不成立时抛 ' + m.throws.join('、') : '') + mark(m))
    }
    if (checked && (fit.extra.attrs.length || fit.extra.methods.length)) lines.push(pad + '代码里多的：' + [...fit.extra.attrs.map((r) => '属性 ' + r.code + '（' + r.path + '）'), ...fit.extra.methods.map((r) => '方法 ' + r.code + '（' + r.path + '）')].join('；'))
    if (fit?.unwritten.length) lines.push(pad + '对照里 ' + fit.unwritten.join('、') + ' 没有写 has，这个类里的属性和方法还没有核')
  }
  for (const [cx, v] of Object.entries(all)) {
    if (cxWant && cx !== cxWant) continue
    const themes = v.themes.filter((t) => !topicWant || t.id === topicWant)
    if (cxWant && topicWant && !themes.length) return { lines, found: 0, error: '上下文「' + cx + '」里没有主题 ' + topicWant + '；有：' + v.themes.map((t) => t.id).join('、') + '。' }
    for (const th of themes) {
      found++
      if (unitWant) {
        // 只印一个派活的单位：照 lib/target.js 的 unitTarget 筛（中间的行带着照对照算的状态）
        const raw = themesOf(dir, cx).find((x) => x.topic === th.id)?.data
        const names = readNames(dir, cx, th.id)
        const u = unitTarget(raw, th, names, unitWant)
        if (u.error) return { lines, found: 0, error: u.error + '。这个主题里的派活的单位：' + (u.units.map((x) => cx + '/' + th.id + '/' + x.id + '「' + (x.kind === '事项' && !x.whole ? x.itemName + ' › ' : '') + x.name + '」').join('、') || '一个也没有（业务事项都还只列了）') + '。' }
        const name = u.unit.kind === '段' ? u.unit.itemName + ' › ' + u.unit.name : u.unit.whole ? u.unit.name : u.unit.itemName + ' › ' + u.unit.name
        lines.push('', '===== ' + cx + ' / ' + th.id + ' ' + th.title + ' › ' + name + '（' + cx + '/' + th.id + '/' + u.unit.id + '）')
        if (!names.core) lines.push('这个上下文还没有领域核心的名字文件（模型/领域核心/名字.json），模块、领域层、端口都没有英文名。')
        if (!names.topic) lines.push('这个主题还没有名字文件（模型/' + th.id + '/名字.json），应用层和它的事件都没有英文名。')
        lines.push('--- 这个派活的单位要写的那几样（「放在」后面的文件夹从这个上下文的模块的文件夹' + (th.mid.en ? ' ' + th.mid.en + '/ ' : '') + '算起）')
        mid(u.mid, 0)
        lines.push('', u.unnamed ? '这个派活的单位还有 ' + u.unnamed + ' 样没起名。' : '这个派活的单位要写的都起了英文名。')
        continue
      }
      const s = th.sum
      lines.push('', '===== ' + cx + ' / ' + th.id + ' ' + th.title)
      const nm = (ok, n, who, file) => (ok ? (n ? who + '还没起英文名的 ' + n + ' 样，下面标着「没起名」。' : who + '的英文名都起了。') : who + '还没有名字文件（' + file + '），都没有英文名。')
      lines.push('目标里要有 ' + s.units + ' 样（整个上下文一层的 ' + s.core + ' 样，这个主题的 ' + s.mine + ' 样' + (s.units > s.core + s.mine ? '，别的主题发出的事件 ' + (s.units - s.core - s.mine) + ' 样' : '') + '）' + (s.attrs || s.methods ? '，成员和领域服务里另有属性 ' + s.attrs + ' 个、方法 ' + s.methods + ' 个，印在各个类下面' : '') + '。'
        + nm(s.namedCore, s.unnamedCore, '整个上下文一层的', '模型/领域核心/名字.json') + nm(s.namedTopic, s.unnamedTopic, '这个主题', '模型/' + th.id + '/名字.json') + (th.csum.linked ? '' : '这个上下文还没有对照文件，下面不标代码里有没有。'))
      lines.push('', '--- 目标代码结构（一个上下文一个模块：领域层、端口、对外的入口是整个上下文的，每个主题印的都一样；应用层只展开这个主题。「放在」后面的文件夹从这个上下文的模块的文件夹' + (th.mid.en ? ' ' + th.mid.en + '/ ' : '') + '算起）')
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
  const [, , dir, cx, topic, unit] = process.argv
  if (!dir) { console.log('用法：node tools/target.js <工作区> [<上下文名>] [<主题号>] [<号>]'); process.exit(1) }
  const r = render(dir, cx, topic, unit)
  if (r.error) { console.error(r.error); process.exit(1) }
  if (!r.found) { console.error('这个工作区里没有照新结构写的主题。'); process.exit(1) }
  console.log(r.lines.join('\n'))
}

module.exports = { render }
