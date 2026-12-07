// tools/target.js 的检查：对着样板印一遍，看印出来的和「架构与代码」页的数据是同一份。
// 用法：node tools/target.check.js   （全过退出码 0；有不过的退出码 1）
const path = require('path')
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
  ['一行里有种类、业务里的名字、号、英文名、该放的文件夹、状态', () => has(two, '〔命令〕照申报行从基金账户扣款 c-4 = DeductFundForClaimLine', '放在 application/fund-deduction-and-balance/commands/', '〔代码里没有〕')],
  ['行为的英文名跟在聚合根那一行', () => has(two, '〔聚合根〕基金账户 = FundAccount', '扣 deduct')],
  ['散在几处的写出几处，位置不对的也标着', () => has(two, '〔聚合根〕基金账户', '〔散在 2 处〕') && has(two, '〔聚合根〕参与者档案', '〔对上了，位置不对〕')],
  ['没起名的标「没起名」；没有名字文件的主题不写放在哪', () => has(five, '〔命令〕记录一次照护管理 c-5（没起名）') && !five.some((l) => l.includes('〔命令〕') && l.includes('放在'))],
  ['段印它那一整句，命令排在它所在的段下面', () => { const i = five.findIndex((l) => l.includes('〔段〕') && l.includes('g-1.2')), j = five.findIndex((l) => l.includes('〔命令〕') && l.includes('c-6')); return i > 0 && j > i && five[i].includes('记下的每一次服务，都由财务生成一行申报，报送政府。') && !five.slice(i + 1, j).some((l) => l.includes('〔段〕')) }],
  ['搬家的单子一个文件一行，和页面上的一样多', () => { const i = two.findIndex((l) => l.startsWith('--- 搬家的单子')), j = two.findIndex((l) => l.startsWith('--- 现有的代码')); return two[i].includes(g2.moves.length + ' 个文件') && two.slice(i + 1, j).filter((l) => l.includes(' → ')).length === g2.moves.length && has(two, 'ParticipantFile：src/participant-file/participant-file.ts → participant-file-and-funds/domain/aggregates/participant-file/') }],
  ['现有的代码一个文件一行，认不出的、基础设施都标着，带着对照里的说明', () => { const j = two.findIndex((l) => l.startsWith('--- 现有的代码')); return two.slice(j + 1).filter((l) => l.startsWith('src/')).length === g2.csum.files && has(two, 'src/participant-file/copay-rate.ts', '〔认不出〕', '自付比例') && has(two, 'src/app.ts', '〔基础设施，不看〕') && has(two, 'src/fund/fund.test.ts', '测试', '〔认出来了〕') }],
  ['命令行：印得出来，退出码 0', () => { const r = run(SAMPLE, '样例系统', 'g2'); return r.status === 0 && r.stdout.includes('--- 目标代码结构') && r.stdout.trim().split('\n').length === two.length - 1 }],
  ['命令行：不写工作区、上下文不在、主题不在，都说一句、退出码 1', () => { const a = run(), b = run(SAMPLE, '没有的'), c = run(SAMPLE, '样例系统', 'g9'); return a.status === 1 && a.stdout.includes('用法') && b.status === 1 && b.stderr.includes('没有的') && c.status === 1 && c.stderr.includes('g9') && c.stderr.includes('g2') }],
  ['只读：印完样板里的文件一个没动', () => { const fs = require('fs'), f = path.join(SAMPLE, '上下文', '样例系统', '代码', '对照.json'), a = fs.statSync(f).mtimeMs; render(SAMPLE); return fs.statSync(f).mtimeMs === a }],
]
let bad = 0
for (const [name, f] of cases) { let ok = false; try { ok = f() } catch (e) { console.log('  出错：' + e.message) } if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + name) }
console.log(bad ? bad + ' 条不过' : cases.length + ' 条，全过')
process.exit(bad ? 1 : 0)
