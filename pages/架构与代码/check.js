// 「架构与代码」页的检查：先查 lib/target.js 对样板算出来的两棵树和线，再给 document 装个假的，用工作台给的数据把页面脚本跑一遍
const fs = require('fs'), path = require('path')
const ROOT = path.join(__dirname, '..', '..')
const { pageData } = require(path.join(ROOT, 'lib', 'project.js'))
const { CORE, targetOf, checkCoreNames, checkTopicNames, linkCode, checkMap, unitsByName } = require(path.join(ROOT, 'lib', 'target.js'))
const MAP = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'sample', '上下文', '样例系统', '代码', '对照.json'), 'utf8'))
// 对照的检查拿的是每一份名字文件（领域核心、各个主题）里英文名到中间那一行的 Map（带着类里的属性和方法）；样板的 g5 还没有主题那一份
const NAMESET = () => { const m = targetOf(BIZ2(), NAMES(), CTXS()).mid; return { [CORE]: unitsByName(m, CORE), g2: unitsByName(m, 'g2'), g5: null } }
const BIZ2 = () => JSON.parse(JSON.stringify(pageData(path.join(ROOT, 'sample'), '业务').BIZ['样例系统'].MODULES.g2))
const BIZ5 = () => JSON.parse(JSON.stringify(pageData(path.join(ROOT, 'sample'), '业务').BIZ['样例系统'].MODULES.g5))
// g5 没有主题那一份名字文件，用例里临时给它起几个名字，看段的文件夹怎么算（领域核心那一份不给：应用层的路径照样算得出）
const NAMES5 = (errors) => ({ core: null, topic: { folder: 'service-and-claims', items: { 'g-1': 'service-claim', 'g-2': 'care-management' }, stages: { 'g-1.1': 'recording', 'g-1.2': 'claiming', 'g-1.3': 'review-and-deduction' }, features: { 'c-6': 'SubmitClaimLines', 'c-5': 'RecordCareManagement' }, ...(errors ? { errors } : {}) } })
const feat0 = (t, id) => [...(t.commands ?? []), ...(t.queries ?? [])].find((c) => c.id === id)
const goalOf = (t, id) => { let hit = null; (function w(l) { for (const g of l ?? []) { if (g.id === id) hit = g; w(g['sub-goals']) } })(t.goals); return hit }
// 同一个错误由几处发出：g2 再加一项领域服务 ds-2，它和 ds-1 各有一步检查发出「这个编号已经建过档」；约束 g-2.1.1/c2 改由 ds-2 的那一步守
const SHARED = 'Z 这个编号已经建过档'.slice(2)
const BIZ2S = () => {
  const t = BIZ2(), chk = { kind: '规则的检查', rule: '同一个编号只建一份档案。', short: '编号没有建过档', error: SHARED }
  t.services[0].steps.push({ ...chk })
  t.services.push({ id: 'ds-2', name: '改正一份档案的编号', steps: [{ ...chk }, { kind: '调用行为', ref: 'b-1' }] })
  t.mapping.constraints.find((x) => x.constraint === 'g-2.1.1/c2').rule = { in: 'ds-2', step: 1 }
  return t
}
const NAMES2S = () => { const n = NAMES(); n.core.services['ds-1'].errors = { [SHARED]: 'FileAlreadyRegistered' }; n.core.services['ds-2'] = { name: 'FileNumberCorrection', method: 'correct' }; return n }
// g5 里几段的命令发出同一个错误：c-1 在段 g-1.1，c-6 在段 g-1.2，c-5 在另一个事项 g-2
const BIZ5S = (who) => { const t = BIZ5(); for (const id of who) [...t.commands].find((c) => c.id === id).steps.push({ kind: '规则的检查', rule: '这位老人这个月已经结过账。', error: '这个月已经结账' }); return t }
// 同一个上下文里的主题不互相调用，样板里没有外部命令了；端口的用例拿 g2 现编一步：扣款以后请聊天 app 告诉老人扣了一笔，对着一句停在外部调用上的目的
const EXT2 = () => {
  const t = BIZ2(), c4 = feat0(t, 'c-4')
  c4.steps.push({ kind: '外部命令', ref: { topic: '聊天 app', title: '告诉老人扣了一笔' }, from: [3] })
  goalOf(t, 'g-2.1')['sub-goals'].push({ id: 'g-2.1.3', desc: '扣了一笔以后，老人收到一条通知。', stop: '别的上下文的一条命令办得成：通知由聊天 app 发。' })
  t.mapping.goals.push({ goal: 'g-2.1.3', external: { in: 'c-4', step: c4.steps.length } })
  return t
}
// 名字文件两份（一个上下文一个模块）：领域核心那一份（模块、成员、领域服务、领域层的错误、端口）和主题那一份（主题的文件夹、事项、段、命令和查询、事件、应用层的错误）
const readModel = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, 'sample', '上下文', '样例系统', '模型', p, '名字.json'), 'utf8'))
const NAMES = () => ({ core: readModel('领域核心'), topic: readModel('g2') })
// 把一个主题当成整个上下文（只有它一个主题，领域核心只有它用到的成员）：名字文件的检查要它
const CTX = (t) => ({ members: t.members, services: t.services, events: (t.events ?? []).filter((e) => e.core), topics: [{ topic: t.topic, title: t.title, data: t }] })
// 样板整个上下文（g2、g5 两个主题，领域核心里全部的成员）：和工作台给页面算的一样
const CTXS = () => { const { themes } = require(path.join(ROOT, 'lib', 'project.js')), ts = themes(path.join(ROOT, 'sample', '上下文', '样例系统', '业务')).filter((x) => x.folder); return require(path.join(ROOT, 'lib', 'project.js')).ctxOf('样例系统', ts, ts[0].core) }
// 两份一起查：领域核心那一份有就查，主题那一份有就查
const checkNames = (t, n, ctx = CTX(t)) => { const a = n.core ? checkCoreNames(n, ctx) : { errs: [], warns: [] }, b = n.topic ? checkTopicNames(t, n, ctx) : { errs: [], warns: [] }; return { errs: [...a.errs, ...b.errs], warns: [...a.warns, ...b.warns] } }
// 属性和方法的用例照费用报销编：主题 r1「费用报销」只有一个成员「报销单」（装着值对象「费用明细」）和一项领域服务「交一张报销单」
const BX = () => ({
  topic: 'r1', title: '费用报销', goals: [], mapping: {}, commands: [], queries: [], handlers: [], events: [],
  members: [{
    name: '报销单',
    attrs: [{ name: '申请人', class: '外部成员索引', to: { topic: '员工', title: '员工' } }, { name: '报销事由', class: '业务属性' }, { name: '状态', class: '状态', values: ['草稿', '已提交', '已退回'] }, { name: '费用明细', class: '业务概念', many: true }],
    children: [{ name: '费用明细', kind: '值对象', many: true, attrs: [{ name: '金额', class: '业务属性' }, { name: '发票号', class: '业务属性' }] }],
    behaviors: [
      { id: 'b-1', name: '提交', kind: '修改的行为', in: [{ name: '报销事由' }, { name: '费用明细' }], steps: [{ kind: '规则的检查', rule: '报销事由要写。', error: '报销事由没写' }, '记成已提交'] },
      { id: 'b-2', name: '退回', kind: '修改的行为', in: [{ name: '退回的原因' }], steps: ['记成已退回'] },
    ],
  }],
  services: [{ id: 'ds-1', name: '交一张报销单', in: [{ name: '报销单' }, { name: '这位员工交过的报销单' }], steps: [{ kind: '规则的检查', rule: '同一张发票只报一次。', error: '这张发票已经报销过' }, { kind: '调用行为', ref: 'b-1' }] }],
})
const BXN = () => ({ topic: { folder: 'expense-claims' }, core: {
  module: 'expense-claim',
  members: { 报销单: { name: 'ExpenseClaim', attrs: { 申请人: 'applicantId', 报销事由: 'reason', 状态: 'status', 费用明细: 'lines', '费用明细-金额': 'amount', '费用明细-发票号': 'invoiceNo' }, behaviors: { 'b-1': 'submit', 'b-2': 'returnToApplicant' }, children: { 费用明细: 'ExpenseLine' }, errors: { 报销事由没写: 'ReasonMissing' } } },
  services: { 'ds-1': { name: 'ExpenseClaimSubmission', method: 'submit', errors: { 这张发票已经报销过: 'InvoiceAlreadyClaimed' } } },
} })
// 对照：报销单散在两个文件里；一个文件对着值对象和领域服务两个类，每一项写 of；测试文件、仓储不写 has。成员、领域服务、仓储是上下文一层的，is 的 topic 写「领域核心」
const BXMAP = () => ({ files: [
  { path: 'src/expense-claim/expense-claim.ts', is: [{ topic: CORE, name: 'ExpenseClaim' }], has: { attrs: [{ code: 'applicantId', is: '申请人' }, { code: 'reason', is: '报销事由' }, { code: 'state', is: '状态' }, { code: 'createdBy' }], methods: [{ code: 'submit', is: 'b-1' }] } },
  { path: 'src/expense-claim/send-back.ts', is: [{ topic: CORE, name: 'ExpenseClaim' }], has: { methods: [{ code: 'sendBack', is: 'b-2' }] } },
  { path: 'src/expense-claim/expense-line.ts', is: [{ topic: CORE, name: 'ExpenseLine' }, { topic: CORE, name: 'ExpenseClaimSubmission' }], has: { attrs: [{ code: 'amount', is: '金额', of: 'ExpenseLine' }], methods: [{ code: 'submit', is: 'ds-1', of: 'ExpenseClaimSubmission' }, { code: 'checkInvoice', of: 'ExpenseClaimSubmission' }] } },
  { path: 'src/expense-claim/expense-claim.test.ts', is: [{ topic: CORE, name: 'ExpenseClaim' }] },
  { path: 'src/expense-claim/expense-claim-repository.ts', is: [{ topic: CORE, name: 'ExpenseClaimRepository' }] },
] })
const BXIDX = () => { const m = targetOf(BX(), BXN()).mid; return { [CORE]: unitsByName(m, CORE), r1: unitsByName(m, 'r1') } }
const SAMPLE = path.join(ROOT, 'sample')
const D = pageData(SAMPLE, '架构与代码')
const T = D.TARGET['样例系统'], g2 = T.themes.find((t) => t.id === 'g2'), g5 = T.themes.find((t) => t.id === 'g5')
const ids = (n, out = new Map()) => { out.set(n.id, n); n.kids.forEach((k) => ids(k, out)); return out }
const L2 = ids(g2.left), M2 = ids(g2.mid), M5 = ids(g5.mid)
const has = (links, a, b) => links.some((l) => l[0] === a && l[1] === b)
const labels = (m, kind) => [...m.values()].filter((n) => n.kind === kind).map((n) => n.label)

// 页面：假的 document
const els = {}
const el = (id) => (els[id] ??= { id, innerHTML: '', handlers: {}, dataset: {}, className: '', addEventListener(k, f) { this.handlers[k] = f } })
global.Shell = require(path.join(ROOT, 'lib', 'shell.js')).Shell
global.document = { getElementById: el, querySelector: () => null, addEventListener() {} }
global.window = { DATA: { ...D, WB: { project: '样板', pages: ['总览', '架构与代码'], base: '/sample' } }, handlers: {}, addEventListener(k, fn) { this.handlers[k] = fn } }
global.location = { hash: '#' + encodeURIComponent('样例系统/g5'), search: '' }
const html = fs.readFileSync(path.join(__dirname, '小样.html'), 'utf8')
const script = html.slice(html.indexOf('<script>', html.indexOf('</head>')) + 8, html.lastIndexOf('</script>'))
let pageErr = null
try { eval(script) } catch (e) { pageErr = e }
const main = () => els.main.innerHTML

const cases = [
  ['样板两个主题都算了', () => T.themes.length === 2 && !!g2 && !!g5 && g2.code.files === 21 && g2.csum.files === 21],
  ['样板的对照里列着的 21 个文件，代码里都有', () => MAP().files.length === 21 && MAP().files.every((f) => fs.existsSync(path.join(ROOT, 'sample', '上下文', '样例系统', '代码', f.path)))],
  // 一个上下文一个模块：领域层照领域核心里全部的成员排，g2、g5 看到的一样；申报行（g2 的扣款也调用它）只排一次
  ['一个上下文一个模块：g2 的目标里 48 样（整个上下文一层的 37 样，领域核心的 6 个事件在里面；这个主题的 11 样）；八个聚合根、八个仓储，领域层 g2 和 g5 看到的一样', () => {
    const dom = (M) => [...ids(M.get('dom')).keys()].filter((k) => !k.startsWith('ev:')).join()
    return g2.sum.units === 48 && g2.sum.core === 37 && g2.sum.mine === 11 && g2.sum.byKind['聚合根'] === 8 && g2.sum.byKind['仓储接口'] === 8 && dom(M2) === dom(M5) && [...M2.values()].filter((n) => n.label === '申报行' && n.kind === '聚合根').length === 1 && M2.get('mod').en === 'home-care' && M5.get('mod').en === 'home-care'
  }],
  ['应用层只展开这个主题：g2 这边 g5 是一行「别的主题」，带着它的文件夹名（没起的标没起名）；g5 那边反过来', () => M2.get('topic:g2').kind === '主题' && M2.get('topic:g2').path === 'application/participant-file-and-funds/' && M2.get('otopic:g5').kind === '别的主题' && !M2.get('otopic:g5').kids.length && M2.get('otopic:g5').unnamed && !M2.has('feat:c-6') && M5.get('otopic:g2').en === 'participant-file-and-funds' && M5.get('topic:g5').unnamed && M5.has('feat:c-6')],
  ['g2：左边每一句最下面都落到了行为、属性、约束或者叫别的主题办的那一步', () => g2.sum.loose === 0],
  ['错误的名字用规则的检查上写的 error，同一个聚合里同一个名字只出一次', () => labels(M2, '错误').includes('基金账户余额不足') && labels(M2, '错误').includes('这个编号已经有参与者档案') && labels(M5, '错误').filter((x) => x === '申报行不是审核通过').length === 1],
  ['命令上的检查发出的错误归应用层它所在的文件夹', () => M2.has('item:g-1:错误') && M2.get('item:g-1:错误').kids.some((k) => k.label === '这个编号已经有参与者档案')],
  ['拦下的约束连到那一步检查发出的错误', () => has(g2.links, 'con:g-2.1.1/c2', 'err:agg/基金账户:基金账户余额不足')],
  ['最下面的行为连到聚合根，落在子概念上的属性连到那个值对象', () => has(g2.links, 'act:g-2.1.1', 'root:基金账户') && g2.links.some((l) => l[0].startsWith('fact:g-3.1#') && l[1] === 'kid:参与者档案/批到的分级和路径')],
  ['事项、段、命令、领域服务都连上了', () => has(g2.links, 'goal:g-1', 'item:g-1') && has(g5.links, 'goal:g-1.3', 'stage:g-1.3') && has(g5.links, 'goal:g-1.2', 'stage:g-1.2') && has(g2.links, 'goal:g-1.1', 'feat:c-1') && has(g2.links, 'goal:g-1.2.2', 'svc:ds-1')],
  ['样板里同一个上下文的主题不互相调用：没有端口', () => ![...M2.keys(), ...M5.keys()].some((k) => k.startsWith('port:'))],
  ['叫别的系统办的那一步连到对着它的端口', () => targetOf(EXT2(), NAMES()).links.some((l) => l[0] === 'ext:g-2.1.3' && l[1] === 'port:聊天 app')],
  ['应用层事项一层、段一层：每一段都有文件夹，只有一步的段也有', () => { const st = M5.get('item:g-1')?.kids.filter((k) => k.kind === '段'); return st.length === 3 && st.map((k) => k.code).join() === 'g-1.1,g-1.2,g-1.3' && M5.get('stage:g-1.2:命令').kids.some((k) => k.code === 'c-6') && M5.get('stage:g-1.2:查询').kids.some((k) => k.code === 'q-1') }],
  ['没有分段的事项，命令、查询直接放在事项下面；没有「事项自己的路线」这一层，一个号只起一个名字', () => M5.get('item:g-2').kids.every((k) => k.kind === '夹') && M5.get('item:g-2:命令').kids.some((k) => k.code === 'c-5') && M2.get('item:g-1:命令').kids.length === 2 && ![...M2.values(), ...M5.values()].some((n) => n.kind === '流程' || n.id.startsWith('flow:'))],
  ['段里面再分的路线不另起文件夹，它下面的命令归它所在的段', () => !M5.has('stage:g-1.1.2.1') && ['c-1', 'c-2', 'c-3'].every((c) => M5.get('stage:g-1.1:命令').kids.some((k) => k.code === c)) && M5.get('stage:g-1.3:命令').kids.some((k) => k.code === 'c-7') && M5.get('stage:g-1.3:查询').kids.some((k) => k.code === 'q-3')],
  ['段的那一行写段的名字；没写名字的老树是它那一整句，不截成头 16 个字；页面上一行放不下就换行', () => { const t = BIZ5(); delete goalOf(t, 'g-1.3').name; const d = goalOf(t, 'g-1.3').desc; return M5.get('stage:g-1.3').label === '审核' && d.length > 30 && ids(targetOf(t).mid).get('stage:g-1.3').label === d && !html.includes('.xr{white-space:nowrap') && !html.includes('.xh{white-space:nowrap') }],
  ['事项下面既有段又有直接挂着的步骤：不在哪一段里的命令直接放在事项下面', () => { const t = BIZ5(); delete goalOf(t, 'g-1.2').stage; const m = ids(targetOf(t).mid); return !m.has('stage:g-1.2') && m.get('item:g-1:命令').kids.some((k) => k.code === 'c-6') && m.get('item:g-1').kids.filter((k) => k.kind === '段').length === 2 }],
  ['段里面再分的段不另起文件夹，它下面的命令归事项下面的那一段', () => { const t = BIZ5(); goalOf(t, 'g-1.1.1').stage = true; const m = ids(targetOf(t).mid); return !m.has('stage:g-1.1.1') && m.get('stage:g-1.1:命令').kids.some((k) => k.code === 'c-1') }],
  ['段的文件夹名写在名字文件的 stages 里：命令放在 application/<主题>/<事项>/<段>/commands/', () => { const m = ids(targetOf(BIZ5(), NAMES5()).mid); return m.get('stage:g-1.2').en === 'claiming' && m.get('stage:g-1.2').path === 'application/service-and-claims/service-claim/claiming/' && m.get('feat:c-6').path === 'application/service-and-claims/service-claim/claiming/commands/' && m.get('feat:c-5').path === 'application/service-and-claims/care-management/commands/' }],
  ['名字文件的检查：还写着 flows 的报错并说换成 stages；stages 指着不是事项下面的段的报错；同一个事项下面两段同名报错', () => { const f = NAMES5(); f.topic.flows = { 'g-1': 'x' }; const a = checkNames(BIZ5(), f).errs.join('\n'); const n = NAMES5(); n.topic.stages['g-1.1.2.1'] = 'invoices'; n.topic.stages['g-1.3'] = 'claiming'; const b = checkNames(BIZ5(), n).errs.join('\n'); return a.includes('flows 这一栏没有了') && a.includes('stages') && b.includes('段 g-1.1.2.1 不是事项下面写 stage: true 的那一句') && b.includes('的文件夹都叫 claiming') && !checkNames(BIZ5(), NAMES5()).errs.length }],
  ['同一个错误由两项领域服务发出：只排一次，排在领域服务那一层的 errors 下，带一句是哪几处发出的；两项领域服务下面不再各排一个', () => { const m = ids(targetOf(BIZ2S(), NAMES2S()).mid), e = m.get('err:svcs:' + SHARED); return !!e && e.path === 'domain/services/errors/' && e.en === 'FileAlreadyRegistered' && e.note.includes('ds-1、ds-2') && m.get('errs:svcs').kids.length === 1 && !m.has('errs:svc/ds-1') && !m.has('errs:svc/ds-2') && [...m.values()].filter((n) => n.label === SHARED).length === 1 }],
  ['几处共用的那个错误，守约束的线连到它', () => has(targetOf(BIZ2S()).links, 'con:g-2.1.1/c2', 'err:svcs:' + SHARED)],
  ['名字文件：几处共用的错误只在一处起名就够，不算没起名；几处都写了同一个英文名不算重名；写了两个不同的英文名报错', () => { const a = checkNames(BIZ2S(), NAMES2S()); const n = NAMES2S(); n.core.services['ds-2'].errors = { [SHARED]: 'FileAlreadyRegistered' }; const b = checkNames(BIZ2S(), n); n.core.services['ds-2'].errors[SHARED] = 'DuplicateFileNumber'; const c = checkNames(BIZ2S(), n).errs.join(' '); return !a.errs.length && !a.warns.length && !b.errs.length && !b.warns.length && c.includes('起了两个英文名') && c.includes('FileAlreadyRegistered、DuplicateFileNumber') }],
  ['一个事项里两段的命令发出同一个错误：排在事项那一层的 errors 下，两段下面都没有', () => { const m = ids(targetOf(BIZ5S(['c-1', 'c-6']), NAMES5({ 这个月已经结账: 'MonthAlreadyClosed' })).mid), e = m.get('err:app/item:g-1:这个月已经结账'); return !!e && m.get('item:g-1:错误').kids.includes(e) && e.path === 'application/service-and-claims/service-claim/errors/' && !m.has('stage:g-1.1:错误') && !m.has('stage:g-1.2:错误') && e.note.includes('c-1、c-6') }],
  ['跨了事项的：排在这个主题那一层的 errors 下（application/<主题>/errors/）', () => { const m = ids(targetOf(BIZ5S(['c-1', 'c-5']), NAMES5({ 这个月已经结账: 'MonthAlreadyClosed' })).mid), e = m.get('err:app:这个月已经结账'); return !!e && m.get('errs:app').kids.length === 1 && m.get('topic:g5').kids.includes(m.get('errs:app')) && e.path === 'application/service-and-claims/errors/' && !m.has('item:g-1:错误') && !m.has('item:g-2:错误') && !m.has('stage:g-1.1:错误') }],
  ['只由一处发出的照旧排在那一处下面；同一段里两条命令发出的也只在那一段下面', () => { const m = ids(targetOf(BIZ5S(['c-1', 'c-2'])).mid); return m.get('stage:g-1.1:错误')?.kids.length === 1 && !m.has('item:g-1:错误') && !m.has('errs:app') && !m.get('err:app/stage:g-1.1:这个月已经结账').note }],
  ['领域层和应用层都发出的，排在领域层里：一个成员和一条命令都发出的，排在那个聚合下面', () => { const t = BIZ2(); feat0(t, 'c-4').steps.push({ kind: '规则的检查', rule: '余额不够。', error: '基金账户余额不足' }); const m = ids(targetOf(t, NAMES()).mid), e = m.get('err:agg/基金账户:基金账户余额不足'); return !!e && e.path === 'domain/aggregates/fund-account/errors/' && e.en === 'InsufficientFundBalance' && ![...m.values()].some((n) => n.id.startsWith('err:app') && n.label === '基金账户余额不足') }],
  ['几个成员的行为发出同一个错误：排在聚合那一层的 errors 下（domain/aggregates/errors/），各个聚合下面没有', () => { const t = BIZ2(), chk = { kind: '规则的检查', rule: '已经停用的不能再动。', short: '没有停用', error: '已经停用' }; t.members.find((x) => x.name === '参与者档案').behaviors.find((b) => b.id === 'b-1').steps.push({ ...chk }); t.members.find((x) => x.name === '基金账户').behaviors.find((b) => b.id === 'b-7').steps.push({ ...chk }); const n = NAMES(); n.core.members['基金账户'].errors = { ...(n.core.members['基金账户'].errors ?? {}), 已经停用: 'AlreadyDeactivated' }; const m = ids(targetOf(t, n).mid), e = m.get('err:aggs:已经停用'); return !!e && m.get('errs:aggs').kids.includes(e) && e.path === 'domain/aggregates/errors/' && e.en === 'AlreadyDeactivated' && e.note.includes('b-1、b-7') && [...m.values()].filter((x) => x.label === '已经停用').length === 1 }],
  ['成员和领域服务都发出同一个错误：排在领域层那一层的 errors 下（domain/errors/）', () => { const t = BIZ2(), chk = { kind: '规则的检查', rule: '已经停用的不能再动。', short: '没有停用', error: '已经停用' }; t.members.find((x) => x.name === '参与者档案').behaviors.find((b) => b.id === 'b-1').steps.push({ ...chk }); t.services[0].steps.push({ ...chk }); const n = NAMES(); n.core.services['ds-1'].errors = { ...(n.core.services['ds-1'].errors ?? {}), 已经停用: 'AlreadyDeactivated' }; const m = ids(targetOf(t, n).mid), e = m.get('err:dom:已经停用'); return !!e && m.get('errs:dom').kids.includes(e) && e.path === 'domain/errors/' && e.en === 'AlreadyDeactivated' && !m.has('err:aggs:已经停用') && [...m.values()].filter((x) => x.label === '已经停用').length === 1 }],
  ['事件都放在领域层的 events/：行为产生的是领域核心的事件，g2、g5 看到的是同一行，名字起在领域核心那一份', () => { const e = [...M2.values()].find((n) => n.kind === '事件' && n.label === '申报行审核通过'); return !!e && e.id === 'ev:de-6' && e.of === CORE && e.note.includes('领域核心的事件') && labels(M2, '事件').filter((x) => x === '申报行审核通过').length === 1 && labels(M5, '事件').filter((x) => x === '申报行审核通过').length === 1 && M2.get('ev:de-1').en === 'AgreementSigned' && M2.get('ev:de-1').path === 'domain/events/' && M5.get('ev:de-1').en === 'AgreementSigned' && M5.get('ev:de-1').of === CORE }],
  ['主题自己的事件（命令判断过才有的）也在 events/：g5 现编一个，g2 这边标着是哪个主题发出的、名字起在那个主题的名字文件里', () => { const ctx = CTXS(); ctx.topics.find((x) => x.topic === 'g5').data.events.push({ id: 'e-1', name: '月结单已作废', by: 'c-9' }); const n = NAMES(); n.others = { g5: { events: { 'e-1': 'StatementVoided' } } }; const e = ids(targetOf(BIZ2(), n, ctx).mid).get('ev:g5/e-1'); return !!e && e.of === 'g5' && e.note.includes('服务发生与申报') && e.en === 'StatementVoided' && !e.core }],
  ['放给外面调用的进 application', () => { const t = BIZ5(); feat0(t, 'q-3')['exposed-to'] = ['聊天 app']; return ids(targetOf(t).mid).get('app').kids.length === 1 && M5.get('app').kids.length === 0 && M2.get('app').kids.length === 0 }],
  ['没写 error 的检查先用整句的头一句顶着，带一句说明', () => { const t = JSON.parse(JSON.stringify(require(path.join(ROOT, 'lib', 'project.js')).pageData(SAMPLE, '业务').BIZ['样例系统'].MODULES.g2)); delete t.members[1].behaviors.find((b) => b.id === 'b-7').steps[1].error; const r = targetOf(t), e = [...ids(r.mid).values()].find((n) => n.id === 'err:agg/基金账户:b-7#2'); return !!e && e.note.includes('还没有写错误的名字') }],
  ['类名带种类后缀的，文件夹名不带', () => { const n = NAMES(); n.core.members['基金账户'].name = 'FundAccountAggregateRoot'; const m = ids(targetOf(BIZ2(), n).mid); return m.get('root:基金账户').path === 'domain/aggregates/fund-account/' && m.get('repo:基金账户').en === 'FundAccountAggregateRootRepository' }],
  ['g2 两份名字文件都有：主题那一份每一样都起了；领域核心那一份只起了 g2 用到的，g5 自己的成员还没起；聚合根、错误、命令带着英文名和放在哪个文件夹', () => g2.sum.named && g2.sum.namedCore && g2.sum.namedTopic && g2.sum.unnamedTopic === 0 && g2.sum.unnamedCore > 0 && M2.get('root:服务记录').unnamed && !M2.get('root:申报行').unnamed && M2.get('root:基金账户').en === 'FundAccount' && M2.get('root:基金账户').path === 'domain/aggregates/fund-account/' && M2.get('err:agg/基金账户:基金账户余额不足').path === 'domain/aggregates/fund-account/errors/' && M2.get('feat:c-4').path === 'application/participant-file-and-funds/fund-deduction-and-balance/commands/' && M2.get('feat:c-1').path === 'application/participant-file-and-funds/registration-and-allocation/commands/' && M2.get('root:基金账户').of === CORE && M2.get('feat:c-4').of === 'g2'],
  ['样板的名字文件沿用现有的代码里的名字：建档叫 register，重复的错误叫 DuplicateParticipant', () => M2.get('root:参与者档案').note.includes('register') && M2.get('err:app/item:g-1:这个编号已经有参与者档案').en === 'DuplicateParticipant'],
  ['样板的结构设计里模块的文件夹照领域核心那一份名字文件的 module 写', () => { const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'sample', '上下文', '样例系统', '代码', '规范', '结构设计.json'), 'utf8')); return st.modules.find((m) => m.topic === 'g2').dir === NAMES().core.module }],
  ['仓储的名字跟着聚合根，行为的英文名写在聚合根那一行', () => M2.get('repo:基金账户').en === 'FundAccountRepository' && M2.get('root:基金账户').note.includes('扣 deduct') && (() => { const n = NAMES(); n.core.ports = { '聊天 app': { name: 'ChatAppPort', methods: { 告诉老人扣了一笔: 'notifyDeduction' } } }; const p = ids(targetOf(EXT2(), n).mid).get('port:聊天 app'); return p.path === 'ports/' && p.of === CORE && !checkNames(EXT2(), n).errs.length })() && M2.get('app').path === './'],
  ['g5 没有主题那一份名字文件：应用层不带英文名；领域层的名字整个上下文一份，g5 这边的申报行也叫 ClaimLine', () => g5.sum.namedCore && !g5.sum.namedTopic && g5.sum.unnamedTopic > 0 && M5.get('root:申报行').en === 'ClaimLine' && !M5.get('feat:c-6').en && M5.get('feat:c-6').unnamed],
  ['名字文件的检查：主题那一份写了领域核心的东西（module、members）报错；应用层的类和领域核心里的类重名报错；两个主题的事件同名报错', () => { const n = NAMES(); n.topic.module = 'x'; n.topic.members = {}; n.topic.features['q-1'] = 'ClaimLine'; n.others = { g9: { folder: 'participant-file-and-funds', events: { 'e-1': 'AgreementSigned' } } }; const e = [...checkTopicNames(BIZ2(), n, CTX(BIZ2())).errs, ...checkCoreNames(n, CTX(BIZ2())).errs].join('\n'); return e.includes('module 不写在这一份') && e.includes('「members」不写在这一份') && e.includes('都叫 ClaimLine') && e.includes('和主题 g9 的一样') && e.includes('和主题 g9 的事件 e-1 都叫 AgreementSigned') }],
  ['名字文件的检查：样板的没有毛病', () => { const r = checkNames(BIZ2(), NAMES()); return !r.errs.length && !r.warns.length }],
  ['名字文件的检查：指着没有的行为、类名小写、两样重名、文件夹名带大写都报错', () => { const n = NAMES(); n.core.members['基金账户'].behaviors['b-99'] = 'x'; n.core.events['de-1'] = 'agreementSigned'; n.topic.events = { 'de-1': 'AgreementSigned' }; n.topic.features['q-2'] = 'Register'; n.topic.items['g-1'] = 'Registration'; const e = checkNames(BIZ2(), n).errs.join('\n'); return e.includes('没有行为 b-99') && e.includes('agreementSigned') && e.includes('事件 de-1 是领域核心的事件') && e.includes('都叫 Register') && e.includes('Registration') }],
  ['名字文件的检查：少起一样只提醒', () => { const n = NAMES(); delete n.topic.features['q-5']; const r = checkNames(BIZ2(), n); return !r.errs.length && r.warns.length === 1 && r.warns[0].includes('1 样') }],
  ['对照：g2 的 21 个文件认了 15 个，3 个基础设施，3 个认不出', () => g2.csum.linked && g2.csum.ok === 15 && g2.csum.infra === 3 && g2.csum.unknown === 3],
  ['自称领域服务、做的是命令里一步检查的文件认成那条命令：建档散在 2 处；只有注释的文件认不出，那项领域服务代码里没有', () => M2.get('feat:c-1').st === 'split' && M2.get('feat:c-1').places === 2 && ids(g2.code).get('file:src/participant-file/participant-registration.ts').st === 'ok' && ids(g2.code).get('file:src/fund/open-fund-on-allocation.ts').st === 'unknown' && M2.get('svc:ds-1').st === 'none'],
  ['中间标出：基金账户散在两处，余额不足这个错误代码里没有，参与者档案对上了但位置不对', () => M2.get('root:基金账户').st === 'split' && M2.get('root:基金账户').places === 2 && M2.get('err:agg/基金账户:基金账户余额不足').st === 'none' && M2.get('root:参与者档案').st === 'misplaced'],
  ['测试文件连线，不算一处', () => has(g2.links2, 'root:参与者档案', 'file:src/participant-file/participant-file.test.ts') && M2.get('root:参与者档案').st === 'misplaced' && has(g2.links2, 'feat:c-1', 'file:src/participant-file/register.test.ts') && M2.get('feat:c-1').places === 2],
  ['搬家的单子是算出来的：从现在的路径到该放的文件夹', () => g2.moves.some((m) => m.name === 'ParticipantFile' && m.from === 'src/participant-file/participant-file.ts' && m.to === 'home-care/domain/aggregates/participant-file/') && g2.moves.length === g2.csum.units.misplaced],
  ['已经在该放的文件夹里的算对上（前面多几级 src/ 不要紧）；应用层的照 <模块>/application/<主题>/ 算', () => { const T2 = targetOf(BIZ2(), NAMES()); const r = linkCode(T2, 'g2', { files: [{ path: 'src/modules/home-care/domain/aggregates/fund-account/x.ts', is: [{ topic: CORE, name: 'FundAccount' }] }, { path: 'src/home-care/application/participant-file-and-funds/fund-deduction-and-balance/commands/deduct.ts', is: [{ topic: 'g2', name: 'DeductFundForClaimLine' }] }] }); return ids(T2.mid).get('root:基金账户').st === 'ok' && ids(T2.mid).get('feat:c-4').st === 'ok' && !r.moves.length }],
  ['主题那一份还没有的连不了应用层：g5 应用层什么都不标，领域层照领域核心那一份照样连；只写了 g2 的文件算别的主题的', () => ![...M5.values()].some((n) => n.st && n.of === 'g5') && M5.get('root:基金账户').st === 'split' && g5.csum.other === 6 && g5.csum.ok === 9],
  ['领域核心那一份也没有的：中间什么都不标', () => { const T2 = targetOf(BIZ5(), { core: null, topic: null }); linkCode(T2, 'g5', MAP()); return ![...ids(T2.mid).values()].some((n) => n.st) }],
  ['没有对照文件：右边是空的，中间什么都不标', () => { const T2 = targetOf(BIZ2(), NAMES()); const r = linkCode(T2, 'g2', null); return !r.csum.linked && !r.links2.length && !r.code.kids.length && ![...ids(T2.mid).values()].some((n) => n.st) }],
  ['右边的文件标着它认成的那一种：聚合根、测试；不看的、认不出的不标', () => { const f = (p) => ids(g2.code).get('file:' + p); return f('src/fund/fund-account.ts').kind === '聚合根' && f('src/fund/fund.test.ts').kind === '测试' && f('src/app.ts').kind === '' && f('src/participant-file/copay-rate.ts').kind === '' }],
  ['对照文件的检查：样板的没有毛病', () => { const r = checkMap(MAP(), NAMESET()); return !r.errs.length && !r.warns.length && MAP().files.some((f) => f.is?.some((x) => x.topic === CORE)) }],
  ['对照文件的检查：上下文一层的东西写成主题号、主题一层的写成领域核心，报错并说 topic 该写什么', () => { const idx = NAMESET(), f = (is) => checkMap({ files: [{ path: 'src/x.ts', is: [is] }] }, idx).errs.join('\n'); const a = f({ topic: 'g2', name: 'FundAccount' }), b = f({ topic: CORE, name: 'Register' }); return a.includes('不是主题 g2 的名字文件里起的名字') && a.includes('topic 写「领域核心」') && b.includes('不是领域核心的名字文件里起的名字') && b.includes('topic 写那个主题的号') }],
  ['对照文件的检查：指着没起的名字、没有名字文件的主题、认不出又没写是什么、列了两次、最外面有不认识的键都报错', () => { const m = MAP(); m.files[1].is[0].name = 'Nope'; m.files[2].is[0].topic = 'g5'; delete m.files[3].note; m.files.push({ path: 'src/app.ts', infra: true }); m.root = 'x'; const r = checkMap(m, NAMESET()); const e = r.errs.join('\n'); return e.includes('Nope') && e.includes('还没有名字文件') && e.includes('写一句它是什么') && e.includes('列了两次') && e.includes('「root」') }],
  // 类里的属性和方法（用例照费用报销编）
  ['成员的属性和方法排进目标：属性带它是哪一种、指着谁；方法带入参的中文和发出的错误；装着的值对象带自己的属性；领域服务一个方法', () => {
    const m = ids(targetOf(BX(), BXN()).mid), root = m.get('root:报销单'), kid = m.get('kid:报销单/费用明细'), svc = m.get('svc:ds-1')
    const a = (n, x) => n.attrs.find((r) => r.name === x)
    return a(root, '申请人').en === 'applicantId' && a(root, '申请人').to === '员工 / 员工' && a(root, '费用明细').holds === '值对象' && a(root, '费用明细').many && a(root, '状态').cls === '状态'
      && root.methods.map((x) => x.id + '=' + x.en).join() === 'b-1=submit,b-2=returnToApplicant' && root.methods[0].in.join('；') === '报销事由；费用明细' && root.methods[0].throws.join() === 'ReasonMissing' && !root.methods[1].throws.length
      && kid.attrs.map((r) => r.name + '=' + r.en).join() === '金额=amount,发票号=invoiceNo' && !kid.methods.length
      && svc.methods.length === 1 && svc.methods[0].en === 'submit' && svc.methods[0].throws.join() === 'InvoiceAlreadyClaimed' && svc.methods[0].in.length === 2
  }],
  ['属性和方法不算进目标里的「样」，另数；页面上的样子不变（聚合根那一行照旧带着行为的说明）', () => { const r = targetOf(BX(), BXN()); return r.sum.units === targetOf(BX()).sum.units && r.sum.attrs === 6 && r.sum.methods === 3 && ids(r.mid).get('root:报销单').note === '行为：提交 submit、退回 returnToApplicant' }],
  ['名字文件的检查：属性、领域服务的方法都起全了，不报也不提醒；不同的类里属性可以同名', () => { const n = BXN(); n.core.members['报销单'].attrs['费用明细-发票号'] = 'reason'; const a = checkNames(BX(), BXN()), b = checkNames(BX(), n); return !a.errs.length && !a.warns.length && !b.errs.length && !b.warns.length }],
  ['名字文件的检查：没起的属性、没起的领域服务方法只提醒，数进没起名的', () => { const n = BXN(); delete n.core.members['报销单'].attrs['报销事由']; delete n.core.services['ds-1'].method; const r = checkNames(BX(), n); return !r.errs.length && r.warns.length === 1 && r.warns[0].includes('还有 2 样没有起英文名') && r.warns[0].includes('属性、方法') && targetOf(BX(), n).sum.unnamed === 2 }],
  ['名字文件的检查：业务模型里没有的属性、子概念的属性没写成「子概念名-属性名」、写法不对、一个类里两个属性同名、领域服务的方法写法不对，都报错', () => {
    const n = BXN(), at = n.core.members['报销单'].attrs
    at['报销理由'] = 'why'; at['金额'] = 'amount'; at['状态'] = 'Status'; at['申请人'] = 'reason'; n.core.services['ds-1'].method = 'Submit'
    const e = checkNames(BX(), n).errs.join('\n')
    return e.includes('成员「报销单」没有属性「报销理由」') && e.includes('没有属性「金额」（装着的实体、值对象的属性写成「子概念名-属性名」）') && e.includes('属性「状态」的名字「Status」写法不对') && e.includes('都叫 reason') && e.includes('一个类里属性的名字不重') && e.includes('领域服务「交一张报销单」的方法的名字「Submit」写法不对')
  }],
  ['对照：一个类对得怎么样，几个文件合起来算；对着两个类的文件照 of 分；测试文件不算', () => {
    const T2 = targetOf(BX(), BXN()), r = linkCode(T2, 'r1', BXMAP()), f = (id) => r.fits.find((x) => x.id === id), c = f('root:报销单'), l = f('kid:报销单/费用明细'), s = f('svc:ds-1')
    return r.fits.length === 3 && c.files.length === 2 && !c.unwritten.length && c.missing.attrs.join() === '费用明细' && !c.missing.methods.length && c.extra.attrs.map((x) => x.code).join() === 'createdBy'
      && ids(T2.mid).get('root:报销单').methods.find((x) => x.id === 'b-2').inCode.join() === 'sendBack' && l.missing.attrs.join() === '发票号' && !s.missing.methods.length && s.extra.methods.map((x) => x.code).join() === 'checkInvoice'
      && r.csum.fit.classes === 3 && r.csum.fit.missing === 2 && r.csum.fit.extra === 2
  }],
  ['对照：对着这个类的文件有一个没写 has，列在 unwritten 里', () => { const m = BXMAP(); delete m.files[1].has; const r = linkCode(targetOf(BX(), BXN()), 'r1', m), c = r.fits.find((x) => x.id === 'root:报销单'); return c.unwritten.join() === 'src/expense-claim/send-back.ts' && c.missing.methods.join() === 'b-2' }],
  // 原来一个主题一个模块，几个主题各算一份同名的类，has 里每一项写 topic 分开；现在成员、领域服务整个上下文只有一份
  ['对照文件的检查：成员、领域服务整个上下文只有一份，has 里不写 topic，写了的报错；is 里同一样写两次报错；看哪个主题时对着领域核心的文件都算看得到的', () => {
    const idx = BXIDX(), one = [{ topic: CORE, name: 'ExpenseClaim' }]
    const f = (is, rows) => ({ files: [{ path: 'src/shared/expense-claim.ts', is, has: { attrs: rows } }] })
    const good = checkMap(f(one, [{ code: 'reason', is: '报销事由' }, { code: 'memo' }]), idx).errs
    const withTopic = checkMap(f(one, [{ code: 'reason', is: '报销事由', topic: 'r1' }]), idx).errs.join('\n')
    const twice = checkMap(f([...one, ...one], [{ code: 'reason', is: '报销事由' }]), idx).errs.join('\n')
    const L = linkCode(targetOf(BX(), BXN()), 'r9', f(one, [{ code: 'reason', is: '报销事由' }])), file = (function find(n) { if (n.id === 'file:src/shared/expense-claim.ts') return n; for (const k of n.kids) { const x = find(k); if (x) return x } return null })(L.code)
    return !good.length && withTopic.includes('写了 topic') && withTopic.includes('拿掉它') && twice.includes('ExpenseClaim 写了两次') && file.st === 'ok' && file.has.attrs.length === 1
  }],
  ['对照文件的检查：has 写对了的不报；测试文件、仓储不写 has 也不提醒', () => { const r = checkMap(BXMAP(), BXIDX()); return !r.errs.length && !r.warns.length }],
  ['对照文件的检查：对着成员或者领域服务的文件没写 has，只提醒', () => { const m = BXMAP(); delete m.files[0].has; const r = checkMap(m, BXIDX()); return !r.errs.length && r.warns.length === 1 && r.warns[0].includes('文件 src/expense-claim/expense-claim.ts 对着聚合根 ExpenseClaim，没有写 has') }],
  ['对照文件的检查：has 的 is 目标里没有、对着两个类没写 of、of 不是这个文件的类、同一个名字列了两次、不认识的键、测试文件写了 has、不对着成员的文件写了 has，都报错', () => {
    const m = BXMAP(), fs0 = m.files
    fs0[0].has.attrs.push({ code: 'reason2', is: '报销理由' }, { code: 'reason' }, { code: 'total', type: 'number' }); fs0[0].has.methods.push({ code: 'approve', is: 'b-9' }); fs0[0].has.extra = []
    fs0[2].has.attrs.push({ code: 'invoiceNo', is: '发票号' }, { code: 'currency', of: 'ExpenseClaim' })
    fs0[3].has = { attrs: [] }; fs0[4].has = { methods: [] }
    const e = checkMap(m, BXIDX()).errs.join('\n')
    return e.includes('属性 reason2 认到的「报销理由」不是 ExpenseClaim 在目标里的属性') && e.includes('方法 approve 认到的「b-9」不是 ExpenseClaim 在目标里的方法') && e.includes('属性 reason（ExpenseClaim）列了两次') && e.includes('属性 total 有不认识的键「type」') && e.includes('has 里有不认识的键「extra」')
      && e.includes('对着 2 个类（ExpenseLine、ExpenseClaimSubmission），属性 invoiceNo 要写 of') && e.includes('of「ExpenseClaim」不是这个文件对着的类') && e.includes('expense-claim.test.ts 是测试文件，不写 has') && e.includes('expense-claim-repository.ts 写了 has，可它没有对着成员或者领域服务')
  }],
  ['样板：对着成员的文件都写了 has；基金账户散在两个文件里，合起来缺「她名下的基金」、多一个 accounts', () => { const f = g2.fits.find((x) => x.id === 'root:基金账户'); return MAP().files.filter((x) => x.has).length === 4 && f.files.length === 2 && f.missing.attrs.join() === '她名下的基金' && !f.missing.methods.length && f.extra.attrs.map((x) => x.code).join() === 'accounts' }],
  ['页面脚本跑得通，按地址开 g5：两部分对着摆，没有业务模型那一部分', () => !pageErr && main().includes('服务发生与申报') && main().includes('<h2>目标代码结构</h2>') && main().includes('<h2>现有的代码</h2>') && main().includes('class="side l"') && main().includes('class="side r"') && !main().includes('<h2>业务模型')],
  ['页面换到 g2：图例上数着四种线，行上标着对得怎么样，有搬家的单子', () => { const go = (h) => { global.location.hash = '#' + encodeURIComponent(h); global.window.handlers.hashchange() }; go('样例系统/g2'); const h = main(), n = (k) => +parseInt(h.split(k + ' <b>')[1]); go('样例系统/g5'); return h.includes('搬家的单子：8 个文件') && h.includes('分在 2 个文件里') && h.includes('放的位置不对') && h.includes('不看：基础设施和接线') && n('对得上') === 32 && n('名字不一样') === 1 && n('代码里没有') === 26 && n('目标里没有') === 8 && h.split('<span class="xt">代码里没有</span>').length === 27 && h.split('<span class="xt">目标里没有</span>').length === 9 }],
  ['「只看对不上的」时，里面有对不上的行的组留着组名、点得开，别的组不画；鼠标停在收着的组名上，画到它上面的线亮起来', () => { const h = fs.readFileSync(path.join(ROOT, 'pages', '架构与代码', '小样.html'), 'utf8'); return h.includes('#wrap.only .xgp:not(.bad){display:none}') && !h.includes('#wrap.only .xg{display:none}') && h.includes("closest?.('.xr,.xh,.xgp > .xg')") && h.includes('(a && idOf(a) === id) || (b && idOf(b) === id)') }],
  ['类是一张卡片，里面分属性、方法两组，点组名可以收起这一组，每一行写业务上的名字和英文名；代码里没有的属性那一行标出来，名字不一样的两头都标', () => { const go = (h) => { global.location.hash = '#' + encodeURIComponent(h); global.window.handlers.hashchange() }; go('样例系统/g2'); const h = main(); go('样例系统/g5'); return /data-id="root:参与者档案"[^>]*>.*?<div class="xgp[^"]*" data-gid="root:参与者档案#ga"><div class="xg">属性<small>.*?<div class="xgp[^"]*" data-gid="root:参与者档案#gm"><div class="xg">方法<small>/s.test(h) && /data-id="root:参与者档案#a2" data-st="miss"[^>]*><i class="xk"><\/i><span>决定通知书<\/span><span class="xe">noticeOfDecisionId<\/span>/.test(h) && h.includes('data-id="root:基金账户#a0" data-st="diff"') && h.includes('data-id="file:src/fund/fund.ts#a0" data-st="diff"') && h.includes('data-id="root:参与者档案#m0" data-st="ok"') }],
  ['右边的文件照对照列：写了属性和方法的文件是一张卡片，目标里没有的那一行标出来；认不出的文件标目标里没有；每个文件有「看全文」', () => { const go = (h) => { global.location.hash = '#' + encodeURIComponent(h); global.window.handlers.hashchange() }; go('样例系统/g2'); const h = main(); go('样例系统/g5'); return h.includes('data-id="file:src/participant-file/participant-file.ts#a1" data-st="extra"') && h.includes('data-id="file:src/participant-file/copay-rate.ts" data-st="extra"') && h.includes('data-file="file:src/fund/fund.ts">看全文</a>') && h.includes('data-id="file:src/app.ts" data-st="na"') }],
  ['数据：对着成员的文件那一行带着对照里写的 has，测试文件、仓储不带', () => { const c = ids(g2.code); return c.get('file:src/fund/fund.ts').has.attrs.length === 2 && !c.get('file:src/fund/fund.test.ts').has && !c.get('file:src/fund/fund-repository.ts').has }],
  ['主题那一份名字文件还没有的（g5）：应用层的行一行都不标对不上，领域层照领域核心那一份照样标；对照里认不出的文件照旧标目标里没有', () => { const h = main(); return !/data-id="(feat|stage|item|topic|otopic|err:app)[^"]*"[^>]*data-st="(miss|diff)"/.test(h) && /data-id="root:[^"]*"[^>]*data-st="miss"/.test(h) && h.includes('代码里没有 <b>19</b>') && h.includes('data-id="file:src/participant-file/copay-rate.ts" data-st="extra"') }],
  ['里面有对不上的行的卡片带 bad，「只看对不上的」照它留；都对得上的卡片不带', () => { const go = (h) => { global.location.hash = '#' + encodeURIComponent(h); global.window.handlers.hashchange() }; go('样例系统/g2'); const h = main(); go('样例系统/g5'); return /<div class="xc bad"><div class="xh" data-id="root:基金账户"/.test(h) && /<div class="xc"><div class="xh" data-id="kid:参与者档案\/批到的分级和路径"/.test(h) && html.includes('#wrap.only .xc:not(.bad){display:none}') }],
  ['页面上几处共用的错误只画一行，排在领域服务那一层的错误夹里，后面带着是哪几处发出的', () => { const th = global.window.DATA.TARGET['样例系统'].themes.find((x) => x.id === 'g2'), keep = th.mid; th.mid = targetOf(BIZ2S(), NAMES2S()).mid; const go = (h) => { global.location.hash = '#' + encodeURIComponent(h); global.window.handlers.hashchange() }; go('样例系统/g2'); const h = main(); th.mid = keep; go('样例系统/g5'); return h.split('>' + SHARED + '<').length === 2 && h.includes('ds-1、ds-2 都发出这个错误，只排在这一处') && h.includes('FileAlreadyRegistered') }],
  ['没有名字文件的主题顶上说一句，不一行行标', () => main().includes('这个主题还没有起英文名') && !main().includes('class="un"')],
  ['左边是一层套一层的卡片：层、聚合、事项、段各是一张，错误这样的一样一行', () => { const h = main(); return /<div class="xh" data-id="dom"[^>]*><i class="xk">层<\/i>/.test(h) && /<i class="xk">聚合<\/i>/.test(h) && /<i class="xk">事项<\/i>/.test(h) && /<i class="xk">段<\/i>/.test(h) && /<div class="xr" data-id="err:[^"]*"[^>]*><i class="xk">错误<\/i>/.test(h) }],
  ['左边栏列出主题，当前的那个亮着', () => els.nav.innerHTML.includes('服务发生与申报') && els.nav.innerHTML.includes('参与者档案与她名下的钱') && /class="sub on"[^>]*>服务发生与申报/.test(els.nav.innerHTML)],
  ['点右边一个文件，下面摆出它的路径，去取全文', () => { showFile('file:src/fund/fund.ts'); return els.codebox.innerHTML.includes('src/fund/fund.ts') && els.codebox.innerHTML.includes('在取') }],
  ['左边栏每个上下文下面有「规范」一组，没定的标模板；最上面是全局结构', () => els.nav.innerHTML.includes('规范') && els.nav.innerHTML.includes('>结构设计<') && els.nav.innerHTML.includes('技术选型') && els.nav.innerHTML.includes('全局结构')],
  ['规范：技术选型是问答表，文件命名是文件结构小样', () => { const go = (h) => { global.location.hash = '#' + h; global.window.handlers.hashchange() }; go(encodeURIComponent('样例系统') + '/' + encodeURIComponent('规范') + '/' + encodeURIComponent('技术选型')); const a = main().includes('class="t qa"') && main().includes('技术选型'); go(encodeURIComponent('样例系统') + '/' + encodeURIComponent('规范') + '/' + encodeURIComponent('文件命名')); const b = main().includes('tree-sample') && main().includes('participant-file'); go(encodeURIComponent('样例系统') + '/' + encodeURIComponent('规范') + '/' + encodeURIComponent('结构设计')); const c = main().includes('<svg') && !main().includes('画的是模板'); go(encodeURIComponent('全局结构')); const d = main().includes('全局结构') && main().includes('<svg') && main().includes('画的是模板'); go(encodeURIComponent('样例系统/g5')); return a && b && c && d }],
  ['规范上拿不准的：没答的带一个框和「答」，左边栏那一样规范和上下文那一行都写几条待答，按「答」发给工作台；答过的写出答的，按「改答案」再答带 change', () => {
    const go = (h) => { global.location.hash = '#' + h; global.window.handlers.hashchange() }
    const sp = global.window.DATA.SPECS['样例系统'].技术选型, keepAsks = sp.asks, O = global.window.DATA.OPEN, sent = []
    const keepFetch = global.fetch; global.fetch = (u, o) => { sent.push([u, JSON.parse(o.body)]); return { then: () => ({ then: () => {} }) } }
    const click = (sel, btn) => els.main.handlers.click({ target: { closest: (s) => (s === sel ? btn : null) } })
    sp.asks = [{ q: '新的一问', text: '办法一还是办法二，偏向一' }, { q: '另一问', text: '甲还是乙', answer: '甲', answeredAt: '2026-12-13' }]; O['样例系统/规范/技术选型'] = 1
    go(encodeURIComponent('样例系统') + '/' + encodeURIComponent('规范') + '/' + encodeURIComponent('技术选型'))
    const h = main(), a = h.includes('data-ans="0"') && !h.includes('data-ans="1"') && h.includes('答的（2026-12-13）：<b>甲</b>') && h.includes('data-re="1"') && /技术选型<i class="open"[^>]*>1 条待答<\/i>/.test(els.nav.innerHTML) && /个业务主题<\/small><i class="open"[^>]*>1 条待答<\/i>/.test(els.nav.innerHTML)
    click('button[data-ans]', { dataset: { ans: '0' }, parentNode: { querySelector: () => ({ value: ' 照偏向 ' }) } })
    click('button[data-re]', { dataset: { re: '1' } })
    const b = main().includes('data-ans="1" data-change="1"') && main().includes('不改了')
    click('button[data-ans]', { dataset: { ans: '1', change: '1' }, parentNode: { querySelector: () => ({ value: '乙' }) } })
    sp.asks = keepAsks; delete O['样例系统/规范/技术选型']; global.fetch = keepFetch; click('button[data-re]', { dataset: { re: '1' } })
    return a && b && sent.length === 2 && sent[0][0] === 'api/答' && sent[0][1].spec === '技术选型' && sent[0][1].index === 0 && sent[0][1].q === '新的一问' && sent[0][1].text === '照偏向' && !sent[0][1].change && sent[1][1].change === true && sent[1][1].text === '乙'
  }],
  ['前端的两份规范：没有前端的上下文，左边栏不列；定了前端的规范，左边栏列「结构设计（前端）」「文件命名（前端）」，各照前端画，写明存在 -前端 的文件里', () => {
    const go = (k) => { global.location.hash = '#' + encodeURIComponent('样例系统') + '/' + encodeURIComponent('规范') + '/' + encodeURIComponent(k); global.window.handlers.hashchange() }
    const D0 = global.window.DATA, sp = D0.SPECS['样例系统']
    go('结构设计'); const none = !els.nav.innerHTML.includes('（前端）')
    sp['结构设计-前端'] = JSON.parse(JSON.stringify(D0.TEMPLATES['结构设计-前端']))
    go('结构设计-前端'); const nav = els.nav.innerHTML.includes('>结构设计（前端）<') && els.nav.innerHTML.includes('文件命名（前端）（模板）'), a = main().includes('struct front') && main().includes('结构设计-前端.json') && main().includes('结构设计（前端）') && !main().includes('还没定，画的是模板')
    go('文件命名-前端'); const b = main().includes('tree-sample') && main().includes('文件命名-前端.json') && main().includes('MessageList.tsx') && main().includes('还没定，画的是模板')
    go('结构设计'); const c = !main().includes('struct front')
    delete sp['结构设计-前端']; global.location.hash = '#' + encodeURIComponent('样例系统/g5'); global.window.handlers.hashchange()
    return none && nav && a && b && c
  }],
  ['前端的两份规范：定下的全局结构里有这个上下文的前端，还没定的时候左边栏列出前端的两份模板', () => {
    const G = global.window.DATA.GLOBAL, keep = { from: G.fromTemplate, nodes: G.nodes }
    G.fromTemplate = false; G.nodes = [...(G.nodes ?? []), { id: 'web', name: '网页', kind: '前端', context: '样例系统', holds: '给人用的网页' }]
    const go = (h) => { global.location.hash = '#' + h; global.window.handlers.hashchange() }
    go(encodeURIComponent('样例系统') + '/' + encodeURIComponent('规范') + '/' + encodeURIComponent('技术选型'))
    const ok = els.nav.innerHTML.includes('结构设计（前端）（模板）') && els.nav.innerHTML.includes('文件命名（前端）（模板）')
    G.fromTemplate = keep.from; G.nodes = keep.nodes; go(encodeURIComponent('样例系统/g5'))
    return ok && !els.nav.innerHTML.includes('（前端）')
  }],
  ['前端结构设计里功能管的屏写一屏的全称：工作台里点过去是界面页上的那一屏；不是四截的认不出，只摆出来、不带链接', () => {
    const h = frontView({ features: [{ dir: 'expense-review', holds: '审报销单', screens: ['报销系统/r1/g-1.2/todo', '报销系统/r1/g-1.2/approve', 'N-01/list'] }], layers: [{ name: 'components' }] })
    return h.includes('<li><b>expense-review/</b> 的屏：<a class="scr" href="/sample/' + encodeURIComponent('界面') + '#' + ['报销系统', 'r1', 'g-1.2', 'todo'].map(encodeURIComponent).join('/') + '" title="到界面页看这一屏"><code>报销系统/r1/g-1.2/todo</code></a>、<a class="scr" href="/sample/')
      && h.includes('<code>报销系统/r1/g-1.2/approve</code></a>、<code>N-01/list</code></li>') && !h.includes('旧写法') && h.includes('>3 屏<')
  }],
  ['没有数据的时候说一句去工作台看', () => { const T0 = global.window.DATA; global.window.DATA = {}; let ok = false; try { eval(script); ok = main().includes('在工作台里打开') } finally { global.window.DATA = T0 } return ok }],
  ['单开时（没有工作台）：顶栏写死四页，没有项目管理；功能管的屏只摆出来，不带链接', () => {
    const T0 = global.window.DATA; global.window.DATA = {}; let top = '', h = ''
    try { eval(script); top = els.topbar.innerHTML; h = frontView({ features: [{ dir: 'expense-review', screens: ['报销系统/r1/g-1.2/todo'] }], layers: [] }) } finally { global.window.DATA = T0 }
    return top.includes('<span>总览</span><span>业务</span><span>界面</span><span class="on">架构与代码</span>') && !top.includes('项目管理') && h.includes('的屏：<code>报销系统/r1/g-1.2/todo</code></li>') && !h.includes('class="scr"')
  }],
]
let bad = 0
for (const [name, f] of cases) { let ok = false; try { ok = f() } catch (e) { console.log('  出错：' + e.message) } if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${name}`) }
if (pageErr) console.log(pageErr)
console.log(bad ? `${bad} 条不过` : `${cases.length} 条，全过`)
process.exit(bad ? 1 : 0)
