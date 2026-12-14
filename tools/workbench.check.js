// 工作台写回文件那几样的检查：按「定下」、答问题、留言、填做不做和先后时，核对是不是现在这一版；角色正在改的那一份先按不了。
// 还查各页拿到的数据：界面页的小样（照派活的单位放）、首页的等你定和进度、所有项目、业务页的做不做和先后。
// 在临时目录里起一个小项目，直接调 lib/project.js 的 pageData 和 applyAction。
// 用法：node tools/workbench.check.js   （全过退出码 0；有不过的列出来、退出码 1）
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pageData, applyAction, writerOf, codeText } = require('../lib/project.js')

// 两个项目放在同一个临时目录下，目录名照本机的项目名起（导出时 tools/publish.js 换成中性的）：首页的「所有项目」一个项目一段
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-check-'))
const P = path.join(ROOT, 'sample-care'), Q = path.join(ROOT, 'sample-chat')
const writeIn = (base, rel, data) => { const p = path.join(base, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data, null, 2)); return p }
const write = (rel, data) => writeIn(P, rel, data)
const read = (rel) => JSON.parse(fs.readFileSync(path.join(P, rel), 'utf8'))
const UI = '上下文/后台/界面/', FLOW = '上下文/后台/业务/流程/01-开户.json', TH = '上下文/后台/业务/问题/g1/', APP = '上下文/后台/业务/答案/应用层/g1.json', DF = '做不做和先后.json'
const M1 = UI + 'g1/g-1.1.json'   // 「填表」那一段的小样

// 一个照新结构写的主题 g1「开户」：事项 g-1 分两段（g-1.1「填表」、g-1.2「存好」），另有一步 g-1.3 不在段里；事项 g-2 没有分段；事项 g-3 只列了
const TREE = { goals: [
  { id: 'g-1', name: '开户', desc: '替客户把账户开好。', addressed: 'flow', 'sub-goals': [
    { id: 'g-1.1', name: '填表', stage: true, desc: '客户的资料要记进账户。', addressed: 'feature', who: '管理员', 'sub-goals': [] },
    { id: 'g-1.2', name: '存好', stage: true, desc: '开好的账户能存钱。', addressed: 'feature', who: '管理员', 'sub-goals': [] },
    { id: 'g-1.3', desc: '开错的账户能撤回。', optional: true, addressed: 'feature', who: '管理员', 'sub-goals': [] }] },
  { id: 'g-2', name: '销户', desc: '不用的账户能销掉。', addressed: 'flow', 'sub-goals': [{ id: 'g-2.1', desc: '管理员销户', stop: '一个成员的行为办得成：销户', who: '管理员' }] },
  { id: 'g-3', name: '挂失', desc: '卡丢了能挂失。', scene: '老王的卡丢了……' }] }
function reset() {
  write('项目.json', { name: '检查用', contexts: [{ id: 'c1', name: '后台', role: '', c: 2 }], kernel: { concepts: [] } })
  write('现场.json', { now: [], waiting: [] })
  fs.rmSync(path.join(P, UI), { recursive: true, force: true })
  write(TH + '问题空间解构.json', TREE)
  write(TH + '主题.json', { title: '开户' })
  write(APP, { commands: [{ id: 'c-1', name: '照资料开账户' }, { id: 'c-2', name: '改手机号' }, { id: 'c-3', name: '存第一笔钱' }], queries: [{ id: 'q-1', name: '查看一个账户' }] })
  write(M1, { topic: 'g1', goal: 'g-1.1', views: [{ who: '管理员', screens: [
    { id: 'a', title: '填表', file: 'a.html', step: 'g-1.1', shows: ['名字'], does: [{ act: '保存', to: 'b' }], asks: [{ id: 'a-1', q: '放几栏？', lean: '两栏', options: ['两栏', '三栏'] }] },
    { id: 'b', title: '存好了', file: 'b.html', step: 'c-2', shows: [], does: [{ act: '去存钱', to: '后台/g1/g-1.2' }] }] }] })
  write(UI + 'g1/g-1.1/a.html', '<p>填表</p>')
  write(UI + 'g1/g-1.1/b.html', '<p>存好了</p>')
  write(UI + 'g1/g-2.json', { topic: 'g1', goal: 'g-2', views: [{ who: '管理员', screens: [{ id: 'x', title: '一屏', file: 'x.html', shows: [], does: [] }] }] })
  write(UI + 'g1/g-2/x.html', '<p>一屏</p>')
  // 直接放在 界面/ 下面的 json：不是一份小样，页面不读
  write(UI + 'N-9.json', { req: 'N-9', title: '老的一条', views: [{ who: '管理员', screens: [{ id: 'z', title: '老的一屏', file: 'z.html', asks: [{ id: 'a-1', q: '老的问题？' }] }] }] })
  // 旧写法的流程文件：只读给旧写法的只读页面看
  write(FLOW, { file: '01-开户', title: '开户', summary: '', parties: [], steps: [{ id: 1, from: 'p', to: 'q', title: '填表',
    rules: [{ id: 'r-1', text: '号不能重', source: '原料', status: '定了' }, { id: 'r-2', text: '收不收验证码', source: '', status: '待定', lean: '不收', options: ['不收', '收'] }],
    asks: [{ id: 'a-1', q: '谁来填？', lean: '管理员', options: ['管理员', '本人'] }] }] })
}
const mockOf = (goal) => pageData(P, '界面').MOCKUPS['后台'].find((m) => m.goal === goal)
const screen = (goal, id) => mockOf(goal).views.flatMap((v) => v.screens).find((s) => s.id === id)
const flow = () => pageData(P, '业务').BIZ['后台'].FLOWS.find((f) => f.file === '01-开户')
const act = (action, body) => applyAction(P, action, { context: '后台', ...body })
const working = (...writes) => write('现场.json', { now: [{ role: 'UI 设计', context: '后台', step: '改小样', since: '2026-01-01 09:00', writes }], waiting: [] })
const decided = (id) => read(M1).views[0].screens.find((s) => s.id === id).decidedAt
const logRows = () => { const d = path.join(P, '日志'); return fs.existsSync(d) ? fs.readdirSync(d).sort().flatMap((f) => fs.readFileSync(path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))) : [] }

const fails = []
let n = 0
function check(name, ok, detail) { n++; if (!ok) fails.push(name + (detail ? '\n    ' + JSON.stringify(detail) : '')) }

// —— 界面页的数据：一个派活的单位一份小样；直接放在 界面/ 下面的 json 不读 ——
reset()
{ const d = pageData(P, '界面'), m = mockOf('g-1.1')
  check('界面页：小样照派活的单位列，带键、主题和事项的名字、段的名字、念出来的样子、在树上的先后、定了几屏', m.key === '后台/g1/g-1.1' && m.mockup === 'g1/g-1.1' && m.topicTitle === '开户' && m.itemName === '开户' && m.kind === '段' && m.name === '填表' && m.label === '开户 › 开户 › 填表' && m.itemIndex === 0 && m.unitIndex === 0 && m.total === 2 && m.decided === 0, m)
  check('界面页：没有分段的事项那一份，kind 是事项、带 whole，念出来不带段', mockOf('g-2').kind === '事项' && mockOf('g-2').whole === true && mockOf('g-2').label === '开户 › 销户', mockOf('g-2'))
  check('界面页：屏的 html 键是一屏的全称；没答的问题条数也照它', d.MOCKS['后台/g1/g-1.1/a'] === '<p>填表</p>' && d.OPEN['后台/g1/g-1.1/a'] === 1 && Object.keys(d.OPEN).length === 1, d.OPEN)
  check('界面页：UNITS 列出所有派活的单位（没有小样的也列，按到全称的按钮时念得出是哪一段）；只列了的事项没有', d.UNITS['后台/g1/g-1.2']?.name === '存好' && d.UNITS['后台/g1/g-1']?.name === '不在哪一段里的几步' && d.UNITS['后台/g1/g-1'].kind === '事项' && !d.UNITS['后台/g1/g-3'] && Object.keys(d.UNITS).length === 4, Object.keys(d.UNITS))
  check('界面页：直接放在 界面/ 下面的 json 不读：不在 MOCKUPS、不数进红点，也没有单放它的一栏', !('OLD' in d) && !('OLD_MOCKS' in d) && d.MOCKUPS['后台'].length === 2 && !Object.keys(d.OPEN).some((k) => k.includes('N-9')) && pageData(P, '总览').PAGE_ASKS['界面'] === 1, Object.keys(d)) }

// —— 定下：是不是现在这一版 ——
reset()
let sig = screen('g-1.1', 'a').sig, r
check('屏带着这一版的记号', typeof sig === 'string' && sig.length === 12 && sig !== screen('g-1.1', 'b').sig)
r = act('定下', { mockup: 'g1/g-1.1', screen: 'a', sig })
check('记号对得上：定下了', r.ok && decided('a'), r)
check('定下：日志记一条，task 是派活的单位的键，text 是「段名 › 屏名」', logRows().at(-1).kind === '定下' && logRows().at(-1).task === '后台/g1/g-1.1' && logRows().at(-1).text === '填表 › 填表', logRows().at(-1))

reset(); sig = screen('g-1.1', 'a').sig
write(UI + 'g1/g-1.1/a.html', '<p>填表（改过）</p>')
r = act('定下', { mockup: 'g1/g-1.1', screen: 'a', sig })
check('页面开着时小样文件改过：不记，提示刷新', !r.ok && r.error.includes('刷新') && !decided('a'), r)
check('刷新以后的记号是新的，再按就定下', screen('g-1.1', 'a').sig !== sig && act('定下', { mockup: 'g1/g-1.1', screen: 'a', sig: screen('g-1.1', 'a').sig }).ok)

reset(); sig = screen('g-1.1', 'a').sig
{ const d = read(M1); d.views[0].screens[0].shows.push('手机号'); write(M1, d) }
r = act('定下', { mockup: 'g1/g-1.1', screen: 'a', sig })
check('页面开着时这一屏的内容改过：不记', !r.ok && !decided('a'), r)

reset(); sig = screen('g-1.1', 'b').sig
{ const d = read(M1); d.views[0].screens[0].shows.push('手机号'); write(M1, d) }
check('别的屏改了不碍这一屏', act('定下', { mockup: 'g1/g-1.1', screen: 'b', sig }).ok)

// —— 界面留言：人对着一屏说的话，写在 界面/<主题>/<号>/留言.json；不碍这一屏的定下 ——
reset(); sig = screen('g-1.1', 'a').sig
{ const notesOf = () => read(UI + 'g1/g-1.1/留言.json').comments
  r = act('界面留言', { mockup: 'g1/g-1.1', screen: 'a', op: 'add', text: '按钮太小' })
  check('界面留言：记在那一份小样的文件夹里，指着那一屏', r.ok && notesOf().length === 1 && notesOf()[0].screen === 'a' && notesOf()[0].id === 'cm-1' && notesOf()[0].text === '按钮太小', r)
  check('界面留言：日志记一条「留言」，task 是派活的单位的键', logRows().at(-1).kind === '留言' && logRows().at(-1).task === '后台/g1/g-1.1' && logRows().at(-1).q === 'ui/g1/g-1.1/a/cm-1', logRows().at(-1))
  check('界面留言：界面页读进 notes；scene notes 列得出来，带屏和文件', mockOf('g-1.1').notes.length === 1 && require('../lib/project.js').pendingComments(P).some((x) => x.screen === 'g1/g-1.1/a' && x.file === '界面/g1/g-1.1/留言.json'))
  check('界面留言：留了以后这一屏照旧能定下（记号不算留言）', screen('g-1.1', 'a').sig === sig && act('定下', { mockup: 'g1/g-1.1', screen: 'a', sig }).ok)
  check('界面留言：没有的屏、空的话不记', !act('界面留言', { mockup: 'g1/g-1.1', screen: 'zz', op: 'add', text: '嗯' }).ok && !act('界面留言', { mockup: 'g1/g-1.1', screen: 'a', op: 'add', text: '  ' }).ok)
  { const d = read(UI + 'g1/g-1.1/留言.json'); d.comments[0].done = { at: 'x', say: '改大了' }; write(UI + 'g1/g-1.1/留言.json', d) }
  r = act('界面留言', { mockup: 'g1/g-1.1', op: 'edit', id: 'cm-1', text: '还是太小' })
  check('界面留言：改一条处理过的，算要再处理', r.ok && notesOf()[0].text === '还是太小' && !!notesOf()[0].again, notesOf())
  r = act('界面留言', { mockup: 'g1/g-1.1', op: 'del', id: 'cm-1' })
  check('界面留言：删', r.ok && notesOf().length === 0, r) }

reset(); sig = screen('g-1.1', 'a').sig
r = act('答', { mockup: 'g1/g-1.1', screen: 'a', ask: 'a-1', text: '两栏', sig })
const r2 = act('答', { mockup: 'g1/g-1.1', screen: 'a', ask: 'a-1', text: '三栏', sig }), r3 = act('答', { mockup: 'g1/g-1.1', screen: 'a', ask: 'a-1', text: '三栏', sig, change: true })
check('小样上答过的问题：不带 change 再答拒掉，带 change 的换掉；再换回去', !r2.ok && r2.error.includes('已经答过了') && r3.ok && act('答', { mockup: 'g1/g-1.1', screen: 'a', ask: 'a-1', text: '两栏', sig, change: true }).ok, [r2, r3])
check('答屏上的问题：记号对得上就记；日志的 q 是「<主题>/<号>/<屏 id>/<问题号>」', r.ok && read(M1).views[0].screens[0].asks[0].answer === '两栏' && logRows().at(-1).q === 'g1/g-1.1/a/a-1' && logRows().at(-1).context === '后台', r)
check('人自己答了问题，这一屏的记号不变，接着能定下', screen('g-1.1', 'a').sig === sig && act('定下', { mockup: 'g1/g-1.1', screen: 'a', sig }).ok)

reset(); sig = screen('g-1.1', 'a').sig
{ const d = read(M1); d.views[0].screens[0].asks[0].q = '放几栏、哪几栏？'; write(M1, d) }
r = act('答', { mockup: 'g1/g-1.1', screen: 'a', ask: 'a-1', text: '两栏', sig })
check('问题在页面开着时改写过：不记', !r.ok && r.error.includes('刷新'), r)

reset()
check('不带记号（命令行、旧页面）照旧能定下', act('定下', { mockup: 'g1/g-1.1', screen: 'a' }).ok)
r = act('定下', { mockup: 'N-9', screen: 'z' })
check('直接放在 界面/ 下面的 json 不是一份小样：定下按不了，说 mockup 写成「<主题>/<号>」，文件不动', !r.ok && r.error.includes('mockup 写成「<主题>/<号>」') && !read(UI + 'N-9.json').views[0].screens[0].decidedAt, r)
r = act('答', { mockup: 'N-9', screen: 'z', ask: 'a-1', text: '好' })
check('直接放在 界面/ 下面的 json：上面的问题也答不了', !r.ok && r.error.includes('mockup 写成「<主题>/<号>」') && !read(UI + 'N-9.json').views[0].screens[0].asks[0].answer, r)
check('mockup 写成往外指的路径、或者没有这一份：按不了', !act('定下', { mockup: '../g1/g-1.1', screen: 'a' }).ok && !act('定下', { mockup: 'g1/g-9', screen: 'a' }).ok && !act('定下', { mockup: 'g1/g-1.1/a', screen: 'a' }).ok)

// —— 角色正在改的那一份先按不了 ——
const locks = [
  ['文件和文件夹连着写', '上下文/后台/界面/g1/g-1.1.json、g-1.1/'],
  ['只列了屏的文件夹', '上下文/后台/界面/g1/g-1.1/'],
  ['列的是这个主题的小样文件夹', '上下文/后台/界面/g1/'],
  ['列的是上一层文件夹', '上下文/后台/界面/'],
  ['带占位的一类文件', '上下文/<名>/界面/<主题>/<号>.json'],
  ['后面带括号的补充', '上下文/后台/界面/g1/g-1.1.json（只动 a 屏）'],
  ['完整路径', path.join(P, M1).split(path.sep).join('/')],
]
for (const [name, w] of locks) {
  reset(); sig = screen('g-1.1', 'a').sig; working(w)
  r = act('定下', { mockup: 'g1/g-1.1', screen: 'a', sig })
  check(`在改（${name}）：定下按不了，说是谁在改`, !r.ok && r.error.includes('UI 设计') && !decided('a') && mockOf('g-1.1').locked?.role === 'UI 设计', r)
}
reset(); working('上下文/后台/界面/g1/g-1.1.json、g-1.1/')
r = act('答', { mockup: 'g1/g-1.1', screen: 'a', ask: 'a-1', text: '两栏' })
check('在改：屏上的问题也先答不了', !r.ok && r.error.includes('UI 设计'), r)
check('在改的是 g-1.1 那一份：g-2 那一份不受影响', !mockOf('g-2').locked && act('定下', { mockup: 'g1/g-2', screen: 'x', sig: screen('g-2', 'x').sig }).ok)
reset(); working('上下文/后台/业务/问题/g1/')
check('在改的是主题的文件夹：小样不受影响', !mockOf('g-1.1').locked && act('定下', { mockup: 'g1/g-1.1', screen: 'a' }).ok)
reset(); write('现场.json', { now: [], waiting: [] })
check('交回以后就放开', !mockOf('g-1.1').locked && act('定下', { mockup: 'g1/g-1.1', screen: 'a' }).ok)

// —— 等你定：一个派活的单位一行 ——
reset()
{ const d = pageData(P, '总览').DECIDES
  check('等你定：一个派活的单位一行，title 是「主题名 › 事项名 › 段名」，ref 是键，指到第一屏没定的；直接放在 界面/ 下面的 json 不列', d.length === 2 && d[0].title === '开户 › 开户 › 填表' && d[0].ref === '后台/g1/g-1.1' && d[0].hash === '后台/g1/g-1.1/a' && d[0].note === '2 / 2 屏没定' && d[1].title === '开户 › 销户' && !d.some((x) => x.ref.includes('N-9')), d)
  act('定下', { mockup: 'g1/g-1.1', screen: 'a' })
  check('等你定：定了一屏，指到下一屏没定的', pageData(P, '总览').DECIDES[0].hash === '后台/g1/g-1.1/b' && pageData(P, '总览').DECIDES[0].note === '1 / 2 屏没定') }

// —— 旧写法的流程文件（业务/流程/）：照旧读给旧写法的只读页面，上面的规则和问题不带记号、不数、页面上不答 ——
reset()
{ const st = flow().steps[0], biz = pageData(P, '业务')
  check('旧写法的流程文件照旧读得出；没答的规则和问题不带记号，不数进红点和「等你答」', flow().title === '开户' && !st.rules[1].sig && !st.asks[0].sig && Object.keys(biz.OPEN).length === 0 && pageData(P, '总览').PAGE_ASKS['业务'] === 0, biz.OPEN)
  r = act('答', { flow: '01-开户', step: 1, rule: 'r-2', text: '不收' })
  check('流程上的规则和问题页面上不答：说是旧写法，文件不动', !r.ok && r.error.includes('旧写法') && !read(FLOW).steps[0].rules[1].answer && read(FLOW).steps[0].rules[1].status === '待定', r) }
check('业务页的数据里没有屏名那一份（SCREENS）', !('SCREENS' in pageData(P, '业务')))

// —— 主题上的待定：新写法的主题问题这一边在 问题/<主题>/，待定单放 待定.json；成员在 答案/领域核心/ 一个根一个文件；旧写法的主题（模块业务/ 下一个文件）页面上不答 ——
const ASKS = TH + '待定.json'
function withTheme() {
  reset()
  write(TH + '主题.json', { title: '开户', summary: '替客户开账户' })
  write('上下文/后台/业务/答案/领域核心/账户.json', { name: '账户', note: '客户存钱的地方', children: [{ name: '卡', kind: '实体' }] })
  // 待定指着账户，主题合成的那一份里才有它（只放主题用到的成员）
  write(ASKS, { asks: [{ id: 'ask-1', q: '一人能开几个？', lean: '一个', options: ['一个', '不限'], about: { member: '账户' } }, { id: 'ask-2', q: '销户要不要留底？', options: ['留', '不留'] }] })
  write('上下文/后台/业务/模块业务/g9.json', { topic: 'g9', title: '旧写法的主题', asks: [{ id: 'q-1', q: '旧的一条？' }] })
}
const theme = (t = 'g1') => pageData(P, '业务').BIZ['后台'].MODULES[t]
withTheme()
check('新写法的主题：问题、应用层、用到的成员合成一份，带 folder；没写的文件当成空的；旧写法的原样、不带 folder', theme().folder === true && theme().title === '开户' && theme().members.length === 1 && Array.isArray(theme().goals) && theme().mapping.goals.length === 0 && theme().asks.length === 2 && theme('g9').folder === undefined && theme('g9').topic === 'g9')
check('没答的待定带记号；红点只数新写法的主题里没答的', theme().asks[0].sig && pageData(P, '业务').OPEN['后台/module/g1'] === 2 && !('后台/module/g9' in pageData(P, '业务').OPEN))
r = act('答', { module: 'g1', ask: 'ask-1', text: '一个', sig: theme().asks[0].sig })
check('答新写法主题的待定：写回 待定.json 的那一条，别的条、别的文件不动', r.ok && read(ASKS).asks[0].answer === '一个' && !!read(ASKS).asks[0].answeredAt && !read(ASKS).asks[1].answer && read(TH + '主题.json').title === '开户' && pageData(P, '业务').OPEN['后台/module/g1'] === 1, r)
r = act('答', { module: 'g1', ask: 'ask-1', text: '不限' })
check('答过的不再答', !r.ok && r.error.includes('已经答过了') && read(ASKS).asks[0].answer === '一个', r)
r = act('答', { module: 'g1', ask: 'ask-1', text: '不限', change: true, sig: theme().asks[0].sig })
check('改答案：带 change 的把答过的那一条换掉', r.ok && read(ASKS).asks[0].answer === '不限', r)
r = act('答', { module: 'g1', ask: 'ask-1', text: '一个', change: true, sig: theme().asks[0].sig })
check('改答案：再改回去', r.ok && read(ASKS).asks[0].answer === '一个', r)
withTheme(); { const sig = theme().asks[1].sig, d = read(ASKS); d.asks[1].options = ['留', '不留', '留一年']; write(ASKS, d)
  r = act('答', { module: 'g1', ask: 'ask-2', text: '留', sig }) }
check('待定在页面开着时改过：不记', !r.ok && r.error.includes('刷新') && !read(ASKS).asks[1].answer, r)
withTheme(); write('现场.json', { now: [{ role: '业务建模', context: '后台', step: '改主题', since: '2026-01-01 09:00', writes: ['上下文/后台/业务/问题/g1/'] }], waiting: [] })
r = act('答', { module: 'g1', ask: 'ask-1', text: '一个' })
check('业务建模正在改这个主题的文件夹：先答不了，页面数据上带着是谁在改', !r.ok && r.error.includes('业务建模') && theme().locked?.role === '业务建模' && !read(ASKS).asks[0].answer, r)
withTheme()
{ const CMF = TH + '留言.json', opc = () => pageData(P, '业务').OPENC
  r = act('主题留言', { module: 'g1', op: 'add', about: { topic: true }, text: '加一句为什么' })
  check('在主题上留言：写进 留言.json，起号 cm-1；页面数据带着它，业务页「业务」一栏主题那一行后面数没处理的', r.ok && r.id === 'cm-1' && read(CMF).comments[0].text === '加一句为什么' && !('from' in read(CMF).comments[0]) && theme().comments.length === 1 && opc()['后台/module/g1'] === 1, r)
  { const d = read(CMF); d.comments[0].done = { at: '2026-01-02 10:00', say: '加了' }; write(CMF, d) }
  check('角色写了 done 的留言不再数成没处理的', !('后台/module/g1' in opc()))
  r = act('主题留言', { module: 'g1', op: 'edit', id: 'cm-1', text: '再加一句' })
  check('改一条处理过的留言：变回没处理，角色回的那一句留着', r.ok && !!read(CMF).comments[0].again && read(CMF).comments[0].done.say === '加了' && read(CMF).comments[0].text === '再加一句' && opc()['后台/module/g1'] === 1, r)
  r = act('主题留言', { module: 'g1', op: 'del', id: 'cm-1' })
  check('删一条留言', r.ok && read(CMF).comments.length === 0, r)
  r = act('主题留言', { module: 'g1', op: 'add', about: { topic: true }, text: '  ' })
  check('空的留言不记', !r.ok && r.error.includes('空'), r)
  write(CMF, { comments: [{ id: 'cm-1', about: { goal: 'g-1.1' }, text: '指挥替人记的', at: '2026-01-01 09:00', from: '你' }] })
  r = act('主题留言', { module: 'g1', op: 'edit', id: 'cm-1', text: '人在页面上改了一句' })
  check('指挥记的留言（带 from）：人在页面上照样能改，from 留着；页面数据带着 from', r.ok && read(CMF).comments[0].from === '你' && read(CMF).comments[0].text === '人在页面上改了一句' && theme().comments[0].from === '你', r)
  write(CMF, { comments: Array.from({ length: 103 }, (_, i) => ({ id: 'cm-' + (i + 1), about: { topic: true }, text: '话', at: '2026-01-01 09:00', done: { at: '2026-01-01 ' + String(1000 + i), say: '好' } })) })
  r = act('主题留言', { module: 'g1', op: 'add', about: { goal: 'g-1' }, text: '新的一条' })
  { const c = read(CMF).comments; check('处理过的只留最近 100 条，没处理的全留', r.ok && r.id === 'cm-104' && c.length === 101 && !c.some((x) => ['cm-1', 'cm-2', 'cm-3'].includes(x.id)) && c.some((x) => x.id === 'cm-4') && c.some((x) => x.id === 'cm-104'), c.length) }
  write('现场.json', { now: [{ role: '业务建模', context: '后台', step: '改主题', since: '2026-01-01 09:00', writes: ['上下文/后台/业务/问题/g1/'] }], waiting: [] })
  r = act('主题留言', { module: 'g1', op: 'add', about: { topic: true }, text: '这时候留' })
  check('业务建模正在改这个主题：先留不了言', !r.ok && r.error.includes('业务建模'), r)
  fs.rmSync(path.join(P, CMF))
}
withTheme()
r = act('答', { module: 'g9', ask: 'q-1', text: '好' })
check('旧写法的主题：页面上不答它的待定', !r.ok && r.error.includes('还是旧写法') && !read('上下文/后台/业务/模块业务/g9.json').asks[0].answer, r)
{ const pj = read('项目.json'); pj.kernel = { concepts: ['卡', '账户', '没用到的'] }; write('项目.json', pj)
  const uses = pageData(P, '业务').USES.c1
  check('新写法的主题没有概念文件：它的概念照成员算（根成员和它装着的），上下文地图数得出用了共享内核的哪几个', uses.includes('卡') && uses.includes('账户') && !uses.includes('没用到的'), uses) }
// 屏的 step 指着这个主题里的号：工作台照合成一份的主题推出念给人听的几栏
withTheme()
{ const a = screen('g-1.1', 'a'), b = screen('g-1.1', 'b'), sigA = a.sig
  check('屏的 step 写目的号：推出它是哪个事项里的一步、那一句目的', a.stepKind === '步' && a.stepItem === '开户' && a.stepTitle === '客户的资料要记进账户。', a)
  check('屏的 step 写命令的号：推出命令的名字，不带事项', b.stepKind === '命令' && b.stepTitle === '改手机号' && b.stepItem === undefined, b)
  { const d = read(TH + '问题空间解构.json'); d.goals[0]['sub-goals'][0].desc = '客户的资料要一样不少记进账户。'; write(TH + '问题空间解构.json', d) }
  check('主题里那一句目的改了：屏的记号不变（推出来的几栏不算进记号）', screen('g-1.1', 'a').sig === sigA && screen('g-1.1', 'a').stepTitle === '客户的资料要一样不少记进账户。')
  { const d = read(M1); d.views[0].screens[0].step = 'g-9'; write(M1, d) }
  check('step 指不到的：不给这几栏', screen('g-1.1', 'a').stepKind === undefined && screen('g-1.1', 'a').stepTitle === undefined)
}

// —— 架构与代码页：右边的文件照对照列，点开看全文只给对照里列着的；「等你答」不再数聚合、伪代码上的问题 ——
reset()
fs.mkdirSync(path.join(P, '..', path.basename(P) + '-代码库', 'src'), { recursive: true })
write('上下文/后台/代码/对照.json', { base: '../' + path.basename(P) + '-代码库', files: [{ path: 'src/a.ts', note: '认不出的' }] })
fs.writeFileSync(path.join(P, '..', path.basename(P) + '-代码库', 'src', 'a.ts'), 'export const a = 1\n')
fs.writeFileSync(path.join(P, '..', path.basename(P) + '-代码库', 'src', 'b.ts'), 'export const b = 2\n')
check('点开文件：对照里列着的，照 base 去代码库里取全文', codeText(P, '后台', 'src/a.ts') === 'export const a = 1\n')
check('点开文件：对照里没列的、往外指的，一律不给', codeText(P, '后台', 'src/b.ts') === null && codeText(P, '后台', '../../项目.json') === null && codeText(P, '没有的上下文', 'src/a.ts') === null)
fs.rmSync(path.join(P, '..', path.basename(P) + '-代码库'), { recursive: true, force: true })
fs.rmSync(path.join(P, '上下文/后台/代码/对照.json'))
check('「等你答」数业务页、界面页、架构与代码页上的问题', JSON.stringify(Object.keys(pageData(P, '总览').PAGE_ASKS)) === JSON.stringify(['业务', '界面', '架构与代码']), pageData(P, '总览').PAGE_ASKS)
write('上下文/后台/代码/规范/技术选型.json', { answers: { 语言: 'TypeScript' }, asks: [{ q: '语言', text: '拿不准用哪一版' }] })
{ const sp = () => JSON.parse(fs.readFileSync(path.join(P, '上下文/后台/代码/规范/技术选型.json'), 'utf8')).asks[0]
  const open = () => [pageData(P, '总览').PAGE_ASKS['架构与代码'], pageData(P, '架构与代码').OPEN['后台/规范/技术选型'] ?? 0]
  const b = { context: '后台', spec: '技术选型', index: 0, q: '语言', text: '用 5' }
  const n0 = open(), bad = applyAction(P, '答', { ...b, q: '别的' }), r1 = applyAction(P, '答', b), a1 = sp().answer, n1 = open()
  const r2 = applyAction(P, '答', { ...b, text: '用 6' }), r3 = applyAction(P, '答', { ...b, text: '用 6', change: true })
  check('规范上拿不准的：数进「等你答」和左边栏；页面上答，写回那一条；q 对不上的不写；答过的再答要带 change', n0[0] === 1 && n0[1] === 1 && !bad.ok && r1.ok && a1 === '用 5' && n1[0] === 0 && n1[1] === 0 && !r2.ok && r3.ok && sp().answer === '用 6' && sp().text === '拿不准用哪一版', { n0, bad, r1, n1, r2, r3 }) }
{ const d = pageData(P, '架构与代码')
  check('架构与代码页：带着各上下文定了的规范、全局结构（还没定的标模板）、模板', d.SPECS['后台']?.技术选型?.answers?.语言 === 'TypeScript' && d.GLOBAL.fromTemplate === true && Array.isArray(d.TEMPLATES.技术选型) && d.TEMPLATES.技术选型.length > 0, Object.keys(d)) }
check('没有建模页、编码页、项目管理页了；成员属性后面的留言也没有了', (() => { for (const pg of ['建模', '编码', '项目管理']) { try { pageData(P, pg); return false } catch { } } try { applyAction(P, '留言', { context: '后台' }); return false } catch { return true } })())

check('writerOf：没人写的文件是 null', writerOf(P, path.join(P, '项目.json')) === null)

// —— 做不做和先后：只由人在业务页上填，写回只改人动的那一行（和重排的先后），带版本记号，不受角色写主题文件夹的锁 ——
reset(); fs.rmSync(path.join(P, DF), { force: true }); fs.rmSync(path.join(P, '日志'), { recursive: true, force: true })
const rows = () => read(DF).items, rowOf = (goal) => rows().find((x) => x.goal === goal)
const dsig = () => pageData(P, '业务').DECISIONS.sig
const pick = (goal, extra) => act('做不做', { topic: 'g1', goal, ...extra })
r = pick('g-1', { decision: '做', sig: dsig() })
check('做不做：第一次填「做」，排第 1，记今天；日志记一条「做不做」，role 是你', r.ok && rowOf('g-1').decision === '做' && rowOf('g-1').order === 1 && /^\d{4}-\d\d-\d\d$/.test(rowOf('g-1').at) && logRows().at(-1).kind === '做不做' && logRows().at(-1).role === '你' && logRows().at(-1).context === '后台' && logRows().at(-1).text === '「开户」：做，排第 1', r)
r = pick('g-2', { decision: '做', sig: r.sig })
check('做不做：带着上一次回来的记号接着按，不用刷新；改成「做」的排到最后', r.ok && rowOf('g-2').order === 2 && rowOf('g-1').order === 1, r)
r = pick('g-2', { order: 1, sig: r.sig })
check('做不做：调先后，「做」的整列重排成 1、2', r.ok && rowOf('g-2').order === 1 && rowOf('g-1').order === 2 && logRows().at(-1).text === '「销户」：做，排第 1', rows())
r = pick('g-1', { order: 9, sig: r.sig })
check('做不做：先后写得比「做」的个数还大，排到最后', r.ok && rowOf('g-1').order === 2, rows())
r = pick('g-2', { decision: '不做', why: '第一期用不上', sig: r.sig })
check('做不做：改成「不做」，拿掉它的先后，后面的往前补；为什么记下来，日志里带着', r.ok && rowOf('g-2').decision === '不做' && !('order' in rowOf('g-2')) && rowOf('g-2').why === '第一期用不上' && rowOf('g-1').order === 1 && logRows().at(-1).text === '「销户」：不做（第一期用不上）', rows())
r = pick('g-3', { decision: '再看', sig: r.sig })
check('做不做：只列了的事项也能填「再看」', r.ok && rowOf('g-3').decision === '再看' && rows().length === 3, r)
{ const s0 = r.sig; r = pick('g-3', { decision: '做', sig: 'aaaaaaaaaaaa' })
  check('做不做：页面打开以后文件被改过（记号对不上），不记，提示刷新', !r.ok && r.error.includes('刷新') && rowOf('g-3').decision === '再看', r)
  write('现场.json', { now: [{ role: '业务建模', context: '后台', step: '改主题', since: '2026-01-01 09:00', writes: ['上下文/后台/业务/问题/g1/'] }], waiting: [] })
  r = pick('g-3', { decision: '做', sig: s0 })
  check('做不做：业务建模正在改这个主题，人照样能填', r.ok && rowOf('g-3').order === 2, r)
  write('现场.json', { now: [], waiting: [] }) }
check('做不做：做、不做、再看以外的不记；第一次就只调先后的不记；不是「做」的不能排先后', !pick('g-1', { decision: '先做' }).ok && !act('做不做', { topic: 'g1', goal: 'g-9', decision: '做' }).ok && !act('做不做', { topic: 'g7', goal: 'g-1', decision: '做' }).ok && !pick('g-2', { order: 1 }).ok && !pick('g-1', { order: 0 }).ok && rowOf('g-2').decision === '不做')
{ write(DF, { items: [...rows(), { context: '后台', topic: 'g1', goal: 'g-1.9', decision: '做', order: 7, at: '2026-01-01' }] })
  r = pick('g-3', { decision: '再看' })
  check('做不做：只改人动的那一行；别的行（连人手改的、指不到事项的）原样留着，只有「做」的先后跟着重排', r.ok && rowOf('g-1.9')?.at === '2026-01-01' && rowOf('g-1.9').order === 2 && rowOf('g-1').order === 1 && rowOf('g-2').why === '第一期用不上', rows())
  write(DF, { items: rows().filter((x) => x.goal !== 'g-1.9') }) }
{ const t = pageData(P, '业务').DECISIONS.rows
  check('业务页：做不做和先后的表，一个业务事项一行；「做」的照先后在最上面，后面是还没定的、再看的、不做的', t.map((x) => x.goal + ':' + (x.decision ?? '没定')).join(' ') === 'g-1:做 g-3:再看 g-2:不做' && t[0].key === '后台/g1/g-1' && t[0].name === '开户' && t[0].topicTitle === '开户' && t[0].order === 1 && t[1].listed === true && t[2].why === '第一期用不上', t)
  { const pg = pageData(P, '总览').PROGRESS
    check('总览：进度带着不在「做」里的业务事项（还没定的、再看的、不做的，照这个次序）和这一版的记号，人在总览上直接选做不做用', pg.pending.map((x) => x.goal + ':' + (x.decision ?? '没定')).join(' ') === 'g-3:再看 g-2:不做' && pg.pending[0].key === '后台/g1/g-3' && pg.pending[1].why === '第一期用不上' && pg.sig === pageData(P, '业务').DECISIONS.sig, pg.pending) }
  fs.rmSync(path.join(P, DF))
  check('业务页：还没有这个文件时，每个业务事项都是还没定的', pageData(P, '业务').DECISIONS.rows.every((x) => x.decision === null) && pageData(P, '总览').PROGRESS.undecided === 3) }

// —— 进度：照派活的单位算四个阶段，从树、名字文件、小样、现场和日志算 ——
const logRow = (date, row) => { const p = path.join(P, '日志', date + '.jsonl'); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.appendFileSync(p, JSON.stringify({ ts: '09:00', ...row }) + '\n') }
const out = (role, date, task) => logRow(date, { kind: '派出', role, context: '后台', task, text: 'x' })
const prog = (goal) => pageData(P, '总览').TASKS['后台/g1/' + goal].unit.progress
const show = (st) => ['业务', '架构', '界面', '编码'].map((k) => (st[k] === 'done' ? '绿' : st[k] === 'doing' ? '黄' : '灰')).join('')
const now1 = (role, task) => write('现场.json', { now: [{ role, context: '后台', task, step: 'x', since: '2026-01-01 09:00' }], waiting: [] })
function fresh() {
  reset()
  fs.rmSync(path.join(P, '日志'), { recursive: true, force: true }); fs.rmSync(path.join(P, '上下文/后台/模型'), { recursive: true, force: true })
  fs.rmSync(path.join(P, UI), { recursive: true, force: true })
  write(TH + 'mapping.json', { mapping: { goals: [{ goal: 'g-1.1', feature: 'c-1' }, { goal: 'g-1.2', feature: 'c-3' }, { goal: 'g-1.3', feature: 'c-2' }], constraints: [] } })
  write(DF, { items: [{ context: '后台', topic: 'g1', goal: 'g-2', decision: '做', order: 1, at: '2026-01-01' }, { context: '后台', topic: 'g1', goal: 'g-1', decision: '做', order: 2, at: '2026-01-01' }, { context: '后台', topic: 'g1', goal: 'g-3', decision: '再看', at: '2026-01-01' }] })
}
fresh()
check('什么都没派过：往下写了的事项业务就算做完，别的三个阶段没到', show(prog('g-1.1')) === '绿灰灰灰' && show(prog('g-2')) === '绿灰灰灰', prog('g-1.1'))
now1('业务建模', '后台/g1/g-1')
check('业务建模正为事项干：这个事项下面每个派活的单位业务都在做，点出是谁；别的事项不受影响', show(prog('g-1.1')) === '黄灰灰灰' && prog('g-1.2').by.业务 === '业务建模' && show(prog('g-2')) === '绿灰灰灰', prog('g-1.2'))
now1('业务建模', '后台/g1/g-1.2')
check('业务建模正为一段干：只有这一段业务在做', show(prog('g-1.2')) === '黄灰灰灰' && show(prog('g-1.1')) === '绿灰灰灰')
write('现场.json', { now: [], waiting: [] })
out('架构', '2026-11-03', '后台/g1')
check('架构为主题派出过、还有没起名的：架构在做（没有名字文件算没起名）', show(prog('g-1.1')) === '绿黄灰灰' && show(prog('g-2')) === '绿黄灰灰', prog('g-1.1'))
write('上下文/后台/模型/领域核心/名字.json', { module: 'accounts' })
check('名字文件只有领域核心那一份、只起了模块的名字：没有要写的东西的派活的单位（g-2 只有一个行为目的、没有命令）架构做完，有命令的还在做', show(prog('g-2')) === '绿绿灰灰' && show(prog('g-1.1')) === '绿黄灰灰', prog('g-1.1'))
write('上下文/后台/模型/g1/名字.json', { folder: 'accounts', items: { 'g-1': 'opening' }, stages: { 'g-1.1': 'fill-in' }, features: { 'c-1': 'OpenAccount' } })
check('这一段要写的都起了名：架构做完；别的段还有没起名的照旧在做', show(prog('g-1.1')) === '绿绿灰灰' && show(prog('g-1.2')) === '绿黄灰灰', [prog('g-1.1'), prog('g-1.2')])
write('上下文/后台/模型/领域核心/名字.json', {})
check('一个上下文一个模块：模块的名字（领域核心那一份的 module）没起，哪个派活的单位的架构都没做完', show(prog('g-1.1')) === '绿黄灰灰' && show(prog('g-2')) === '绿黄灰灰', [prog('g-1.1'), prog('g-2')])
write('上下文/后台/模型/领域核心/名字.json', { module: 'accounts' })
now1('架构', '后台/g1')
check('架构正为主题干：没起全名的那一段点出是谁在干', prog('g-1.2').by.架构 === '架构' && !prog('g-1.1').by.架构)
write('现场.json', { now: [], waiting: [] })
now1('UI 设计', '后台/g1/g-1.1')
check('UI 设计正为这一段干、小样还没有：界面在做', show(prog('g-1.1')) === '绿绿黄灰' && prog('g-1.1').by.界面 === 'UI 设计' && show(prog('g-1.2')) === '绿黄灰灰')
write('现场.json', { now: [], waiting: [] })
write(M1, { topic: 'g1', goal: 'g-1.1', views: [{ who: '管理员', screens: [{ id: 'a', title: '填表', decidedAt: '2026-11-04' }, { id: 'b', title: '存好了' }] }] })
check('有小样、屏没定全：界面在做', show(prog('g-1.1')) === '绿绿黄灰')
{ const d = read(M1); d.views[0].screens[1].decidedAt = '2026-11-05'; write(M1, d) }
check('屏全定下了：界面做完', show(prog('g-1.1')) === '绿绿绿灰')
{ const d = read(M1); delete d.views[0].screens[0].decidedAt; write(M1, d) }
check('定下以后有一屏改了、掉回没定：界面回到在做', show(prog('g-1.1')) === '绿绿黄灰')
out('软件工程师', '2026-11-05', '后台/g1/g-1.1')
check('软件工程师为这一段派出过：编码在做；别的段不受影响', show(prog('g-1.1')) === '绿绿黄黄' && show(prog('g-1.2')) === '绿黄灰灰')
logRow('2026-11-06', { kind: '派出', role: '项目管理', context: '后台', task: '后台/g1/g-1.2', text: 'x' })
out('软件工程师', '2026-11-06', 'N-1'); logRow('2026-11-06', { kind: '做完', role: '指挥', task: 'N-1', text: '老日志' })
check('项目管理、指挥的派出不算哪一个阶段；老日志里不带斜杠的 task（需求编号）不算到哪个派活的单位上', show(prog('g-1.2')) === '绿黄灰灰' && show(prog('g-2')) === '绿绿灰灰')
logRow('2026-11-08', { kind: '做完', role: '指挥', context: '后台', task: '后台/g1/g-1.1', text: '测试过了' })
check('记了做完：四个阶段全做完，带着记做完的那天', show(prog('g-1.1')) === '绿绿绿绿' && prog('g-1.1').done === '2026-11-08' && Object.keys(prog('g-1.1').by).length === 0, prog('g-1.1'))
fresh(); out('建模', '2026-11-03', '后台/g1'); now1('业务', '后台/g1/g-2')
check('老日志、老现场里角色还叫「建模」「业务」的：照旧算在架构、业务', show(prog('g-1.1')) === '绿黄灰灰' && show(prog('g-2')) === '黄黄灰灰', [prog('g-1.1'), prog('g-2')])
write('现场.json', { now: [], waiting: [] })

// —— 首页的进度、念 task、左边栏；业务页上下文地图的「事项」 ——
fresh()
{ const d = pageData(P, '总览'), it = d.PROGRESS.items
  check('进度：只列定了做的业务事项，照先后排；一个事项带它的派活的单位和每个的四个阶段', it.map((x) => x.goal).join() === 'g-2,g-1' && it[1].units.map((u) => u.goal + ':' + u.name).join() === 'g-1.1:填表,g-1.2:存好,g-1:不在哪一段里的几步' && it[1].units[0].业务 === 'done' && it[1].unitsTotal === 3 && it[1].unitsDone === 0 && it[0].units[0].whole === true && d.PROGRESS.undecided === 0, it)
  check('念 task：主题的键念主题名；事项的键念「主题名 › 事项名」带它的派活的单位；段的键念「主题名 › 事项名 › 段名」带四个阶段', d.TASKS['后台/g1'].label === '开户' && d.TASKS['后台/g1'].kind === '主题' && d.TASKS['后台/g1/g-1'].label === '开户 › 开户' && d.TASKS['后台/g1/g-1'].units.length === 3 && d.TASKS['后台/g1/g-1.1'].label === '开户 › 开户 › 填表' && d.TASKS['后台/g1/g-1.1'].unit.progress.业务 === 'done' && d.TASKS['后台/g1/g-3'].item.listed === true && !d.TASKS['后台/g1/g-3'].unit, d.TASKS)
  check('念 task：事项的键也是一个派活的单位时（没有分段的事项、不在哪一段里的几步），既有 item 又有 unit', d.TASKS['后台/g1/g-1'].unit.label === '开户 › 开户 › 不在哪一段里的几步' && d.TASKS['后台/g1/g-2'].unit.whole === true && d.TASKS['后台/g1/g-2'].unit.label === '开户 › 销户', d.TASKS['后台/g1/g-2'])
  check('左边栏：每个上下文定了做的派活的单位做完几个、一共几个', d.BY_CONTEXT['后台'].units.total === 4 && d.BY_CONTEXT['后台'].units.done === 0, d.BY_CONTEXT) }
for (const g of ['g-1.1', 'g-1.2', 'g-2']) logRow('2026-11-08', { kind: '做完', role: '指挥', context: '后台', task: '后台/g1/' + g, text: 'x' })
{ const d = pageData(P, '总览'), it = d.PROGRESS.items
  check('一个业务事项做完：它的派活的单位都记了做完；还差一个的不算', it[0].done === true && it[1].done === false && it[1].unitsDone === 2 && d.BY_CONTEXT['后台'].units.done === 3, it)
  check('业务页上下文地图「事项」：定了做的几个、其中做完几个', JSON.stringify(pageData(P, '业务').PROGRESS.c1.事项) === '{"total":2,"done":1}' && !('功能' in pageData(P, '业务').PROGRESS.c1), pageData(P, '业务').PROGRESS.c1) }
fs.rmSync(path.join(P, DF))
check('业务页上下文地图「事项」：一个定了做的也没有，total 是 0（页面写「—」）', pageData(P, '业务').PROGRESS.c1.事项.total === 0 && pageData(P, '总览').PROGRESS.items.length === 0)

// —— 所有项目：工作台开着的项目一个一段 ——
fresh()
writeIn(Q, '项目.json', { name: '聊天', contexts: [{ id: 'm', name: '消息' }, { id: 't', name: '通讯录' }], kernel: { concepts: [] } })
writeIn(Q, '现场.json', { now: [{ role: 'UI 设计', context: '消息', task: '消息/t1/g-1', step: '出小样', since: '2026-01-01 09:00' }], waiting: [{ id: 'q-1', q: '先做哪个？' }] })
writeIn(Q, '上下文/消息/业务/问题/t1/问题空间解构.json', { goals: [{ id: 'g-1', name: '发消息', desc: '消息发得出去', addressed: 'flow', 'sub-goals': [{ id: 'g-1.1', desc: '发一条', stop: '一个成员的行为办得成：发' }] }] })
writeIn(Q, DF, { items: [{ context: '消息', topic: 't1', goal: 'g-1', decision: '做', order: 1, at: '2026-01-01' }] })
{ const ps = pageData(P, '总览', { dirs: [P, Q] }).PROJECTS, [a, b] = ps
  check('所有项目：一个项目一项，目录名、项目名、现在谁在干、等你答几条、定了做的业务事项做完几个', ps.length === 2 && a.dir === 'sample-care' && b.dir === 'sample-chat' && b.name === '聊天' && b.now[0].role === 'UI 设计' && b.now[0].task === '消息/t1/g-1' && b.waiting === 1 && b.itemsTotal === 1 && b.itemsDone === 0 && a.itemsTotal === 2, ps)
  check('所有项目：一个上下文一小节，列它定了做的业务事项（照先后）、每个做完几段 / 几段', b.contexts.map((c) => c.name).join() === '消息,通讯录' && b.contexts[0].items[0].name === '发消息' && b.contexts[0].items[0].unitsTotal === 1 && b.contexts[1].items.length === 0 && a.contexts[0].items.map((x) => x.goal + ':' + x.unitsTotal).join() === 'g-2:1,g-1:3', b.contexts)
  check('所有项目：工作台只开了一个项目也有这一项', pageData(P, '总览').PROJECTS.length === 1 && pageData(P, '总览').PROJECTS[0].dir === 'sample-care') }

fs.rmSync(ROOT, { recursive: true, force: true })
if (fails.length) { for (const f of fails) console.log('✗ ' + f); console.log(`${n} 条，${fails.length} 条不过`); process.exit(1) }
console.log(`${n} 条，全过`)
