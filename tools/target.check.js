// tools/target.js 的检查：对着样板印一遍，看印出来的和「架构与代码」页的数据是同一份。
// 样板的上下文「样例系统」分四个模块：「参与者档案」「她名下的钱」「服务与申报」写了业务，「系统名录」只在全局图上留了框。
// 用法：node tools/target.check.js   （全过退出码 0；有不过的退出码 1）
const path = require('path'), fs = require('fs'), os = require('os')
const { copyDir } = require('../lib/copy.js')   // 不用 fs.cpSync：Windows 上有的 node 版本拿它复制带中文的路径会直接退出
const { spawnSync } = require('child_process')
const ROOT = path.join(__dirname, '..'), SAMPLE = path.join(ROOT, 'sample')
const { render } = require('./target.js')
const { pageData } = require(path.join(ROOT, 'lib', 'project.js'))
const CX = '样例系统', FUND = '她名下的钱', CLAIM = '服务与申报'
const T = pageData(SAMPLE, '架构与代码').TARGET[CX]
const fundT = T.themes.find((t) => t.id === FUND), claimT = T.themes.find((t) => t.id === CLAIM)
const all = render(SAMPLE).lines, fund = render(SAMPLE, CX, FUND).lines, claim = render(SAMPLE, CX, CLAIM).lines
const has = (lines, ...parts) => lines.some((l) => parts.every((p) => l.includes(p)))
const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, 'target.js'), ...args], { encoding: 'utf8' })
// 拿样板的一份副本改一处再印：f 改这份副本，回印出来的行
function withCopy(change, ...args) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'target-check-'))
  try { copyDir(SAMPLE, tmp); change(tmp); return render(tmp, ...args).lines } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}
const editJson = (f, change) => { const d = JSON.parse(fs.readFileSync(f, 'utf8')); change(d); fs.writeFileSync(f, JSON.stringify(d, null, 2)) }

const cases = [
  ['不写上下文和模块：样板里写了业务的三个模块都印，只留了框的不印', () => all.filter((l) => l.startsWith('===== ')).length === 3 && !has(all, '=====', '系统名录')],
  ['只印点名的那个模块', () => fund.filter((l) => l.startsWith('===== ')).length === 1 && has(fund, '=====', FUND) && !has(fund, '=====', CLAIM)],
  ['顶上数着目标里要有几样，分开数这个模块的和共享内核的，和页面的数据一样', () => has(fund, '目标里要有 ' + fundT.sum.units + ' 样（这个模块的 ' + fundT.sum.mine + ' 样，共享内核的 ' + fundT.sum.kernel + ' 样）') && has(claim, '目标里要有 ' + claimT.sum.units + ' 样')],
  ['目标里算作一样的，一样一行，一样不少', () => { const kinds = Object.keys(fundT.sum.byKind); return fund.filter((l) => kinds.some((k) => l.trimStart().startsWith('〔' + k + '〕'))).length === fundT.sum.units }],
  ['从 src/ 印起：共享内核在 shared-kernel/，模块在 modules/ 下面一个模块一个文件夹，「放在」后面的文件夹从 src/ 算起', () => { const i = fund.findIndex((l) => l === 'src/'), j = fund.findIndex((l) => l.trim() === 'shared-kernel/'), k = fund.findIndex((l) => l.trim() === 'modules/'); return i > 0 && j > i && k > j && has(fund, '她名下的钱/ = fund', '放在 modules/fund/') }],
  ['共享内核的概念印在 shared-kernel/ 下面，每个模块印的都一样；样板还没有共享内核的名字文件，标「没起名」', () => { const sk = (ls) => { const i = ls.findIndex((l) => l.trim() === 'shared-kernel/'), j = ls.findIndex((l) => l.trim() === 'modules/'); return ls.slice(i, j).join('\n') }; return sk(fund) === sk(claim) && has(fund, '〔共享内核的概念〕My Aged Care 编号（没起名）') }],
  ['对外的口排在模块文件夹的最上面，下面列对外提供的命令和查询', () => { const i = fund.findIndex((l) => l.includes('〔对外的入口〕对外的口 = Application')); return i > 0 && fund[i].includes('放在 modules/fund/') && fund[i + 1].includes('〔对外提供的〕把分到的钱落到她名下的基金账户上 c-5') && fund[i + 1].includes('对外提供的命令') && fund[i + 2].includes('〔对外提供的〕查一行申报行扣过款没有 q-6') && has(claim, '〔对外提供的〕查一行申报行是否已通过政府审核 q-3') }],
  ['端口照对着的那一个模块排，下面是向它查的、叫它办的；adapters/ 只留一行，不往下排', () => { const i = fund.findIndex((l) => l.includes('〔端口〕服务与申报')); return i > 0 && fund[i + 1].includes('〔方法〕查：查一行申报行是否已通过政府审核') && has(claim, '〔端口〕她名下的钱') && has(fund, 'adapters/', '由软件工程师照规范定') }],
  ['一行里有种类、业务里的名字、号、英文名、该放的文件夹、状态', () => has(fund, '〔命令〕照申报行从基金账户扣款 c-4 = DeductFundForClaimLine', '放在 modules/fund/application/fund-deduction-and-balance/commands/', '〔代码里没有〕')],
  ['应用层照事项分，没有主题那一层：事项的文件夹直接在 application/ 下面', () => has(fund, '〔事项〕资金的扣除与余额查询 g-2 = fund-deduction-and-balance', '放在 modules/fund/application/fund-deduction-and-balance/') && !has(fund, '〔主题〕') && !has(fund, '〔别的主题〕')],
  ['成员只印这个模块自己的：别的模块的成员不印，指着别的模块的属性写出是哪个模块的', () => has(fund, '〔聚合根〕基金账户 = FundAccount') && !has(fund, '〔聚合根〕参与者档案') && !has(fund, '〔聚合根〕申报行') && has(fund, '哪位老人名下的 = participantId  〔指着 参与者档案 / 参与者档案〕') && has(fund, '申报行（没起名）  〔指着 服务与申报 / 申报行〕')],
  ['聚合根下面印「属性/」「方法/」两组', () => { const i = fund.findIndex((l) => l.includes('〔聚合根〕基金账户 = FundAccount')); return i > 0 && fund[i + 1].trim() === '属性/' && fund.slice(i, i + 12).some((l) => l.trim() === '方法/') }],
  ['属性一行：业务里的名字 = 英文名，后面是它指着谁或者它是哪一种属性；指着共享内核的概念的也写出来', () => has(fund, '余额 = balance  〔业务属性〕') && has(fund, '服务类型 = serviceType  〔指着 系统名录 / 服务类型〕') && has(claim, '老人的编号 = agedCareId  〔业务属性，共享内核的「My Aged Care 编号」〕')],
  ['方法一行：名字 号 = 英文名（入参的中文）不成立时抛的错误', () => has(fund, '扣 b-7 = deduct（金额；服务类型）  不成立时抛 ServiceTypeMismatch、InsufficientFundBalance') && has(fund, '开立 b-6 = open（哪位老人；哪一笔基金、对着哪一类服务；这一次分到多少钱）')],
  ['领域服务下面印它的方法，名字不重复印', () => { const j = fund.findIndex((l) => l.includes('〔领域服务〕把分到的钱开进或者补进她名下的基金账户 ds-1 = FundAllocation')); return j > 0 && fund[j + 1].trim() === '方法/' && fund[j + 2].trim() === 'ds-1 = allocate（要开的几个账户；这一次分到多少钱；基金账户）' }],
  ['照对照的 has 核：缺的标「代码里没有」，代码里名字不一样的标出来，代码里多的列在最后', () => has(fund, '她名下的基金 = fund  〔业务属性〕  〔代码里没有〕') && has(fund, '哪位老人名下的 = participantId', '〔代码里叫 myAgedCareId〕') && !has(fund, '扣 b-7 = deduct', '〔代码里没有〕') && has(fund, '代码里多的：属性 accounts（src/fund/fund.ts）')],
  ['对着它的文件有没写 has 的：说一句还没有核，缺的不标', () => {
    const ls = withCopy((tmp) => editJson(path.join(tmp, '上下文', CX, '代码', '对照', FUND + '.json'), (m) => { delete m.files.find((x) => x.path === 'src/fund/fund-account.ts').has }), CX, FUND)
    return has(ls, '对照里 src/fund/fund-account.ts 没有写 has，这个类里的属性和方法还没有核') && !has(ls, '她名下的基金 = fund', '〔代码里没有〕') && !has(ls, '代码里多的：属性 accounts')
  }],
  ['没起名的标「没起名」，不写放在哪；散在几处的写出几处，位置不对的也标着', () => has(fund, '〔聚合根〕扣款记录（没起名）') && has(fund, '金额（没起名）  〔业务属性〕') && !fund.some((l) => l.includes('〔命令〕把分到的钱落到她名下的基金账户上 c-5（没起名）') && l.includes('放在')) && has(fund, '〔聚合根〕基金账户', '〔散在 2 处〕') && has(fund, '〔仓储接口〕基金账户 的仓储 = FundAccountRepository', '〔对上了，位置不对〕')],
  ['段印它的名字，命令排在它所在的段下面', () => { const i = claim.findIndex((l) => l.includes('〔段〕申报 g-1.2')), j = claim.findIndex((l) => l.includes('〔命令〕') && l.includes('c-6')); return i > 0 && j > i && !claim.slice(i + 1, j).some((l) => l.includes('〔段〕')) }],
  ['行为产生的事件排在这个模块的 domain/events/ 下面', () => has(claim, '〔事件〕申报行已报送 de-5', '领域核心的事件')],
  ['搬家的单子一个文件一行，和页面上的一样多', () => { const i = fund.findIndex((l) => l.startsWith('--- 搬家的单子')), j = fund.findIndex((l) => l.startsWith('--- 现有的代码')); return fund[i].includes(fundT.moves.length + ' 个文件') && fund.slice(i + 1, j).filter((l) => l.includes(' → ')).length === fundT.moves.length && has(fund, 'FundAccountRepository：src/fund/fund-repository.ts → modules/fund/domain/aggregates/fund-account/') }],
  ['现有的代码照这个模块的对照（代码/对照/<模块>.json）一个文件一行，认不出的、基础设施都标着，带着对照里的说明', () => { const j = fund.findIndex((l) => l.startsWith('--- 现有的代码')); return fund.slice(j + 1).filter((l) => l.startsWith('src/')).length === fundT.csum.files && has(fund, 'src/fund/events.ts', '〔认不出〕', '3 个事件') && has(fund, 'src/fund/in-memory-fund-repository.ts', '〔基础设施，不看〕') && has(fund, 'src/fund/fund.test.ts', '测试', '〔认出来了〕') }],
  ['还没有对照文件的模块：照样印目标，不标代码里有没有', () => !claim.some((l) => l.includes('〔代码里没有〕')) && has(claim, '〔聚合根〕申报行 = ClaimLine')],
  ['命令行：印得出来，退出码 0', () => { const r = run(SAMPLE, CX, FUND); return r.status === 0 && r.stdout.includes('--- 目标代码结构') && r.stdout.trim().split('\n').length === fund.length - 1 }],
  ['命令行：不写工作区、上下文不在、模块不在、模块只留了框，都说一句、退出码 1', () => { const a = run(), b = run(SAMPLE, '没有的'), c = run(SAMPLE, CX, '没有的模块'), d = run(SAMPLE, CX, '系统名录'); return a.status === 1 && a.stdout.includes('用法') && b.status === 1 && b.stderr.includes('没有的') && c.status === 1 && c.stderr.includes('没有的模块') && c.stderr.includes(FUND) && d.status === 1 && d.stderr.includes('系统名录') }],
  ['还是主题的摆法的工作区：不照旧的读，说要先搬成模块，退出码 1', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'target-check-old-'))
    try {
      fs.writeFileSync(path.join(tmp, '项目.json'), JSON.stringify({ name: '旧的', contexts: [{ id: 'c1', name: '后台' }] }))
      fs.mkdirSync(path.join(tmp, '上下文', '后台', '业务', '问题', 'g1'), { recursive: true })
      const r = run(tmp, '后台')
      return r.status === 1 && r.stderr.includes('先搬成模块') && !r.stderr.includes('    at ')
    } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  }],
  ['同一个错误由一个事项里两段的命令发出：只印一次，排在事项那一层，说明是哪几处发出的', () => {
    const ls = withCopy((tmp) => editJson(path.join(tmp, '上下文', CX, '业务', '模块', CLAIM, '答案', '应用层.json'), (d) => { for (const id of ['c-1', 'c-6']) d.commands.find((c) => c.id === id).steps.push({ kind: '规则的检查', rule: '这位老人这个月已经结过账。', error: '这个月已经结账' }) }), CX, CLAIM)
    const hit = ls.filter((l) => l.includes('〔错误〕这个月已经结账'))
    const i = ls.findIndex((l) => l.includes('〔事项〕') && l.includes('g-1')), j = ls.indexOf(hit[0]), k = ls.findIndex((l) => l.includes('〔段〕') && l.includes('g-1.1'))
    return hit.length === 1 && hit[0].includes('c-1、c-6 都发出这个错误') && j > i && ls[j].search(/\S/) === ls[k].search(/\S/) + 2
  }],
  // 照一个派活的单位印（软件工程师照段写代码时看）
  ['照派活的单位印：没有分段的事项，只印它的命令、查询和它们用到的成员、领域服务、错误，别的事项的不印', () => { const ls = render(SAMPLE, CX, FUND, 'g-2').lines; return has(ls, '=====', FUND, '› 资金的扣除与余额查询（样例系统/她名下的钱/g-2）') && has(ls, '〔命令〕照申报行从基金账户扣款 c-4') && has(ls, '〔查询〕查看基金账户还能用多少 q-5') && has(ls, '〔聚合根〕基金账户') && has(ls, '扣 b-7 = deduct') && has(ls, '〔领域服务〕照一行审核通过的申报行扣一次款并留下记录 ds-2') && !has(ls, '〔命令〕把分到的钱落到她名下的基金账户上') && !has(ls, '〔事项〕分到的资金入账') && /^这个派活的单位还有 \d+ 样没起名。$/.test(ls.at(-1)) }],
  ['照派活的单位印：属性照整个类印，方法只印这个单位调用到的，说一句这个类一共几个', () => { const ls = render(SAMPLE, CX, FUND, 'g-2').lines; return has(ls, '方法/（只列这个派活的单位调用到的 1 个；这个类一共 3 个，别的由别的派活的单位写）') && has(ls, '扣 b-7 = deduct') && !has(ls, '开立 b-6') && !has(ls, '补足额度 b-8') && has(ls, '她名下的基金 = fund') && has(ls, '余额 = balance') }],
  ['照派活的单位印：一段只印这一段文件夹里的；用到的成员带着它指着的共享内核的概念', () => { const ls = render(SAMPLE, CX, CLAIM, 'g-1.2').lines; return has(ls, '›', '（样例系统/服务与申报/g-1.2）') && has(ls, '〔命令〕', 'c-6') && !has(ls, '〔命令〕', 'c-1 ') && !has(ls, '〔段〕', 'g-1.1') && has(ls, '〔聚合根〕申报行 = ClaimLine') && has(ls, '生成并报送 b-15 = submit') && has(ls, '〔共享内核的概念〕My Aged Care 编号') && has(ls, '服务与申报/ = service-and-claim') }],
  ['照派活的单位印：号不是派活的单位、只写了号没写模块，都说一句、退出码 1，列出这个模块里有哪几个', () => { const a = run(SAMPLE, CX, CLAIM, 'g-1.1.1'), b = run(SAMPLE, CX, '', 'g-1'); return a.status === 1 && a.stderr.includes('g-1.1.1') && a.stderr.includes('样例系统/服务与申报/g-1.2') && a.stderr.includes('样例系统/服务与申报/g-2') && b.status === 1 && b.stderr.includes('模块') }],
  ['只读：印完样板里的文件一个没动', () => { const f = path.join(SAMPLE, '上下文', CX, '代码', '对照', FUND + '.json'), a = fs.statSync(f).mtimeMs; render(SAMPLE); return fs.statSync(f).mtimeMs === a }],
]
// ---------- 直接调 lib/target.js：目标代码结构、名字文件的检查、对照的连线和检查算得对不对 ----------
// 用例拿样板三个模块合成的那一份现改一处再算（不动样板的文件）；类里的属性和方法、对照的 has 另拿一份照费用报销编的小模块
const P = require(path.join(ROOT, 'lib', 'project.js'))
const { KERNEL, targetOf, checkNames, checkKernelNames, linkCode, checkMap, unitsByName } = require(path.join(ROOT, 'lib', 'target.js'))
const FILING = '参与者档案'
const CXDIR = path.join(SAMPLE, '上下文', CX), BIZDIR = path.join(CXDIR, '业务')
const clone = (x) => JSON.parse(JSON.stringify(x))
const RAW = Object.fromEntries(P.modules(BIZDIR).map((m) => [m.module, m.data])), RAWNAMES = P.namesIn(CXDIR, Object.keys(RAW)), CTX = P.ctxOf(CX, BIZDIR)
// 一个模块合成的那一份、交给 targetOf 的那一份名字（{ own, kernel, others }），都是副本，用例里随便改
const biz = (m) => clone(RAW[m]), namesOf = (m) => clone(P.namesFor(RAWNAMES, m))
const ids = (n, out = new Map()) => { out.set(n.id, n); n.kids.forEach((k) => ids(k, out)); return out }
const midOf = (t, names) => ids(targetOf(t, names, CTX).mid)
const tree = (m) => targetOf(biz(m), namesOf(m), CTX)
const linked = (m) => { const T = tree(m); return { T, M: ids(T.mid), ...linkCode(T, P.codeMap(CXDIR, m), P.codeMap(CXDIR, '全局')) } }
const pair = (links, a, b) => links.some((l) => l[0] === a && l[1] === b)
const feat0 = (t, id) => [...(t.commands ?? []), ...(t.queries ?? [])].find((c) => c.id === id)
const goalIn = (t, id) => { let hit = null; (function w(l) { for (const g of l ?? []) { if (g.id === id) hit = g; w(g['sub-goals']) } })(t.goals); return hit }
const beh = (t, member, id) => t.members.find((x) => x.name === member).behaviors.find((b) => b.id === id)
const labelsOf = (M, kind) => [...M.values()].filter((n) => n.kind === kind).map((n) => n.label)
const check = (kind, rule, error) => ({ kind: '规则的检查', rule, short: rule, error })
// 「服务与申报」的名字文件里应用层还没有起名：用例里临时给它起几个，看段的文件夹怎么算
const CLAIM_NAMES = (more = {}) => { const n = namesOf(CLAIM); Object.assign(n.own, { items: { 'g-1': 'service-claim', 'g-2': 'care-management' }, stages: { 'g-1.1': 'recording', 'g-1.2': 'claiming', 'g-1.3': 'review' }, features: { 'c-6': 'SubmitClaimLines', 'c-5': 'RecordCareManagement' } }, more); return n }
// 「服务与申报」里几条命令发出同一个错误：c-1、c-2 在段 g-1.1，c-6 在段 g-1.2，c-5 在另一个事项 g-2
const CLOSED = '这个月已经结账'
const CLAIM_SHARED = (who) => { const t = biz(CLAIM); for (const id of who) feat0(t, id).steps.push(check('规则的检查', '这位老人这个月已经结过账。', CLOSED)); return t }
// 「她名下的钱」的两项领域服务都发出同一个错误，约束 g-2.1/c1 改由 ds-1 新加的那一步守
const FROZEN = '基金账户已经冻结'
const FUND_SHARED = () => { const t = biz(FUND); for (const s of t.services) s.steps.unshift(check('规则的检查', '冻结了的基金账户不能动。', FROZEN)); t.mapping.constraints.find((x) => x.constraint === 'g-2.1/c1').rule = { in: 'ds-1', step: 1 }; return t }
// 照费用报销编的小模块「报销」：一个成员「报销单」（装着值对象「费用明细」），一项领域服务「交一张报销单」
const BX = () => ({
  module: '报销', title: '报销', goals: [], mapping: {}, commands: [], queries: [], handlers: [], events: [],
  members: [{
    name: '报销单',
    attrs: [{ name: '申请人', class: '外部成员索引', to: { module: '员工', title: '员工' } }, { name: '报销事由', class: '业务属性' }, { name: '状态', class: '状态', values: ['草稿', '已提交', '已退回'] }, { name: '费用明细', class: '业务概念', many: true }],
    children: [{ name: '费用明细', kind: '值对象', many: true, attrs: [{ name: '金额', class: '业务属性' }, { name: '发票号', class: '业务属性' }] }],
    behaviors: [
      { id: 'b-1', name: '提交', kind: '修改的行为', in: [{ name: '报销事由' }, { name: '费用明细' }], steps: [{ kind: '规则的检查', rule: '报销事由要写。', error: '报销事由没写' }, '记成已提交'] },
      { id: 'b-2', name: '退回', kind: '修改的行为', in: [{ name: '退回的原因' }], steps: ['记成已退回'] },
    ],
  }],
  services: [{ id: 'ds-1', name: '交一张报销单', in: [{ name: '报销单' }, { name: '这位员工交过的报销单' }], steps: [{ kind: '规则的检查', rule: '同一张发票只报一次。', error: '这张发票已经报销过' }, { kind: '调用行为', ref: 'b-1' }] }],
})
const BXN = () => ({ kernel: null, others: {}, own: {
  module: 'expense-claim',
  members: { 报销单: { name: 'ExpenseClaim', attrs: { 申请人: 'applicantId', 报销事由: 'reason', 状态: 'status', 费用明细: 'lines', '费用明细-金额': 'amount', '费用明细-发票号': 'invoiceNo' }, behaviors: { 'b-1': 'submit', 'b-2': 'returnToApplicant' }, children: { 费用明细: 'ExpenseLine' }, errors: { 报销事由没写: 'ReasonMissing' } } },
  services: { 'ds-1': { name: 'ExpenseClaimSubmission', method: 'submit', errors: { 这张发票已经报销过: 'InvoiceAlreadyClaimed' } } },
} })
// 对照：报销单散在两个文件里；一个文件对着值对象和领域服务两个类，每一项写 of；测试文件、仓储不写 has
const BXMAP = () => ({ files: [
  { path: 'src/modules/expense-claim/expense-claim.ts', is: [{ name: 'ExpenseClaim' }], has: { attrs: [{ code: 'applicantId', is: '申请人' }, { code: 'reason', is: '报销事由' }, { code: 'state', is: '状态' }, { code: 'createdBy' }], methods: [{ code: 'submit', is: 'b-1' }] } },
  { path: 'src/modules/expense-claim/send-back.ts', is: [{ name: 'ExpenseClaim' }], has: { methods: [{ code: 'sendBack', is: 'b-2' }] } },
  { path: 'src/modules/expense-claim/expense-line.ts', is: [{ name: 'ExpenseLine' }, { name: 'ExpenseClaimSubmission' }], has: { attrs: [{ code: 'amount', is: '金额', of: 'ExpenseLine' }], methods: [{ code: 'submit', is: 'ds-1', of: 'ExpenseClaimSubmission' }, { code: 'checkInvoice', of: 'ExpenseClaimSubmission' }] } },
  { path: 'src/modules/expense-claim/expense-claim.test.ts', is: [{ name: 'ExpenseClaim' }] },
  { path: 'src/modules/expense-claim/expense-claim-repository.ts', is: [{ name: 'ExpenseClaimRepository' }] },
] })
const BXT = () => targetOf(BX(), BXN())
const BXUNITS = () => unitsByName(BXT().mid, '报销')
// 样板三份对照里的英文名能指的那几样
const unitsFor = (m) => unitsByName(tree(m).mid, m)

const libCases = [
  // ----- 目标代码结构：数、连线 -----
  ['lib：「她名下的钱」的目标里 19 样（这个模块的 18 样，共享内核的 1 样）；两个聚合根、两个仓储；模块的文件夹叫 fund', () => { const T = tree(FUND), M = ids(T.mid); return T.sum.units === 19 && T.sum.mine === 18 && T.sum.kernel === 1 && T.sum.byKind['聚合根'] === 2 && T.sum.byKind['仓储接口'] === 2 && M.get('mod').en === 'fund' && [...M.values()].filter((n) => n.kind === '聚合根' && n.label === '基金账户').length === 1 }],
  ['lib：样板三个模块，左边每一句最下面都落到了行为、属性、约束或者叫别的模块办的那一步', () => [FILING, FUND, CLAIM].every((m) => tree(m).sum.loose === 0)],
  ['lib：错误的名字用规则的检查上写的 error；同一个聚合里两个行为发出同名的错误只出一次', () => { const t = biz(FUND); beh(t, '基金账户', 'b-8').steps.unshift(check('规则的检查', '余额不够。', '基金账户余额不足')); const M = midOf(t, namesOf(FUND)); return labelsOf(ids(tree(FUND).mid), '错误').includes('基金账户余额不足') && labelsOf(M, '错误').filter((x) => x === '基金账户余额不足').length === 1 && M.get('errs:基金账户').kids.length === 2 }],
  ['lib：命令上的检查发出的错误归应用层它所在的文件夹', () => { const M = ids(tree(FILING).mid); return M.get('item:g-1:错误').kids.some((k) => k.label === '这个编号已经有参与者档案') && M.get('err:app/item:g-1:这个编号已经有参与者档案').path === 'modules/participant-file/application/registration-and-allocation/errors/' }],
  ['lib：拦下的约束连到那一步检查发出的错误', () => pair(tree(FUND).links, 'con:g-2.1.3.1/c2', 'err:agg/基金账户:基金账户余额不足') && pair(tree(FUND).links, 'con:g-2.1/c1', 'err:svc/ds-2:申报行没有通过政府审核') && pair(tree(FILING).links, 'con:g-1.1/c1', 'err:app/item:g-1:这个编号已经有参与者档案')],
  ['lib：最下面的行为连到聚合根，落在子概念上的属性连到那个值对象', () => { const L = tree(FILING).links; return pair(L, 'act:g-1.1.1', 'root:参与者档案') && L.some((l) => l[0].startsWith('fact:g-3.1#') && l[1] === 'kid:参与者档案/批到的分级和路径') }],
  ['lib：事项、段、命令、领域服务都连上了', () => { const a = tree(FUND).links, c = tree(CLAIM).links; return pair(a, 'goal:g-2', 'item:g-2') && pair(a, 'goal:g-2.1', 'feat:c-4') && pair(a, 'goal:g-2.1.3', 'svc:ds-2') && pair(c, 'goal:g-1.3', 'stage:g-1.3') && pair(c, 'goal:g-1.2', 'stage:g-1.2') && pair(c, 'goal:g-1.2', 'feat:c-6') }],
  ['lib：叫别的模块办的那一步连到对着它的端口', () => pair(tree(FILING).links, 'ext:g-1.2.5', 'port:' + FUND)],
  // ----- 应用层：事项一层、段一层 -----
  ['lib：应用层事项一层、段一层：每一段都有文件夹；命令、查询排在它那一句所在的段下面', () => { const M = ids(tree(CLAIM).mid), st = M.get('item:g-1').kids.filter((k) => k.kind === '段'); return st.map((k) => k.code).join() === 'g-1.1,g-1.2,g-1.3' && M.get('stage:g-1.2:命令').kids.some((k) => k.code === 'c-6') && M.get('stage:g-1.2:查询').kids.some((k) => k.code === 'q-1') }],
  ['lib：没有分段的事项，命令、查询直接放在事项下面；没有「事项自己的路线」这一层', () => { const M = ids(tree(CLAIM).mid); return M.get('item:g-2').kids.every((k) => k.kind === '夹') && M.get('item:g-2:命令').kids.some((k) => k.code === 'c-5') && ![...M.values()].some((n) => n.kind === '流程' || n.id.startsWith('flow:')) }],
  ['lib：段里面再分的路线不另起文件夹，它下面的命令归它所在的段', () => { const M = ids(tree(CLAIM).mid); return !M.has('stage:g-1.1.2.1') && ['c-1', 'c-2', 'c-3'].every((c) => M.get('stage:g-1.1:命令').kids.some((k) => k.code === c)) && M.get('stage:g-1.3:命令').kids.some((k) => k.code === 'c-7') && M.get('stage:g-1.3:查询').kids.some((k) => k.code === 'q-6') }],
  ['lib：段的那一行写段的名字；没写名字的是它那一整句，不截成头 16 个字', () => { const t = biz(CLAIM); delete goalIn(t, 'g-1.3').name; const d = goalIn(t, 'g-1.3').desc; return ids(tree(CLAIM).mid).get('stage:g-1.3').label === '审核' && d.length > 30 && midOf(t, namesOf(CLAIM)).get('stage:g-1.3').label === d }],
  ['lib：事项下面既有段又有直接挂着的步骤：不在哪一段里的命令直接放在事项下面', () => { const t = biz(CLAIM); delete goalIn(t, 'g-1.2').stage; const M = midOf(t, namesOf(CLAIM)); return !M.has('stage:g-1.2') && M.get('item:g-1:命令').kids.some((k) => k.code === 'c-6') && M.get('item:g-1').kids.filter((k) => k.kind === '段').length === 2 }],
  ['lib：段里面再分的段不另起文件夹，它下面的命令归事项下面的那一段', () => { const t = biz(CLAIM); goalIn(t, 'g-1.1.1').stage = true; const M = midOf(t, namesOf(CLAIM)); return !M.has('stage:g-1.1.1') && M.get('stage:g-1.1:命令').kids.some((k) => k.code === 'c-1') }],
  ['lib：段的文件夹名写在名字文件的 stages 里：命令放在 modules/<模块>/application/<事项>/<段>/commands/，没有分段的事项直接是 <事项>/commands/', () => { const M = midOf(biz(CLAIM), CLAIM_NAMES()); return M.get('stage:g-1.2').en === 'claiming' && M.get('stage:g-1.2').path === 'modules/service-and-claim/application/service-claim/claiming/' && M.get('feat:c-6').path === 'modules/service-and-claim/application/service-claim/claiming/commands/' && M.get('feat:c-5').path === 'modules/service-and-claim/application/care-management/commands/' }],
  // ----- 错误排在哪一层 -----
  ['lib：同一个错误由两项领域服务发出：只排一次，排在领域服务那一层的 errors 下，带一句是哪几处发出的；两项领域服务下面不再各排一个', () => { const n = namesOf(FUND); n.own.services['ds-1'].errors = { [FROZEN]: 'FundAccountFrozen' }; const M = midOf(FUND_SHARED(), n), e = M.get('err:svcs:' + FROZEN); return !!e && e.path === 'modules/fund/domain/services/errors/' && e.en === 'FundAccountFrozen' && e.note.includes('ds-1、ds-2') && M.get('errs:svcs').kids.length === 1 && !M.has('errs:svc/ds-1') && [...M.values()].filter((x) => x.label === FROZEN).length === 1 }],
  ['lib：几处共用的那个错误，守约束的线连到它', () => pair(targetOf(FUND_SHARED(), namesOf(FUND), CTX).links, 'con:g-2.1/c1', 'err:svcs:' + FROZEN)],
  ['lib：跨了事项的命令发出同一个错误：排在应用层那一层的 errors 下（application/errors/），事项和段下面都没有', () => { const M = midOf(CLAIM_SHARED(['c-1', 'c-5']), CLAIM_NAMES({ errors: { [CLOSED]: 'MonthAlreadyClosed' } })), e = M.get('err:app:' + CLOSED); return !!e && M.get('errs:app').kids.length === 1 && M.get('appl').kids.includes(M.get('errs:app')) && e.path === 'modules/service-and-claim/application/errors/' && e.en === 'MonthAlreadyClosed' && e.note.includes('c-1、c-5') && !M.has('item:g-1:错误') && !M.has('item:g-2:错误') && !M.has('stage:g-1.1:错误') }],
  ['lib：只由一处发出的排在那一处下面；同一段里两条命令发出的也只在那一段下面，不带「几处发出」的说明', () => { const M = midOf(CLAIM_SHARED(['c-1', 'c-2']), namesOf(CLAIM)); return M.get('stage:g-1.1:错误')?.kids.length === 1 && !M.has('item:g-1:错误') && !M.has('errs:app') && !M.get('err:app/stage:g-1.1:' + CLOSED).note }],
  ['lib：领域层和应用层都发出的，排在领域层里：一个成员和一条命令都发出的，排在那个聚合下面', () => { const t = biz(FUND); feat0(t, 'c-4').steps.push(check('规则的检查', '余额不够。', '基金账户余额不足')); const M = midOf(t, namesOf(FUND)), e = M.get('err:agg/基金账户:基金账户余额不足'); return !!e && e.path === 'modules/fund/domain/aggregates/fund-account/errors/' && e.en === 'InsufficientFundBalance' && ![...M.values()].some((n) => n.id.startsWith('err:app') && n.label === '基金账户余额不足') }],
  ['lib：几个成员的行为发出同一个错误：排在聚合那一层的 errors 下（domain/aggregates/errors/），各个聚合下面没有', () => { const t = biz(FUND); for (const [m, b] of [['基金账户', 'b-7'], ['扣款记录', 'b-9']]) beh(t, m, b).steps.push(check('规则的检查', '冻结了的不能动。', FROZEN)); const n = namesOf(FUND); n.own.members['基金账户'].errors[FROZEN] = 'FundAccountFrozen'; const M = midOf(t, n), e = M.get('err:aggs:' + FROZEN); return !!e && M.get('errs:aggs').kids.includes(e) && e.path === 'modules/fund/domain/aggregates/errors/' && e.en === 'FundAccountFrozen' && e.note.includes('b-7、b-9') && [...M.values()].filter((x) => x.label === FROZEN).length === 1 }],
  ['lib：成员和领域服务都发出同一个错误：排在领域层那一层的 errors 下（domain/errors/）', () => { const t = biz(FUND); beh(t, '基金账户', 'b-7').steps.push(check('规则的检查', '冻结了的不能动。', FROZEN)); t.services[0].steps.push(check('规则的检查', '冻结了的不能动。', FROZEN)); const n = namesOf(FUND); n.own.services['ds-1'].errors = { [FROZEN]: 'FundAccountFrozen' }; const M = midOf(t, n), e = M.get('err:dom:' + FROZEN); return !!e && M.get('errs:dom').kids.includes(e) && e.path === 'modules/fund/domain/errors/' && e.en === 'FundAccountFrozen' && !M.has('err:aggs:' + FROZEN) && [...M.values()].filter((x) => x.label === FROZEN).length === 1 }],
  ['lib：没写 error 的检查先用整句的头一句顶着，带一句说明', () => { const t = biz(FUND), b = beh(t, '基金账户', 'b-7'), i = b.steps.findIndex((s) => s.error === '基金账户余额不足'); delete b.steps[i].error; const e = midOf(t, namesOf(FUND)).get('err:agg/基金账户:b-7#' + (i + 1)); return i >= 0 && !!e && e.note.includes('还没有写错误的名字') }],
  // ----- 事件、英文名、路径 -----
  ['lib：应用层的事件（命令判断过才有的）也排在 domain/events/，和领域核心的事件在同一个文件夹，名字都起在这个模块的名字文件里', () => { const t = biz(CLAIM); t.events.push({ id: 'e-1', name: '月结单已作废', by: 'c-9' }); const n = CLAIM_NAMES(); n.own.events = { 'e-1': 'StatementVoided', 'de-6': 'ClaimLineApproved' }; const M = midOf(t, n), e = M.get('ev:e-1'), d = M.get('ev:de-6'); return !!e && !e.core && e.en === 'StatementVoided' && e.path === 'modules/service-and-claim/domain/events/' && e.of === CLAIM && d.core && d.en === 'ClaimLineApproved' && d.path === e.path && d.note.includes('领域核心的事件') && !checkNames(t, n, CTX).errs.length }],
  ['lib：类名带种类后缀的，文件夹名不带', () => { const n = namesOf(FUND); n.own.members['基金账户'].name = 'FundAccountAggregateRoot'; const M = midOf(biz(FUND), n); return M.get('root:基金账户').path === 'modules/fund/domain/aggregates/fund-account/' && M.get('repo:基金账户').en === 'FundAccountAggregateRootRepository' }],
  ['lib：聚合根、错误、命令带着英文名和放在哪个文件夹；没起名的标 unnamed；每一行的 of 是这个模块的名字', () => { const T = tree(FUND), M = ids(T.mid); return T.sum.named && T.sum.unnamed === 16 && M.get('root:扣款记录').unnamed && !M.get('root:基金账户').unnamed && M.get('root:基金账户').en === 'FundAccount' && M.get('root:基金账户').path === 'modules/fund/domain/aggregates/fund-account/' && M.get('err:agg/基金账户:基金账户余额不足').path === 'modules/fund/domain/aggregates/fund-account/errors/' && M.get('feat:c-4').path === 'modules/fund/application/fund-deduction-and-balance/commands/' && M.get('root:基金账户').of === FUND && M.get('feat:c-4').of === FUND && M.get('app').path === 'modules/fund/' }],
  ['lib：样板的名字文件沿用现有的代码里的名字：建档叫 register，重复的错误叫 DuplicateParticipant', () => { const M = ids(tree(FILING).mid); return M.get('root:参与者档案').note.includes('register') && M.get('err:app/item:g-1:这个编号已经有参与者档案').en === 'DuplicateParticipant' }],
  ['lib：样板的结构设计里三个模块的文件夹，照各自名字文件的 module 写', () => { const st = JSON.parse(fs.readFileSync(path.join(CXDIR, '代码', '规范', '后端', '结构设计.json'), 'utf8')); return st.modules.length === 3 && st.modules.every((m) => m.dir === RAWNAMES.modules[m.module].module) }],
  ['lib：仓储的名字跟着聚合根，行为的英文名写在聚合根那一行；端口的类名和方法名起在名字文件的 ports 里，放在 modules/<模块>/ports/', () => { const M = ids(tree(FUND).mid), n = namesOf(FILING); n.own.ports = { [FUND]: { name: 'FundPort', methods: { 把分到的钱落到她名下的基金账户上: 'allocateFund' } } }; const p = midOf(biz(FILING), n).get('port:' + FUND); return M.get('repo:基金账户').en === 'FundAccountRepository' && M.get('root:基金账户').note.includes('扣 deduct') && p.en === 'FundPort' && p.path === 'modules/participant-file/ports/' && p.of === FILING && p.kids[0].en === 'allocateFund' && !checkNames(biz(FILING), n, CTX).errs.length && targetOf(biz(FILING), n, CTX).sum.unnamed === 0 }],
  ['lib：还没有名字文件的模块：哪一行都不带英文名和文件夹，sum.named 是 false；共享内核那一份有的，共享内核的概念照样带', () => { const n = { own: null, kernel: { concepts: { 'My Aged Care 编号': { name: 'MyAgedCareId', attrs: { 编号: 'value' } } } }, others: {} }, T = targetOf(biz(CLAIM), n, CTX), M = ids(T.mid); return !T.sum.named && T.sum.namedKernel && T.sum.unnamedKernel === 0 && T.sum.unnamed > 0 && !M.get('root:申报行').en && !M.get('feat:c-6').en && M.get('feat:c-6').unnamed && !M.get('feat:c-6').path && M.get('kc:My Aged Care 编号').en === 'MyAgedCareId' && M.get('kc:My Aged Care 编号').of === KERNEL && M.get('kc:My Aged Care 编号').attrs[0].en === 'value' }],
  // ----- 名字文件的检查 -----
  ['lib：名字文件的检查：样板三个模块的都没有错；每一份只有「还有几样没起名」的一句提醒', () => [FILING, FUND, CLAIM].every((m) => { const r = checkNames(biz(m), namesOf(m), CTX); return !r.errs.length && r.warns.length === 1 && r.warns[0].includes('样没有起英文名') })],
  ['lib：名字文件的检查：还写着 flows 的报错并说换成 stages；还写着 folder 的说没有主题那一层；stages 指着不是事项下面的段的报错；同一个事项下面两段同名报错', () => { const f = CLAIM_NAMES({ flows: { 'g-1': 'x' }, folder: 'service-and-claims' }), a = checkNames(biz(CLAIM), f, CTX).errs.join('\n'); const n = CLAIM_NAMES(); n.own.stages['g-1.1.2.1'] = 'invoices'; n.own.stages['g-1.3'] = 'claiming'; const b = checkNames(biz(CLAIM), n, CTX).errs.join('\n'); return a.includes('flows 这一栏没有了') && a.includes('stages') && a.includes('folder 这一栏没有了') && b.includes('段 g-1.1.2.1 不是事项下面写 stage: true 的那一句') && b.includes('的文件夹都叫 claiming') && !checkNames(biz(CLAIM), CLAIM_NAMES(), CTX).errs.length }],
  ['lib：名字文件：几处共用的错误只在一处起名就够，不算没起名；几处都写了同一个英文名不算重名；写了两个不同的英文名报错', () => { const base = () => { const n = namesOf(FUND); n.own.services['ds-1'].errors = { [FROZEN]: 'FundAccountFrozen' }; return n }; const t = FUND_SHARED(), u0 = targetOf(biz(FUND), namesOf(FUND), CTX).sum.unnamed, a = checkNames(t, base(), CTX), n = base(); n.own.services['ds-2'] = { errors: { [FROZEN]: 'FundAccountFrozen' } }; const b = checkNames(t, n, CTX).errs.filter((e) => e.includes(FROZEN)); n.own.services['ds-2'].errors[FROZEN] = 'AccountIsFrozen'; const c = checkNames(t, n, CTX).errs.join(' '); return !a.errs.length && targetOf(t, base(), CTX).sum.unnamed === u0 && !b.length && c.includes('起了两个英文名') && c.includes('FundAccountFrozen、AccountIsFrozen') }],
  ['lib：名字文件的检查：共享内核的 concepts 写在模块那一份报错；一个模块里两个类重名报错；两个模块的 module 一样报错；不认识的键报错', () => { const n = namesOf(FUND); n.own.concepts = {}; n.own.features['q-5'] = 'FundAccount'; n.own.module = 'participant-file'; n.own.topics = {}; const e = checkNames(biz(FUND), n, CTX).errs.join('\n'); return e.includes('concepts 不写在这一份') && e.includes('都叫 FundAccount') && e.includes('一个系统里类的名字不重') && e.includes('module「participant-file」和模块「' + FILING + '」的一样') && e.includes('不认识的键「topics」') }],
  ['lib：名字文件的检查：类的名字在一个系统里不重：和别的模块起的类名一样、和共享内核的概念的类名一样都报错；对外的口 Application 每个模块都有，不算', () => { const n = namesOf(FUND), other = Object.values(n.others[FILING].members)[0].name, kn = 'CareId'; n.kernel = { concepts: { 'My Aged Care 编号': { name: kn } } }; const ok = !checkNames(biz(FUND), n, CTX).errs.length; n.own.features['q-5'] = other; const a = checkNames(biz(FUND), n, CTX).errs.join('\n'); n.own.features['q-5'] = kn; const b = checkNames(biz(FUND), n, CTX).errs.join('\n'); return ok && a.includes('和模块「' + FILING + '」的') && a.includes('都叫 ' + other) && a.includes('一个系统里类的名字不重') && b.includes('和共享内核的概念') && b.includes('都叫 ' + kn) }],
  ['lib：名字文件的检查：指着没有的行为、事件、命令，类名小写，文件夹名带大写，行为的名字大写，都报错', () => { const n = namesOf(FILING); n.own.members['参与者档案'].behaviors['b-99'] = 'x'; n.own.members['参与者档案'].behaviors['b-1'] = 'Register'; n.own.events['de-1'] = 'agreementSigned'; n.own.events['de-9'] = 'Nope'; n.own.features['c-99'] = 'Nope'; n.own.items['g-1'] = 'Registration'; const e = checkNames(biz(FILING), n, CTX).errs.join('\n'); return e.includes('没有行为 b-99') && e.includes('「agreementSigned」写法不对') && e.includes('事件 de-9 这个模块里没有') && e.includes('命令、查询、响应、定时任务里没有 c-99') && e.includes('文件夹名「Registration」写法不对') && e.includes('的行为「建档」的名字「Register」写法不对') }],
  ['lib：名字文件的检查：少起一样只提醒，数进没起名的', () => { const n = namesOf(FILING), before = checkNames(biz(FILING), n, CTX).warns[0]; delete n.own.features['q-2']; const r = checkNames(biz(FILING), n, CTX); return before.includes('还有 2 样没有起英文名') && !r.errs.length && r.warns.length === 1 && r.warns[0].includes('还有 3 样没有起英文名') }],
  ['lib：名字文件的检查：端口指着这个模块没有去找的对方、端口上没有的那一样，都报错', () => { const n = namesOf(FILING); n.own.ports = { [CLAIM]: { name: 'ClaimPort' }, [FUND]: { name: 'FundPort', methods: { 没有的一样: 'nope' } } }; const e = checkNames(biz(FILING), n, CTX).errs.join('\n'); return e.includes('端口「' + CLAIM + '」：这个模块没有哪一步向它查、叫它办') && e.includes('端口「' + FUND + '」上没有「没有的一样」这一样') }],
  ['lib：共享内核的名字文件的检查：起全了的不报不提醒；没有的概念、没有的属性、写法不对、不认识的键报错；少起的只提醒', () => {
    const good = { concepts: { 'My Aged Care 编号': { name: 'MyAgedCareId', attrs: { 编号: 'value' } } } }, a = checkKernelNames(good, CTX.kernel)
    const bad = { extra: 1, concepts: { 'My Aged Care 编号': { name: 'myAgedCareId', kind: 'x', attrs: { 编号: 'Value', 别的: 'x' } }, 没有的概念: { name: 'Nope' } } }, e = checkKernelNames(bad, CTX.kernel).errs.join('\n')
    const w = checkKernelNames({ concepts: { 'My Aged Care 编号': { name: 'MyAgedCareId' } } }, CTX.kernel)
    return !a.errs.length && !a.warns.length && e.includes('不认识的键「extra」') && e.includes('概念「没有的概念」共享内核里没有') && e.includes('有不认识的键「kind」') && e.includes('「myAgedCareId」写法不对') && e.includes('没有属性「别的」') && e.includes('的属性「编号」的名字「Value」写法不对') && !w.errs.length && w.warns.length === 1 && w.warns[0].includes('还有 1 样没有起英文名')
  }],
  ['lib：共享内核的概念的规则带 error 的：错误排在 shared-kernel/errors/ 下，英文名起在名字文件里那个概念的 errors 上；没起的数进没起名的；规则里没有的错误、写法不对的报错', () => {
    const K = [{ name: '价格档', attrs: [{ name: '金额' }], rules: ['一句话的规则不出错误。', { rule: '金额在上下限之内。', error: '价格超出范围' }] }]
    const names = { concepts: { 价格档: { name: 'PriceBand', attrs: { 金额: 'amount' }, errors: { 价格超出范围: 'BandPriceOutOfRangeError' } } } }
    const flat = (n, out = []) => { out.push(n); (n.kids ?? []).forEach((k) => flat(k, out)); return out }
    const T1 = targetOf(biz(FILING), { ...namesOf(FILING), kernel: names }, { ...CTX, kernel: K }), e1 = flat(T1.mid).find((n) => n.kind === '错误' && n.label === '价格超出范围')
    const T2 = targetOf(biz(FILING), { ...namesOf(FILING), kernel: { concepts: { 价格档: { name: 'PriceBand', attrs: { 金额: 'amount' } } } } }, { ...CTX, kernel: K }), e2 = flat(T2.mid).find((n) => n.kind === '错误' && n.label === '价格超出范围')
    const good = checkKernelNames(names, K), less = checkKernelNames({ concepts: { 价格档: { name: 'PriceBand', attrs: { 金额: 'amount' } } } }, K)
    const bad = checkKernelNames({ concepts: { 价格档: { name: 'PriceBand', attrs: { 金额: 'amount' }, errors: { 没有的错误: 'NopeError', 价格超出范围: 'lowerCase' } } } }, K).errs.join('\n')
    return !!e1 && e1.en === 'BandPriceOutOfRangeError' && e1.path === 'shared-kernel/errors/' && e1.of === KERNEL && !!e2 && e2.unnamed === true && T2.sum.unnamedKernel === T1.sum.unnamedKernel + 1
      && !good.errs.length && !good.warns.length && !less.errs.length && less.warns.length === 1 && less.warns[0].includes('还有 1 样没有起英文名')
      && bad.includes('规则里没有错误「没有的错误」') && bad.includes('lowerCase')
  }],
  // ----- 现有的代码连到目标上 -----
  ['lib：对照：「她名下的钱」的 7 个文件认了 4 个，1 个基础设施，2 个认不出；「参与者档案」的 13 个认了 11 个', () => { const a = linked(FUND).csum, b = linked(FILING).csum; return a.linked && a.files === 7 && a.ok === 4 && a.infra === 1 && a.unknown === 2 && b.files === 13 && b.ok === 11 && b.infra === 1 && b.unknown === 1 }],
  ['lib：中间标出：基金账户散在两处，余额不足这个错误代码里没有，基金账户的仓储对上了但位置不对；只有注释的文件认不出，那项领域服务代码里没有', () => { const { M, code } = linked(FUND), C = ids(code); return M.get('root:基金账户').st === 'split' && M.get('root:基金账户').places === 2 && M.get('err:agg/基金账户:基金账户余额不足').st === 'none' && M.get('repo:基金账户').st === 'misplaced' && C.get('file:src/fund/open-fund-on-allocation.ts').st === 'unknown' && M.get('svc:ds-1').st === 'none' && !M.get('root:扣款记录').st }],
  ['lib：自称领域服务、做的是命令里一步检查的文件认成那条命令：建档散在 2 处；测试文件连线，不算一处', () => { const { M, code, links2 } = linked(FILING), C = ids(code); return M.get('feat:c-1').st === 'split' && M.get('feat:c-1').places === 2 && C.get('file:src/participant-file/participant-registration.ts').st === 'ok' && pair(links2, 'feat:c-1', 'file:src/participant-file/register.test.ts') && pair(links2, 'root:参与者档案', 'file:src/participant-file/participant-file.test.ts') && M.get('root:参与者档案').st === 'misplaced' }],
  ['lib：搬家的单子是算出来的：从现在的路径到该放的文件夹（从 src/ 算起），条数和位置不对的那几样一样多', () => { const a = linked(FILING), b = linked(FUND); return a.moves.some((m) => m.name === 'ParticipantFile' && m.from === 'src/participant-file/participant-file.ts' && m.to === 'modules/participant-file/domain/aggregates/participant-file/') && a.moves.length === a.csum.units.misplaced && b.moves.length === 1 && b.moves[0].name === 'FundAccountRepository' && b.moves[0].to === 'modules/fund/domain/aggregates/fund-account/' }],
  ['lib：已经在该放的文件夹里的算对上（前面多几级 src/ 不要紧）', () => { const T = tree(FUND), r = linkCode(T, { files: [{ path: 'packages/api/src/modules/fund/domain/aggregates/fund-account/fund-account.ts', is: [{ name: 'FundAccount' }] }, { path: 'src/modules/fund/application/fund-deduction-and-balance/commands/deduct.ts', is: [{ name: 'DeductFundForClaimLine' }] }] }), M = ids(T.mid); return M.get('root:基金账户').st === 'ok' && M.get('feat:c-4').st === 'ok' && !r.moves.length }],
  ['lib：这个模块的名字文件还没有的连不了：中间什么都不标，对照里的文件都算认不出；没有对照文件的：右边是空的，中间什么都不标', () => { const T = targetOf(biz(FUND), { own: null, kernel: null, others: {} }, CTX), a = linkCode(T, P.codeMap(CXDIR, FUND)), noSt = (X) => ![...ids(X.mid).values()].some((n) => n.st); const T2 = tree(FUND), b = linkCode(T2, null); return noSt(T) && a.csum.ok === 0 && a.csum.unknown === 6 && a.csum.infra === 1 && !b.csum.linked && !b.links2.length && !b.code.kids.length && noSt(T2) }],
  ['lib：右边的文件标着它认成的那一种：聚合根、仓储接口、测试；不看的、认不出的不标', () => { const C = ids(linked(FUND).code), f = (p) => C.get('file:src/fund/' + p); return f('fund-account.ts').kind === '聚合根' && f('fund-repository.ts').kind === '仓储接口' && f('fund.test.ts').kind === '测试' && f('in-memory-fund-repository.ts').kind === '' && f('events.ts').kind === '' }],
  ['lib：全局的对照里认到共享内核的概念上的文件：每个模块的那棵树里都带着它（global），连到共享内核的那一行；共享内核还没有名字文件的连不了', () => {
    const kn = { concepts: { 'My Aged Care 编号': { name: 'MyAgedCareId', attrs: { 编号: 'value' } } } }, g = { files: [{ path: 'src/app.ts', infra: true }, { path: 'src/shared-kernel/my-aged-care-id.ts', is: [{ name: 'MyAgedCareId' }] }] }
    const n = namesOf(FUND); n.kernel = kn; const T = targetOf(biz(FUND), n, CTX), r = linkCode(T, P.codeMap(CXDIR, FUND), g), f = ids(r.code).get('file:src/shared-kernel/my-aged-care-id.ts')
    const T0 = tree(FUND), r0 = linkCode(T0, P.codeMap(CXDIR, FUND), g)
    return !!f && f.global === true && f.st === 'ok' && f.kind === '共享内核的概念' && pair(r.links2, 'kc:My Aged Care 编号', f.id) && ids(T.mid).get('kc:My Aged Care 编号').st === 'ok' && !ids(r.code).has('file:src/app.ts') && r.csum.files === 8
      && !ids(r0.code).has('file:src/shared-kernel/my-aged-care-id.ts') && !ids(T0.mid).get('kc:My Aged Care 编号').st && r0.csum.files === 7
  }],
  // ----- 对照文件的检查 -----
  ['lib：对照文件的检查：样板两个模块的那两份、全局的那一份都没有错', () => [FILING, FUND].every((m) => !checkMap(P.codeMap(CXDIR, m), unitsFor(m), 'module').errs.length) && (() => { const r = checkMap(P.codeMap(CXDIR, '全局'), null, 'global'); return !r.errs.length && !r.warns.length })()],
  ['lib：对照文件的检查：is 里写了 topic 的报错并说拿掉；指着别的模块起的名字报错；is 里同一样写两次报错', () => { const u = unitsFor(FUND), f = (is) => checkMap({ files: [{ path: 'src/x.ts', is }] }, u).errs.join('\n'); return f([{ topic: '领域核心', name: 'FundAccount' }]).includes('写了 topic') && f([{ topic: '领域核心', name: 'FundAccount' }]).includes('拿掉 topic') && f([{ name: 'ParticipantFile' }]).includes('不是这个模块的名字文件里起的名字') && f([{ name: 'FundAccount' }, { name: 'FundAccount' }]).includes('FundAccount 写了两次') }],
  ['lib：对照文件的检查：指着没起的名字、名字文件还没有、认不出又没写是什么、列了两次、又标不看又写了 is、最外面有不认识的键，都报错', () => { const m = clone(P.codeMap(CXDIR, FUND)); m.files[0].is[0].name = 'Nope'; delete m.files.find((f) => f.path.endsWith('events.ts')).note; m.files.push({ path: 'src/fund/fund.ts', is: [{ name: 'FundAccount' }] }, { path: 'src/fund/y.ts', infra: true, is: [{ name: 'FundAccount' }] }); m.root = 'x'; const e = checkMap(m, unitsFor(FUND)).errs.join('\n'), none = checkMap({ files: [{ path: 'src/x.ts', is: [{ name: 'FundAccount' }] }] }, null).errs.join('\n'); return e.includes('指着的 Nope 不是这个模块的名字文件里起的名字') && e.includes('写一句它是什么') && e.includes('列了两次') && e.includes('只留一样') && e.includes('不认识的键「root」') && none.includes('这个模块的名字文件还没有，先起英文名') }],
  ['lib：对照文件的检查：全局的那一份只能指共享内核的名字文件里起的名字；端的那一份不写 is 和 has，每个文件写一句它是什么', () => {
    const ku = unitsByName(targetOf(biz(FUND), { own: namesOf(FUND).own, kernel: { concepts: { 'My Aged Care 编号': { name: 'MyAgedCareId' } } }, others: {} }, CTX).mid, KERNEL)
    const g = (is) => checkMap({ files: [{ path: 'src/shared-kernel/x.ts', is }] }, ku, 'global'), a = g([{ name: 'MyAgedCareId' }]), b = g([{ name: 'FundAccount' }]).errs.join('\n'), c = checkMap({ files: [{ path: 'src/shared-kernel/x.ts', is: [{ name: 'MyAgedCareId' }] }] }, null, 'global').errs.join('\n')
    const end = checkMap({ files: [{ path: 'web/src/main.tsx', infra: true }, { path: 'web/src/a.tsx', note: '一屏' }, { path: 'web/src/b.tsx' }, { path: 'web/src/c.tsx', note: '一屏', is: [{ name: 'FundAccount' }] }] }, null, 'end').errs
    return !a.errs.length && b.includes('不是共享内核的名字文件') && b.includes('全局的对照里只有共享内核的代码写 is') && c.includes('共享内核的名字文件') && c.includes('还没有，先起英文名') && end.length === 1 && end.some((e) => e.includes('web/src/c.tsx 在前端的对照里，不写 is 和 has'))
  }],
  // ----- 类里的属性和方法（用例照费用报销编） -----
  ['lib：成员的属性和方法排进目标：属性带它是哪一种、指着谁；方法带入参的中文和发出的错误；装着的值对象带自己的属性；领域服务一个方法', () => {
    const m = ids(BXT().mid), root = m.get('root:报销单'), kid = m.get('kid:报销单/费用明细'), svc = m.get('svc:ds-1')
    const a = (n, x) => n.attrs.find((r) => r.name === x)
    return a(root, '申请人').en === 'applicantId' && a(root, '申请人').to === '员工 / 员工' && a(root, '费用明细').holds === '值对象' && a(root, '费用明细').many && a(root, '状态').cls === '状态'
      && root.methods.map((x) => x.id + '=' + x.en).join() === 'b-1=submit,b-2=returnToApplicant' && root.methods[0].in.join('；') === '报销事由；费用明细' && root.methods[0].throws.join() === 'ReasonMissing' && !root.methods[1].throws.length
      && kid.attrs.map((r) => r.name + '=' + r.en).join() === '金额=amount,发票号=invoiceNo' && !kid.methods.length
      && svc.methods.length === 1 && svc.methods[0].en === 'submit' && svc.methods[0].throws.join() === 'InvoiceAlreadyClaimed' && svc.methods[0].in.length === 2
  }],
  ['lib：属性和方法不算进目标里的「样」，另数；聚合根那一行照旧带着行为的说明', () => { const r = BXT(); return r.sum.units === targetOf(BX()).sum.units && r.sum.attrs === 6 && r.sum.methods === 3 && ids(r.mid).get('root:报销单').note === '行为：提交 submit、退回 returnToApplicant' }],
  ['lib：名字文件的检查：属性、领域服务的方法都起全了，不报也不提醒；不同的类里属性可以同名', () => { const n = BXN(); n.own.members['报销单'].attrs['费用明细-发票号'] = 'reason'; const a = checkNames(BX(), BXN()), b = checkNames(BX(), n); return !a.errs.length && !a.warns.length && !b.errs.length && !b.warns.length }],
  ['lib：名字文件的检查：没起的属性、没起的领域服务方法只提醒，数进没起名的', () => { const n = BXN(); delete n.own.members['报销单'].attrs['报销事由']; delete n.own.services['ds-1'].method; const r = checkNames(BX(), n); return !r.errs.length && r.warns.length === 1 && r.warns[0].includes('还有 2 样没有起英文名') && r.warns[0].includes('属性、方法') && targetOf(BX(), n).sum.unnamed === 2 }],
  ['lib：名字文件的检查：业务模型里没有的属性、子概念的属性没写成「子概念名-属性名」、写法不对、一个类里两个属性同名、领域服务的方法写法不对，都报错', () => {
    const n = BXN(), at = n.own.members['报销单'].attrs
    at['报销理由'] = 'why'; at['金额'] = 'amount'; at['状态'] = 'Status'; at['申请人'] = 'reason'; n.own.services['ds-1'].method = 'Submit'
    const e = checkNames(BX(), n).errs.join('\n')
    return e.includes('成员「报销单」没有属性「报销理由」') && e.includes('没有属性「金额」（装着的实体、值对象的属性写成「子概念名-属性名」）') && e.includes('属性「状态」的名字「Status」写法不对') && e.includes('都叫 reason') && e.includes('一个类里属性的名字不重') && e.includes('领域服务「交一张报销单」的方法的名字「Submit」写法不对')
  }],
  ['lib：对照：一个类对得怎么样，几个文件合起来算；对着两个类的文件照 of 分；测试文件不算', () => {
    const T2 = BXT(), r = linkCode(T2, BXMAP()), f = (id) => r.fits.find((x) => x.id === id), c = f('root:报销单'), l = f('kid:报销单/费用明细'), s = f('svc:ds-1')
    return r.fits.length === 3 && c.files.length === 2 && !c.unwritten.length && c.missing.attrs.join() === '费用明细' && !c.missing.methods.length && c.extra.attrs.map((x) => x.code).join() === 'createdBy'
      && ids(T2.mid).get('root:报销单').methods.find((x) => x.id === 'b-2').inCode.join() === 'sendBack' && l.missing.attrs.join() === '发票号' && !s.missing.methods.length && s.extra.methods.map((x) => x.code).join() === 'checkInvoice'
      && r.csum.fit.classes === 3 && r.csum.fit.missing === 2 && r.csum.fit.extra === 2
  }],
  ['lib：对照：对着这个类的文件有一个没写 has，列在 unwritten 里', () => { const m = BXMAP(); delete m.files[1].has; const c = linkCode(BXT(), m).fits.find((x) => x.id === 'root:报销单'); return c.unwritten.join() === 'src/modules/expense-claim/send-back.ts' && c.missing.methods.join() === 'b-2' }],
  ['lib：对照文件的检查：has 写对了的不报；测试文件、仓储不写 has 也不提醒', () => { const r = checkMap(BXMAP(), BXUNITS()); return !r.errs.length && !r.warns.length }],
  ['lib：对照文件的检查：对着成员或者领域服务的文件没写 has，只提醒', () => { const m = BXMAP(); delete m.files[0].has; const r = checkMap(m, BXUNITS()); return !r.errs.length && r.warns.length === 1 && r.warns[0].includes('文件 src/modules/expense-claim/expense-claim.ts 对着聚合根 ExpenseClaim，没有写 has') }],
  ['lib：对照文件的检查：has 的 is 目标里没有、对着两个类没写 of、of 不是这个文件的类、同一个名字列了两次、不认识的键（原来分主题用的 topic 也算）、测试文件写了 has、不对着成员的文件写了 has，都报错', () => {
    const m = BXMAP(), fs0 = m.files
    fs0[0].has.attrs.push({ code: 'reason2', is: '报销理由' }, { code: 'reason' }, { code: 'total', type: 'number' }, { code: 'memo', topic: '报销' }); fs0[0].has.methods.push({ code: 'approve', is: 'b-9' }); fs0[0].has.extra = []
    fs0[2].has.attrs.push({ code: 'invoiceNo', is: '发票号' }, { code: 'currency', of: 'ExpenseClaim' })
    fs0[3].has = { attrs: [] }; fs0[4].has = { methods: [] }
    const e = checkMap(m, BXUNITS()).errs.join('\n')
    return e.includes('属性 reason2 认到的「报销理由」不是 ExpenseClaim 在目标里的属性') && e.includes('方法 approve 认到的「b-9」不是 ExpenseClaim 在目标里的方法') && e.includes('属性 reason（ExpenseClaim）列了两次') && e.includes('属性 total 有不认识的键「type」') && e.includes('属性 memo 有不认识的键「topic」') && e.includes('has 里有不认识的键「extra」')
      && e.includes('对着 2 个类（ExpenseLine、ExpenseClaimSubmission），属性 invoiceNo 要写 of') && e.includes('of「ExpenseClaim」不是这个文件对着的类') && e.includes('expense-claim.test.ts 是测试文件，不写 has') && e.includes('expense-claim-repository.ts 写了 has，可它没有对着成员或者领域服务')
  }],
  ['lib：样板：对着成员的文件都写了 has；基金账户散在两个文件里，合起来缺「她名下的基金」、多一个 accounts', () => { const f = linked(FUND).fits.find((x) => x.id === 'root:基金账户'), n = [FILING, FUND].reduce((a, m) => a + P.codeMap(CXDIR, m).files.filter((x) => x.has).length, 0); return n === 4 && f.files.length === 2 && f.missing.attrs.join() === '她名下的基金' && !f.missing.methods.length && f.extra.attrs.map((x) => x.code).join() === 'accounts' }],
]
cases.push(...libCases)
let bad = 0
for (const [name, f] of cases) { let ok = false; try { ok = f() } catch (e) { console.log('  出错：' + e.message) } if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + name) }
console.log(bad ? bad + ' 条不过' : cases.length + ' 条，全过')
process.exit(bad ? 1 : 0)
