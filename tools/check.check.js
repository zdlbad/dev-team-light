// tools/check.js 的检查：先起一个干净的小项目，应该一处毛病都查不出；再一次弄坏一处，看它说不说得出是哪一处。
// 用法：node tools/check.check.js   （全过退出码 0；有不过的列出来、退出码 1）
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const P = fs.mkdtempSync(path.join(os.tmpdir(), 'check-check-'))
const write = (rel, data) => { const p = path.join(P, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data, null, 2)) }
const read = (rel) => JSON.parse(fs.readFileSync(path.join(P, rel), 'utf8'))
const edit = (rel, fn) => { const d = read(rel); fn(d); write(rel, d) }
const run = (...args) => { const r = spawnSync(process.execPath, [path.join(__dirname, 'check.js'), P, ...args], { encoding: 'utf8' }); return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') } }

const A = '上下文/后台/', B = '上下文/手机/'
// 新写法的主题：一个文件夹六个文件。干净的小项目里放在后台的 g1 下面，内容抄 sample 里的样板主题 g2；手机那个上下文的 m1 也抄一份，给界面指到别的主题、别的上下文时用
const T1 = A + '业务/模块业务/g1/', T2 = B + '业务/模块业务/m1/'
const NAMES_SRC = path.join(__dirname, '..', 'sample', '上下文', '样例系统', '模型', 'g2', '名字.json')
const THEME_FILES = ['主题.json', '问题空间解构.json', '应用层.json', '成员.json', 'mapping.json', '待定.json']
const SAMPLE_THEME = (t) => path.join(__dirname, '..', 'sample', '上下文', '样例系统', '业务', '模块业务', t)
// 样板主题的六个文件，读成 { 文件名: 内容 }
function sampleTheme(t) {
  const rd = (x) => JSON.parse(fs.readFileSync(path.join(SAMPLE_THEME(t), x), 'utf8'))
  return Object.fromEntries(THEME_FILES.map((x) => [x, rd(x)]))
}
function clean() {
  fs.rmSync(P, { recursive: true, force: true })
  write('项目.json', { name: '检查用', contexts: [{ id: 'c1', name: '后台' }, { id: 'c2', name: '手机' }], kernel: { concepts: [] } })
  write('现场.json', { now: [], waiting: [] })
  // 界面：N-1 对着后台的主题 g1，一屏对着树上写了谁来办的一步（写目的号），一屏对着一条命令；N-2 的 topic 写成数组，step 带主题号
  write(A + '界面/N-1.json', { req: 'N-1', title: '开账户', topic: 'g1', views: [{ who: '管理员', screens: [
    { id: 'a', title: '填表', file: 'a.html', step: 'g-1.1', shows: [], does: [{ act: '保存', to: 'b' }], asks: [{ id: 'a-1', q: '放几栏？' }] },
    { id: 'b', title: '存好了', step: 'c-2', shows: [], does: [{ act: '完', to: '完' }] }] }] })
  write(A + '界面/N-1/a.html', '<input data-ask="a-1">')
  write(A + '界面/N-1/b.html', '<p>好了</p>')
  write(B + '界面/N-2.json', { req: 'N-2', title: '登录', topic: ['m1'], views: [{ who: '老人', screens: [{ id: 'x', title: '填号', step: 'm1/q-2', shows: [], does: [] }] }] })
  write(B + '界面/N-2/x.html', '<p>填号</p>')
  // 架构：g1 抄了样板主题，英文名也抄样板的那一份；对照里一个文件认成了 g1 的基金账户，一个是不看的
  write(A + '模型/g1/名字.json', JSON.parse(fs.readFileSync(NAMES_SRC, 'utf8')))
  write(A + '代码/对照.json', { base: '../packages', files: [{ path: 'backend/src/fund-account.ts', is: [{ topic: 'g1', name: 'FundAccount' }] }, { path: 'backend/src/app.ts', infra: true }] })
  // 业务：两个主题，g2 分了两个子主题
  write(A + '业务/全局图.json', { background: '银行替人存钱，存了多少、取了多少都要记得清', topics: [{ id: 'g1', title: '开户', x: 0, y: 0, does: [], concepts: [] }, { id: 'g2', title: '记账', x: 1, y: 0, does: [], concepts: [] }], edges: [] })
  write(A + '业务/概念/g2.json', { topic: 'g2', title: '记账', subs: [{ id: 'g2-1', title: '入账', x: 0, y: 0 }, { id: 'g2-2', title: '对账', x: 1, y: 0 }], edges: [{ from: 'g2-1', to: 'g2-2', label: 'x' }] })
  write(A + '业务/概念/g2/g2-1.json', { topic: 'g2', sub: 'g2-1', title: '入账', concepts: [], external: [], edges: [] })
  write(A + '业务/概念/g2/g2-2.json', { topic: 'g2', sub: 'g2-2', title: '对账', concepts: [], external: [], edges: [] })
  // 模块业务：后台的 g1、手机的 m1 都是新写法的主题，一个文件夹六个文件，抄 sample 里样板主题 g2 的那六个
  const g2 = sampleTheme('g2')
  for (const x of THEME_FILES) for (const t of [T1, T2]) write(t + x, g2[x])
  write(B + '业务/全局图.json', { background: '用的人要先登录才能聊天', topics: [{ id: 'm1', title: '登录' }], edges: [] })
  write('原料/坏的.json', '{ 这不是 JSON')   // 原料不看
}

const fails = []
let n = 0
function check(name, ok, detail) { n++; if (!ok) fails.push(name + (detail ? '\n    ' + String(detail).trim().split('\n').join('\n    ') : '')) }
// 弄坏一处，输出里要有这几个字，退出码 1
function broken(name, breakIt, ...words) {
  clean(); breakIt()
  const r = run()
  check(name, r.code === 1 && words.every((w) => r.out.includes(w)), r.out)
}

clean()
let r = run()
check('干净的项目：没查出毛病，退出码 0（原料里的不看；指到别的上下文的主题、连着写的几屏都认）', r.code === 0 && r.out.includes('没查出毛病'), r.out)
r = run('不存在')
check('上下文名写错了就说有哪几个', r.code === 1 && r.out.includes('后台'), r.out)
r = spawnSync(process.execPath, [path.join(__dirname, 'check.js'), path.join(P, '上下文')], { encoding: 'utf8' })
check('给的不是工作区就说用法', r.status === 1 && (r.stderr ?? '').includes('用法'))

broken('JSON 读不出', () => write(A + '界面/N-1.json', '{ "req": '), 'JSON 读不出', 'N-1.json')
broken('屏的小样文件不在', () => fs.rmSync(path.join(P, A, '界面/N-1/b.html')), '屏 b 的小样文件不在')
broken('does 的 to 指不到屏', () => edit(A + '界面/N-1.json', (d) => d.views[0].screens[0].does[0].to = 'zz'), '指到的屏 zz')
broken('topic 写的主题没有照新结构写的文件夹', () => edit(A + '界面/N-1.json', (d) => d.topic = 'g9'), 'topic 写的主题「g9」在 业务/模块业务/ 下没有照新结构写的文件夹')
broken('step 写的目的不是树上有人办的一步', () => edit(A + '界面/N-1.json', (d) => d.views[0].screens[0].step = 'g-1.1.1'), '屏 a 对着的 g-1.1.1：主题 g1 的树上这一句没有写谁来办（who）')
broken('step 写的目的树上没有', () => edit(A + '界面/N-1.json', (d) => d.views[0].screens[0].step = 'g-9.1'), '屏 a 对着的 g-9.1：主题 g1 的树上没有这一句目的')
broken('step 写的命令这个主题里没有', () => edit(A + '界面/N-1.json', (d) => d.views[0].screens[1].step = 'c-99'), '屏 b 对着的「c-99」：主题 g1 里没有这个号的命令或者查询')
broken('一个主题时 step 带了主题号', () => edit(A + '界面/N-1.json', (d) => d.views[0].screens[0].step = 'g1/g-1.1'), '只写号，不带主题号')
broken('几个主题时 step 没带主题号', () => edit(B + '界面/N-2.json', (d) => d.views[0].screens[0].step = 'q-2'), '要写成「主题号/号」')
broken('屏写了 step，这一份没写 topic', () => edit(A + '界面/N-1.json', (d) => { delete d.topic }), '屏 a 写了 step，这一份却没写 topic')
broken('小样里标的问题不在 asks 里', () => edit(A + '界面/N-1.json', (d) => d.views[0].screens[0].asks = []), 'data-ask="a-1"')
broken('名字文件里类的名字写法不对', () => edit(A + '模型/g1/名字.json', (d) => d.events['e-1'] = 'agreementSigned'), '「agreementSigned」写法不对', '模型/g1/名字.json')
broken('名字文件指着业务模型里没有的成员', () => edit(A + '模型/g1/名字.json', (d) => d.members['没有的成员'] = { name: 'Ghost' }), '成员「没有的成员」业务模型里没有')
broken('对照指着名字文件里没有的名字', () => edit(A + '代码/对照.json', (d) => d.files[0].is[0].name = 'Nope'), 'Nope', '代码/对照.json')
broken('对照里认不出的文件没写它是什么', () => edit(A + '代码/对照.json', (d) => d.files.push({ path: 'backend/src/x.ts' })), 'backend/src/x.ts 认不出的话')
// 跨主题对名字：后台再放一个主题 g3，抄样板的 g5（它和 g1 抄的样板 g2 互相指着）
const withG3 = () => { clean(); edit(A + '业务/全局图.json', (d) => d.topics.push({ id: 'g3', title: '服务发生与申报', x: 2, y: 0, does: [], concepts: [] })); const g5 = sampleTheme('g5'); for (const x of THEME_FILES) write(A + '业务/模块业务/g3/' + x, g5[x]) }
const stepsTo = (d, topic) => d.commands.flatMap((c) => c.steps ?? []).filter((s) => s.ref?.topic === topic)
withG3(); edit(A + '业务/模块业务/g3/应用层.json', (d) => { for (const k of ['commands', 'queries']) for (const o of d[k]) if ((o['exposed-to'] ?? []).length) o['exposed-to'] = ['参与者档案与她名下的钱'] }); edit(T1 + '应用层.json', (d) => { d.commands.find((c) => c.name === '照申报行从基金账户扣款')['exposed-to'] = ['服务发生与申报'] })
r = run()
check('跨主题对名字：两边的名字一字不差、也标了给对方调用的，不提这一条', r.code === 0 && !r.out.includes('那个主题里没有叫这个名字') && !r.out.includes('还没有标成给这个主题调用'), r.out)
withG3(); edit(T1 + '应用层.json', (d) => { stepsTo(d, '服务发生与申报')[0].ref.title = '一行申报行审核过了没有' }); edit(A + '模型/g1/名字.json', (d) => { d.ports['服务发生与申报'].methods = { 一行申报行审核过了没有: 'claimLineStatus', 将一行申报行登记为已扣款: 'markClaimLineDeducted' } })
r = run()
check('跨主题对名字：指着的名字那个主题里没有，只提醒、不算错，说出是哪一步、哪个主题', r.code === 0 && r.out.includes('提醒') && r.out.includes('指着主题 g3「服务发生与申报」的「一行申报行审核过了没有」：那个主题里没有叫这个名字的命令或者查询') && r.out.includes('模块业务/g1/应用层.json'), r.out)
withG3(); edit(A + '业务/模块业务/g3/应用层.json', (d) => { for (const k of ['commands', 'queries']) for (const o of d[k]) if (o['exposed-to']) o['exposed-to'] = ['别的主题'] })
r = run()
check('跨主题对名字：那边有这个名字、没有标成给这边调用的，提醒', r.code === 0 && r.out.includes('没有在 exposed-to 里写「参与者档案与她名下的钱」'), r.out)
clean(); edit(T1 + '应用层.json', (d) => { stepsTo(d, '服务发生与申报')[0].ref.title = '随便一个名字' }); edit(A + '模型/g1/名字.json', (d) => { d.ports['服务发生与申报'].methods = { 随便一个名字: 'anything', 将一行申报行登记为已扣款: 'markClaimLineDeducted' } })
r = run()
check('跨主题对名字：指着的主题不在这个上下文里（或者还不是照六个文件写的），不查', r.code === 0 && r.out.includes('没查出毛病'), r.out)
clean(); write(A + '代码/规范/结构设计.json', { layers: [], modules: [{ topic: 'g1', dir: 'participant-file' }] })
r = run()
check('结构设计里主题的文件夹和名字文件的 module 不一样：提醒', r.code === 0 && r.out.includes('提醒') && r.out.includes('modules 里主题 g1 的文件夹写的是「participant-file」') && r.out.includes('participant-file-and-funds'), r.out)
clean(); write(A + '代码/规范/结构设计.json', { layers: [], modules: [{ topic: 'g1', dir: 'participant-file-and-funds' }, { dir: 'file-storage', holds: '存文件' }, { topic: 'g2', dir: 'ledger' }] })
r = run()
check('结构设计里主题的文件夹照名字文件的 module 写的、没有名字文件的主题、技术模块：不提', r.code === 0 && r.out.includes('没查出毛病'), r.out)
broken('名字文件里还写着 flows', () => edit(A + '模型/g1/名字.json', (d) => { d.flows = { 'g-1': 'x' } }), 'flows 这一栏没有了', 'stages')
clean(); edit(A + '模型/g1/名字.json', (d) => { delete d.features['q-5'] })
r = run()
check('名字文件里少起一样：只提醒', r.code === 0 && r.out.includes('还有 1 样没有起英文名'), r.out)

const G2 = A + '业务/概念/g2.json'
broken('子主题号重复', () => edit(G2, (d) => d.subs.push({ id: 'g2-1', title: '又一个' })), '子主题号重复：g2-1', 'g2.json')
broken('子主题号跟主题号撞了', () => { edit(G2, (d) => d.subs.push({ id: 'g1', title: '撞了' })); write(A + '业务/概念/g2/g1.json', { topic: 'g2', sub: 'g1' }) }, '子主题号 g1 跟全局图上的主题号撞了')
broken('子主题没有自己的概念文件', () => fs.rmSync(path.join(P, A, '业务/概念/g2/g2-2.json')), '子主题 g2-2（对账）没有自己的概念文件')
broken('子主题之间的线一头不是子主题', () => edit(G2, (d) => d.edges.push({ from: 'g2-1', to: 'g9', label: 'x' })), 'g9 不是这个主题的子主题')
broken('子文件夹里有图上没有的文件', () => write(A + '业务/概念/g2/g2-3.json', { topic: 'g2', sub: 'g2-3' }), '子主题图上没有 g2-3', 'g2-3.json')
broken('子主题文件的 sub 写错了', () => edit(A + '业务/概念/g2/g2-2.json', (d) => { d.sub = 'g2-1' }), 'sub 要写子主题号 g2-2', 'g2-2.json')
broken('主题没分子主题却有子文件夹', () => { write(A + '业务/概念/g1.json', { topic: 'g1', title: '开户', concepts: [], external: [], edges: [] }); write(A + '业务/概念/g1/g1-1.json', { topic: 'g1', sub: 'g1-1' }) }, '概念/g1/ 下有子主题的文件', 'g1.json')

// —— 业务：全局图；旧写法的流程文件 ——
clean(); edit(A + '业务/全局图.json', (d) => { delete d.background })
r = run()
check('全局图没写背景：只提醒', r.code === 0 && r.out.includes('全局图没写背景（background）'), r.out)
// 业务/流程/ 下还留着旧写法的流程文件：里面写得再乱也不查，只提醒一句
clean(); write(A + '业务/流程/01-开户.json', { file: '01-开户', title: '开户', topic: 'g9', steps: [{ id: 1, title: '填表', rules: [{ id: 'r-1' }, { id: 'r-1' }] }, { id: 1, title: '存', alt: '存得进吗' }], exits: [{ text: '去存钱', step: 7, flow: '00-没有' }] })
r = run()
check('旧写法的流程文件：只提醒一句并进主题的六个文件，里面的毛病不再查', r.code === 0 && r.out.includes('旧写法的流程文件，主题改写时把内容并进主题的六个文件') && r.out.includes('业务/流程/01-开户.json') && r.out.includes('0 处错，1 处提醒'), r.out)
// 界面上还写着指旧流程文件的栏：只提醒改接，不算错
clean(); edit(A + '界面/N-1.json', (d) => { delete d.topic; d.flow = '01-开户'; d.views[0].screens[0].step = 1; d.views[0].screens[1].step = 2 })
r = run()
check('界面还写着 flow：只提醒改成 topic，它的 step 不查', r.code === 0 && r.out.includes('flow 是旧写法') && r.out.includes('界面/N-1.json') && r.out.includes('0 处错，1 处提醒'), r.out)

// —— 模块业务：新写法一个主题一个文件夹（六个文件），由 tools/check-theme.js 查；这里看 tools/check.js 把它查出来的照样报出来，报在对的文件上 ——
// 干净的小项目里 g1 的那个文件夹，是抄 sample 里样板主题的六个文件。下面一次改坏一处：d 是六个文件（键是文件名），改完写回去；删掉一个键就是删掉那个文件
const loadT = () => Object.fromEntries(THEME_FILES.map((x) => [x, read(T1 + x)]))
const saveT = (d) => { for (const x of THEME_FILES) { if (x in d) write(T1 + x, d[x]); else fs.rmSync(path.join(P, T1 + x), { force: true }) } for (const x of Object.keys(d)) if (!THEME_FILES.includes(x)) write(T1 + x, d[x]) }
// 按号找：目的、命令和查询、成员、行为、领域服务、mapping 里的条目、待定。样板里的号变了，这里找不到会直接报出来
const goal = (d, id) => { let hit = null; (function w(l) { for (const n of l) { if (n.id === id) hit = n; w(n['sub-goals'] || []) } })(d['问题空间解构.json'].goals); if (!hit) throw new Error('样板里没有目的 ' + id); return hit }
const feat = (d, id) => { const a = d['应用层.json'], o = [...a.commands, ...a.queries, ...a.handlers, ...a['scheduled-sys-jobs']].find((x) => x.id === id); if (!o) throw new Error('样板里没有 ' + id); return o }
const member = (d, name) => { const m = d['成员.json'].members.find((x) => x.name === name); if (!m) throw new Error('样板里没有成员 ' + name); return m }
const beh = (d, id) => { for (const m of d['成员.json'].members) for (const b of m.behaviors) if (b.id === id) return b; throw new Error('样板里没有行为 ' + id) }
const svc = (d, id) => { const x = (d['成员.json'].services || []).find((y) => y.id === id); if (!x) throw new Error('样板里没有领域服务 ' + id); return x }
const mgoal = (d, id) => d['mapping.json'].mapping.goals.find((x) => x.goal === id)
const mcons = (d, id) => d['mapping.json'].mapping.constraints.find((x) => x.constraint === id)
const ask = (d, id) => { const a = d['待定.json'].asks.find((x) => x.id === id); if (!a) throw new Error('样板里没有待定 ' + id); return a }
// 每一种：改坏了什么、该由 tools/check-theme.js 的哪一条查出来、怎么改；第四栏写「提醒」的，那一条是当提醒报的（同一处改动别的条目报不报错不管）
const THEME_CASES = [
  ['领域服务里有外部命令：在 ds-1 里加一步外部命令', '服2', d => { svc(d, 'ds-1').steps.push({ kind: '外部命令', ref: { topic: '服务发生与申报', title: '记一笔' } }); }],
  ['领域服务里有「发出事件」：在 ds-1 里加一步', '服2', d => { svc(d, 'ds-1').steps.push({ kind: '发出事件', ref: 'e-1' }); }],
  ['领域服务的步骤种类不是定好的：ds-1 第 1 步的 kind 改成「保存」', '服2', d => { svc(d, 'ds-1').steps[0].kind = '保存'; }],
  ['领域服务调用的行为不存在：ds-1 第 3 步调用 b-99', '服2', d => { svc(d, 'ds-1').steps[2].ref = 'b-99'; }],
  ['命令调用的领域服务不存在：c-3 第 3 步的 ref 改成 ds-9', '服5', d => { feat(d, 'c-3').steps[2].ref = 'ds-9'; }],
  ['行为里调用了领域服务：在 b-3 里加一步调用 ds-1', '服5', d => { beh(d, 'b-3').steps.push({ kind: '调用行为', ref: 'ds-1' }); }],
  ['跨成员的目的在 mapping 里没有写 service：去掉 g-1.2.2 条目里的 service', '服3', d => { delete mgoal(d, 'g-1.2.2').service; }],
  ['mapping 里写了 service，树上却不是跨成员的目的：给 g-3.2 的条目也写上 service', '服3', d => { mgoal(d, 'g-3.2').service = 'ds-1'; }],
  ['领域服务里调用的行为，在那一句下面没有子目的：删掉 g-1.2.2.4 和它在 mapping 里的条目', '服4', d => { const p = goal(d, 'g-1.2.2'); p['sub-goals'] = p['sub-goals'].filter(k => k.id !== 'g-1.2.2.4'); const g = d['mapping.json'].mapping.goals; g.splice(g.findIndex(x => x.goal === 'g-1.2.2.4'), 1); }],
  ['公式的目的挂在跨成员的目的下面，可那项领域服务没有用它：把 ds-1 用 b-5 的那一步改成一句话', '答4', d => { svc(d, 'ds-1').steps[1] = '算出这一次分到多少钱。'; }],
  ['领域服务的号写法不对：ds-1 写成 s-1（命令里、mapping 里跟着改）', '号1', d => { svc(d, 'ds-1').id = 's-1'; feat(d, 'c-3').steps[2].ref = 's-1'; mgoal(d, 'g-1.2.2').service = 's-1'; }],
  ['领域服务对着的那一句写成了最下面的目的：g-1.2.2 去掉子目的，写上 stop「一项领域服务办得成」', '树2', d => { const g = goal(d, 'g-1.2.2'); delete g['sub-goals']; delete g.addressed; delete g.plan; g.stop = '一项领域服务办得成：照档案落到基金上。'; }],
  ['领域服务的 steps 不是数组：ds-1 的 steps 写成一句话', '服1', d => { svc(d, 'ds-1').steps = '照档案开账户'; }],
  ['领域服务没有谁调用（只提醒）：c-3 第 3 步改成一步查询', '服6', d => { feat(d, 'c-3').steps[2] = { kind: '用查询', ref: 'q-3' }; }, '提醒'],
  ['跨成员的目的下面挂了停在查询上的一句（只提醒）：g-1.2.2.1 的 stop 改成「一条查询办得成」', '服7', d => { goal(d, 'g-1.2.2.1').stop = '一条查询办得成：查一下就知道。'; }, '提醒'],
  // 事件、属性上的几处小规矩（2026-11-30 照常理先定的）
  ['事件没有响应听、也没有标给别的主题听（只提醒）：去掉 e-1 的 exposed-to', '事2', d => { delete d['应用层.json'].events.find(e => e.id === 'e-1')['exposed-to']; }, '提醒'],
  ['事件的 exposed-to 不是数组：e-1 的 exposed-to 写成一句话', '事4', d => { d['应用层.json'].events.find(e => e.id === 'e-1')['exposed-to'] = '聊天 app'; }],
  ['行为产生的事件，发出它的命令没有调用这个行为：b-1 的副作用里也写上 e-1', '行3', d => { const e = beh(d, 'b-1').effects; e.events = [...(e.events || []), 'e-1']; }],
  ['外部成员索引的 many 写成 false：参与者档案的「批了的服务类型」', '成9', d => { member(d, '参与者档案').attrs.find(a => a.name === '批了的服务类型').many = false; }],
  ['不是外部成员索引的一栏写了 many（只提醒）：参与者档案的「共付比例」写上 many', '文5', d => { member(d, '参与者档案').attrs.find(a => a.name === '共付比例').many = true; }, '提醒'],
  // 待定（待定.json）
  ['少了一个文件：把 待定.json 删掉', '文1', d => { delete d['待定.json']; }],
  ['待定的号写成了查询那种：ask-1 写成 q-9', '待1', d => { ask(d, 'ask-1').id = 'q-9'; }],
  ['待定的号重复：ask-2 的号也写成 ask-1', '号2', d => { ask(d, 'ask-2').id = 'ask-1'; }],
  ['待定没有问的话：去掉 ask-3 的 q', '待1', d => { delete ask(d, 'ask-3').q; }],
  ['待定指着树上没有的目的：ask-2 的 about 指到 g-9', '待2', d => { ask(d, 'ask-2').about = { goal: 'g-9' }; }],
  ['待定一条指了两样：ask-4 的 about 又写上 goal', '待2', d => { ask(d, 'ask-4').about.goal = 'g-1'; }],
  ['待定指着的步骤号超出了：ask-6 指到 b-3 第 9 步', '待2', d => { ask(d, 'ask-6').about.step = 9; }],
  ['待定指着成员上没有的属性：ask-5 指到「参与者档案-不存在的一栏」', '待2', d => { ask(d, 'ask-5').about.attr = '参与者档案-不存在的一栏'; }],
  ['待定指着不存在的成员：ask-9 的 about 改成指「她的钱」这个成员', '待2', d => { ask(d, 'ask-9').about = { member: '她的钱' }; }],
  ['目的上又写了 doubt：给 g-2.2 写上 doubt', '待3', d => { goal(d, 'g-2.2').doubt = '每一笔扣款要不要留一条记录，还没有问过。'; }],
  ['答案那一边的步骤上写了 doubt：给 b-3 第 1 步写上 doubt', '待3', d => { beh(d, 'b-3').steps[0].doubt = '没签协议能不能分到资金还没有定。'; }],
  ['待定的选项只有一个：ask-2 的 options 只留一个', '待4', d => { ask(d, 'ask-2').options = ['是这个目的']; }],
  ['待定的偏向不是选项里的一个（只提醒）：ask-3 的 lean 改成「再想想」', '待5', d => { ask(d, 'ask-3').lean = '再想想'; }, '提醒'],
  ['答了的待定还留在文件里（只提醒）：给 ask-5 写上 answer', '待6', d => { const a = ask(d, 'ask-5'); a.answer = '只是留一份底，不为哪一条目的'; a.answeredAt = '2026-11-30'; }, '提醒'],
  ['待定问的话不是问句（只提醒）：ask-8 的 q 改成一句陈述', '待7', d => { ask(d, 'ask-8').q = '分到的钱怎么分到各个账户，原料里没有写。'; }, '提醒'],
  ['待定的 about 里有不认识的键（只提醒）：ask-10 的 about 加一个 flow', '文5', d => { ask(d, 'ask-10').about.flow = 'fl-1'; }, '提醒'],
]
for (const [what, code, mutate, level] of THEME_CASES) {
  clean(); const d = loadT(); mutate(d); saveT(d)
  r = run()
  check('新写法的主题：' + what, r.out.includes('〔' + code + '〕') && r.out.includes('业务/模块业务/g1') && (level === '提醒' ? r.out.split('\n').some((l) => l.includes('提醒：') && l.includes('〔' + code + '〕')) : r.code === 1), r.out)
}
// —— 新写法的主题，第二批：直接叫 tools/check-theme.js 查一个文件夹。拿 sample 里两个样板主题 g2、g5 的拷贝，一次改坏一处，看该报的那一条报不报 ——
// 两个样板里都没有的东西（定时任务、操作日志、指到别的根里面一个实体的栏），先往拷贝上加一小块（加完应该还是没有错），再改坏
const { check: checkTheme, CHECKS: THEME_CHECKS } = require('./check-theme.js')
const loadS = (t) => sampleTheme(t)
const TDIR = path.join(P, '_主题')
const checkT = (d) => { fs.rmSync(TDIR, { recursive: true, force: true }); fs.mkdirSync(TDIR, { recursive: true }); for (const x of Object.keys(d)) fs.writeFileSync(path.join(TDIR, x), JSON.stringify(d[x], null, 2)); const r = checkTheme(TDIR); fs.rmSync(TDIR, { recursive: true, force: true }); return r }
const attr = (d, m, name) => { const a = member(d, m).attrs.find((x) => x.name === name); if (!a) throw new Error('样板里成员 ' + m + ' 没有属性 ' + name); return a }
const kid = (d, m, name) => { const c = (member(d, m).children || []).find((x) => x.name === name); if (!c) throw new Error('样板里成员 ' + m + ' 没有装着 ' + name); return c }
const ev = (d, id) => { const e = d['应用层.json'].events.find((x) => x.id === id); if (!e) throw new Error('样板里没有事件 ' + id); return e }
const dropMG = (d, id) => { const g = d['mapping.json'].mapping.goals; g.splice(g.findIndex((x) => x.goal === id), 1) }
// 加的三小块
const addJob = (d) => {   // 一项定时任务：它自己只有一步外部命令，对着一句停在「别的主题的一条命令办得成」的目的
  goal(d, 'g-2')['sub-goals'].push({ id: 'g-2.4', desc: '余额快用完的基金账户，每天有人被提醒到。', stop: '别的主题的一条命令办得成：提醒由聊天 app 发，这边只能请它发。', made: '推出来的' })
  d['应用层.json']['scheduled-sys-jobs'].push({ id: 'sj-1', name: '每天提醒余额快用完的基金账户', at: '每天早上', steps: [{ kind: '外部命令', ref: { topic: '聊天 app', title: '发一条提醒' }, note: '带着是哪一位老人的哪一个基金账户、还剩多少。' }] })
  d['mapping.json'].mapping.goals.push({ goal: 'g-2.4', feature: 'sj-1' })
}
const addLog = (d) => {   // 基金账户带一份操作日志：根上一栏审计，装着同名的一组值对象
  const m = member(d, '基金账户'); m.attrs.push({ name: '操作日志', class: '审计', note: '每扣一笔、每补一次额度留一条。' })
  ;(m.children ??= []).push({ name: '操作日志', kind: '值对象', many: true, rel: '一个基金账户上每扣一笔、每补一次额度留一条', attrs: [{ name: '做了什么', class: '业务属性' }, { name: '哪一天', class: '业务属性' }] })
}
const addOptional = (d) => {   // 一步可选的查询：分到资金以后，照护伙伴随时可以看她名下的钱还剩多少，插在路线最后一步以后
  goal(d, 'g-1')['sub-goals'].push({ id: 'g-1.3', desc: '分到资金以后，照护伙伴看得到她名下每个基金账户还剩多少。', stop: '一条查询办得成：读出她名下的基金账户就够了。', made: '推出来的', optional: true, between: ['g-1.2', null], scene: '如果老人来问她的钱开好了没有，照护伙伴答不上来，就得等月底的对账单。', who: '照护伙伴' })
  d['mapping.json'].mapping.goals.push({ goal: 'g-1.3', feature: 'q-5' })
}
const addInner = (d) => {   // 参与者档案装着一组实体「联系人」；基金账户上一栏记着其中一位联系人在档案里的序号
  const m = member(d, '参与者档案'); m.attrs.push({ name: '联系人', class: '业务概念', note: '替老人拿主意、收信的人。' })
  ;(m.children ??= []).push({ name: '联系人', kind: '实体', many: true, rel: '一份参与者档案上有一位或者几位联系人', attrs: [{ name: '序号', class: '标识', note: '只在这一份档案里不重复。' }, { name: '姓名', class: '业务属性' }] })
  member(d, '基金账户').attrs.push({ name: '对账单寄给哪位联系人', class: '外部成员索引', to: { member: '参与者档案', inner: '联系人' }, note: '记的是那位联系人在她档案里的序号。' })
}
for (const [what, t, add] of [['g2 原样', 'g2'], ['g5 原样', 'g5'], ['g2 加一项定时任务', 'g2', addJob], ['g2 的基金账户加一份操作日志', 'g2', addLog], ['g2 加一栏指到参与者档案里面的一位联系人', 'g2', addInner], ['g2 加一步可选的查询', 'g2', addOptional], ['g2 路线上的两步各写成一段，第二段下面再套一段', 'g2', (d) => { goal(d, 'g-1.1').stage = true; goal(d, 'g-1.2').stage = true; goal(d, 'g-1.2.2').stage = true }]]) {
  const d = loadS(t); if (add) add(d); const res = checkT(d)
  check('样板主题没有错：' + what, res.errs.length === 0, res.errs.map((e) => e.text).join('\n'))
}
// 每一种：改坏了什么、该由哪一条查出来、拿哪个样板、怎么改；第五栏写「提醒」的，看的是新多出来的提醒
const THEME_CASES2 = [
  // 文件、号
  ['文件夹里多了一个文件（只提醒）：多放一个 概念.json', '文2', 'g2', (d) => { d['概念.json'] = { concepts: [] } }, '提醒'],
  ['顶层少了一个键：去掉 应用层.json 的 events', '文3', 'g2', (d) => { delete d['应用层.json'].events }],
  ['顶层的键放错了文件：把 events 挪到 成员.json 里', '文4', 'g2', (d) => { d['成员.json'].events = d['应用层.json'].events; delete d['应用层.json'].events }],
  ['文件夹里还留着旧形状的 目的.json（只提醒）', '文2', 'g2', (d) => { d['目的.json'] = d['问题空间解构.json'] }, '提醒'],
  ['主题.json 没有写 summary（只提醒）', '文6', 'g2', (d) => { delete d['主题.json'].summary }, '提醒'],
  ['intro 的 roles 写了树上没有的角色（只提醒）', '文6', 'g2', (d) => { d['主题.json'].intro.line = '一段话。'; d['主题.json'].intro.roles = [{ who: '没有这个角色', says: '你来这里看看。' }] }, '提醒'],
  ['号的写法不对：g-1.1 的号写成 g-7', '号1', 'g2', (d) => { goal(d, 'g-1.1').id = 'g-7' }],
  ['号重复：第二条命令的号也写成 c-1', '号2', 'g2', (d) => { d['应用层.json'].commands[1].id = 'c-1' }],
  ['约束的号没有接在它挂着的目的后面：g-1.1/c1 写成 g-9/c1', '号3', 'g2', (d) => { goal(d, 'g-1.1').constraints[0].id = 'g-9/c1' }],
  // 目的的树
  ['功能那一层没有写 scene：去掉 g-1.1 的 scene', '树1', 'g2', (d) => { delete goal(d, 'g-1.1').scene }],
  ['功能那一层写了 plan：给 g-1.1 写上 plan', '树1', 'g2', (d) => { goal(d, 'g-1.1').plan = { end: '建好了档案。', route: '照通知书记。' } }],
  ['写 none 的目的方案里没有终态：去掉 g-2 的 plan.end', '树1', 'g2', (d) => { delete goal(d, 'g-2').plan.end }],
  ['写 flow 的目的没有写 scene：去掉 g-1 的 scene', '树1', 'g2', (d) => { delete goal(d, 'g-1').scene }],
  ['跨成员的目的写了 scene：给 g-1.2.2 写上 scene', '树1', 'g2', (d) => { goal(d, 'g-1.2.2').scene = '分到的钱要落到账户上。' }],
  ['跨成员的目的没有写 plan.route：去掉 g-1.2.2 的 plan', '树1', 'g2', (d) => { delete goal(d, 'g-1.2.2').plan }],
  ['addressed 不是那四个值：g-2 写成 split', '树1', 'g2', (d) => { goal(d, 'g-2').addressed = 'split' }],
  ['stop 的开头不是定好的几种：g-2.2 的 stop 改成「记下来就行」', '树2', 'g2', (d) => { goal(d, 'g-2.2').stop = '记下来就行：不用再拆。' }],
  ['没有子目的的目的写了 plan（只提醒）：g-2.2', '树3', 'g2', (d) => { goal(d, 'g-2.2').plan = { route: '不用拆。' } }, '提醒'],
  ['目的上的 made 还写成 true：g-1.2', '树9', 'g2', (d) => { goal(d, 'g-1.2').made = true }],
  ['方案上的 made 不是那两个值：g-2 的 plan.made 写「猜的」', '树9', 'g2', (d) => { goal(d, 'g-2').plan.made = '猜的' }],
  ['约束上的 made 不是那两个值：g-1.1/c1 的 made 写 true', '树9', 'g2', (d) => { goal(d, 'g-1.1').constraints[0].made = true }],
  ['stop 只有开头、没有接为什么（只提醒）：g-2.2', '树3', 'g2', (d) => { goal(d, 'g-2.2').stop = '一个成员的属性记得下' }, '提醒'],
  ['并列的两句一样：g-2.3 的句子抄成和 g-2.2 一样', '树4', 'g2', (d) => { goal(d, 'g-2.3').desc = goal(d, 'g-2.2').desc }],
  ['一句没有 desc：去掉 g-2.3 的 desc', '树4', 'g2', (d) => { delete goal(d, 'g-2.3').desc }],
  ['步骤下面放了只落在值上的一句（只提醒）：g-3.2.1 的 stop 改成「一个成员的属性记得下」', '树5', 'g2', (d) => { goal(d, 'g-3.2.1').stop = '一个成员的属性记得下：记在档案上。' }, '提醒'],
  // 树上每一句由什么回答
  ['目的在 mapping 里没有条目：删掉 g-3.1 的那一条', '答1', 'g2', (d) => { dropMG(d, 'g-3.1') }],
  ['目的在 mapping 里没有条目、有一条待定指着它（只提醒）：删掉 g-2.2 的那一条，加一条待定问它', '答13', 'g2', (d) => { dropMG(d, 'g-2.2'); d['待定.json'].asks.push({ id: 'ask-99', q: '这一句由谁来办？', about: { goal: 'g-2.2' } }) }, '提醒'],
  ['写 none 的目的在 mapping 里有了条目：给 g-2 加一条', '答1', 'g2', (d) => { d['mapping.json'].mapping.goals.push({ goal: 'g-2', feature: 'c-1' }) }],
  ['写 flow 的目的在 mapping 里有了条目：给 g-1 加一条', '答1', 'g2', (d) => { d['mapping.json'].mapping.goals.push({ goal: 'g-1', feature: 'c-1' }) }],
  ['步骤指着一个不存在的命令：g-3.2 的 feature 改成 c-99', '答2', 'g2', (d) => { mgoal(d, 'g-3.2').feature = 'c-99' }],
  ['最下面的目的指着不存在的行为：g-1.1.1 的 action 指到 b-99', '答3', 'g2', (d) => { mgoal(d, 'g-1.1.1').action.ref = 'b-99' }],
  ['公式算得出的那一句指着一个修改的行为：g-1.2.2.1 的 action 指到 b-6', '答3', 'g2', (d) => { mgoal(d, 'g-1.2.2.1').action = { kind: '公式的计算', ref: 'b-6' } }],
  ['对着行为的那一句挂错了地方：g-3.2.1 指到 b-3，可上面那一步的命令没有调用 b-3', '答4', 'g2', (d) => { mgoal(d, 'g-3.2.1').action.ref = 'b-3' }],
  ['只落在值上的目的挂到了一个步骤下面：把 g-2.2 挪到 g-2.1 下面', '答5', 'g2', (d) => { const p = goal(d, 'g-2'), x = goal(d, 'g-2.2'); p['sub-goals'] = p['sub-goals'].filter((k) => k.id !== 'g-2.2'); x.id = 'g-2.1.3'; goal(d, 'g-2.1')['sub-goals'].push(x); mgoal(d, 'g-2.2').goal = 'g-2.1.3'; for (const a of d['待定.json'].asks) if (a.about?.goal === 'g-2.2') a.about.goal = 'g-2.1.3' }],
  ['停在查询上的目的指着一条命令：g-2.3 的 feature 改成 c-1', '答6', 'g2', (d) => { mgoal(d, 'g-2.3').feature = 'c-1' }],
  ['停在外部调用的目的指着的不是外部命令：g-2.1.2 的 external 改成第 5 步', '答7', 'g2', (d) => { mgoal(d, 'g-2.1.2').external.step = 5 }],
  ['fact 里写了成员上没有的属性：g-2.2 的 fact 加一个「基金账户-不存在的一栏」', '答8', 'g2', (d) => { mgoal(d, 'g-2.2').fact.push('基金账户-不存在的一栏') }],
  ['fact 里写了事件表里没有的事件：g-3.2.1 的 fact 加 e-9', '答8', 'g2', (d) => { mgoal(d, 'g-3.2.1').fact.push('e-9') }],
  ['挂在一步下面的响应，听的不是那一步发出的事件：h-1 的 listen 改成 e-3', '答9', 'g5', (d) => { feat(d, 'h-1').listen = 'e-3' }],
  ['行为对着的几处句子不一样：改掉 g-1.1.2.1.2.3 的句子（它和 g-1.1.1.1 对着同一个行为）', '答10', 'g5', (d) => { goal(d, 'g-1.1.2.1.2.3').desc = '核对无误的这一行另外记了一笔。' }],
  ['多了一个不对着树上哪一句的行为：给基金账户加一个 b-9', '答10', 'g2', (d) => { member(d, '基金账户').behaviors.push({ id: 'b-9', name: '停用', kind: '修改的行为', in: [], steps: ['把这个账户记成停用。'], effects: { attrs: ['余额'], events: [] } }) }],
  ['对着行为的条目，fact 和行为的副作用不一样（只提醒）：把 g-3.2.1 的 fact 清空', '答11', 'g2', (d) => { mgoal(d, 'g-3.2.1').fact = [] }, '提醒'],
  ['mapping 的一条写了两种回答：g-3.2 又写 feature 又写 action', '答12', 'g2', (d) => { mgoal(d, 'g-3.2').action = { kind: '修改的行为', ref: 'b-2' } }],
  // 约束
  ['约束在 mapping 里没有条目：删掉 g-2.1/c1 的那一条', '约1', 'g2', (d) => { const c = d['mapping.json'].mapping.constraints; c.splice(c.findIndex((x) => x.constraint === 'g-2.1/c1'), 1) }],
  ['约束没有出处：去掉 g-1.1/c1 的 source', '约1', 'g2', (d) => { delete goal(d, 'g-1.1').constraints[0].source }],
  ['约束的 way 不是三种里的一种：g-1.1/c1 写成「挡住」', '约2', 'g2', (d) => { mcons(d, 'g-1.1/c1').way = '挡住' }],
  ['拦下的约束指着的不是规则的检查：g-2.1/c1 指到 c-4 第 5 步（调用行为）', '约3', 'g2', (d) => { mcons(d, 'g-2.1/c1').rule = { in: 'c-4', step: 5 } }],
  ['约束指着的那一步找不到：g-2.1/c1 指到 c-4 第 9 步', '约3', 'g2', (d) => { mcons(d, 'g-2.1/c1').rule = { in: 'c-4', step: 9 } }],
  ['约束的回答不在挂着它的目的下面：g-1.1/c1 指到 c-4 第 2 步', '约4', 'g2', (d) => { mcons(d, 'g-1.1/c1').rule = { in: 'c-4', step: 2 } }],
  ['不提供行为的约束，covers 里的属性有行为会改：g-1.1.1/c1 的 covers 写上「参与者档案-她在哪一段」', '约5', 'g2', (d) => { mcons(d, 'g-1.1.1/c1').covers = ['参与者档案-她在哪一段'] }],
  ['不提供行为的约束写了测试：g-1.1.1/c1 加 tests', '约5', 'g2', (d) => { mcons(d, 'g-1.1.1/c1').tests = ['b-1/t1'] }],
  ['不提供行为的约束 covers 空着（只提醒）：g-1.1.1/c1', '约6', 'g2', (d) => { mcons(d, 'g-1.1.1/c1').covers = [] }, '提醒'],
  ['拦下的约束没有测试（只提醒）：g-2.1/c1 的 tests 清空，测试上的 guards 也拿掉', '约7', 'g2', (d) => { mcons(d, 'g-2.1/c1').tests = []; for (const x of feat(d, 'c-4').tests) if (x.guards === 'g-2.1/c1') delete x.guards }, '提醒'],
  ['约束指着的测试不在回答它的命令上：g-1.1/c1 的 tests 加 c-4/t1', '约8', 'g2', (d) => { mcons(d, 'g-1.1/c1').tests.push('c-4/t1') }],
  ['一条约束有两种回答：给拦下的 g-1.1/c1 再写上 covers', '约9', 'g2', (d) => { mcons(d, 'g-1.1/c1').covers = ['参与者档案-My Aged Care 编号'] }],
  ['测试的 guards 和 mapping 对不上：从 g-1.1/c1 的 tests 里拿掉 c-1/t1', '约10', 'g2', (d) => { const m = mcons(d, 'g-1.1/c1'); m.tests = m.tests.filter((x) => x !== 'c-1/t1') }],
  ['约束没有写为什么（只提醒）：去掉 g-2.1/c2 的 why', '约11', 'g2', (d) => { delete goal(d, 'g-2.1').constraints[1].why }, '提醒'],
  ['不守约束的检查没有写为了什么（只提醒）：去掉 b-2 第 1 步的 note', '约12', 'g2', (d) => { delete beh(d, 'b-2').steps[0].note }, '提醒'],
  // 步骤
  ['步骤的种类不是定好的：c-1 第 1 步的 kind 改成「查一下」', '步1', 'g2', (d) => { feat(d, 'c-1').steps[0].kind = '查一下' }],
  ['行为里有外部命令：在 b-2 里加一步外部命令', '步1', 'g2', (d) => { beh(d, 'b-2').steps.push({ kind: '外部命令', ref: { topic: '聊天 app', title: '放进一条' } }) }],
  ['命令直接用了公式：c-3 加一步用公式 b-4', '步1', 'g2', (d) => { feat(d, 'c-3').steps.push({ kind: '用公式', ref: 'b-4' }) }],
  ['行为里有「发出事件」：在 b-2 里加一步', '步2', 'g2', (d) => { beh(d, 'b-2').steps.push({ kind: '发出事件', ref: 'e-1' }) }],
  ['命令的一步只是一句话、没有写种类（只提醒）：c-3 加一步', '步3', 'g2', (d) => { feat(d, 'c-3').steps.push('最后把结果给回页面。') }, '提醒'],
  ['查询里改了东西（只提醒）：q-2 加一步调用行为 b-2', '步3', 'g2', (d) => { feat(d, 'q-2').steps.push({ kind: '调用行为', ref: 'b-2' }) }, '提醒'],
  ['步骤的 ref 指着不存在的号：c-1 第 3 步调用 b-99', '步4', 'g2', (d) => { feat(d, 'c-1').steps[2].ref = 'b-99' }],
  ['删掉一个行为：把 b-7「扣」从成员里删掉', '步4', 'g2', (d) => { const m = member(d, '基金账户'); m.behaviors = m.behaviors.filter((b) => b.id !== 'b-7') }],
  ['用的查询不存在：c-1 第 1 步用 q-99', '步5', 'g2', (d) => { feat(d, 'c-1').steps[0].ref = 'q-99' }],
  ['发出的事件不是这条命令自己的：c-1 加一步发出 e-1', '步5', 'g2', (d) => { feat(d, 'c-1').steps.push({ kind: '发出事件', ref: 'e-1' }) }],
  ['规则的检查没有短话：去掉 c-1 第 2 步的 short', '步6', 'g2', (d) => { delete feat(d, 'c-1').steps[1].short }],
  ['规则的检查没有写错误的名字（只提醒）：去掉 c-1 第 2 步的 error', '步9', 'g2', (d) => { delete feat(d, 'c-1').steps[1].error }, '提醒'],
  ['from 指着后面的步骤：c-1 第 2 步的 from 写成 [5]', '步7', 'g2', (d) => { feat(d, 'c-1').steps[1].from = [5] }],
  ['外部查询的 ref 没有写全：c-2 第 1 步的 ref 去掉 title', '步7', 'g2', (d) => { delete feat(d, 'c-2').steps[0].ref.title }],
  ['命令里多了一步没有目的对着的外部命令：c-1 加一步外部命令', '步8', 'g2', (d) => { feat(d, 'c-1').steps.push({ kind: '外部命令', ref: { topic: '聊天 app', title: '放进一条' } }) }],
  // 命令、查询、响应、定时任务
  ['响应听的事件不存在：h-1 的 listen 改成 e-99', '动1', 'g5', (d) => { feat(d, 'h-1').listen = 'e-99' }],
  ['定时任务没有写什么时候：加一项定时任务，再去掉它的 at', '动1', 'g2', (d) => { addJob(d); delete feat(d, 'sj-1').at }],
  ['多了一条不对着树上哪一句的命令：加一条 c-16', '动2', 'g2', (d) => { d['应用层.json'].commands.push({ id: 'c-16', name: '多出来的一条命令', who: ['照护伙伴'], in: [], steps: [] }) }],
  ['多了一项不对着树上哪一句的定时任务：加一项，mapping 里不写', '动2', 'g2', (d) => { addJob(d); dropMG(d, 'g-2.4'); const p = goal(d, 'g-2'); p['sub-goals'] = p['sub-goals'].filter((k) => k.id !== 'g-2.4') }],
  ['who 没有写成数组：c-1 的 who 写成一个字', '动3', 'g2', (d) => { feat(d, 'c-1').who = '照护伙伴' }],
  ['命令没有名字：去掉 c-2 的 name', '动3', 'g2', (d) => { delete feat(d, 'c-2').name }],
  ['命令没有写谁能做、也没有写给哪个主题调用（只提醒）：去掉 c-8 的 exposed-to', '动4', 'g5', (d) => { delete feat(d, 'c-8')['exposed-to'] }, '提醒'],
  // 行为
  ['行为的 kind 不是两类里的一类：b-2 写成「改」', '行1', 'g2', (d) => { beh(d, 'b-2').kind = '改' }],
  ['副作用里写了成员上没有的属性：b-2 的 effects.attrs 加「审核意见」', '行2', 'g2', (d) => { beh(d, 'b-2').effects.attrs.push('审核意见') }],
  ['公式读了成员上没有的属性：b-4 的 reads 加「不存在的一栏」', '行2', 'g2', (d) => { beh(d, 'b-4').reads.push('不存在的一栏') }],
  ['行为的副作用里写了不是它产生的事件：b-3 的 events 写上 e-1', '行3', 'g2', (d) => { beh(d, 'b-3').effects.events = ['e-1'] }],
  ['公式带了副作用：给 b-4 加 effects', '行4', 'g2', (d) => { beh(d, 'b-4').effects = { attrs: ['批到的分级和路径-分级'], events: [] } }],
  ['副作用里状态的取值不存在：b-2 的 state.to 改成「签完了」', '行5', 'g2', (d) => { beh(d, 'b-2').effects.state.to = '签完了' }],
  ['走到两个状态里的一个，其中一个不是状态的取值：b-7 的 state.to 写成 [审核通过, 审完了]', '行5', 'g5', (d) => { beh(d, 'b-7').effects.state.to = ['审核通过', '审完了'] }],
  ['没有状态那一栏的成员写了 state：基金账户的 b-7', '行5', 'g2', (d) => { beh(d, 'b-7').effects.state = { to: '扣过了' } }],
  ['修改的行为没有写副作用（只提醒）：去掉 b-8 的 effects', '行6', 'g2', (d) => { delete beh(d, 'b-8').effects }, '提醒'],
  // 事件
  ['事件没有命令发出：去掉 c-2 里发出 e-1 的那一步', '事1', 'g2', (d) => { const c = feat(d, 'c-2'); c.steps = c.steps.filter((s) => !(s.kind === '发出事件' && s.ref === 'e-1')) }],
  ['事件的 by 写成了行为（by 写发出它的命令）：e-1 的 by 改成 b-2', '事1', 'g2', (d) => { ev(d, 'e-1').by = 'b-2' }],
  ['几条命令都发出的事件，by 的一列里有一条不发出它：e-1 的 by 加上 c-2', '事1', 'g5', (d) => { ev(d, 'e-1').by.push('c-2') }],
  // 路线、速览：都写在树上
  ['路线上的一步没有写谁来办：去掉 g-1.1 的 who', '路1', 'g2', (d) => { delete goal(d, 'g-1.1').who }],
  ['路线上的人不在命令许的人里：g-1.1 的 who 改成「财务」', '路1', 'g2', (d) => { goal(d, 'g-1.1').who = '财务' }],
  ['who 的一列里有一个不在命令许的角色里：g-2.1 的 who 写成 [照护伙伴, 财务]，c-5 只许照护伙伴', '路1', 'g5', (d) => { goal(d, 'g-2.1').who = ['照护伙伴', '财务'] }],
  ['who 写成了空的一列：g-2.1 的 who 写成 []', '路1', 'g5', (d) => { goal(d, 'g-2.1').who = [] }],
  ['who 的一列里有不是角色名字的：g-2.1 的 who 写成 [照护伙伴, 3]', '路1', 'g5', (d) => { goal(d, 'g-2.1').who = ['照护伙伴', 3] }],
  ['who 的一列里同一个角色写了两次：g-2.1 的 who 写成 [照护伙伴, 照护伙伴]', '路1', 'g5', (d) => { goal(d, 'g-2.1').who = ['照护伙伴', '照护伙伴'] }],
  ['who 既不是一个角色也不是一列：g-2.1 的 who 写成 { 角色: 照护伙伴 }', '路1', 'g5', (d) => { goal(d, 'g-2.1').who = { 角色: '照护伙伴' } }],
  ['可选的一步用了查询，没有写谁来办：加一步可选的查询，再去掉它的 who', '路1', 'g2', (d) => { addOptional(d); delete goal(d, 'g-1.3').who }],
  ['用只给别的主题调用的命令的一步写了 who：g-1.2 改成用 c-8，who 留着', '路2', 'g5', (d) => { mgoal(d, 'g-1.2').feature = 'c-8' }],
  ['stage 不是 true：g-1.1 的 stage 写成「是」', '路7', 'g2', (d) => { goal(d, 'g-1.1').stage = '是' }],
  ['写 stage 的一句不在事项下面、也不在另一段下面：g-1.2.2 写上 stage', '路7', 'g2', (d) => { goal(d, 'g-1.2.2').stage = true }],
  ['路线上排了听自己事件的响应：g-2.1 改成用 h-1', '路3', 'g5', (d) => { mgoal(d, 'g-2.1').feature = 'h-1' }],
  ['分路下面的一条路没有写 when：去掉 g-1.1.1 的 when', '路4', 'g5', (d) => { delete goal(d, 'g-1.1.1').when }],
  ['between 两项都是 null：加一步可选的查询，between 写成 [null, null]', '路5', 'g2', (d) => { addOptional(d); goal(d, 'g-1.3').between = [null, null] }],
  ['between 指着的不是同一层路线上的一步：加一步可选的查询，between 写成 [g-1.2.1, null]', '路5', 'g2', (d) => { addOptional(d); goal(d, 'g-1.3').between = ['g-1.2.1', null] }],
  ['between 只有一项：加一步可选的查询，between 写成 [g-1.2]', '路5', 'g2', (d) => { addOptional(d); goal(d, 'g-1.3').between = ['g-1.2'] }],
  ['不是可选的一步写了 between：g-1.2 写上 between', '路5', 'g2', (d) => { goal(d, 'g-1.2').between = ['g-1.1', null] }],
  ['optional 不是 true：g-2.3 的 optional 写成「是」', '路6', 'g2', (d) => { goal(d, 'g-2.3').optional = '是' }],
  ['速览在一个分路的地方没有选：第一条速览的 picks 清空', '览1', 'g5', (d) => { goal(d, 'g-1').tours[0].picks = [] }],
  ['速览在一个分路的地方选了两条：第一条速览两条路都选', '览1', 'g5', (d) => { goal(d, 'g-1').tours[0].picks = ['g-1.1.1', 'g-1.1.2'] }],
  ['速览的 picks 写了不是一条路的目的：第一条速览的 picks 加 g-1.2', '览1', 'g5', (d) => { goal(d, 'g-1').tours[0].picks.push('g-1.2') }],
  ['速览的 holds 写了不带条件的东西：第一条速览的 holds 加 g-1.2', '览2', 'g5', (d) => { goal(d, 'g-1').tours[0].holds.push('g-1.2') }],
  ['速览的 picks 不是数组：第一条写成一个号', '览3', 'g5', (d) => { goal(d, 'g-1').tours[0].picks = 'g-1.1.1' }],
  ['速览没有标题：去掉第一条速览的 title', '览3', 'g2', (d) => { delete goal(d, 'g-1').tours[0].title }],
  ['速览写在了第二层：把 g-1 的 tours 挪到 g-1.1 上', '览3', 'g5', (d) => { goal(d, 'g-1.1').tours = goal(d, 'g-1').tours; delete goal(d, 'g-1').tours }],
  ['tours 不是数组：g-1 的 tours 写成一个对象', '览3', 'g2', (d) => { goal(d, 'g-1').tours = goal(d, 'g-1').tours[0] }],
  ['速览写了 holds 没有写 case（只提醒）：去掉第一条速览的 case', '览4', 'g5', (d) => { delete goal(d, 'g-1').tours[0].case }, '提醒'],
  ['留言没有写那句话：加一份 留言.json，里面一条没有 text', '留1', 'g2', (d) => { d['留言.json'] = { comments: [{ id: 'cm-1', about: { goal: 'g-1' }, at: '2026-12-02 10:00' }] } }],
  ['留言指着的那一处找不到了（只提醒）：加一条指着 g-99 的留言', '留2', 'g2', (d) => { d['留言.json'] = { comments: [{ id: 'cm-1', about: { goal: 'g-99' }, text: '这一句要改。', at: '2026-12-02 10:00' }] } }, '提醒'],
  ['树最上面一层的目的没有写名字（只提醒）：g-1 去掉 name', '树6', 'g2', (d) => { delete goal(d, 'g-1').name }, '提醒'],
  // 成员
  ['属性的分类不是定好的：参与者档案的「建档日期」写成「普通属性」', '成1', 'g2', (d) => { attr(d, '参与者档案', '建档日期').class = '普通属性' }],
  ['装着的东西的 kind 写成「子成员」：参与者档案的批到的分级和路径', '成2', 'g2', (d) => { kid(d, '参与者档案', '批到的分级和路径').kind = '子成员' }],
  ['many 写成 false：月结单的月结单明细', '成2', 'g5', (d) => { kid(d, '月结单', '月结单明细').many = false }],
  ['审计那一栏指不到一组值对象：基金账户加一份操作日志，再把它改成只有一个（去掉 many）', '成3', 'g2', (d) => { addLog(d); delete kid(d, '基金账户', '操作日志').many }],
  ['to 的 inner 指着根成员里没有的实体：加一栏指到参与者档案里面的联系人，再把 inner 改成「家属」', '成4', 'g2', (d) => { addInner(d); attr(d, '基金账户', '对账单寄给哪位联系人').to.inner = '家属' }],
  ['记了根内的号、却没有另一栏指着那个根：加那一栏，再去掉基金账户「哪位老人名下的」的 to', '成4', 'g2', (d) => { addInner(d); delete attr(d, '基金账户', '哪位老人名下的').to }],
  ['to 指着的成员不存在：基金账户「哪位老人名下的」指到「老人档案」', '成4', 'g2', (d) => { attr(d, '基金账户', '哪位老人名下的').to = { member: '老人档案' } }],
  ['外部成员索引没有写 to（只提醒）：去掉基金账户「服务类型」的 to', '成5', 'g2', (d) => { delete attr(d, '基金账户', '服务类型').to }, '提醒'],
  ['状态那一栏没有写取值：去掉参与者档案「她在哪一段」的 values', '成6', 'g2', (d) => { delete attr(d, '参与者档案', '她在哪一段').values }],
  ['装着的东西在根成员上没有同名的一栏（只提醒）：把参与者档案装着的「批到的分级和路径」改个名字', '成7', 'g2', (d) => { kid(d, '参与者档案', '批到的分级和路径').name = '批的级别' }, '提醒'],
  ['成员没有写说明（只提醒）：去掉基金账户的 note', '成7', 'g2', (d) => { delete member(d, '基金账户').note }, '提醒'],
  // 测试、出处
  ['测试没有写结果：去掉 c-1/t1 的 then', '测1', 'g2', (d) => { delete feat(d, 'c-1').tests[0].then }],
  ['测试守的约束不存在：c-1/t1 的 guards 改成 g-9/c9', '测2', 'g2', (d) => { feat(d, 'c-1').tests[0].guards = 'g-9/c9' }],
  ['出处写到了答案那一边：给命令 c-1 写上 source', '出1', 'g2', (d) => { feat(d, 'c-1').source = '手册第 3 节' }],
]
for (const [what, code, t, mutate, level] of THEME_CASES2) {
  const base = new Set(checkT(loadS(t)).warns.map((w) => w.text))
  const d = loadS(t); let res
  try { mutate(d); res = checkT(d) } catch (e) { check('新写法的主题（' + t + '）：' + what, false, String(e && e.stack)); continue }
  const list = level === '提醒' ? res.warns.filter((w) => !base.has(w.text)) : res.errs
  check('新写法的主题（' + t + '）：' + what, list.some((e) => e.code === code) && !res.errs.some((e) => e.code === '脚本'), '该由 ' + code + ' 查出来。报的是：\n' + [...res.errs, ...res.warns.filter((w) => !base.has(w.text))].map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
}
// who 写成一列：每一个角色都在那条命令许的角色里，不报错；只在一列里出现的角色也算树上有的，主题.json 的 intro.roles 写它不提醒
{
  const base = checkT(loadS('g5'))
  const d = loadS('g5'); feat(d, 'c-5').who = ['照护伙伴', '护士']; goal(d, 'g-2.1').who = ['照护伙伴', '护士']; d['主题.json'].intro.roles.push({ who: '护士', says: '来这里留下照护管理的记录。' })
  const res = checkT(d)
  check('新写法的主题（g5）：who 写成一列、每一个都在命令许的角色里，不报错', res.errs.length === base.errs.length && !res.errs.some((e) => e.code === '路1'), res.errs.map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
  check('新写法的主题（g5）：只在 who 的一列里出现的角色也算树上有的，intro.roles 写它不提醒', !res.warns.some((w) => w.text.includes('护士')) && res.warns.length === base.warns.length, res.warns.map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
  const d1 = loadS('g5'); goal(d1, 'g-2.1').who = ['照护伙伴']
  check('新写法的主题（g5）：who 写成只有一个角色的一列，和写一个角色一样不报错', checkT(d1).errs.length === base.errs.length, checkT(d1).errs.map((e) => e.text).join('\n'))
}
// 只给别的主题调用的命令排在路线上、不写 who，不报路1、路2
{
  const d = loadS('g5'); mgoal(d, 'g-1.2').feature = 'c-8'; delete goal(d, 'g-1.2').who
  const res = checkT(d)
  check('新写法的主题（g5）：只给别的主题调用的命令排在路线上、不写 who，不报路1、路2', !res.errs.some((e) => ['路1', '路2'].includes(e.code)), res.errs.map((e) => e.text).join('\n'))
}
// 路线上一句 none 下面只剩一条路（另一句停在值上）：不是分路，不要 when，速览也不在那里选
{
  const d = loadS('g5'), fork = goal(d, 'g-1.1'), way2 = goal(d, 'g-1.1.2')
  fork['sub-goals'] = fork['sub-goals'].filter((k) => k !== way2)
  fork['sub-goals'].push({ id: 'g-1.1.3', desc: '每一次服务记下的数量查得到。', stop: '一个成员的属性记得下：记在服务记录上。', made: '推出来的' })
  delete goal(d, 'g-1.1.1').when
  const res = checkT(d)
  check('新写法的主题（g5）：路线上一句 none 下面只剩一条路，不报路4，速览不要在那里选', !res.errs.some((e) => e.code === '路4' || (e.code === '览1' && e.msg.includes('g-1.1（'))), res.errs.map((e) => e.text).join('\n'))
}
// tools/check-theme.js 查的每一条，至少有一种改坏了能查出来的测试。「脚本」那一条是核对脚本自己出错时才报的，靠改坏数据测不到，不算在里面
{
  const tested = new Set([...THEME_CASES.map((c) => c[1]), ...THEME_CASES2.map((c) => c[1])])
  const missing = THEME_CHECKS.map((c) => c[0]).filter((c) => c !== '脚本' && !tested.has(c))
  check('tools/check-theme.js 查的每一条都有反面的测试', missing.length === 0, '这几条还没有：' + missing.join('、'))
}
clean(); write(A + '业务/模块业务/g2.json', { topic: 'g9', groups: [], asks: [{ id: 'q-1' }, { id: 'q-1' }] })
r = run()
check('旧写法的主题（一个主题一个文件）：只提醒一句还是旧写法，里面的毛病不再查', r.code === 0 && r.out.includes('这个主题还是旧写法，要照新结构改写') && r.out.includes('模块业务/g2.json') && r.out.includes('0 处错，1 处提醒'), r.out)
broken('文件夹的名字不是全局图上的主题', () => fs.cpSync(path.join(P, T1), path.join(P, A, '业务/模块业务/g7'), { recursive: true }), 'g7 不是全局图上的主题', '模块业务/g7/主题.json')
broken('同一个主题又有文件夹又有旧写法的文件', () => write(A + '业务/模块业务/g1.json', { topic: 'g1', groups: [] }), '主题 g1 已经有新写法的文件夹', '模块业务/g1.json')
clean(); write(A + '业务/概念/g1.json', { topic: 'g1', title: '开户', concepts: [], external: [], edges: [] })
r = run()
check('新写法的主题还留着概念文件：只提醒拿掉', r.code === 0 && r.out.includes('概念图由页面照成员文件（成员.json）算，这一份概念文件拿掉') && r.out.includes('业务/概念/g1.json') && r.out.includes('0 处错，1 处提醒'), r.out)
clean(); fs.cpSync(path.join(P, T1), path.join(P, A, '业务/模块业务/g2'), { recursive: true })
for (const t of ['g1', 'g2']) edit(A + '业务/模块业务/' + t + '/问题空间解构.json', (d) => { d.goals[0].source = '代码 src/account/open.ts' })
r = run()
check('目的的出处里写着的代码文件也在别的主题的出处里：只提醒，写着文件和主题', r.code === 0 && r.out.includes('出处里写着的 src/account/open.ts 也在别的主题（g2）的出处里') && r.out.includes('出处里写着的 src/account/open.ts 也在别的主题（g1）的出处里') && r.out.includes('0 处错，2 处提醒'), r.out)
clean()
r = spawnSync(process.execPath, [path.join(__dirname, 'check-theme.js'), path.join(P, T1)], { encoding: 'utf8' })
check('单跑 tools/check-theme.js 查一个主题的文件夹：印出数，没有错，退出码 0', r.status === 0 && r.stdout.includes('错：没有。') && r.stdout.includes('数：目的 '), r.stdout + r.stderr)
r = spawnSync(process.execPath, [path.join(__dirname, 'check-theme.js'), '--list'], { encoding: 'utf8' })
check('tools/check-theme.js --list：一条一行，号、错还是提醒、查的是什么', r.status === 0 && r.stdout.trim().split('\n').length === require('./check-theme.js').CHECKS.length + 1 && r.stdout.includes('| 文1 | 错 |'), r.stdout.slice(0, 400))


clean(); write(A + '界面/N-1/旧的.html', '<p>没人用</p>')
r = run()
check('哪一屏都没用到的小样文件：只提醒，不算错', r.code === 0 && r.out.includes('提醒') && r.out.includes('旧的.html'), r.out)
clean(); edit(B + '界面/N-2.json', (d) => d.views[0].screens[0].does = [{ act: 'x', to: 'nope' }])
r = run('后台')
check('只查一个上下文时，别的上下文的毛病不报', r.code === 0, r.out)

fs.rmSync(P, { recursive: true, force: true })
if (fails.length) { for (const f of fails) console.log('✗ ' + f); console.log(`${n} 条，${fails.length} 条不过`); process.exit(1) }
console.log(`${n} 条，全过`)
