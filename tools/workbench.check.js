// 工作台写回文件那几样的检查：按「定下」、答问题、留言时，核对是不是现在这一版；角色正在改的那一份先按不了。
// 在临时目录里起一个小项目，直接调 lib/project.js 的 pageData 和 applyAction。
// 用法：node tools/workbench.check.js   （全过退出码 0；有不过的列出来、退出码 1）
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pageData, applyAction, writerOf, codeText } = require('../lib/project.js')

const P = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-check-'))
const write = (rel, data) => { const p = path.join(P, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data, null, 2)); return p }
const read = (rel) => JSON.parse(fs.readFileSync(path.join(P, rel), 'utf8'))
const UI = '上下文/后台/界面/', FLOW = '上下文/后台/业务/流程/01-开户.json'

function reset() {
  write('项目.json', { name: '检查用', contexts: [{ id: 'c1', name: '后台', role: '', c: 2 }], kernel: { concepts: [] } })
  write('现场.json', { now: [], waiting: [] })
  write(UI + 'N-1.json', { req: 'N-1', title: '开账户', topic: 'g1', views: [{ who: '管理员', screens: [
    { id: 'a', title: '填表', file: 'a.html', step: 'g-1.1', shows: ['名字'], does: [{ act: '保存', to: 'b' }], asks: [{ id: 'a-1', q: '放几栏？', lean: '两栏', options: ['两栏', '三栏'] }] },
    { id: 'b', title: '存好了', file: 'b.html', step: 'c-2', shows: [], does: [{ act: '完', to: '完' }] }] }] })
  write(UI + 'N-1/a.html', '<p>填表</p>')
  write(UI + 'N-1/b.html', '<p>存好了</p>')
  write(UI + 'N-2.json', { req: 'N-2', title: '另一条', views: [{ who: '管理员', screens: [{ id: 'x', title: '一屏', file: 'x.html', shows: [], does: [] }] }] })
  write(UI + 'N-2/x.html', '<p>一屏</p>')
  // 旧写法的流程文件：只读给旧写法的只读页面看
  write(FLOW, { file: '01-开户', title: '开户', summary: '', parties: [], steps: [{ id: 1, from: 'p', to: 'q', title: '填表',
    rules: [{ id: 'r-1', text: '号不能重', source: '原料', status: '定了' }, { id: 'r-2', text: '收不收验证码', source: '', status: '待定', lean: '不收', options: ['不收', '收'] }],
    asks: [{ id: 'a-1', q: '谁来填？', lean: '管理员', options: ['管理员', '本人'] }] }] })
}
const screen = (req, id) => pageData(P, '界面').REQS['后台'].find((r) => r.req === req).views.flatMap((v) => v.screens).find((s) => s.id === id)
const reqOf = (req) => pageData(P, '界面').REQS['后台'].find((r) => r.req === req)
const flow = () => pageData(P, '业务').BIZ['后台'].FLOWS.find((f) => f.file === '01-开户')
const act = (action, body) => applyAction(P, action, { context: '后台', ...body })
const working = (...writes) => write('现场.json', { now: [{ role: 'UI 设计', context: '后台', step: '改小样', since: '2026-01-01 09:00', writes }], waiting: [] })
const decided = (id) => read(UI + 'N-1.json').views[0].screens.find((s) => s.id === id).decidedAt

const fails = []
let n = 0
function check(name, ok, detail) { n++; if (!ok) fails.push(name + (detail ? '\n    ' + JSON.stringify(detail) : '')) }

// —— 定下：是不是现在这一版 ——
reset()
let sig = screen('N-1', 'a').sig, r
check('屏带着这一版的记号', typeof sig === 'string' && sig.length === 12 && sig !== screen('N-1', 'b').sig)
r = act('定下', { mockup: 'N-1', screen: 'a', sig })
check('记号对得上：定下了', r.ok && decided('a'), r)

reset(); sig = screen('N-1', 'a').sig
write(UI + 'N-1/a.html', '<p>填表（改过）</p>')
r = act('定下', { mockup: 'N-1', screen: 'a', sig })
check('页面开着时小样文件改过：不记，提示刷新', !r.ok && r.error.includes('刷新') && !decided('a'), r)
check('刷新以后的记号是新的，再按就定下', screen('N-1', 'a').sig !== sig && act('定下', { mockup: 'N-1', screen: 'a', sig: screen('N-1', 'a').sig }).ok)

reset(); sig = screen('N-1', 'a').sig
{ const d = read(UI + 'N-1.json'); d.views[0].screens[0].shows.push('手机号'); write(UI + 'N-1.json', d) }
r = act('定下', { mockup: 'N-1', screen: 'a', sig })
check('页面开着时这一屏的内容改过：不记', !r.ok && !decided('a'), r)

reset(); sig = screen('N-1', 'b').sig
{ const d = read(UI + 'N-1.json'); d.views[0].screens[0].shows.push('手机号'); write(UI + 'N-1.json', d) }
check('别的屏改了不碍这一屏', act('定下', { mockup: 'N-1', screen: 'b', sig }).ok)

reset(); sig = screen('N-1', 'a').sig
r = act('答', { mockup: 'N-1', screen: 'a', ask: 'a-1', text: '两栏', sig })
check('答屏上的问题：记号对得上就记', r.ok && read(UI + 'N-1.json').views[0].screens[0].asks[0].answer === '两栏', r)
check('人自己答了问题，这一屏的记号不变，接着能定下', screen('N-1', 'a').sig === sig && act('定下', { mockup: 'N-1', screen: 'a', sig }).ok)

reset(); sig = screen('N-1', 'a').sig
{ const d = read(UI + 'N-1.json'); d.views[0].screens[0].asks[0].q = '放几栏、哪几栏？'; write(UI + 'N-1.json', d) }
r = act('答', { mockup: 'N-1', screen: 'a', ask: 'a-1', text: '两栏', sig })
check('问题在页面开着时改写过：不记', !r.ok && r.error.includes('刷新'), r)

reset()
check('不带记号（命令行、旧页面）照旧能定下', act('定下', { mockup: 'N-1', screen: 'a' }).ok)

// —— 角色正在改的那一份先按不了 ——
const locks = [
  ['文件和文件夹连着写', '上下文/后台/界面/N-1.json、N-1/'],
  ['只列了屏的文件夹', '上下文/后台/界面/N-1/'],
  ['列的是上一层文件夹', '上下文/后台/界面/'],
  ['带占位的一类文件', '上下文/<名>/界面/<需求编号>.json'],
  ['后面带括号的补充', '上下文/后台/界面/N-1.json（只动 a 屏）'],
  ['完整路径', path.join(P, UI, 'N-1.json').split(path.sep).join('/')],
]
for (const [name, w] of locks) {
  reset(); sig = screen('N-1', 'a').sig; working(w)
  r = act('定下', { mockup: 'N-1', screen: 'a', sig })
  check(`在改（${name}）：定下按不了，说是谁在改`, !r.ok && r.error.includes('UI 设计') && !decided('a') && reqOf('N-1').locked?.role === 'UI 设计', r)
}
reset(); working('上下文/后台/界面/N-1.json、N-1/')
r = act('答', { mockup: 'N-1', screen: 'a', ask: 'a-1', text: '两栏' })
check('在改：屏上的问题也先答不了', !r.ok && r.error.includes('UI 设计'), r)
check('在改的是 N-1：N-2 不受影响', !reqOf('N-2').locked && act('定下', { mockup: 'N-2', screen: 'x', sig: screen('N-2', 'x').sig }).ok)
reset(); working('上下文/后台/业务/模块业务/g1/')
check('在改的是主题的文件夹：小样不受影响', !reqOf('N-1').locked && act('定下', { mockup: 'N-1', screen: 'a' }).ok)
reset(); write('现场.json', { now: [], waiting: [] })
check('交回以后就放开', !reqOf('N-1').locked && act('定下', { mockup: 'N-1', screen: 'a' }).ok)

// —— 旧写法的流程文件（业务/流程/）：照旧读给旧写法的只读页面，上面的规则和问题不带记号、不数、页面上不答 ——
reset()
{ const st = flow().steps[0], biz = pageData(P, '业务')
  check('旧写法的流程文件照旧读得出；没答的规则和问题不带记号，不数进红点和「等你答」', flow().title === '开户' && !st.rules[1].sig && !st.asks[0].sig && Object.keys(biz.OPEN).length === 0 && pageData(P, '总览').PAGE_ASKS['业务'] === 0, biz.OPEN)
  r = act('答', { flow: '01-开户', step: 1, rule: 'r-2', text: '不收' })
  check('流程上的规则和问题页面上不答：说是旧写法，文件不动', !r.ok && r.error.includes('旧写法') && !read(FLOW).steps[0].rules[1].answer && read(FLOW).steps[0].rules[1].status === '待定', r) }

// —— 模块业务上的待定：新写法的主题是一个文件夹七个文件，待定单放 待定.json；旧写法的主题（一个文件）页面上不答 ——
const TH = '上下文/后台/业务/模块业务/g1/', ASKS = TH + '待定.json'
function withTheme() {
  reset()
  write(TH + '主题.json', { title: '开户', summary: '替客户开账户' })
  write(TH + '成员.json', { members: [{ name: '账户', note: '客户存钱的地方', children: [{ name: '卡', kind: '实体' }] }] })
  write(ASKS, { asks: [{ id: 'ask-1', q: '一人能开几个？', lean: '一个', options: ['一个', '不限'] }, { id: 'ask-2', q: '销户要不要留底？', options: ['留', '不留'] }] })
  write('上下文/后台/业务/模块业务/g9.json', { topic: 'g9', title: '旧写法的主题', asks: [{ id: 'q-1', q: '旧的一条？' }] })
}
const theme = (t = 'g1') => pageData(P, '业务').BIZ['后台'].MODULES[t]
withTheme()
check('新写法的主题：七个文件合成一份，带 folder；没写的文件当成空的；旧写法的原样、不带 folder', theme().folder === true && theme().title === '开户' && theme().members.length === 1 && Array.isArray(theme().goals) && theme().mapping.goals.length === 0 && theme().asks.length === 2 && theme('g9').folder === undefined && theme('g9').topic === 'g9')
check('没答的待定带记号；红点只数新写法的主题里没答的', theme().asks[0].sig && pageData(P, '业务').OPEN['后台/module/g1'] === 2 && !('后台/module/g9' in pageData(P, '业务').OPEN))
r = act('答', { module: 'g1', ask: 'ask-1', text: '一个', sig: theme().asks[0].sig })
check('答新写法主题的待定：写回 待定.json 的那一条，别的条、别的文件不动', r.ok && read(ASKS).asks[0].answer === '一个' && !!read(ASKS).asks[0].answeredAt && !read(ASKS).asks[1].answer && read(TH + '主题.json').title === '开户' && pageData(P, '业务').OPEN['后台/module/g1'] === 1, r)
r = act('答', { module: 'g1', ask: 'ask-1', text: '不限' })
check('答过的不再答', !r.ok && r.error.includes('已经答过了') && read(ASKS).asks[0].answer === '一个', r)
withTheme(); { const sig = theme().asks[1].sig, d = read(ASKS); d.asks[1].options = ['留', '不留', '留一年']; write(ASKS, d)
  r = act('答', { module: 'g1', ask: 'ask-2', text: '留', sig }) }
check('待定在页面开着时改过：不记', !r.ok && r.error.includes('刷新') && !read(ASKS).asks[1].answer, r)
withTheme(); write('现场.json', { now: [{ role: '业务', context: '后台', step: '改主题', since: '2026-01-01 09:00', writes: ['上下文/后台/业务/模块业务/g1/'] }], waiting: [] })
r = act('答', { module: 'g1', ask: 'ask-1', text: '一个' })
check('业务正在改这个主题的文件夹：先答不了，页面数据上带着是谁在改', !r.ok && r.error.includes('业务') && theme().locked?.role === '业务' && !read(ASKS).asks[0].answer, r)
withTheme()
{ const CMF = TH + '留言.json', opc = () => pageData(P, '业务').OPENC
  r = act('主题留言', { module: 'g1', op: 'add', about: { topic: true }, text: '加一句为什么' })
  check('在主题上留言：写进 留言.json，起号 cm-1；页面数据带着它，左边栏数没处理的', r.ok && r.id === 'cm-1' && read(CMF).comments[0].text === '加一句为什么' && theme().comments.length === 1 && opc()['后台/module/g1'] === 1, r)
  { const d = read(CMF); d.comments[0].done = { at: '2026-01-02 10:00', say: '加了' }; write(CMF, d) }
  check('角色写了 done 的留言不再数成没处理的', !('后台/module/g1' in opc()))
  r = act('主题留言', { module: 'g1', op: 'edit', id: 'cm-1', text: '再加一句' })
  check('改一条处理过的留言：变回没处理，角色回的那一句留着', r.ok && !!read(CMF).comments[0].again && read(CMF).comments[0].done.say === '加了' && read(CMF).comments[0].text === '再加一句' && opc()['后台/module/g1'] === 1, r)
  r = act('主题留言', { module: 'g1', op: 'del', id: 'cm-1' })
  check('删一条留言', r.ok && read(CMF).comments.length === 0, r)
  r = act('主题留言', { module: 'g1', op: 'add', about: { topic: true }, text: '  ' })
  check('空的留言不记', !r.ok && r.error.includes('空'), r)
  write(CMF, { comments: Array.from({ length: 103 }, (_, i) => ({ id: 'cm-' + (i + 1), about: { topic: true }, text: '话', at: '2026-01-01 09:00', done: { at: '2026-01-01 ' + String(1000 + i), say: '好' } })) })
  r = act('主题留言', { module: 'g1', op: 'add', about: { goal: 'g-1' }, text: '新的一条' })
  { const c = read(CMF).comments; check('处理过的只留最近 100 条，没处理的全留', r.ok && r.id === 'cm-104' && c.length === 101 && !c.some((x) => ['cm-1', 'cm-2', 'cm-3'].includes(x.id)) && c.some((x) => x.id === 'cm-4') && c.some((x) => x.id === 'cm-104'), c.length) }
  write('现场.json', { now: [{ role: '业务', context: '后台', step: '改主题', since: '2026-01-01 09:00', writes: ['上下文/后台/业务/模块业务/g1/'] }], waiting: [] })
  r = act('主题留言', { module: 'g1', op: 'add', about: { topic: true }, text: '这时候留' })
  check('业务正在改这个主题：先留不了言', !r.ok && r.error.includes('业务'), r)
}
withTheme()
r = act('答', { module: 'g9', ask: 'q-1', text: '好' })
check('旧写法的主题：页面上不答它的待定', !r.ok && r.error.includes('还是旧写法') && !read('上下文/后台/业务/模块业务/g9.json').asks[0].answer, r)
{ const pj = read('项目.json'); pj.kernel = { concepts: ['卡', '账户', '没用到的'] }; write('项目.json', pj)
  const uses = pageData(P, '业务').USES.c1
  check('新写法的主题没有概念文件：它的概念照成员算（根成员和它装着的），上下文地图数得出用了共享内核的哪几个', uses.includes('卡') && uses.includes('账户') && !uses.includes('没用到的'), uses) }
// 屏的 step 指着新写法主题里的号：工作台照主题的七个文件推出念给人听的几栏
withTheme()
write(TH + '目的.json', { goals: [{ id: 'g-1', desc: '替客户把账户开好。', addressed: 'flow', expl: '先填表，再存。', 'sub-goals': [
  { id: 'g-1.1', desc: '客户的资料要记进账户。', addressed: 'feature', expl: '一件事。', 'sub-goals': [] }, { id: 'g-1.2', desc: '开好的账户能存钱。', addressed: 'feature', expl: '一件事。', 'sub-goals': [] }] }] })
write(TH + '流程.json', { flows: [{ id: 'fl-1', name: '从填表到开好户', steps: [{ goal: 'g-1.1', who: '管理员', use: 'c-1' }, { goal: 'g-1.2', who: '管理员', use: 'c-3' }] }], tours: [] })
write(TH + '应用层.json', { commands: [{ id: 'c-1', name: '照资料开账户' }, { id: 'c-2', name: '改手机号' }, { id: 'c-3', name: '存第一笔钱' }], queries: [{ id: 'q-1', name: '查看一个账户' }] })
{ const a = screen('N-1', 'a'), b = screen('N-1', 'b'), sigA = a.sig
  check('屏的 step 写目的号：推出它是主题流程的第几步、那一句目的；需求上带主题的名字', a.stepKind === '步' && a.stepFlow === '从填表到开好户' && a.stepNo === 1 && a.stepTitle === '客户的资料要记进账户。' && reqOf('N-1').topicTitle?.[0] === '开户', a)
  check('屏的 step 写命令的号：推出命令的名字，不带流程和步号', b.stepKind === '命令' && b.stepTitle === '改手机号' && b.stepFlow === undefined && b.stepNo === undefined, b)
  { const d = read(TH + '目的.json'); d.goals[0]['sub-goals'][0].desc = '客户的资料要一样不少记进账户。'; write(TH + '目的.json', d) }
  check('主题里那一句目的改了：屏的记号不变（推出来的几栏不算进记号）', screen('N-1', 'a').sig === sigA && screen('N-1', 'a').stepTitle === '客户的资料要一样不少记进账户。')
  { const d = read(UI + 'N-1.json'); d.views[0].screens[0].step = 'g-9'; write(UI + 'N-1.json', d) }
  check('step 指不到的：不给这几栏', screen('N-1', 'a').stepKind === undefined && screen('N-1', 'a').stepTitle === undefined)
}
fs.rmSync(path.join(P, '上下文/后台/业务/模块业务'), { recursive: true, force: true })

// —— 架构与代码页：右边的文件照对照列，点开看全文只给对照里列着的；「等你答」不再数聚合、伪代码上的问题 ——
reset()
write('上下文/后台/代码/对照.json', { base: '../代码库', files: [{ path: 'src/a.ts', note: '认不出的' }] })
fs.mkdirSync(path.join(P, '..', path.basename(P) + '-代码库', 'src'), { recursive: true })
write('上下文/后台/代码/对照.json', { base: '../' + path.basename(P) + '-代码库', files: [{ path: 'src/a.ts', note: '认不出的' }] })
fs.writeFileSync(path.join(P, '..', path.basename(P) + '-代码库', 'src', 'a.ts'), 'export const a = 1\n')
fs.writeFileSync(path.join(P, '..', path.basename(P) + '-代码库', 'src', 'b.ts'), 'export const b = 2\n')
check('点开文件：对照里列着的，照 base 去代码库里取全文', codeText(P, '后台', 'src/a.ts') === 'export const a = 1\n')
check('点开文件：对照里没列的、往外指的，一律不给', codeText(P, '后台', 'src/b.ts') === null && codeText(P, '后台', '../../项目.json') === null && codeText(P, '没有的上下文', 'src/a.ts') === null)
fs.rmSync(path.join(P, '..', path.basename(P) + '-代码库'), { recursive: true, force: true })
check('「等你答」只数业务页、界面页上的问题', JSON.stringify(Object.keys(pageData(P, '总览').PAGE_ASKS)) === JSON.stringify(['业务', '界面']), pageData(P, '总览').PAGE_ASKS)
write('上下文/后台/代码/规范/技术选型.json', { answers: { 语言: 'TypeScript' } })
{ const d = pageData(P, '架构与代码')
  check('架构与代码页：带着各上下文定了的规范、全局结构（还没定的标模板）、模板', d.SPECS['后台']?.技术选型?.answers?.语言 === 'TypeScript' && d.GLOBAL.fromTemplate === true && Array.isArray(d.TEMPLATES.技术选型) && d.TEMPLATES.技术选型.length > 0, Object.keys(d)) }
check('没有建模页、编码页了；成员属性后面的留言也没有了', (() => { try { pageData(P, '建模'); return false } catch { } try { pageData(P, '编码'); return false } catch { } try { applyAction(P, '留言', { context: '后台' }); return false } catch { return true } })())

check('writerOf：没人写的文件是 null', writerOf(P, path.join(P, '项目.json')) === null)

// —— 一个任务四段做到哪：从日志和屏算 ——
const logRow = (date, row) => { const p = path.join(P, '日志', date + '.jsonl'); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.appendFileSync(p, JSON.stringify({ ts: '09:00', ...row }) + '\n') }
const out = (role, date, task = 'N-1') => logRow(date, { kind: '派出', role, context: '后台', task, text: 'x' })
const prog = (id = 'N-1') => pageData(P, '项目管理').PROG[id]
const show = (st) => ['业务', '架构', '界面', '编码'].map((k) => (st[k] ? '绿' : st._doing.includes(k) ? '黄' : '灰')).join('')
function fresh() {
  reset()
  write('项目管理/需求.json', { items: [{ id: 'N-1', title: '开账户', context: '后台', decision: '做' }, { id: 'N-2', title: '另一条', context: '后台', decision: '做' }, { id: 'N-9', title: '没动过的', decision: '再看' }] })
  write('项目管理/日程.json', { updatedAt: null, milestones: [{ id: 'M1', phase: 1, title: '第一期', date: '2026-12-31', items: [{ id: 'N-1', start: '2026-11-01', end: '2026-11-30', stages: { 业务: null, 建模: null, 编码: null } }] }], drift: [] })
  fs.rmSync(path.join(P, '日志'), { recursive: true, force: true })
  // 这条需求没有小样时界面那一段是灰的：先把屏拿掉，要的那几条再放回去
}
const noScreens = () => { for (const f of ['N-1.json', 'N-2.json']) fs.rmSync(path.join(P, UI, f)) }
const decideAll = (date) => { const d = read(UI + 'N-1.json'); for (const s of d.views[0].screens) s.decidedAt = date; write(UI + 'N-1.json', d) }

fresh(); noScreens()
check('什么都没派过：四段全灰', show(prog()) === '灰灰灰灰' && show(prog('N-9')) === '灰灰灰灰', prog())
out('业务', '2026-11-02')
check('业务派出过：业务黄', show(prog()) === '黄灰灰灰', prog())
out('架构', '2026-11-03'); out('UI 设计', '2026-11-03')
check('架构、界面派出过：业务绿，架构和界面同时黄', show(prog()) === '绿黄黄灰' && prog().业务 === '2026-11-03', prog())
out('软件工程师', '2026-11-05')
check('编码派出过：架构绿，编码黄；界面不因为编码开始了就绿', show(prog()) === '绿绿黄黄', prog())
check('别的任务的派出不算到这一条上', (out('业务', '2026-11-05', 'N-2'), show(prog()) === '绿绿黄黄' && show(prog('N-2')) === '黄灰灰灰'))
logRow('2026-11-06', { kind: '派出', role: '项目管理', task: 'N-1', text: 'x' })
check('项目管理、指挥的派出不算哪一段', show(prog()) === '绿绿黄黄')
fresh(); noScreens(); out('业务', '2026-11-02'); out('建模', '2026-11-03')
check('老日志里角色还叫「建模」的：算在架构那一段', show(prog()) === '绿黄灰灰', prog())

fresh(); out('业务', '2026-11-02'); out('UI 设计', '2026-11-03')
check('有小样、屏没定全：界面黄', show(prog()) === '绿灰黄灰', prog())
decideAll('2026-11-04')
check('屏全定下了：界面绿，日期是最后定下的那天', show(prog()) === '绿灰绿灰' && prog().界面 === '2026-11-04', prog())
{ const d = read(UI + 'N-1.json'); delete d.views[0].screens[0].decidedAt; write(UI + 'N-1.json', d) }
check('定下以后有一屏改了、掉回没定：界面回到黄', show(prog()) === '绿灰黄灰', prog())

fresh(); out('业务', '2026-11-02'); out('软件工程师', '2026-11-05')
logRow('2026-11-08', { kind: '做完', role: '指挥', task: 'N-1', text: '测试过了' })
check('记了做完：四段全绿，没有在做的', show(prog()) === '绿绿绿绿' && prog()._doing.length === 0 && prog().编码 === '2026-11-08', prog())
check('日程里的任务带着同一份四段，页面照它画', show(pageData(P, '项目管理').日程.milestones[0].items[0].stages) === '绿绿绿绿' && show(pageData(P, '总览').PLAN.milestones[0].items[0].stages) === '绿绿绿绿')
check('没排进日程的需求也算得出', (out('业务', '2026-11-09', 'N-2'), show(prog('N-2')) === '黄灰黄灰'))

fresh(); noScreens()
{ const d = read('项目管理/日程.json'); d.milestones[0].items[0].stages = { 业务: '2026-10-01', 建模: '2026-10-02', 编码: '2026-10-03' }; write('项目管理/日程.json', d) }
let old = pageData(P, '项目管理').日程.milestones[0].items[0].stages
check('日程里老数据填过三段的日期：照旧认，界面那一段跟着编码，「建模」那一段算架构', show(old) === '绿绿绿绿' && old.界面 === '2026-10-03', old)
{ const d = read('项目管理/日程.json'); d.milestones[0].items[0].stages = { 业务: '2026-10-01', 建模: null, 编码: null }; write('项目管理/日程.json', d) }
old = pageData(P, '项目管理').日程.milestones[0].items[0].stages
check('老数据只填了业务：业务绿，别的照日志算', show(old) === '绿灰灰灰', old)

fs.rmSync(P, { recursive: true, force: true })
if (fails.length) { for (const f of fails) console.log('✗ ' + f); console.log(`${n} 条，${fails.length} 条不过`); process.exit(1) }
console.log(`${n} 条，全过`)
