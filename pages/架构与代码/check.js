// 「架构与代码」页的检查：先查 lib/target.js 对样板算出来的两棵树和线，再给 document 装个假的，用工作台给的数据把页面脚本跑一遍
const fs = require('fs'), path = require('path')
const ROOT = path.join(__dirname, '..', '..')
const { pageData } = require(path.join(ROOT, 'lib', 'project.js'))
const { targetOf, checkNames, linkCode, checkMap, unitsByName } = require(path.join(ROOT, 'lib', 'target.js'))
const MAP = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'sample', '上下文', '样例系统', '代码', '对照.json'), 'utf8'))
const NAMESET = () => new Set(unitsByName(targetOf(BIZ2(), NAMES()).mid).keys())
const BIZ2 = () => JSON.parse(JSON.stringify(pageData(path.join(ROOT, 'sample'), '业务').BIZ['样例系统'].MODULES.g2))
const BIZ5 = () => JSON.parse(JSON.stringify(pageData(path.join(ROOT, 'sample'), '业务').BIZ['样例系统'].MODULES.g5))
// g5 没有名字文件，用例里临时给它起几个名字，看段的文件夹怎么算
const NAMES5 = () => ({ module: 'service-and-claims', items: { 'g-1': 'service-claim', 'g-2': 'care-management' }, stages: { 'g-1.1': 'recording', 'g-1.2': 'claiming', 'g-1.3': 'review-and-deduction' }, features: { 'c-6': 'SubmitClaimLines', 'c-5': 'RecordCareManagement' } })
const goalOf = (t, id) => { let hit = null; (function w(l) { for (const g of l ?? []) { if (g.id === id) hit = g; w(g['sub-goals']) } })(t.goals); return hit }
const NAMES = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'sample', '上下文', '样例系统', '模型', 'g2', '名字.json'), 'utf8'))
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
  ['g2：目标里 28 样，8 个错误，两个聚合根、两个仓储', () => g2.sum.units === 28 && g2.sum.byKind['错误'] === 8 && g2.sum.byKind['聚合根'] === 2 && g2.sum.byKind['仓储接口'] === 2],
  ['g2：左边每一句最下面都落到了行为、属性、约束或者叫别的主题办的那一步', () => g2.sum.loose === 0],
  ['错误的名字用规则的检查上写的 error，同一个聚合里同一个名字只出一次', () => labels(M2, '错误').includes('基金账户余额不足') && labels(M2, '错误').includes('这个编号已经有参与者档案') && labels(M5, '错误').filter((x) => x === '申报行不是审核通过').length === 1],
  ['命令上的检查发出的错误归应用层它所在的文件夹', () => M2.has('item:g-1:错误') && M2.get('item:g-1:错误').kids.some((k) => k.label === '这个编号已经有参与者档案')],
  ['拦下的约束连到那一步检查发出的错误', () => has(g2.links, 'con:g-2.1.1/c2', 'err:agg/基金账户:基金账户余额不足')],
  ['最下面的行为连到聚合根，落在子概念上的属性连到那个值对象', () => has(g2.links, 'act:g-2.1.1', 'root:基金账户') && g2.links.some((l) => l[0].startsWith('fact:g-3.1#') && l[1] === 'kid:参与者档案/批到的分级和路径')],
  ['事项、段、命令、领域服务都连上了', () => has(g2.links, 'goal:g-1', 'item:g-1') && has(g5.links, 'goal:g-1.3', 'stage:g-1.3') && has(g5.links, 'goal:g-1.2', 'stage:g-1.2') && has(g2.links, 'goal:g-1.1', 'feat:c-1') && has(g2.links, 'goal:g-1.2.2', 'svc:ds-1')],
  ['叫别的主题办的那一步连到对着那个主题的端口', () => g2.links.some((l) => l[0].startsWith('ext:') && l[1] === 'port:服务发生与申报')],
  ['应用层事项一层、段一层：每一段都有文件夹，只有一步的段也有', () => { const st = M5.get('item:g-1')?.kids.filter((k) => k.kind === '段'); return st.length === 3 && st.map((k) => k.code).join() === 'g-1.1,g-1.2,g-1.3' && M5.get('stage:g-1.2:命令').kids.some((k) => k.code === 'c-6') && M5.get('stage:g-1.2:查询').kids.some((k) => k.code === 'q-1') }],
  ['没有分段的事项，命令、查询直接放在事项下面；没有「事项自己的路线」这一层，一个号只起一个名字', () => M5.get('item:g-2').kids.every((k) => k.kind === '夹') && M5.get('item:g-2:命令').kids.some((k) => k.code === 'c-5') && M2.get('item:g-1:命令').kids.length === 2 && ![...M2.values(), ...M5.values()].some((n) => n.kind === '流程' || n.id.startsWith('flow:'))],
  ['段里面再分的路线不另起文件夹，它下面的命令归它所在的段', () => !M5.has('stage:g-1.1.2.1') && ['c-1', 'c-2', 'c-3'].every((c) => M5.get('stage:g-1.1:命令').kids.some((k) => k.code === c)) && M5.get('stage:g-1.3:事件响应').kids.some((k) => k.code === 'h-1')],
  ['段的那一行是它那一整句，不截成头 16 个字；页面给它换行', () => { const d = goalOf(BIZ5(), 'g-1.3').desc; return d.length > 30 && M5.get('stage:g-1.3').label === d && html.includes('.row.k-段{white-space:normal') }],
  ['事项下面既有段又有直接挂着的步骤：不在哪一段里的命令直接放在事项下面', () => { const t = BIZ5(); delete goalOf(t, 'g-1.2').stage; const m = ids(targetOf(t).mid); return !m.has('stage:g-1.2') && m.get('item:g-1:命令').kids.some((k) => k.code === 'c-6') && m.get('item:g-1').kids.filter((k) => k.kind === '段').length === 2 }],
  ['段里面再分的段不另起文件夹，它下面的命令归事项下面的那一段', () => { const t = BIZ5(); goalOf(t, 'g-1.1.1').stage = true; const m = ids(targetOf(t).mid); return !m.has('stage:g-1.1.1') && m.get('stage:g-1.1:命令').kids.some((k) => k.code === 'c-1') }],
  ['段的文件夹名写在名字文件的 stages 里：命令放在 application/<事项>/<段>/commands/', () => { const m = ids(targetOf(BIZ5(), NAMES5()).mid); return m.get('stage:g-1.2').en === 'claiming' && m.get('stage:g-1.2').path === 'application/service-claim/claiming/' && m.get('feat:c-6').path === 'application/service-claim/claiming/commands/' && m.get('feat:c-5').path === 'application/care-management/commands/' }],
  ['名字文件的检查：还写着 flows 的报错并说换成 stages；stages 指着不是事项下面的段的报错；同一个事项下面两段同名报错', () => { const a = checkNames(BIZ5(), { ...NAMES5(), flows: { 'g-1': 'x' } }).errs.join('\n'); const n = NAMES5(); n.stages['g-1.1.2.1'] = 'invoices'; n.stages['g-1.3'] = 'claiming'; const b = checkNames(BIZ5(), n).errs.join('\n'); return a.includes('flows 这一栏没有了') && a.includes('stages') && b.includes('段 g-1.1.2.1 不是事项下面写 stage: true 的那一句') && b.includes('的文件夹都叫 claiming') && !checkNames(BIZ5(), NAMES5()).errs.length }],
  ['别的主题发来的事件不在这边定义', () => !labels(M2, '事件').includes('申报行审核通过') && labels(M5, '事件').includes('申报行审核通过')],
  ['放给外面调用的进 application', () => M5.get('app').kids.length === 2 && M2.get('app').kids.length === 0],
  ['没写 error 的检查先用整句的头一句顶着，带一句说明', () => { const t = JSON.parse(JSON.stringify(require(path.join(ROOT, 'lib', 'project.js')).pageData(SAMPLE, '业务').BIZ['样例系统'].MODULES.g2)); delete t.members[1].behaviors.find((b) => b.id === 'b-7').steps[1].error; const r = targetOf(t), e = [...ids(r.mid).values()].find((n) => n.id === 'err:agg/基金账户:b-7#2'); return !!e && e.note.includes('还没有写错误的名字') }],
  ['类名带种类后缀的，文件夹名不带', () => { const n = NAMES(); n.members['基金账户'].name = 'FundAccountAggregateRoot'; const m = ids(targetOf(BIZ2(), n).mid); return m.get('root:基金账户').path === 'domain/aggregates/fund-account/' && m.get('repo:基金账户').en === 'FundAccountAggregateRootRepository' }],
  ['g2 有名字文件：每一样都起了，聚合根、错误、命令带着英文名和放在哪个文件夹', () => g2.sum.named && g2.sum.unnamed === 0 && M2.get('root:基金账户').en === 'FundAccount' && M2.get('root:基金账户').path === 'domain/aggregates/fund-account/' && M2.get('err:agg/基金账户:基金账户余额不足').path === 'domain/aggregates/fund-account/errors/' && M2.get('feat:c-4').path === 'application/fund-deduction-and-balance/commands/' && M2.get('feat:c-1').path === 'application/registration-and-allocation/commands/'],
  ['样板的名字文件沿用现有的代码里的名字：建档叫 register，重复的错误叫 DuplicateParticipant', () => M2.get('root:参与者档案').note.includes('register') && M2.get('err:app/item:g-1:这个编号已经有参与者档案').en === 'DuplicateParticipant'],
  ['样板的结构设计里主题的文件夹照名字文件的 module 写', () => { const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'sample', '上下文', '样例系统', '代码', '规范', '结构设计.json'), 'utf8')); return st.modules.find((m) => m.topic === 'g2').dir === NAMES().module }],
  ['仓储的名字跟着聚合根，行为的英文名写在聚合根那一行', () => M2.get('repo:基金账户').en === 'FundAccountRepository' && M2.get('root:基金账户').note.includes('扣 deduct') && M2.get('port:服务发生与申报').path === 'ports/' && M2.get('app').path === './'],
  ['g5 没有名字文件：不带英文名', () => !g5.sum.named && g5.sum.unnamed > 0 && !M5.get('root:申报行').en],
  ['名字文件的检查：样板的没有毛病', () => { const r = checkNames(BIZ2(), NAMES()); return !r.errs.length && !r.warns.length }],
  ['名字文件的检查：指着没有的行为、类名小写、两样重名、文件夹名带大写都报错', () => { const n = NAMES(); n.members['基金账户'].behaviors['b-99'] = 'x'; n.events['e-1'] = 'agreementSigned'; n.features['q-2'] = 'Register'; n.items['g-1'] = 'Registration'; const e = checkNames(BIZ2(), n).errs.join('\n'); return e.includes('没有行为 b-99') && e.includes('agreementSigned') && e.includes('都叫 Register') && e.includes('Registration') }],
  ['名字文件的检查：少起一样只提醒', () => { const n = NAMES(); delete n.features['q-5']; const r = checkNames(BIZ2(), n); return !r.errs.length && r.warns.length === 1 && r.warns[0].includes('1 样') }],
  ['对照：g2 的 21 个文件认了 15 个，3 个基础设施，3 个认不出', () => g2.csum.linked && g2.csum.ok === 15 && g2.csum.infra === 3 && g2.csum.unknown === 3],
  ['自称领域服务、做的是命令里一步检查的文件认成那条命令：建档散在 2 处；只有注释的文件认不出，那项领域服务代码里没有', () => M2.get('feat:c-1').st === 'split' && M2.get('feat:c-1').places === 2 && ids(g2.code).get('file:src/participant-file/participant-registration.ts').st === 'ok' && ids(g2.code).get('file:src/fund/open-fund-on-allocation.ts').st === 'unknown' && M2.get('svc:ds-1').st === 'none'],
  ['中间标出：基金账户散在两处，余额不足这个错误代码里没有，参与者档案对上了但位置不对', () => M2.get('root:基金账户').st === 'split' && M2.get('root:基金账户').places === 2 && M2.get('err:agg/基金账户:基金账户余额不足').st === 'none' && M2.get('root:参与者档案').st === 'misplaced'],
  ['测试文件连线，不算一处', () => has(g2.links2, 'root:参与者档案', 'file:src/participant-file/participant-file.test.ts') && M2.get('root:参与者档案').st === 'misplaced' && has(g2.links2, 'feat:c-1', 'file:src/participant-file/register.test.ts') && M2.get('feat:c-1').places === 2],
  ['搬家的单子是算出来的：从现在的路径到该放的文件夹', () => g2.moves.some((m) => m.name === 'ParticipantFile' && m.from === 'src/participant-file/participant-file.ts' && m.to === 'participant-file-and-funds/domain/aggregates/participant-file/') && g2.moves.length === g2.csum.units.misplaced],
  ['已经在该放的文件夹里的算对上（前面多几级 src/ 不要紧）', () => { const T2 = targetOf(BIZ2(), NAMES()); const r = linkCode(T2, 'g2', { files: [{ path: 'src/modules/participant-file-and-funds/domain/aggregates/fund-account/x.ts', is: [{ topic: 'g2', name: 'FundAccount' }] }] }); return ids(T2.mid).get('root:基金账户').st === 'ok' && !r.moves.length }],
  ['没有起英文名的主题连不了：g5 中间什么都不标，文件算别的主题的', () => ![...M5.values()].some((n) => n.st) && g5.csum.other === 15],
  ['没有对照文件：右边是空的，中间什么都不标', () => { const T2 = targetOf(BIZ2(), NAMES()); const r = linkCode(T2, 'g2', null); return !r.csum.linked && !r.links2.length && !r.code.kids.length && ![...ids(T2.mid).values()].some((n) => n.st) }],
  ['右边的文件标着它认成的那一种：聚合根、测试；不看的、认不出的不标', () => { const f = (p) => ids(g2.code).get('file:' + p); return f('src/fund/fund-account.ts').kind === '聚合根' && f('src/fund/fund.test.ts').kind === '测试' && f('src/app.ts').kind === '' && f('src/participant-file/copay-rate.ts').kind === '' }],
  ['对照文件的检查：样板的没有毛病', () => { const r = checkMap(MAP(), { g2: NAMESET(), g5: null }); return !r.errs.length && !r.warns.length }],
  ['对照文件的检查：指着没起的名字、没有名字文件的主题、认不出又没写是什么、列了两次、最外面有不认识的键都报错', () => { const m = MAP(); m.files[1].is[0].name = 'Nope'; m.files[2].is[0].topic = 'g5'; delete m.files[3].note; m.files.push({ path: 'src/app.ts', infra: true }); m.root = 'x'; const r = checkMap(m, { g2: NAMESET(), g5: null }); const e = r.errs.join('\n'); return e.includes('Nope') && e.includes('还没有名字文件') && e.includes('写一句它是什么') && e.includes('列了两次') && e.includes('「root」') }],
  ['页面脚本跑得通，按地址开 g5', () => !pageErr && main().includes('服务发生与申报') && main().includes('目标代码结构') && main().includes('现有的代码') && main().includes('class="col left"')],
  ['页面换到 g2：右边连上了，标着状态，有搬家的单子', () => { global.location.hash = '#' + encodeURIComponent('样例系统/g2'); global.window.handlers.hashchange(); const ok = main().includes('搬家的单子：8 个文件') && main().includes('散在 2 处') && main().includes('代码里没有') && main().includes('认不出') && main().includes('s-infra'); global.location.hash = '#' + encodeURIComponent('样例系统/g5'); global.window.handlers.hashchange(); return ok }],
  ['没有名字文件的主题顶上说一句，不一行行标', () => main().includes('这个主题还没有起英文名') && !main().includes('class="un"')],
  ['三栏画出缩进的线，左边带约束、行为，中间带聚合、事项', () => main().includes('class="tg') && main().includes('k-约束') && main().includes('k-行为') && main().includes('k-聚合') && main().includes('k-事项')],
  ['左边栏列出主题，当前的那个亮着', () => els.nav.innerHTML.includes('服务发生与申报') && els.nav.innerHTML.includes('参与者档案与她名下的钱') && /class="sub on"[^>]*>服务发生与申报/.test(els.nav.innerHTML)],
  ['点右边一个文件，下面摆出它的路径，去取全文', () => { showFile('file:src/fund/fund.ts'); return els.codebox.innerHTML.includes('src/fund/fund.ts') && els.codebox.innerHTML.includes('在取') }],
  ['左边栏每个上下文下面有「规范」一组，没定的标模板；最上面是全局结构', () => els.nav.innerHTML.includes('规范') && els.nav.innerHTML.includes('>结构设计<') && els.nav.innerHTML.includes('技术选型') && els.nav.innerHTML.includes('全局结构')],
  ['规范：技术选型是问答表，文件命名是文件结构小样', () => { const go = (h) => { global.location.hash = '#' + h; global.window.handlers.hashchange() }; go(encodeURIComponent('样例系统') + '/' + encodeURIComponent('规范') + '/' + encodeURIComponent('技术选型')); const a = main().includes('class="t qa"') && main().includes('技术选型'); go(encodeURIComponent('样例系统') + '/' + encodeURIComponent('规范') + '/' + encodeURIComponent('文件命名')); const b = main().includes('tree-sample') && main().includes('participant-file'); go(encodeURIComponent('样例系统') + '/' + encodeURIComponent('规范') + '/' + encodeURIComponent('结构设计')); const c = main().includes('<svg') && !main().includes('画的是模板'); go(encodeURIComponent('全局结构')); const d = main().includes('全局结构') && main().includes('<svg') && main().includes('画的是模板'); go(encodeURIComponent('样例系统/g5')); return a && b && c && d }],
  ['没有数据的时候说一句去工作台看', () => { const T0 = global.window.DATA; global.window.DATA = {}; let ok = false; try { eval(script); ok = main().includes('在工作台里打开') } finally { global.window.DATA = T0 } return ok }],
]
let bad = 0
for (const [name, f] of cases) { let ok = false; try { ok = f() } catch (e) { console.log('  出错：' + e.message) } if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${name}`) }
if (pageErr) console.log(pageErr)
console.log(bad ? `${bad} 条不过` : `${cases.length} 条，全过`)
process.exit(bad ? 1 : 0)
