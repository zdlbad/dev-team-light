// tools/target.js 的检查：对着样板印一遍，看印出来的和「架构与代码」页的数据是同一份。
// 用法：node tools/target.check.js   （全过退出码 0；有不过的退出码 1）
const path = require('path'), fs = require('fs')
const { copyDir } = require('../lib/copy.js')   // 不用 fs.cpSync：Windows 上有的 node 版本拿它复制带中文的路径会直接退出
const { spawnSync } = require('child_process')
const ROOT = path.join(__dirname, '..'), SAMPLE = path.join(ROOT, 'sample')
const { render } = require('./target.js')
const { pageData } = require(path.join(ROOT, 'lib', 'project.js'))
const T = pageData(SAMPLE, '架构与代码').TARGET['样例系统']
const g2 = T.themes.find((t) => t.id === 'g2'), g5 = T.themes.find((t) => t.id === 'g5')
const count = (n, f) => (f(n) ? 1 : 0) + n.kids.reduce((a, k) => a + count(k, f), 0)
const all = render(SAMPLE).lines, two = render(SAMPLE, '样例系统', 'g2').lines, five = render(SAMPLE, '样例系统', 'g5').lines
const has = (lines, ...parts) => lines.some((l) => parts.every((p) => l.includes(p)))
const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, 'target.js'), ...args], { encoding: 'utf8' })

const cases = [
  ['不写上下文和主题：样板的两个主题都印', () => all.filter((l) => l.startsWith('===== ')).length === 2],
  ['只印点名的那个主题', () => two.filter((l) => l.startsWith('===== ')).length === 1 && has(two, '=====', 'g2') && !has(two, '=====', 'g5')],
  ['顶上数着目标里要有几样、英文名起全了没有', () => has(two, '目标里要有 ' + g2.sum.units + ' 样', '英文名都起了') && has(five, '目标里要有 ' + g5.sum.units + ' 样', '还没有名字文件')],
  ['目标里算作一样的，一样一行，一样不少', () => { const kinds = Object.keys(g2.sum.byKind); return two.filter((l) => kinds.some((k) => l.trimStart().startsWith('〔' + k + '〕'))).length === g2.sum.units }],
  ['一行里有种类、业务里的名字、号、英文名、该放的文件夹、状态', () => has(two, '〔命令〕照申报行从基金账户扣款 c-4 = DeductFundForClaimLine', '放在 application/participant-file-and-funds/fund-deduction-and-balance/commands/', '〔代码里没有〕')],
  ['聚合根那一行不再挤着行为，下面印「属性/」「方法/」两组', () => { const i = two.findIndex((l) => l.includes('〔聚合根〕基金账户 = FundAccount')); return i > 0 && !two[i].includes('//') && two[i + 1].trim() === '属性/' && two.slice(i, i + 12).some((l) => l.trim() === '方法/') }],
  ['属性一行：业务里的名字 = 英文名，后面是它指着谁或者它是哪一种属性；不印类型', () => has(two, '哪位老人名下的 = participantId  〔指着 参与者档案〕') && has(two, '服务类型 = serviceType  〔指着 服务清单 / 服务类型〕') && has(two, '余额 = balance  〔业务属性〕') && has(two, '批了的服务类型 = allowedServiceTypes  〔指着 服务清单 / 服务类型，多个〕') && has(two, '批到的分级和路径 = level  〔装着的值对象〕')],
  ['方法一行：名字 号 = 英文名（入参的中文）不成立时抛的错误；查询的行为标出来', () => has(two, '扣 b-7 = deduct（金额；服务类型）  不成立时抛 ServiceTypeMismatch、InsufficientFundBalance') && has(two, '开立 b-6 = open（哪位老人；哪一笔基金、对着哪一类服务；这一次分到多少钱）') && has(two, '定出她名下开哪几个基金账户 b-4 = fundAccountsToOpen（）  〔查询的行为〕')],
  ['值对象下面印它自己的属性；领域服务下面印它的方法，名字不重复印', () => { const i = two.findIndex((l) => l.includes('〔值对象〕批到的分级和路径 = LevelAndPathway')), j = two.findIndex((l) => l.includes('〔领域服务〕')); return two[i + 1].trim() === '属性/' && two[i + 2].trim() === '分级 = level  〔业务属性〕' && two[j + 1].trim() === '方法/' && two[j + 2].trim() === 'ds-1 = allocate（参与者档案；基金账户）' }],
  ['照对照的 has 核：缺的标「代码里没有」，代码里名字不一样的标出来，几个文件合起来算，代码里多的列在最后', () => has(two, '她名下的基金 = fund  〔业务属性〕  〔代码里没有〕') && has(two, '哪位老人名下的 = participantId', '〔代码里叫 myAgedCareId〕') && !has(two, '扣 b-7 = deduct', '〔代码里没有〕') && !has(two, '补足额度 b-8', '〔代码里没有〕') && has(two, '代码里多的：属性 accounts（src/fund/fund.ts）') && has(two, '算这一次分到多少钱 b-5', '〔代码里没有〕') && has(two, '代码里多的：', '方法 startService（src/participant-file/participant-file.ts）')],
  ['代码里没有的类，属性和方法不标「代码里没有」（类那一行已经标了）', () => { const i = two.findIndex((l) => l.includes('〔值对象〕签了的服务协议')); return two[i].includes('〔代码里没有〕') && !two[i + 2].includes('〔代码里没有〕') && !two[i + 3].includes('〔代码里没有〕') }],
  ['对着它的文件有没写 has 的：说一句还没有核，缺的不标', () => {
    const os = require('os'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'target-check-'))
    try {
      copyDir(SAMPLE, tmp)
      const mf = path.join(tmp, '上下文', '样例系统', '代码', '对照.json'), m = JSON.parse(fs.readFileSync(mf, 'utf8'))
      delete m.files.find((x) => x.path === 'src/fund/fund-account.ts').has
      fs.writeFileSync(mf, JSON.stringify(m, null, 2))
      const ls = render(tmp, '样例系统', 'g2').lines
      return has(ls, '对照里 src/fund/fund-account.ts 没有写 has，这个类里的属性和方法还没有核') && !has(ls, '她名下的基金 = fund', '〔代码里没有〕') && !has(ls, '代码里多的：属性 accounts')
    } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  }],
  ['没有名字文件的主题：属性和方法标「没起名」', () => has(five, '发票号（没起名）  〔业务属性〕') && has(five, '登记发票行 b-11（没起名）（发票号；发票上的一行）')],
  ['散在几处的写出几处，位置不对的也标着', () => has(two, '〔聚合根〕基金账户', '〔散在 2 处〕') && has(two, '〔聚合根〕参与者档案', '〔对上了，位置不对〕')],
  ['没起名的标「没起名」；没有名字文件的主题不写放在哪', () => has(five, '〔命令〕记录一次照护管理 c-5（没起名）') && !five.some((l) => l.includes('〔命令〕') && l.includes('放在'))],
  ['段印它的名字，命令排在它所在的段下面', () => { const i = five.findIndex((l) => l.includes('〔段〕') && l.includes('g-1.2')), j = five.findIndex((l) => l.includes('〔命令〕') && l.includes('c-6')); return i > 0 && j > i && five[i].includes('〔段〕申报 g-1.2') && !five.slice(i + 1, j).some((l) => l.includes('〔段〕')) }],
  ['搬家的单子一个文件一行，和页面上的一样多', () => { const i = two.findIndex((l) => l.startsWith('--- 搬家的单子')), j = two.findIndex((l) => l.startsWith('--- 现有的代码')); return two[i].includes(g2.moves.length + ' 个文件') && two.slice(i + 1, j).filter((l) => l.includes(' → ')).length === g2.moves.length && has(two, 'ParticipantFile：src/participant-file/participant-file.ts → home-care/domain/aggregates/participant-file/') }],
  // 一个上下文一个模块（2026-12-14）：领域层、端口、对外的入口是整个上下文的，每个主题印的都一样；应用层只展开这个主题
  ['一个上下文一个模块：g2、g5 印出来的领域层一样（只有别的主题发出的事件不标代码里有没有：它的英文名起在那个主题的名字文件里），两个主题共用的申报行只在领域核心那一份起一遍名，两边都是 ClaimLine', () => { const dom = (ls) => { const i = ls.findIndex((l) => l.trim() === '领域层/'), j = ls.findIndex((l) => l.trim() === '应用层/'); return ls.slice(i, j).map((l) => (l.includes('〔事件〕') ? l.replace(/  〔[^〕]*〕(?=  \/\/)/, '') : l)).join('\n') }; return dom(two) === dom(five) && has(two, '〔聚合根〕申报行 = ClaimLine') && has(five, '〔聚合根〕申报行 = ClaimLine') && two.filter((l) => l.includes('〔聚合根〕申报行')).length === 1 }],
  ['顶上分开数整个上下文一层的和这个主题的；g5 没有主题的名字文件，只说应用层没起名', () => has(two, '整个上下文一层的 ' + g2.sum.core + ' 样，这个主题的 ' + g2.sum.mine + ' 样') && has(five, '这个主题还没有名字文件（模型/g5/名字.json）') && !has(five, '模型/领域核心/名字.json），都没有英文名')],
  ['应用层只展开这个主题：g2 的命令放在 application/<主题的文件夹>/ 下面，g5 只印一行「别的主题」', () => has(two, '〔主题〕参与者档案与她名下的钱 g2 = participant-file-and-funds', '放在 application/participant-file-and-funds/') && has(two, '〔别的主题〕服务发生与申报 g5') && !has(two, '〔命令〕将待申报的服务记录生成申报行并报送政府') && has(five, '〔别的主题〕参与者档案与她名下的钱 g2 = participant-file-and-funds')],
  ['行为产生的事件是领域核心的，都在 domain/events/：两个主题印出来的是同一行', () => has(two, '〔事件〕协议已签 de-1 = AgreementSigned', '放在 domain/events/', '领域核心的事件') && has(two, '〔事件〕申报行审核通过 de-6（没起名）', '领域核心的事件') && has(five, '〔事件〕协议已签 de-1 = AgreementSigned', '领域核心的事件')],
  ['现有的代码一个文件一行，认不出的、基础设施都标着，带着对照里的说明', () => { const j = two.findIndex((l) => l.startsWith('--- 现有的代码')); return two.slice(j + 1).filter((l) => l.startsWith('src/')).length === g2.csum.files && has(two, 'src/participant-file/copay-rate.ts', '〔认不出〕', '自付比例') && has(two, 'src/app.ts', '〔基础设施，不看〕') && has(two, 'src/fund/fund.test.ts', '测试', '〔认出来了〕') }],
  ['命令行：印得出来，退出码 0', () => { const r = run(SAMPLE, '样例系统', 'g2'); return r.status === 0 && r.stdout.includes('--- 目标代码结构') && r.stdout.trim().split('\n').length === two.length - 1 }],
  ['命令行：不写工作区、上下文不在、主题不在，都说一句、退出码 1', () => { const a = run(), b = run(SAMPLE, '没有的'), c = run(SAMPLE, '样例系统', 'g9'); return a.status === 1 && a.stdout.includes('用法') && b.status === 1 && b.stderr.includes('没有的') && c.status === 1 && c.stderr.includes('g9') && c.stderr.includes('g2') }],
  ['同一个错误由一个事项里两段的命令发出：只印一次，排在事项那一层，说明是哪几处发出的', () => {
    const os = require('os'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'target-check-'))
    try {
      copyDir(SAMPLE, tmp)
      const f = path.join(tmp, '上下文', '样例系统', '业务', '答案', '应用层', 'g5.json'), d = JSON.parse(fs.readFileSync(f, 'utf8'))
      for (const id of ['c-1', 'c-6']) d.commands.find((c) => c.id === id).steps.push({ kind: '规则的检查', rule: '这位老人这个月已经结过账。', error: '这个月已经结账' })
      fs.writeFileSync(f, JSON.stringify(d, null, 2))
      const ls = render(tmp, '样例系统', 'g5').lines, hit = ls.filter((l) => l.includes('〔错误〕这个月已经结账'))
      const i = ls.findIndex((l) => l.includes('〔事项〕') && l.includes('g-1')), j = ls.indexOf(hit[0]), k = ls.findIndex((l) => l.includes('〔段〕') && l.includes('g-1.1'))
      return hit.length === 1 && hit[0].includes('c-1、c-6 都发出这个错误') && j > i && ls[j].search(/\S/) === ls[k].search(/\S/) + 2
    } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  }],
  // 照一个派活的单位印（软件工程师照段写代码时看）
  ['照派活的单位印：没有分段的事项，只印它的命令、查询和它们用到的行为（领域核心里别的根成员的也印）、错误，别的事项的不印', () => { const ls = render(SAMPLE, '样例系统', 'g2', 'g-2').lines; return has(ls, '=====', 'g2', '› 资金的扣除与余额查询（样例系统/g2/g-2）') && has(ls, '〔命令〕照申报行从基金账户扣款 c-4') && has(ls, '〔查询〕查看基金账户还能用多少 q-5') && has(ls, '〔聚合根〕基金账户') && has(ls, '扣 b-7 = deduct') && has(ls, '记为已扣款 b-17 = markDeducted') && !has(ls, '〔端口〕') && !has(ls, '〔命令〕照决定通知书建立参与者档案') && !has(ls, '〔聚合根〕参与者档案') && ls.at(-1) === '这个派活的单位要写的都起了英文名。' }],
  ['照派活的单位印：属性照整个类印，方法只印这个单位调用到的，说一句这个类一共几个', () => { const ls = render(SAMPLE, '样例系统', 'g2', 'g-2').lines; return has(ls, '方法/（只列这个派活的单位调用到的 1 个；这个类一共 3 个，别的由别的派活的单位写）') && has(ls, '扣 b-7 = deduct') && !has(ls, '开立 b-6') && !has(ls, '补足额度 b-8') && has(ls, '她名下的基金 = fund') && has(ls, '余额 = balance') }],
  ['照派活的单位印：一段只印这一段文件夹里的，没有名字文件的说一句、最后数还有几样没起名', () => { const ls = render(SAMPLE, '样例系统', 'g5', 'g-1.2').lines; return has(ls, '›', '（样例系统/g5/g-1.2）') && has(ls, '这个主题还没有名字文件') && has(ls, '〔命令〕将待申报的服务记录生成申报行并报送政府 c-6') && !has(ls, '〔命令〕', 'c-1') && !has(ls, '〔段〕', 'g-1.1') && /^这个派活的单位还有 \d+ 样没起名。$/.test(ls.at(-1)) }],
  ['照派活的单位印：g5 的一段调用到 g2 也用的申报行，印的是领域核心那一份起的英文名；别的主题不印', () => { const ls = render(SAMPLE, '样例系统', 'g5', 'g-1.2').lines; return has(ls, '〔聚合根〕申报行 = ClaimLine') && has(ls, '生成并报送 b-15 = submit') && !has(ls, '〔别的主题〕') && has(ls, '样例系统/ = home-care') }],
  ['照派活的单位印：号不是派活的单位、只写了号没写主题，都说一句、退出码 1，列出这个主题里有哪几个', () => { const a = run(SAMPLE, '样例系统', 'g5', 'g-1.1.1'), b = run(SAMPLE, '样例系统', '', 'g-1'); return a.status === 1 && a.stderr.includes('「g-1.1.1」不是这个主题里的一个派活的单位') && a.stderr.includes('样例系统/g5/g-1.2') && a.stderr.includes('样例系统/g5/g-2') && b.status === 1 && b.stderr.includes('要连上下文、主题一起写') }],
  ['只读：印完样板里的文件一个没动', () => { const fs = require('fs'), f = path.join(SAMPLE, '上下文', '样例系统', '代码', '对照.json'), a = fs.statSync(f).mtimeMs; render(SAMPLE); return fs.statSync(f).mtimeMs === a }],
]
let bad = 0
for (const [name, f] of cases) { let ok = false; try { ok = f() } catch (e) { console.log('  出错：' + e.message) } if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + name) }
console.log(bad ? bad + ' 条不过' : cases.length + ' 条，全过')
process.exit(bad ? 1 : 0)
