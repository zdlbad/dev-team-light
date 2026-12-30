// tools/check.js 和 tools/check-module.js 的检查：先起一个干净的小项目，应该一处错都查不出；再一次弄坏一处，看它说不说得出是哪一处。
// 用法：node tools/check.check.js   （全过退出码 0；有不过的列出来、退出码 1）
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { copyDir } = require('../lib/copy.js')   // 不用 fs.cpSync：Windows 上有的 node 版本拿它复制带中文的路径会直接退出
const { spawnSync } = require('node:child_process')
const layout = require('../lib/layout.js')
const { check: checkModule, CHECKS } = require('./check-module.js')

const P = fs.mkdtempSync(path.join(os.tmpdir(), 'check-check-'))
const write = (rel, data) => { const p = path.join(P, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data, null, 2)) }
const read = (rel) => JSON.parse(fs.readFileSync(path.join(P, rel), 'utf8'))
const edit = (rel, fn) => { const d = read(rel); fn(d); write(rel, d) }
const run = (...args) => { const r = spawnSync(process.execPath, [path.join(__dirname, 'check.js'), P, ...args], { encoding: 'utf8' }); return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') } }
const runModule = (...args) => spawnSync(process.execPath, [path.join(__dirname, 'check-module.js'), ...args], { encoding: 'utf8' })

// 干净的小项目：两个上下文。后台整个抄样板的「样例系统」（业务三个模块和系统这一级的几份、名字文件、对照），界面另写两屏；
// 手机只有一个模块，抄样板的「参与者档案」，给界面指到别的上下文时用
const A = '上下文/后台/', B = '上下文/手机/'
const SAMPLE = path.join(__dirname, '..', 'sample', '上下文', '样例系统'), SAMPLE_BIZ = path.join(SAMPLE, '业务')
const PF = '参与者档案', FM = '她名下的钱', SC = '服务与申报'
const MA = (m) => A + '业务/模块/' + m + '/'          // 后台一个模块的文件夹
const readAbs = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
// 样板的一个模块合成几样（键是文件名；成员.json 是 { members, services?, events? }，权限.json 是这个模块的权限表），
// 写回去用 lib/layout.js 的 splitBundle。这样一处改坏只动这几样里的一个地方
function sampleModule(m) {
  const L = layout.mod(SAMPLE_BIZ, m), d = {}
  for (const f of fs.readdirSync(L.q).filter((x) => x.endsWith('.json'))) d[f] = readAbs(path.join(L.q, f))
  d['应用层.json'] = readAbs(L.app)
  const core = { members: fs.readdirSync(L.core).filter(layout.isMemberFile).sort().map((f) => readAbs(path.join(L.core, f))) }
  if (fs.existsSync(L.services)) core.services = readAbs(L.services).services
  if (fs.existsSync(L.events)) core.events = readAbs(L.events).events
  d['成员.json'] = core
  d['权限.json'] = fs.existsSync(L.perm) ? readAbs(L.perm) : { items: [] }
  return d
}
// 把一个模块的几样写进一个 业务/ 文件夹（绝对路径）：这个模块原来的文件夹先拿掉
function writeModule(biz, m, bundle) {
  fs.rmSync(layout.moduleDir(biz, m), { recursive: true, force: true })
  const put = (rel, data) => { const p = path.join(biz, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(data, null, 2)) }
  for (const [rel, data] of Object.entries(layout.splitBundle(m, bundle))) put(rel, data)
}
function clean() {
  fs.rmSync(P, { recursive: true, force: true })
  write('项目.json', { name: '检查用', contexts: [{ id: 'c1', name: '后台', role: '管档案和钱', c: 1, ends: ['网页'] }, { id: 'c2', name: '手机', role: '在手机上看档案', c: 2, ends: ['手机'] }] })
  write('现场.json', { now: [], waiting: [] })
  for (const d of ['业务', '模型', path.join('代码', '对照')]) copyDir(path.join(SAMPLE, d), path.join(P, A, d))
  // 手机：一个模块，全局图上一个框，共享内核照抄
  write(B + '业务/全局图.json', { background: '用的人在手机上看老人的档案', modules: [{ id: PF, c: 1, x: 0, y: 0, does: [] }], edges: [] })
  copyDir(path.join(SAMPLE_BIZ, layout.KERNEL_DIR), path.join(P, B, '业务', layout.KERNEL_DIR))
  writeModule(path.join(P, B, '业务'), PF, sampleModule(PF))
  // 界面：一个派活的单位一份。后台「参与者档案」的事项 g-1（没有分段，整个事项是一个派活的单位）：一屏对着树上写了谁来办的一步（写目的号），一屏对着这个事项用到的一条命令，
  // 最后一步指到手机「参与者档案」的事项 g-3 那一份里的一屏；手机那一份，一屏对着一条查询
  write(A + '界面/' + PF + '/g-1.json', { module: PF, goal: 'g-1', views: [{ who: '照护伙伴', screens: [
    { id: 'a', on: '网页', title: '填表', file: 'a.html', step: 'g-1.1', shows: [], does: [{ act: '保存', to: 'b' }], asks: [{ id: 'a-1', q: '放几栏？' }] },
    { id: 'b', on: '网页', title: '存好了', step: 'c-3', shows: [], does: [{ act: '去看协议', to: '手机/' + PF + '/g-3/x' }, { act: '完', to: '完' }] }] }] })
  write(A + '界面/' + PF + '/g-1/a.html', '<input data-ask="a-1">')
  write(A + '界面/' + PF + '/g-1/b.html', '<p>好了</p>')
  write(B + '界面/' + PF + '/g-3.json', { module: PF, goal: 'g-3', views: [{ who: '照护伙伴', screens: [{ id: 'x', on: '手机', title: '看协议', step: 'q-2', shows: [], does: [] }] }] })
  write(B + '界面/' + PF + '/g-3/x.html', '<p>看协议</p>')
  write('原料/坏的.json', '{ 这不是 JSON')   // 原料不看
}

const fails = []
let n = 0
function check(name, ok, detail) { n++; if (!ok) fails.push(name + (detail ? '\n    ' + String(detail).trim().split('\n').join('\n    ') : '')) }
const warnLines = (r) => r.out.split('\n').filter((l) => l.includes('提醒：'))
// 干净的项目也有的提醒，都是样板真有的：命令里的一步规则的检查〔步11〕、没有人听也没有标 exposed 的事件〔事2〕、一个外部成员索引没写 to〔成5〕、名字文件里还有没起名的。
// 有几句先数出来，后面「多了几句提醒」照它算；N_ALL 是查整个项目，N_A 是只查后台
clean()
let r = run()
const KNOWN = (l) => /〔步11〕|〔事2〕|〔成5〕|没有起英文名/.test(l)
const N_ALL = warnLines(r).length
check('干净的项目：没有错，退出码 0，提醒只有样板真有的那几种（原料里的不看；指到别的上下文的小样、连着写的几屏都认）', r.code === 0 && r.out.includes('0 处错，') && N_ALL > 0 && warnLines(r).every(KNOWN), r.out)
const N_A = warnLines(run('后台')).length
const W = (k, base = N_ALL) => '0 处错，' + (k + base) + ' 处提醒'
const quiet = (r, base = N_ALL) => r.code === 0 && r.out.includes(W(0, base)) && warnLines(r).every(KNOWN)
// 弄坏一处，输出里要有这几个字，退出码 1
function broken(name, breakIt, ...words) {
  clean(); breakIt()
  const r = run()
  check(name, r.code === 1 && words.every((w) => r.out.includes(w)), r.out)
}
// 多了提醒、没有错：输出里要有这几个字，提醒正好多 k 句
function warned(name, k, breakIt, ...words) {
  clean(); breakIt()
  const r = run()
  check(name, r.code === 0 && r.out.includes(W(k)) && words.every((w) => r.out.includes(w)), r.out)
}
r = run('不存在')
check('上下文名写错了就说有哪几个', r.code === 1 && r.out.includes('后台'), r.out)
r = spawnSync(process.execPath, [path.join(__dirname, 'check.js'), path.join(P, '上下文')], { encoding: 'utf8' })
check('给的不是工作区就说用法', r.status === 1 && (r.stderr ?? '').includes('用法'))
clean(); check('只查一个上下文：只印这个上下文的', quiet(run('后台'), N_A) && !run('后台').out.includes('「手机」'), run('后台').out)

// —— 界面：一个派活的单位一份 界面/<模块>/<号>.json ——
const UI1 = A + '界面/' + PF + '/g-1.json', UID = A + '界面/' + PF + '/'
broken('JSON 读不出', () => write(UI1, '{ "module": '), 'JSON 读不出', 'g-1.json')
broken('屏的小样文件不在', () => fs.rmSync(path.join(P, UID, 'g-1/b.html')), '屏 b 的小样文件不在')
broken('does 的 to 指不到屏', () => edit(UI1, (d) => d.views[0].screens[0].does[0].to = 'zz'), '指到的屏 zz')
broken('小样放在不是模块的文件夹里', () => { copyDir(path.join(P, UID), path.join(P, A, '界面/没有的模块')) }, '界面/没有的模块/ 这个文件夹的名字不是这个上下文里有文件夹的模块')
broken('小样放在只留了框的模块的文件夹里', () => { copyDir(path.join(P, UID), path.join(P, A, '界面/系统名录')) }, '界面/系统名录/ 这个文件夹的名字不是这个上下文里有文件夹的模块')
broken('module 和文件夹名对不上', () => edit(UI1, (d) => d.module = FM), 'module 要写模块的名字「参与者档案」（和文件夹名一样），写的是 "她名下的钱"')
broken('小样里还写着 topic、没有写 module', () => edit(UI1, (d) => { d.topic = d.module; delete d.module }), 'module 要写模块的名字「参与者档案」', '把 topic 换成 module')
broken('goal 和文件名对不上', () => edit(UI1, (d) => d.goal = 'g-2'), 'goal 要写这一份对着的派活的单位的号 g-1（和文件名一样），写的是 "g-2"')
broken('文件名的号不是一个派活的单位', () => { fs.renameSync(path.join(P, UI1), path.join(P, UID, 'g-1.1.json')); fs.renameSync(path.join(P, UID, 'g-1'), path.join(P, UID, 'g-1.1')); edit(UID + 'g-1.1.json', (d) => d.goal = 'g-1.1') }, 'g-1.1 不是模块「参与者档案」里的一个派活的单位', 'g-1「参与者建档与资金分配登记」')
broken('几个视角之间屏号重了', () => edit(UI1, (d) => d.views.push({ who: '财务', screens: [{ id: 'a', title: '又一个填表', file: 'a.html' }] })), '屏号重复：a（几个视角之间也不能重）')
broken('step 写的目的不是树上有人办的一步', () => edit(UI1, (d) => d.views[0].screens[0].step = 'g-1.1.1'), '屏 a 对着的 g-1.1.1：模块「参与者档案」的树上这一句没有写谁来办（who）')
broken('step 写的目的树上没有', () => edit(UI1, (d) => d.views[0].screens[0].step = 'g-9.1'), '屏 a 对着的 g-9.1：模块「参与者档案」的树上没有这一句目的')
broken('step 写的目的不在这个派活的单位下面', () => edit(UI1, (d) => d.views[0].screens[0].step = 'g-3.2'), '屏 a 对着的 g-3.2 不在这个派活的单位（g-1「参与者建档与资金分配登记」）下面')
broken('step 写的命令这个模块里没有', () => edit(UI1, (d) => d.views[0].screens[1].step = 'c-99'), '屏 b 对着的「c-99」：模块「参与者档案」里没有这个号的命令或者查询')
broken('step 带了模块的名字', () => edit(UI1, (d) => d.views[0].screens[0].step = PF + '/c-3'), '只写号，不带模块的名字')
broken('屏的 on 不是这个上下文的一个端', () => edit(UI1, (d) => d.views[0].screens[0].on = '手机'), '屏 a 的 on 写的是 "手机"', '上下文「后台」的 ends 里的一个（网页）')
broken('小样里标的问题不在 asks 里', () => edit(UI1, (d) => d.views[0].screens[0].asks = []), 'data-ask="a-1"')
broken('to 指到别的小样，写的段数不对', () => edit(UI1, (d) => d.views[0].screens[1].does[0].to = '手机/' + PF), '别的小样写成 <上下文>/<模块>/<号>')
broken('to 指到项目里没有的上下文', () => edit(UI1, (d) => d.views[0].screens[1].does[0].to = '网页/' + PF + '/g-3'), '项目里没有上下文「网页」')
broken('to 指到那个上下文里没有的模块', () => edit(UI1, (d) => d.views[0].screens[1].does[0].to = '手机/' + FM + '/g-3'), '上下文「手机」的 业务/模块/ 下没有模块「她名下的钱」')
broken('to 指到不是派活的单位的号', () => edit(UI1, (d) => d.views[0].screens[1].does[0].to = '手机/' + PF + '/g-3.2'), '模块「参与者档案」的树上没有这个派活的单位 g-3.2')
broken('to 指到那一份里没有的屏', () => edit(UI1, (d) => d.views[0].screens[1].does[0].to = '手机/' + PF + '/g-3/zz'), '那一份小样里没有屏 zz')
warned('界面：to 指到别的派活的单位、那一段的小样还没有出：只提醒', 1, () => edit(UI1, (d) => d.views[0].screens[1].does[0].to = '手机/' + PF + '/g-1'), '那一段的小样还没有出')
warned('界面：step 写的命令这个模块里有，可这个派活的单位下面没有哪一步用到它：只提醒', 1, () => edit(UI1, (d) => d.views[0].screens[1].step = 'c-2'), '屏 b 对着的「c-2」：这个派活的单位（g-1「参与者建档与资金分配登记」）下面没有哪一步用到它')
clean(); edit(UI1, (d) => d.views[0].screens[0].step = 'q-1')
r = run()
check('界面：屏对着一条查询、这个派活的单位用到的命令里有一步用这条查询：不提', quiet(r), r.out)
clean(); edit(UI1, (d) => { delete d.views[0].screens[0].on })
r = run()
check('界面：这个上下文只有一个端，一屏没有写 on：不提', quiet(r), r.out)
warned('界面：这个上下文有两个端，一屏没有写 on：提醒', 1, () => { edit('项目.json', (d) => d.contexts[0].ends = ['网页', '平板']); edit(UI1, (d) => { delete d.views[0].screens[0].on }) }, '没有写 on', '有不止一个端（网页、平板）')
warned('界面：小样最外面、视角上有不认识的键：只提醒，req、title、finds 各说一句为什么不写', 4, () => edit(UI1, (d) => { d.req = 'N-1'; d.title = '开账户'; d.finds = []; d.views[0].note = 'x' }), '不认识的键「req」', '照段出的小样不写需求编号', '不认识的键「finds」', '发现的事由指挥记成那个模块的留言', '视角「照护伙伴」上有不认识的键「note」')
warned('界面还写着 flow：只提醒，说改照段出', 1, () => edit(UI1, (d) => { d.flow = '01-开户' }), '不认识的键「flow」', 'flow 指着更早的流程文件，改照段出', 'g-1.json')
// 直接放在 界面/ 下面的 json 不是照模块放的小样：只提醒一句要放进模块的文件夹，里面写得再乱也不查
clean(); write(A + '界面/N-1.json', { req: 'N-1', title: '开账户', module: '没有的', views: [{ who: '管理员', screens: [{ id: 'a', step: 'g-9' }, { id: 'a' }] }] })
r = run()
check('界面：直接放在 界面/ 下面的 json，只提醒一句要放进模块的文件夹，里面的毛病不查', r.code === 0 && r.out.includes('界面/ 下面的小样要放在模块的文件夹里：界面/<模块>/<号>.json') && r.out.includes('界面/N-1.json') && !r.out.includes('需求编号') && r.out.includes(W(1)), r.out)
// 照段出的小样：「服务与申报」的事项 g-1 分了三段，一段一份
const withStageUI = (goal, screens) => { clean(); write(A + '界面/' + SC + '/' + goal + '.json', { module: SC, goal, views: [{ who: '照护伙伴', screens }] }); for (const sc of screens) write(A + '界面/' + SC + '/' + goal + '/' + sc.id + '.html', '<p></p>') }
withStageUI('g-1.1', [{ id: 'a', title: '记一次服务', step: 'g-1.1.1', shows: [], does: [{ act: '下一段', to: '后台/' + SC + '/g-1.2' }] }])
r = run()
check('界面：照段出的小样，屏对着这一段里有人办的一步、指到下一段（还没有出）：不报这一份的错，只提醒那一段还没有出', r.code === 0 && !r.out.includes('不在这个派活的单位') && !r.out.includes('没有写谁来办') && r.out.includes('那一段的小样还没有出（上下文/后台/界面/服务与申报/g-1.2.json）'), r.out)
withStageUI('g-1.2', [{ id: 'a', title: '记一次服务', step: 'g-1.1.1', shows: [], does: [] }])
r = run()
check('界面：照段出的小样，屏对着的一步在别的段里：报错，说出是哪一段', r.code === 1 && r.out.includes('屏 a 对着的 g-1.1.1 不在这个派活的单位（g-1.2「') && r.out.includes('界面/服务与申报/g-1.2.json'), r.out)
clean(); edit(A + '业务/模块/' + PF + '/问题/问题空间解构.json', (d) => { d.goals.find((g) => g.id === 'g-1').work = { lines: [{ id: 'ln-1', kind: '主线', roles: ['照护伙伴'], from: '老人交来决定通知书。', to: '档案建好了。', flows: [{ id: 'rf-1', who: '照护伙伴', trigger: '老人交来决定通知书。', handoff: '档案建好了。', actions: [
  { id: 'ra-1', kind: '做', does: '照决定通知书建档。', why: '没有档案后面的服务没有依据。', to: { goal: 'g-1.1' } },
  { id: 'ra-2', kind: '做', does: '照卫生部的信记下分到资金。', why: '不记下钱开不到她名下。', to: { goal: 'g-1.2' } }] }] }] } })
r = run()
check('界面：业务方案里要在系统里做的动作，这一份小样没有哪一屏对着那一步：提醒，说出是哪个动作；有屏对着的不提醒', r.code === 0 && r.out.includes('业务方案里的动作 ra-2「') && r.out.includes('去向对着 g-1.2') && !r.out.includes('业务方案里的动作 ra-1「'), r.out)
warned('哪一屏都没用到的小样文件：只提醒，不算错', 1, () => write(UID + 'g-1/旧的.html', '<p>没人用</p>'), '旧的.html', '哪一屏都没用到这份小样文件')
clean(); edit(B + '界面/' + PF + '/g-3.json', (d) => d.views[0].screens[0].does = [{ act: 'x', to: 'nope' }])
r = run('后台')
check('只查一个上下文时，别的上下文的毛病不报', r.code === 0, r.out)

// —— 架构：名字文件 模型/<模块>/名字.json、模型/共享内核/名字.json，对照 代码/对照/<模块>.json、全局.json、<端>.json。
//    规矩本身的用例在 pages/架构与代码/check.js；这里看 tools/check.js 接没接上、报在对的文件上 ——
const NM = (m) => A + '模型/' + m + '/名字.json', MAP = (name) => A + '代码/对照/' + name + '.json'
broken('名字文件里类的名字写法不对', () => edit(NM(PF), (d) => d.events['de-1'] = 'agreementSigned'), '「agreementSigned」写法不对', '模型/参与者档案/名字.json')
broken('名字文件指着业务模型里没有的成员', () => edit(NM(PF), (d) => d.members['没有的成员'] = { name: 'Ghost' }), '没有的成员', '模型/参与者档案/名字.json')
broken('名字文件里写了成员没有的属性', () => edit(NM(FM), (d) => { d.members['基金账户'].attrs['没有的属性'] = 'ghost' }), '没有的属性', '模型/她名下的钱/名字.json')
broken('名字文件里还写着 flows', () => edit(NM(PF), (d) => { d.flows = { 'g-1': 'x' } }), 'flows 这一栏没有了', 'stages')
broken('两个模块的代码文件夹名一样', () => edit(NM(FM), (d) => { d.module = 'participant-file' }), '和模块「参与者档案」的一样')
broken('模型/ 下面的文件夹名不是模块、也不是「共享内核」', () => write(A + '模型/领域核心/名字.json', { module: 'x' }), '模型/领域核心/ 这个文件夹的名字不是这个上下文里有文件夹的模块', '也不是「共享内核」')
clean(); edit(NM(PF), (d) => { delete d.items['g-3'] })
r = run()
check('名字文件里少起一样：只提醒，数出差几样', r.code === 0 && r.out.includes(W(0)) && r.out.includes('模型/参与者档案/名字.json') && r.out.includes('还有 3 样没有起英文名'), r.out)
clean(); write(A + '模型/共享内核/名字.json', { concepts: { 'My Aged Care 编号': { name: 'MyAgedCareId', attrs: { 编号: 'value' } } } })
r = run()
check('共享内核的名字文件写得对：不提，原来「共享内核的名字文件整份没有」的那一条提醒也没有了', quiet(r, N_ALL - 1) && !r.out.includes('整份没有'), r.out)
clean(); r = run()
check('共享内核里写了概念、有模块起了名字、共享内核的名字文件整份没有：提醒一条，列出是哪几个概念', r.code === 0 && r.out.includes('模型/共享内核/名字.json）整份没有') && r.out.includes('My Aged Care 编号'), r.out)
broken('共享内核的名字文件里有不认识的键', () => write(A + '模型/共享内核/名字.json', { concepts: {}, members: {} }), '不认识的键「members」', '模型/共享内核/名字.json')
broken('共享内核的名字文件指着概念文件里没有的概念', () => write(A + '模型/共享内核/名字.json', { concepts: { 没有的概念: { name: 'Ghost' } } }), '没有的概念', '模型/共享内核/名字.json')
broken('对照指着名字文件里没有的名字', () => edit(MAP(FM), (d) => d.files[1].is[0].name = 'Nope'), 'Nope', '代码/对照/她名下的钱.json')
broken('对照里认不出的文件没写它是什么', () => edit(MAP(FM), (d) => d.files.push({ path: 'src/fund/x.ts' })), 'src/fund/x.ts 认不出的话')
broken('对照的 has 认到目标里没有的属性', () => edit(MAP(FM), (d) => { d.files[1].has.attrs[0].is = '没有的属性' }), '没有的属性', '代码/对照/她名下的钱.json')
broken('对照的 is 还写着 topic', () => edit(MAP(FM), (d) => { d.files[1].is[0].topic = '领域核心' }), '代码/对照/她名下的钱.json')
broken('全局的对照里一个文件写了 is，可共享内核还没有名字文件', () => edit(MAP('全局'), (d) => { d.files.push({ path: 'src/shared-kernel/my-aged-care-id.ts', is: [{ name: 'MyAgedCareId' }] }) }), 'MyAgedCareId', '代码/对照/全局.json')
clean(); write(A + '模型/共享内核/名字.json', { concepts: { 'My Aged Care 编号': { name: 'MyAgedCareId', attrs: { 编号: 'value' } } } }); edit(MAP('全局'), (d) => { d.files.push({ path: 'src/shared-kernel/my-aged-care-id.ts', is: [{ name: 'MyAgedCareId' }] }) })
r = run()
check('全局的对照里一个文件认成共享内核的概念，名字文件里起了这个名字：没有错', r.code === 0, r.out)
clean(); write(MAP('网页'), { files: [{ path: 'web/src/pages/file.tsx', note: '档案页' }, { path: 'web/src/main.tsx', infra: true }] })
r = run()
check('一个端的对照（文件名是这个上下文 ends 里的一个）：认得，不提', quiet(r), r.out)
clean(); write(A + '代码/原型.json', { ends: { 网页: { url: 'http://localhost:5173', start: '在 web/ 下跑 npm run dev' } } })
r = run()
check('原型.json 照端各记一项，端是这个上下文 ends 里的：认得，不提', quiet(r), r.out)
broken('原型.json 的 ends 里写着不是这个上下文的端', () => write(A + '代码/原型.json', { ends: { 手机: { url: 'http://localhost:5174', start: 'x' } } }), '它不是 项目.json 里上下文', '代码/原型.json')
broken('原型.json 的 ends 里一个端没有写 url', () => write(A + '代码/原型.json', { ends: { 网页: { start: 'x' } } }), '这一项没有写 url', '代码/原型.json')
broken('一个端的对照里写了 is', () => write(MAP('网页'), { files: [{ path: 'web/src/pages/file.tsx', is: [{ name: 'ParticipantFile' }] }] }), '在前端的对照里，不写 is 和 has')
broken('代码/对照/ 下面的文件名不是模块、「全局」、也不是这个上下文的端', () => write(MAP('手机'), { files: [] }), '「手机」哪一样都不是', '代码/对照/手机.json')
broken('还留着没有照模块分开的 代码/对照.json', () => write(A + '代码/对照.json', { files: [] }), '对照现在照模块分开', '代码/对照.json')
clean(); edit(MAP(FM), (d) => { delete d.files[1].has })
r = run()
check('对照里对着成员的文件没写 has：只提醒', r.code === 0 && r.out.includes('文件 src/fund/fund-account.ts') && r.out.includes('没有写 has') && r.out.includes(W(1)), r.out)
clean(); edit(MA(PF) + '答案/应用层.json', (d) => { d.commands[0].steps[0].kind = '查一下' }); edit(NM(PF), (d) => d.events['de-1'] = 'agreementSigned')
r = run()
check('业务文件有错的模块：它的名字文件先不查（只报业务的错）', r.code === 1 && r.out.includes('〔步1〕') && !r.out.includes('agreementSigned'), r.out)
// —— 规范：代码/规范/后端/ 和 代码/规范/<端>/ ——
const SPEC = A + '代码/规范/'
clean(); copyDir(path.join(__dirname, '..', 'templates'), path.join(P, '_模板')); for (const k of ['结构设计', '文件命名', '技术选型']) { write(SPEC + '后端/' + k + '.json', { sample: [] }); write(SPEC + '网页/' + k + '.json', { sample: [] }) }
fs.rmSync(path.join(P, '_模板'), { recursive: true, force: true })
r = run()
check('规范：后端和这个上下文的端各一个文件夹、各三个文件名：认得，不提', quiet(r), r.out)
warned('规范直接放在 代码/规范/ 下面：提醒挪进对应的文件夹', 1, () => write(SPEC + '结构设计.json', { layers: [] }), '直接放在 代码/规范/ 下面的这一份页面不读', '代码/规范/结构设计.json')
warned('代码/规范/ 下面的文件夹不是「后端」也不是这个上下文的端：提醒', 1, () => write(SPEC + '前端/结构设计.json', { sample: [] }), '「前端」页面不读')
warned('规范的文件夹里有不认识的文件名：提醒只认三个', 1, () => write(SPEC + '后端/前端结构.json', { sample: [] }), '只认三个文件名', '前端结构.json')
warned('后端的结构设计里 modules 的一项还写着 topic：提醒换成 module', 1, () => write(SPEC + '后端/结构设计.json', { layers: [], modules: [{ topic: 'g2', dir: 'home-care' }] }), '还写着 topic「g2」', '{ module: 模块的名字, dir: 它的代码文件夹名 }')
warned('后端的结构设计里模块的文件夹和名字文件的 module 不一样：提醒', 1, () => write(SPEC + '后端/结构设计.json', { layers: [], modules: [{ module: PF, dir: 'home-care' }] }), 'modules 里模块「参与者档案」的文件夹写的是「home-care」', 'participant-file')
clean(); write(SPEC + '后端/结构设计.json', { layers: [], modules: [{ module: PF, dir: 'participant-file' }, { dir: 'file-storage', holds: '存文件' }, { module: '没有的模块', dir: 'ledger' }] })
r = run()
check('结构设计里模块的文件夹照名字文件的 module 写的、技术模块、不是这个上下文的模块：不提', quiet(r), r.out)

// —— 业务：更早的摆法留下的东西 ——
clean(); write(A + '业务/问题/g1/主题.json', { title: '旧的' }); write('做不做和先后.json', { items: [{ context: '后台', topic: 'g1', goal: 'g-1', decision: '不做', at: '2026-12-08' }] })
r = run()
check('一个上下文还是主题的摆法（业务/问题、业务/答案 还在）：报一句错说要先搬成模块，这个上下文的业务、界面、架构都不往下查，做不做里指着它的行也不提', r.code === 1 && r.out.includes('还是照主题摆的') && r.out.includes('要先搬成模块的摆法') && r.out.includes('1 处错，' + (N_ALL - N_A) + ' 处提醒'), r.out)
broken('还留着更早的摆法：模块业务/<名>/ 文件夹', () => write(A + '业务/模块业务/g7/主题.json', { title: '旧的' }), '模块业务/g7/ 是更早的摆法', '工具和页面不读它')
warned('更早的写法（一块业务一个文件）：只提醒一句，里面的毛病不再查', 1, () => write(A + '业务/模块业务/g2.json', { topic: 'g9', groups: [], asks: [{ id: 'q-1' }, { id: 'q-1' }] }), '这一份是更早的写法', '模块业务/g2.json')
// 业务/流程/ 下还留着流程文件：里面写得再乱也不查，只提醒一句
warned('更早的流程文件：只提醒一句并进模块的树，里面的毛病不再查', 1, () => write(A + '业务/流程/01-开户.json', { file: '01-开户', title: '开户', steps: [{ id: 1, title: '填表', rules: [{ id: 'r-1' }, { id: 'r-1' }] }, { id: 1, title: '存' }], exits: [{ text: '去存钱', step: 7, flow: '00-没有' }] }), '更早的写法留下的流程文件', '业务/流程/01-开户.json')
warned('还留着 业务/概念/ 文件夹：只提醒拿掉', 1, () => write(A + '业务/概念/g1.json', { topic: 'g1', title: '开户', concepts: [], external: [], edges: [] }), '业务/概念/ 是更早的写法留下的概念文件', '业务/共享内核/概念.json')
clean(); for (const m of [PF, FM]) edit(MA(m) + '问题/问题空间解构.json', (d) => { d.goals[0].source = '代码 src/account/open.ts' })
r = run()
check('目的的出处里写着的代码文件也在别的模块的出处里：只提醒，写着文件和模块', r.code === 0 && r.out.includes('出处里写着的 src/account/open.ts 也在别的模块（她名下的钱）的出处里') && r.out.includes('出处里写着的 src/account/open.ts 也在别的模块（参与者档案）的出处里') && r.out.includes(W(2)), r.out)

// —— 上下文之间的线照全局图算以后的两句提醒 ——
const MAPF = A + '业务/全局图.json'
const addExt = (id) => () => { const m = read(MAPF); m.externals = [...(m.externals ?? []), { id, x: 9, y: 9, say: '另一个上下文' }]; write(MAPF, m) }
warned('还留着旧的 上下文图.json：提醒一句把来往画到全局图上、把它删掉', 1, () => write('上下文图.json', { edges: [] }), '这个文件没有人读了', '上下文图.json')
warned('全局图上外面的系统和项目里的上下文名字只差一点：提醒一句', 1, addExt('手机 '), 'externals 里的「手机 」和项目里的上下文「手机」名字只差一点')
clean(); addExt('手机端')(); r = run()
check('全局图上外面的系统的名字包着一个只有两个字的上下文的名字：不提（短的名字容易碰巧包着）', quiet(r), r.out)
clean(); addExt('手机')(); r = run()
check('全局图上外面的系统的名字和上下文一字不差：不提', quiet(r), r.out)

// —— 做不做和先后（工作区根下，人在业务页上填）——
const DF = '做不做和先后.json'
const rowsOk = () => [{ context: '后台', module: PF, goal: 'g-3', decision: '做', order: 1, upto: '支线', at: '2026-12-08' }, { context: '后台', module: PF, goal: 'g-1', decision: '做', order: 2, at: '2026-12-08' }, { context: '手机', module: PF, goal: 'g-1', decision: '不做', why: '手机上不建档', at: '2026-12-08' }, { context: '后台', module: FM, goal: 'g-2', decision: '再看', at: '2026-12-08' }]
clean(); write(DF, { items: rowsOk() })
r = run()
check('做不做和先后：写得对的，不提', quiet(r), r.out)
const brokenDF = (name, rows, ...words) => broken('做不做和先后：' + name, () => write(DF, rows), ...words)
brokenDF('JSON 读不出', '{ "items": ', 'JSON 读不出', DF)
brokenDF('没有 items', { rows: [] }, '现在没有 items 这一列')
brokenDF('一行不是对象', { items: ['做'] }, '第 1 行不是一个对象')
brokenDF('decision 不是做、不做、再看', { items: [{ context: '后台', module: PF, goal: 'g-1', decision: '先做', at: '2026-12-08' }] }, 'decision 写的是 "先做"：只写做、不做、再看里的一个')
brokenDF('做到哪一轮为止写的不是三个名字里的一个', { items: [{ context: '后台', module: PF, goal: 'g-1', decision: '做', order: 1, upto: '出错处理', at: '2026-12-08' }] }, 'upto 写的是 "出错处理"：做到哪一轮为止只写主线、支线、体验增强里的一个')
brokenDF('一个事项两行', { items: [...rowsOk(), { context: '后台', module: PF, goal: 'g-1', decision: '不做', at: '2026-12-08' }] }, '有两行（第 2 行和第 5 行）')
brokenDF('「做」的没写先后', { items: [{ context: '后台', module: PF, goal: 'g-1', decision: '做', at: '2026-12-08' }] }, '是「做」的，没有写 order（先后）')
brokenDF('先后不是正整数', { items: [{ context: '后台', module: PF, goal: 'g-1', decision: '做', order: 0, at: '2026-12-08' }] }, 'order 写的是 0：先后是 1 起的正整数')
brokenDF('两个「做」的排同一位', { items: [{ context: '后台', module: PF, goal: 'g-1', decision: '做', order: 1, at: '2026-12-08' }, { context: '手机', module: PF, goal: 'g-1', decision: '做', order: 1, at: '2026-12-08' }] }, '都排第 1')
warned('做不做和先后：不是「做」的写了先后、指不到上下文、模块、业务事项的、还写着 topic 的：只提醒', 5, () => write(DF, { items: [{ context: '后台', module: PF, goal: 'g-3', decision: '再看', order: 3, at: '2026-12-08' }, { context: '网页', module: PF, goal: 'g-1', decision: '不做', at: '2026-12-08' }, { context: '后台', module: '没有的模块', goal: 'g-1', decision: '不做', at: '2026-12-08' }, { context: '后台', module: PF, goal: 'g-9', decision: '不做', at: '2026-12-08' }, { context: '后台', topic: 'g2', goal: 'g-1', decision: '不做', at: '2026-12-08' }] }),
  '是「再看」的，却写了 order', '项目里没有上下文「网页」', '里没有模块「没有的模块」的文件夹', '模块「参与者档案」的树上没有业务事项 g-9', '这一行还写着 topic')
clean(); write(DF, { items: [{ context: '后台', module: PF, goal: 'g-1', decision: '先做', at: '2026-12-08' }] })
r = run('手机')
check('做不做和先后：只查一个上下文时也查（它是整个项目的）', r.code === 1 && r.out.includes('decision 写的是 "先做"'), r.out)

// —— 模块的业务由 tools/check-module.js 查（系统这一级的几份查一次，每个模块查一次）；这里看 tools/check.js 把它查出来的照样报出来，报在对的文件上 ——
const VIA = [
  ['命令里一步的种类不是定好的', '错', '步1', () => edit(MA(PF) + '答案/应用层.json', (d) => { d.commands[0].steps[0].kind = '查一下' }), '业务 · 上下文/后台/业务/模块/参与者档案/答案/应用层.json'],
  ['树上一句没有 desc', '错', '树4', () => edit(MA(FM) + '问题/问题空间解构.json', (d) => { delete d.goals[0].desc }), '业务 · 上下文/后台/业务/模块/她名下的钱/问题/问题空间解构.json'],
  ['成员上属性的分类不是定好的', '错', '成1', () => edit(MA(FM) + '答案/领域核心/基金账户.json', (d) => { d.attrs[0].class = '普通属性' }), '业务 · 上下文/后台/业务/模块/她名下的钱/答案/领域核心'],
  ['全局图的一条线指着图上没有的模块', '错', '图2', () => edit(A + '业务/全局图.json', (d) => { d.edges.push({ from: PF, to: '没有的模块', label: 'x' }) }), '业务 · 上下文/后台/业务/全局图.json'],
  ['权限表里同一条命令有两行', '错', '权3', () => edit(MA(PF) + '答案/权限.json', (d) => { d.items.push({ id: 'c-1', roles: ['财务'] }) }), '业务 · 上下文/后台/业务/模块/参与者档案/答案/权限.json'],
  ['系统这一级还留着整个上下文一份的权限表', '错', '权1', () => write(A + '业务/权限.json', { items: [] }), '业务 · 上下文/后台/业务/权限.json'],
  ['共享内核的概念和一个成员重名', '错', '核2', () => edit(A + '业务/共享内核/概念.json', (d) => { d.concepts.push({ name: '基金账户', note: 'x', attrs: [] }) }), '业务 · 上下文/后台/业务/共享内核/概念.json'],
  ['全局图没写背景', '提醒', '图6', () => edit(A + '业务/全局图.json', (d) => { delete d.background }), '业务 · 上下文/后台/业务/全局图.json'],
  ['领域核心里放了不是 .json 的文件', '提醒', '文2', () => write(MA(FM) + '答案/领域核心/说明.txt', '随手记的'), '她名下的钱/答案/领域核心'],
]
for (const [what, level, code, breakIt, where] of VIA) {
  clean(); breakIt(); r = run()
  check('tools/check.js 照样报出来：' + what + '〔' + code + '〕', r.out.includes('〔' + code + '〕') && r.out.includes(where) && (level === '提醒' ? r.code === 0 && r.out.includes(W(1)) : r.code === 1), r.out)
}
clean(); copyDir(path.join(P, MA(PF)), path.join(P, A, '业务/模块/多出来的'))
r = run()
check('业务/模块/ 下面文件夹的名字不是全局图上的模块：报错〔图3〕', r.code === 1 && r.out.includes('〔图3〕') && r.out.includes('业务/模块/多出来的'), r.out)
clean(); write(MA(FM) + '答案/领域核心/基金账户二.json', read(MA(FM) + '答案/领域核心/基金账户.json'))
r = run()
check('领域核心里两个文件写的是同名的成员：报错〔号2〕，文件名和成员名对不上的提醒〔文2〕', r.code === 1 && r.out.includes('〔号2〕') && r.out.includes('〔文2〕'), r.out)
clean()
r = runModule(path.join(P, MA(PF)))
check('单跑 tools/check-module.js 查一个模块的文件夹：印出数，没有错，退出码 0', r.status === 0 && r.stdout.includes('错：没有。') && r.stdout.includes('数：目的 '), r.stdout + r.stderr)
r = runModule(path.join(P, A, '业务'))
check('单跑 tools/check-module.js 给的不是 业务/模块/<模块>/：报错〔文1〕，说一个模块的文件摆在哪', r.status === 1 && r.stdout.includes('这不是一个模块的文件夹') && r.stdout.includes('业务/模块/<模块的名字>/'), r.stdout + r.stderr)
clean(); write(A + '业务/问题/g1/主题.json', { title: '旧的' })
r = runModule(path.join(P, A, '业务/问题/g1'))
check('单跑 tools/check-module.js 给的是主题的摆法的文件夹：报错〔文1〕，说要先搬成模块', r.status === 1 && r.stdout.includes('这不是一个模块的文件夹') && r.stdout.includes('搬'), r.stdout + r.stderr)
r = runModule('--list')
check('tools/check-module.js --list：一条一行，号、错还是提醒、查的是什么', r.status === 0 && r.stdout.trim().split('\n').length === CHECKS.length + 1 && r.stdout.includes('| 文1 | 错 |'), r.stdout.slice(0, 400))

// —— 直接叫 tools/check-module.js 查一个模块：拿样板的 业务/ 抄一份，把一个模块的几样改坏一处写回去，看该报的那一条报不报。
//    两种范围都查（模块的和系统的）。样板里没有的东西（定时任务、响应、操作日志、指到另一个根里面一个实体的属性……），先往拷贝上加一小块（加完应该还是没有错），再改坏 ——
const TB = path.join(P, '_业务')
const MOD = new WeakMap()
const loadS = (m) => { const d = sampleModule(m); MOD.set(d, m); return d }
// 改的时候另外能动的：S.map 是全局图，S.kernel 是共享内核的概念文件（写成 null 就是没有这个文件），S.other(模块) 拿另一个模块的几样来改
function checkT(d, S) {
  const m = MOD.get(d)
  fs.rmSync(TB, { recursive: true, force: true }); copyDir(SAMPLE_BIZ, TB)
  writeModule(TB, m, d)
  if (S) {
    for (const [m2, d2] of Object.entries(S.mods)) writeModule(TB, m2, d2)
    fs.writeFileSync(layout.at(TB).map, JSON.stringify(S.map, null, 2))
    if (S.kernel === null) fs.rmSync(layout.at(TB).kernel, { force: true }); else fs.writeFileSync(layout.at(TB).kernel, JSON.stringify(S.kernel, null, 2))
    if (S.roles === null) fs.rmSync(layout.at(TB).roles, { force: true }); else fs.writeFileSync(layout.at(TB).roles, JSON.stringify(S.roles, null, 2))
  }
  const res = checkModule(layout.moduleDir(TB, m))
  fs.rmSync(TB, { recursive: true, force: true })
  return res
}
const sysOf = () => ({ map: readAbs(layout.at(SAMPLE_BIZ).map), kernel: readAbs(layout.at(SAMPLE_BIZ).kernel), roles: readAbs(layout.at(SAMPLE_BIZ).roles), mods: {}, other(m2) { return (this.mods[m2] ??= sampleModule(m2)) } })
const textOf = (e) => e.text ?? e.msg ?? ''
// 按号找：目的、命令和查询、成员、行为、领域服务、mapping 里的条目、待定。样板里的号变了，这里找不到会直接报出来
const goal = (d, id) => { let hit = null; (function w(l) { for (const g of l) { if (g.id === id) hit = g; w(g['sub-goals'] || []) } })(d['问题空间解构.json'].goals); if (!hit) throw new Error('样板里没有目的 ' + id); return hit }
const feat = (d, id) => { const a = d['应用层.json'], o = [...a.commands, ...a.queries, ...a.handlers, ...a['scheduled-sys-jobs']].find((x) => x.id === id); if (!o) throw new Error('样板里没有 ' + id); return o }
const member = (d, name) => { const x = d['成员.json'].members.find((y) => y.name === name); if (!x) throw new Error('样板里没有成员 ' + name); return x }
const beh = (d, id) => { for (const x of d['成员.json'].members) for (const b of x.behaviors) if (b.id === id) return b; throw new Error('样板里没有行为 ' + id) }
const svc = (d, id) => { const x = (d['成员.json'].services || []).find((y) => y.id === id); if (!x) throw new Error('样板里没有领域服务 ' + id); return x }
const coreEvents = (d) => (d['成员.json'].events ??= [])
const mgoal = (d, id) => { const x = d['mapping.json'].mapping.goals.find((y) => y.goal === id); if (!x) throw new Error('样板的 mapping 里没有 ' + id); return x }
const mcons = (d, id) => { const x = d['mapping.json'].mapping.constraints.find((y) => y.constraint === id); if (!x) throw new Error('样板的 mapping 里没有约束 ' + id); return x }
const ask = (d, id) => { const a = d['待定.json'].asks.find((x) => x.id === id); if (!a) throw new Error('样板里没有待定 ' + id); return a }
const attr = (d, mb, name) => { const a = member(d, mb).attrs.find((x) => x.name === name); if (!a) throw new Error('样板里成员 ' + mb + ' 没有属性 ' + name); return a }
const kid = (d, mb, name) => { const c = (member(d, mb).children || []).find((x) => x.name === name); if (!c) throw new Error('样板里成员 ' + mb + ' 没有装着 ' + name); return c }
// 权限表里这个模块的一行（按命令、查询的号找）；拿掉一行
const perm = (d, id) => { const x = d['权限.json'].items.find((y) => y.id === id); if (!x) throw new Error('样板的权限表里没有 ' + id); return x }
const dropPerm = (d, id) => { perm(d, id); d['权限.json'].items = d['权限.json'].items.filter((y) => y.id !== id) }
const dropMG = (d, id) => { mgoal(d, id); const g = d['mapping.json'].mapping.goals; g.splice(g.findIndex((x) => x.goal === id), 1) }
const dropGoal = (d, parent, id) => { const p = goal(d, parent); goal(d, id); p['sub-goals'] = p['sub-goals'].filter((k) => k.id !== id) }
// 样板的事件都是行为产生的、在领域核心里；应用层的事件（命令查过、判断过才有的）用例里现加一个
const ownEvent = (d, by) => { const e = { id: 'e-1', name: '这件事已经判过', by, carries: [] }; d['应用层.json'].events.push(e); return e }
// 加的几小块
const addJob = (d) => {   // 她名下的钱：一项定时任务，它自己只有一步外部命令，对着一句停在「别的模块的一条命令办得成」的目的
  goal(d, 'g-2')['sub-goals'].push({ id: 'g-2.4', desc: '余额快用完的基金账户，每天有人被提醒到。', stop: '别的模块的一条命令办得成：提醒由聊天 app 发，这边只能请它发。', made: '推出来的' })
  d['应用层.json']['scheduled-sys-jobs'].push({ id: 'sj-1', name: '每天提醒余额快用完的基金账户', at: '每天早上', steps: [{ kind: '外部命令', ref: { module: '聊天 app', title: '发一条提醒' }, note: '带着是哪一位老人的哪一个基金账户、还剩多少。' }] })
  d['mapping.json'].mapping.goals.push({ goal: 'g-2.4', feature: 'sj-1' })
}
const addLog = (d) => {   // 她名下的钱：基金账户带一份操作日志，根上一个审计的属性，装着同名的一组值对象
  const x = member(d, '基金账户'); x.attrs.push({ name: '操作日志', class: '审计', note: '每扣一笔、每补一次额度留一条。' })
  ;(x.children ??= []).push({ name: '操作日志', kind: '值对象', many: true, rel: '一个基金账户上每扣一笔、每补一次额度留一条', attrs: [{ name: '做了什么', class: '业务属性' }, { name: '哪一天', class: '业务属性' }] })
}
const addInner = (d) => {   // 她名下的钱：基金账户装着一组实体「联系人」；扣款记录上一个属性记着其中一位联系人在账户里的序号（扣款记录另有一个属性指着基金账户）
  const x = member(d, '基金账户'); x.attrs.push({ name: '联系人', class: '业务概念', note: '这个账户有事时找的人。' })
  ;(x.children ??= []).push({ name: '联系人', kind: '实体', many: true, rel: '一个基金账户上有一位或者几位联系人', attrs: [{ name: '序号', class: '标识', note: '只在这一个账户里不重复。' }, { name: '姓名', class: '业务属性' }] })
  member(d, '扣款记录').attrs.push({ name: '通知寄给哪位联系人', class: '外部成员索引', to: { member: '基金账户', inner: '联系人' }, note: '记的是那位联系人在账户里的序号。' })
}
const addHandler = (d) => {   // 服务与申报：审核通过以后系统接着办的一个响应，只有一步外部命令（请聊天 app 告诉老人），挂在登记审核结果那一步下面
  goal(d, 'g-1.3.1')['sub-goals'].push({ id: 'g-1.3.1.2', desc: '审核通过的这一行申报，告诉老人一声。', stop: '别的模块的一条命令办得成：通知由聊天 app 发，这边只能请它发。', made: '推出来的' })
  d['应用层.json'].handlers.push({ id: 'h-1', name: '申报行审核通过以后告诉老人', listen: 'de-6', steps: [{ kind: '外部命令', ref: { module: '聊天 app', title: '发一条通知' }, note: '带着是哪一行申报行。' }] })
  d['mapping.json'].mapping.goals.push({ goal: 'g-1.3.1.2', feature: 'h-1' })
}
const addFarHandler = (d) => {   // 服务与申报：听「参与者档案」的事件「协议已签」的一个响应，排在一个事项的路线上（响应听的是这个模块以外的事件，可以是路线上的一步）
  d['问题空间解构.json'].goals.push({ id: 'g-4', name: '协议签了以后的准备', desc: '老人签了服务协议以后，照护伙伴收到一条提醒去排第一次服务。', scene: '王阿姨周一签了协议……因此要求：协议一签，照护伙伴就收到提醒。', addressed: 'flow', plan: { end: '照护伙伴收到了提醒。', route: '听到协议已签，就请聊天 app 发一条提醒。', made: '推出来的' }, made: '推出来的',
    'sub-goals': [{ id: 'g-4.1', desc: '协议一签，照护伙伴收到一条提醒。', scene: '协议签了没人知道，第一次服务就排晚了。', addressed: 'feature', made: '推出来的', 'sub-goals': [{ id: 'g-4.1.1', desc: '提醒发到照护伙伴的手机上。', stop: '别的模块的一条命令办得成：提醒由聊天 app 发，这边只能请它发。', made: '推出来的' }] }] })
  d['应用层.json'].handlers.push({ id: 'h-2', name: '协议签了以后提醒照护伙伴', listen: { module: PF, title: '协议已签' }, steps: [{ kind: '外部命令', ref: { module: '聊天 app', title: '发一条提醒' }, note: '带着是哪一位老人。' }] })
  d['mapping.json'].mapping.goals.push({ goal: 'g-4.1', feature: 'h-2' }, { goal: 'g-4.1.1', external: { in: 'h-2', step: 1 } })
}
const addExternal = (d) => {   // 她名下的钱：扣款的命令最后加一步外部命令（请聊天 app 告诉老人扣了一笔），对着一句停在外部调用上的目的
  feat(d, 'c-4').steps.push({ kind: '外部命令', ref: { module: '聊天 app', title: '告诉老人扣了一笔' }, from: [4], note: '带着扣了多少、还剩多少。' })
  goal(d, 'g-2.1')['sub-goals'].push({ id: 'g-2.1.4', desc: '扣了一笔以后，老人收到一条通知。', stop: '别的模块的一条命令办得成：通知由聊天 app 发，这边只能请它发。', made: '推出来的' })
  d['mapping.json'].mapping.goals.push({ goal: 'g-2.1.4', external: { in: 'c-4', step: 5 } })
}
const addCalc = (d) => {   // 她名下的钱：领域服务里一步计算（领域服务自己算的，不是哪个成员的查询的行为）
  svc(d, 'ds-1').steps.push({ kind: '计算', short: '这一次要补多少', rule: '这一级一季的全额，减去这个账户先前已经分到的数；先前分到的已经是全额的，补零。', from: [2] })
}
const addQueryByCommand = (d) => {   // 她名下的钱：基金账户上一个查询的行为「这一笔够不够扣」，只判、不改，由扣款的命令最后一步调用；树上那一句和别的行为一样挂在扣款那一步下面
  member(d, '基金账户').behaviors.push({ id: 'b-90', name: '判这一笔够不够扣', kind: '查询的行为', in: [{ name: '金额', note: '要扣的这一笔' }], reads: ['余额'], steps: [{ kind: '规则的检查', short: '余额够扣这一笔', error: '基金账户余额不足', rule: '余额不少于这一笔的金额。', note: '扣之前先问一声，页面上好先告诉财务。' }] })
  feat(d, 'c-4').steps.push({ kind: '调用行为', ref: 'b-90', from: [3], note: '扣完再判一次下一笔够不够，只看不改。' })
  goal(d, 'g-2.1')['sub-goals'].push({ id: 'g-2.1.4', desc: '扣一笔之前，判得出这个账户够不够扣。', stop: '一个成员的行为办得成：账户自己判得了够不够。', made: '推出来的' })
  d['mapping.json'].mapping.goals.push({ goal: 'g-2.1.4', action: { kind: '查询的行为', ref: 'b-90' }, fact: ['基金账户-余额'] })
}
const addQueryByBehavior = (d) => {   // 她名下的钱：基金账户上一个查询的行为「还差多少」，算出一个数回出去，只由补足额度（b-8）的一步调用；树上那一句挂在写 none 的 g-2 下面
  member(d, '基金账户').behaviors.push({ id: 'b-91', name: '算还差多少', kind: '查询的行为', in: [], reads: ['余额'], steps: ['这一级一季的全额减去余额。'], returns: '还差多少钱（澳元）。' })
  beh(d, 'b-8').steps.unshift({ kind: '调用行为', ref: 'b-91' })
  goal(d, 'g-2')['sub-goals'].push({ id: 'g-2.4', desc: '补额度之前算得出还差多少。', stop: '一个成员的行为办得成：账户自己算得出。', made: '推出来的' })
  d['mapping.json'].mapping.goals.push({ goal: 'g-2.4', action: { kind: '查询的行为', ref: 'b-91' }, fact: ['基金账户-余额'] })
}
for (const [what, m, add] of [['参与者档案 原样', PF], ['她名下的钱 原样', FM], ['服务与申报 原样', SC], ['她名下的钱 的领域服务加一步计算', FM, addCalc], ['她名下的钱 的扣款命令调用一个查询的行为', FM, addQueryByCommand], ['她名下的钱 的补足额度调用一个查询的行为', FM, addQueryByBehavior],
  ['服务与申报 加一个审核通过以后接着办的响应', SC, addHandler], ['服务与申报 加一个听别的模块的事件的响应，排在路线上', SC, addFarHandler], ['她名下的钱 的扣款加一步外部命令', FM, addExternal], ['她名下的钱 加一项定时任务', FM, addJob], ['她名下的钱 的基金账户加一份操作日志', FM, addLog], ['她名下的钱 加一个指到另一个根里面一个实体的属性', FM, addInner]]) {
  const d = loadS(m); let res
  try { if (add) add(d); res = checkT(d) } catch (e) { check('样板的模块没有错：' + what, false, String(e && e.stack)); continue }
  check('样板的模块没有错：' + what, res.errs.length === 0, res.errs.map((e) => '〔' + e.code + '〕' + textOf(e)).join('\n'))
}
// 每一种：改坏了什么、该由哪一条查出来、拿哪个模块、怎么改；第五栏写「提醒」的，看的是新多出来的提醒
const CASES = [
  // 文件
  ['少了一个文件：把 待定.json 删掉', '文1', PF, (d) => { delete d['待定.json'] }],
  ['文件夹里多了一个文件（只提醒）：问题/ 里多放一个 概念.json', '文2', PF, (d) => { d['概念.json'] = { concepts: [] } }, '提醒'],
  ['文件夹里还留着旧形状的 目的.json（只提醒）', '文2', PF, (d) => { d['目的.json'] = d['问题空间解构.json'] }, '提醒'],
  ['顶层少了一个键：去掉 应用层.json 的 events', '文3', PF, (d) => { delete d['应用层.json'].events }],
  ['顶层的键放错了文件：把 events 挪到 mapping.json 里', '文4', PF, (d) => { d['mapping.json'].events = d['应用层.json'].events; delete d['应用层.json'].events }],
  ['不是外部成员索引的属性写了 many（只提醒）：参与者档案的「共付比例」写上 many', '文5', PF, (d) => { attr(d, PF, '共付比例').many = true }, '提醒'],
  ['待定的 about 里有不认识的键（只提醒）：ask-2 的 about 加一个 flow', '文5', PF, (d) => { ask(d, 'ask-2').about.flow = 'fl-1' }, '提醒'],
  ['模块.json 没有写 summary（只提醒）', '文6', PF, (d) => { delete d['模块.json'].summary }, '提醒'],
  ['intro 的 roles 写了树上没有的角色（只提醒）', '文6', PF, (d) => { d['模块.json'].intro.roles = [{ who: '没有这个角色', says: '你来这里看看。' }] }, '提醒'],
  ['模块.json 的 title 和文件夹名不一样', '文7', PF, (d) => { d['模块.json'].title = '参与者的档案' }],
  ['模块.json 的 intro 里还写着 line', '文7', PF, (d) => { d['模块.json'].intro.line = '一段话。' }],
  ['模块.json 的 intro 里还写着 scene', '文7', PF, (d) => { d['模块.json'].intro.scene = '王阿姨来了。' }],
  // 号
  ['号的写法不对：g-1.1 的号写成 g-7', '号1', PF, (d) => { goal(d, 'g-1.1').id = 'g-7' }],
  ['领域服务的号写法不对：ds-1 写成 s-1（命令里、mapping 里跟着改）', '号1', FM, (d) => { svc(d, 'ds-1').id = 's-1'; feat(d, 'c-5').steps[1].ref = 's-1'; mgoal(d, 'g-4.1.1').service = 's-1' }],
  ['领域核心的事件的号写成了 e-7', '号1', PF, (d) => { coreEvents(d).push({ id: 'e-7', name: '档案已归档', exposed: true }) }],
  ['号重复：第二条命令的号也写成 c-1', '号2', PF, (d) => { d['应用层.json'].commands[1].id = 'c-1' }],
  ['待定的号重复：ask-2 的号也写成 ask-1', '号2', PF, (d) => { ask(d, 'ask-2').id = 'ask-1' }],
  ['一个模块里两个成员的行为用了同一个号：扣款记录的行为也写成 b-6', '号2', FM, (d) => { member(d, '扣款记录').behaviors[0].id = 'b-6' }],
  ['成员的名字和别的模块的成员重了：她名下的钱里加一个也叫「参与者档案」的成员', '号2', FM, (d) => { d['成员.json'].members.push({ name: PF, note: '重名的。', attrs: [{ name: '编号', class: '标识' }], behaviors: [] }) }],
  ['约束的号没有接在它挂着的目的后面：g-1.1/c1 写成 g-9/c1', '号3', PF, (d) => { goal(d, 'g-1.1').constraints[0].id = 'g-9/c1' }],
  // 目的的树
  ['功能那一层没有写 scene：去掉 g-1.1 的 scene', '树1', PF, (d) => { delete goal(d, 'g-1.1').scene }],
  ['功能那一层写了 plan：给 g-1.1 写上 plan', '树1', PF, (d) => { goal(d, 'g-1.1').plan = { end: '建好了档案。', route: '照通知书记。' } }],
  ['写 none 的目的方案里没有终态：去掉 g-2 的 plan.end', '树1', FM, (d) => { delete goal(d, 'g-2').plan.end }],
  ['写 flow 的目的没有写 scene：去掉 g-1 的 scene', '树1', PF, (d) => { delete goal(d, 'g-1').scene }],
  ['领域服务回答的目的写了 scene：给 g-4.1.1 写上 scene', '树1', FM, (d) => { goal(d, 'g-4.1.1').scene = '分到的钱要落到账户上。' }],
  ['领域服务回答的目的没有写 plan.route：去掉 g-4.1.1 的 plan', '树1', FM, (d) => { delete goal(d, 'g-4.1.1').plan }],
  ['addressed 不是那四个值：g-2 写成 split', '树1', FM, (d) => { goal(d, 'g-2').addressed = 'split' }],
  ['stop 的开头不是定好的几种：g-2.2 的 stop 改成「记下来就行」', '树2', FM, (d) => { goal(d, 'g-2.2').stop = '记下来就行：不用再拆。' }],
  ['stop 的开头还写着「别的上下文的一条命令办得成」：g-1.2.5', '树2', PF, (d) => { goal(d, 'g-1.2.5').stop = '别的上下文的一条命令办得成：钱落到账户上由那一边办。' }],
  ['树上 stop 的开头还写着「一个公式算得出」：g-1.2.3', '树2', PF, (d) => { goal(d, 'g-1.2.3').stop = '一个公式算得出：分级和路径定了，开哪几个账户就定了。' }],
  ['领域服务对着的那一句写成了最下面的目的：g-4.1.1 去掉子目的，写上 stop「一项领域服务办得成」', '树2', FM, (d) => { const g = goal(d, 'g-4.1.1'); delete g['sub-goals']; delete g.addressed; delete g.plan; g.stop = '一项领域服务办得成：照档案落到基金上。' }],
  ['没有子目的的目的写了 plan（只提醒）：g-2.2', '树3', FM, (d) => { goal(d, 'g-2.2').plan = { route: '不用拆。' } }, '提醒'],
  ['stop 只有开头、没有接为什么（只提醒）：g-2.2', '树3', FM, (d) => { goal(d, 'g-2.2').stop = '一个成员的属性记得下' }, '提醒'],
  ['并列的两句一样：g-2.3 的句子抄成和 g-2.2 一样', '树4', FM, (d) => { goal(d, 'g-2.3').desc = goal(d, 'g-2.2').desc }],
  ['一句没有 desc：去掉 g-2.3 的 desc', '树4', FM, (d) => { delete goal(d, 'g-2.3').desc }],
  ['步骤下面放了只落在值上的一句（只提醒）：g-3.2.1 的 stop 改成「一个成员的属性记得下」', '树5', PF, (d) => { goal(d, 'g-3.2.1').stop = '一个成员的属性记得下：记在档案上。' }, '提醒'],
  ['树最上面一层的目的没有写名字（只提醒）：g-1 去掉 name', '树6', PF, (d) => { delete goal(d, 'g-1').name }, '提醒'],
  ['目的上的 made 还写成 true：g-1.2', '树9', PF, (d) => { goal(d, 'g-1.2').made = true }],
  ['方案上的 made 不是那两个值：g-2 的 plan.made 写「猜的」', '树9', FM, (d) => { goal(d, 'g-2').plan.made = '猜的' }],
  ['约束上的 made 不是那两个值：g-1.1/c1 的 made 写 true', '树9', PF, (d) => { goal(d, 'g-1.1').constraints[0].made = true }],
  ['一段没有写名字（只提醒）：g-1.1 写成一段，不写 name', '树10', PF, (d) => { goal(d, 'g-1.1').stage = true }, '提醒'],
  ['段的名字超过八个字（只提醒）：g-1.1 的名字写成一整句', '树10', SC, (d) => { goal(d, 'g-1.1').name = '把服务记下来再交上去申报' }, '提醒'],
  ['同一个事项下面两段同名（只提醒）：g-1.1、g-1.2 都叫「申报」', '树10', SC, (d) => { goal(d, 'g-1.1').name = '申报'; goal(d, 'g-1.2').name = '申报' }, '提醒'],
  ['只列了的业务事项（只提醒）：加一个只写了 name、desc、scene 的事项', '树11', PF, (d) => { d['问题空间解构.json'].goals.push({ id: 'g-4', name: '挂失', desc: '老人的卡丢了，能先停掉。', scene: '王阿姨的卡丢了……因此要求：卡丢了能先停掉。' }) }, '提醒'],
  ['只列了的业务事项也没有写场景（只提醒）', '树11', PF, (d) => { d['问题空间解构.json'].goals.push({ id: 'g-4', name: '挂失', desc: '老人的卡丢了，能先停掉。' }) }, '提醒'],
  ['树上还写着速览（只提醒）：g-1 写上 tours', '树12', SC, (d) => { goal(d, 'g-1').tours = [{ title: '一次服务从记录到扣款', note: '照护伙伴记下，财务申报。', picks: ['g-1.1.1'] }] }, '提醒'],
  // 树上每一句由什么回答
  ['目的在 mapping 里没有条目：删掉 g-3.1 的那一条', '答1', PF, (d) => { dropMG(d, 'g-3.1') }],
  ['写 none 的目的在 mapping 里有了条目：给 g-2 加一条', '答1', FM, (d) => { d['mapping.json'].mapping.goals.push({ goal: 'g-2', feature: 'c-4' }) }],
  ['写 flow 的目的在 mapping 里有了条目：给 g-1 加一条', '答1', PF, (d) => { d['mapping.json'].mapping.goals.push({ goal: 'g-1', feature: 'c-1' }) }],
  ['步骤指着一个不存在的命令：g-3.2 的 feature 改成 c-99', '答2', PF, (d) => { mgoal(d, 'g-3.2').feature = 'c-99' }],
  ['最下面的目的指着不存在的行为：g-1.1.1 的 action 指到 b-99', '答3', PF, (d) => { mgoal(d, 'g-1.1.1').action.ref = 'b-99' }],
  ['行为办得成的那一句，action 的 kind 和行为对不上：g-1.2.3 的 action.kind 写成修改的行为（b-4 是查询的行为）', '答3', PF, (d) => { mgoal(d, 'g-1.2.3').action.kind = '修改的行为' }],
  ['mapping 里 action 的 kind 还写着「公式的计算」：g-1.2.3', '答3', PF, (d) => { mgoal(d, 'g-1.2.3').action.kind = '公式的计算' }],
  ['对着行为的那一句挂错了地方：g-3.2.1 指到 b-3，可上面那一步的命令没有调用 b-3', '答4', PF, (d) => { mgoal(d, 'g-3.2.1').action.ref = 'b-3' }],
  ['只落在值上的目的挂到了一个步骤下面：把 g-2.2 挪到 g-2.1 下面', '答5', FM, (d) => { const x = goal(d, 'g-2.2'); dropGoal(d, 'g-2', 'g-2.2'); x.id = 'g-2.1.4'; goal(d, 'g-2.1')['sub-goals'].push(x); mgoal(d, 'g-2.2').goal = 'g-2.1.4' }],
  ['停在查询上的目的指着一条命令：g-2.3 的 feature 改成 c-4', '答6', FM, (d) => { mgoal(d, 'g-2.3').feature = 'c-4' }],
  ['停在外部调用的目的指着的不是外部命令：扣款加一步外部命令，g-2.1.4 的 external 改成第 4 步', '答7', FM, (d) => { addExternal(d); mgoal(d, 'g-2.1.4').external.step = 4 }],
  ['fact 里写了成员上没有的属性：g-2.2 的 fact 加一个「基金账户-不存在的属性」', '答8', FM, (d) => { mgoal(d, 'g-2.2').fact.push('基金账户-不存在的属性') }],
  ['fact 里写了事件表里没有的事件：g-3.2.1 的 fact 加 e-9', '答8', PF, (d) => { mgoal(d, 'g-3.2.1').fact.push('e-9') }],
  ['挂在一步下面的响应，听的不是那一步发出的事件：加一个响应，h-1 的 listen 改成 de-5', '答9', SC, (d) => { addHandler(d); feat(d, 'h-1').listen = 'de-5' }],
  ['行为对着的几处句子不一样：改掉 g-1.1.2.1.2.3 的句子（它和 g-1.1.1.1 对着同一个行为）', '答10', SC, (d) => { goal(d, 'g-1.1.2.1.2.3').desc = '核对无误的这一行另外记了一笔。' }],
  ['多了一个不对着树上哪一句的行为：给基金账户加一个 b-19', '答10', FM, (d) => { member(d, '基金账户').behaviors.push({ id: 'b-19', name: '停用', kind: '修改的行为', in: [], steps: ['把这个账户记成停用。'], effects: { attrs: ['余额'], events: [] } }) }],
  ['对着行为的条目，fact 和行为的副作用不一样（只提醒）：把 g-3.2.1 的 fact 清空', '答11', PF, (d) => { mgoal(d, 'g-3.2.1').fact = [] }, '提醒'],
  ['mapping 的一条写了两种回答：g-3.2 又写 feature 又写 action', '答12', PF, (d) => { mgoal(d, 'g-3.2').action = { kind: '修改的行为', ref: 'b-2' } }],
  ['目的在 mapping 里没有条目、有一条待定指着它（只提醒）：删掉 g-2.2 的那一条，加一条待定问它', '答13', FM, (d) => { dropMG(d, 'g-2.2'); d['待定.json'].asks.push({ id: 'ask-99', q: '这一句由谁来办？', about: { goal: 'g-2.2' } }) }, '提醒'],
  // 约束
  ['约束在 mapping 里没有条目：删掉 g-2.1/c2 的那一条', '约1', FM, (d) => { mcons(d, 'g-2.1/c2'); const c = d['mapping.json'].mapping.constraints; c.splice(c.findIndex((x) => x.constraint === 'g-2.1/c2'), 1) }],
  ['约束没有出处：去掉 g-1.1/c1 的 source', '约1', PF, (d) => { delete goal(d, 'g-1.1').constraints[0].source }],
  ['约束的 way 不是三种里的一种：g-1.1/c1 写成「挡住」', '约2', PF, (d) => { mcons(d, 'g-1.1/c1').way = '挡住' }],
  ['拦下的约束指着的不是规则的检查：g-1.1/c1 指到 c-1 第 3 步（调用行为）', '约3', PF, (d) => { mcons(d, 'g-1.1/c1').rule = { in: 'c-1', step: 3 } }],
  ['约束指着的那一步找不到：g-1.1/c1 指到 c-1 第 9 步', '约3', PF, (d) => { mcons(d, 'g-1.1/c1').rule = { in: 'c-1', step: 9 } }],
  ['约束的回答不在挂着它的目的下面：g-1.1/c1 指到 b-2 第 1 步', '约4', PF, (d) => { mcons(d, 'g-1.1/c1').rule = { in: 'b-2', step: 1 } }],
  ['不提供行为的约束，covers 里的属性有行为会改：g-1.1.1/c1 的 covers 写上「参与者档案-她在哪一段」', '约5', PF, (d) => { mcons(d, 'g-1.1.1/c1').covers = ['参与者档案-她在哪一段'] }],
  ['不提供行为的约束写了测试：g-1.1.1/c1 加 tests', '约5', PF, (d) => { mcons(d, 'g-1.1.1/c1').tests = ['b-1/t1'] }],
  ['不提供行为的约束 covers 空着（只提醒）：g-1.1.1/c1', '约6', PF, (d) => { mcons(d, 'g-1.1.1/c1').covers = [] }, '提醒'],
  ['拦下的约束没有测试（只提醒）：g-1.2.2/c1 的 tests 清空，测试上的 guards 也拿掉', '约7', SC, (d) => { mcons(d, 'g-1.2.2/c1').tests = []; for (const x of beh(d, 'b-10').tests) if (x.guards === 'g-1.2.2/c1') delete x.guards }, '提醒'],
  ['约束指着的测试不在回答它的命令上：g-1.1/c1 的 tests 加 b-2/t1', '约8', PF, (d) => { mcons(d, 'g-1.1/c1').tests.push('b-2/t1') }],
  ['一条约束有两种回答：给拦下的 g-1.1/c1 再写上 covers', '约9', PF, (d) => { mcons(d, 'g-1.1/c1').covers = ['参与者档案-My Aged Care 编号'] }],
  ['测试的 guards 和 mapping 对不上：从 g-1.1/c1 的 tests 里拿掉 c-1/t1', '约10', PF, (d) => { const x = mcons(d, 'g-1.1/c1'); x.tests = x.tests.filter((y) => y !== 'c-1/t1') }],
  ['领域服务上的测试守的约束，mapping 里没有列它：g-2.1/c1 的 tests 清空', '约10', FM, (d) => { mcons(d, 'g-2.1/c1').tests = [] }],
  ['约束没有写为什么（只提醒）：去掉 g-2.1/c2 的 why', '约11', FM, (d) => { delete goal(d, 'g-2.1').constraints[1].why }, '提醒'],
  ['不守约束的检查没有写为了什么（只提醒）：去掉 b-2 第 1 步的 note', '约12', PF, (d) => { delete beh(d, 'b-2').steps[0].note }, '提醒'],
  // 步骤
  ['步骤的种类不是定好的：c-1 第 1 步的 kind 改成「查一下」', '步1', PF, (d) => { feat(d, 'c-1').steps[0].kind = '查一下' }],
  ['行为里有外部命令：在 b-2 里加一步外部命令', '步1', PF, (d) => { beh(d, 'b-2').steps.push({ kind: '外部命令', ref: { module: '聊天 app', title: '放进一条' } }) }],
  ['行为里有「发出事件」：在 b-2 里加一步', '步2', PF, (d) => { beh(d, 'b-2').steps.push({ kind: '发出事件', ref: 'de-1' }) }],
  ['命令的一步只是一句话、没有写种类（只提醒）：c-3 加一步', '步3', PF, (d) => { feat(d, 'c-3').steps.push('最后把结果给回页面。') }, '提醒'],
  ['查询里改了东西（只提醒）：q-2 加一步调用行为 b-2', '步3', PF, (d) => { feat(d, 'q-2').steps.push({ kind: '调用行为', ref: 'b-2' }) }, '提醒'],
  ['步骤的 ref 指着不存在的号：c-1 第 3 步调用 b-99', '步4', PF, (d) => { feat(d, 'c-1').steps[2].ref = 'b-99' }],
  ['删掉一个行为：把 b-2「记签协议」从成员里删掉', '步4', PF, (d) => { const x = member(d, PF); x.behaviors = x.behaviors.filter((b) => b.id !== 'b-2') }],
  ['调用了别的模块的行为的号（号在一个模块里认）：她名下的钱的 c-5 加一步调用 b-1', '步4', FM, (d) => { feat(d, 'c-5').steps.push({ kind: '调用行为', ref: 'b-1' }) }],
  ['用的查询不存在：c-1 第 1 步用 q-99', '步5', PF, (d) => { feat(d, 'c-1').steps[0].ref = 'q-99' }],
  ['发出的领域核心的事件不是它调用的行为产生的：c-1 加一步发出 de-1', '步5', PF, (d) => { feat(d, 'c-1').steps.push({ kind: '发出事件', ref: 'de-1' }) }],
  ['发出的应用层的事件不是这条命令的：加一个 e-1（by 写 c-2、c-2 发出它），c-1 也加一步发出它', '步5', PF, (d) => { ownEvent(d, 'c-2'); feat(d, 'c-2').steps.push({ kind: '发出事件', ref: 'e-1' }); feat(d, 'c-1').steps.push({ kind: '发出事件', ref: 'e-1' }) }],
  ['规则的检查没有短话：去掉 c-1 第 2 步的 short', '步6', PF, (d) => { delete feat(d, 'c-1').steps[1].short }],
  ['from 指着后面的步骤：c-1 第 2 步的 from 写成 [5]', '步7', PF, (d) => { feat(d, 'c-1').steps[1].from = [5] }],
  ['外部命令的 ref 没有写全：c-3 第 4 步去掉 ref 的 title', '步7', PF, (d) => { delete feat(d, 'c-3').steps[3].ref.title }],
  ['外部命令的 ref 还写着 topic：c-3 第 4 步', '步7', PF, (d) => { const s = feat(d, 'c-3').steps[3]; s.ref = { topic: s.ref.module, title: s.ref.title } }],
  ['命令里多了一步没有目的对着的外部命令：c-1 加一步外部命令', '步8', PF, (d) => { feat(d, 'c-1').steps.push({ kind: '外部命令', ref: { module: '聊天 app', title: '放进一条' } }) }],
  ['规则的检查没有写错误的名字（只提醒）：去掉 c-1 第 2 步的 error', '步9', PF, (d) => { delete feat(d, 'c-1').steps[1].error }, '提醒'],
  ['外部命令指着这个模块自己：c-3 第 4 步的 module 改成「参与者档案」', '步10', PF, (d) => { feat(d, 'c-3').steps[3].ref.module = PF }],
  ['外部查询指着这个模块自己：c-4 第 1 步的 module 改成「她名下的钱」', '步10', FM, (d) => { feat(d, 'c-4').steps[0].ref.module = FM }],
  ['标了 exposed 的命令，别的模块没有哪一步外部命令叫它（只提醒）：c-4 标上 exposed', '动7', FM, (d) => { feat(d, 'c-4').exposed = true }, '提醒'],
  ['命令里又加了一步规则的检查（只提醒）：c-4 加一步检查交来的申报行在不在', '步11', FM, (d) => { feat(d, 'c-4').steps.push({ kind: '规则的检查', short: '交来的申报行在', rule: '交来的号要指着一行申报行。', error: '申报行不在', note: '交来的号指着的东西要在。' }) }, '提醒'],
  ['外部命令指着的那个模块里没有这个名字的命令（只提醒）：c-3 第 4 步的 title 改掉', '步12', PF, (d) => { feat(d, 'c-3').steps[3].ref.title = '把钱记进账户' }, '提醒'],
  ['外部命令后面还有不是发出事件的步骤（只提醒）：c-3 的那一步外部命令挪到最前面', '步13', PF, (d) => { const f = feat(d, 'c-3'); f.steps.unshift(f.steps.splice(3, 1)[0]) }, '提醒'],
  ['一条命令里两步外部命令（只提醒）：c-3 的那一步外部命令再写一遍', '步14', PF, (d) => { const f = feat(d, 'c-3'); f.steps.push(JSON.parse(JSON.stringify(f.steps[3]))) }, '提醒'],
  ['外部命令指着的那条命令没有标 exposed（只提醒）：她名下的钱的 c-5 去掉 exposed', '步12', PF, (d, S) => { delete feat(S.other(FM), 'c-5').exposed }, '提醒'],
  ['外部查询指着的那个模块里有同名的命令、没有这个名字的查询（只提醒）：c-4 第 1 步的 title 改成一条命令的名字', '步12', FM, (d, S) => { feat(d, 'c-4').steps[0].ref.title = feat(S.other(SC), 'c-7').name }, '提醒'],
  // 命令、查询、响应、定时任务
  ['响应听的事件不存在：加一个响应，h-1 的 listen 改成 e-99', '动1', SC, (d) => { addHandler(d); feat(d, 'h-1').listen = 'e-99' }],
  ['响应的 listen 写成对象、还写着 topic：加一个听别的模块的响应，module 改写成 topic', '动1', SC, (d) => { addFarHandler(d); feat(d, 'h-2').listen = { topic: PF, title: '协议已签' } }],
  ['响应的 listen 写成对象、指着这个模块自己：自己的事件写号', '动1', SC, (d) => { addFarHandler(d); feat(d, 'h-2').listen = { module: SC, title: '申报行审核通过' } }],
  ['定时任务没有写什么时候：加一项定时任务，再去掉它的 at', '动1', FM, (d) => { addJob(d); delete feat(d, 'sj-1').at }],
  ['多了一条不对着树上哪一句的命令：加一条 c-16', '动2', PF, (d) => { d['应用层.json'].commands.push({ id: 'c-16', name: '多出来的一条命令', in: [], steps: [] }) }],
  ['多了一项不对着树上哪一句的定时任务：加一项，mapping 里不写', '动2', FM, (d) => { addJob(d); dropMG(d, 'g-2.4'); dropGoal(d, 'g-2', 'g-2.4') }],
  ['标了 exposed 的命令树上没有一句对着它：c-5 的那一条 mapping 和那一句拿掉', '动2', FM, (d) => { d['问题空间解构.json'].goals = d['问题空间解构.json'].goals.filter((g) => g.id !== 'g-4'); d['mapping.json'].mapping.goals = d['mapping.json'].mapping.goals.filter((x) => !x.goal.startsWith('g-4')) }],
  ['命令没有名字：去掉 c-2 的 name', '动3', PF, (d) => { delete feat(d, 'c-2').name }],
  ['命令在权限表里没有一行、也没有标 exposed（只提醒）：权限表里拿掉 c-4 那一行', '动4', FM, (d) => { dropPerm(d, 'c-4') }, '提醒'],
  ['查询上还写着 exposed-to：q-1', '动5', PF, (d) => { feat(d, 'q-1')['exposed-to'] = ['聊天 app'] }],
  ['领域核心的事件上还写着 exposed-to：de-1', '动5', PF, (d) => { const e = coreEvents(d).find((x) => x.id === 'de-1'); delete e.exposed; e['exposed-to'] = ['聊天 app'] }],
  ['exposed 写的不是 true：c-5 写成「是」', '动5', FM, (d) => { feat(d, 'c-5').exposed = '是' }],
  ['响应听的那个模块里没有这个名字的事件（只提醒）：加一个听别的模块的响应，title 改掉', '动6', SC, (d) => { addFarHandler(d); feat(d, 'h-2').listen.title = '协议签好了' }, '提醒'],
  ['响应听的那个模块的事件没有标 exposed（只提醒）：参与者档案的 de-1 去掉 exposed', '动6', SC, (d, S) => { addFarHandler(d); delete coreEvents(S.other(PF)).find((e) => e.id === 'de-1').exposed }, '提醒'],
  // 权限表（模块的 答案/权限.json）
  ['权限表一行的 roles 不是一列：c-1 那一行写成一个名字', '权1', PF, (d) => { perm(d, 'c-1').roles = '照护伙伴' }],
  ['权限表一行的 roles 里同一个角色写了两次：c-1 那一行', '权1', PF, (d) => { perm(d, 'c-1').roles = ['照护伙伴', '照护伙伴'] }],
  ['权限表一行没有写号：c-1 那一行去掉 id', '权1', PF, (d) => { delete perm(d, 'c-1').id }],
  ['权限表的 items 不是数组', '权1', PF, (d) => { d['权限.json'] = { items: {} } }],
  ['权限表一行还写着 module：c-1 那一行', '权1', PF, (d) => { perm(d, 'c-1').module = PF }],
  ['权限表一行指着应用层里没有的命令：加一行 c-99', '权2', PF, (d) => { d['权限.json'].items.push({ id: 'c-99', roles: ['照护伙伴'] }) }],
  ['权限表一行指着一个响应：加一个响应，再加一行 h-1', '权2', SC, (d) => { addHandler(d); d['权限.json'].items.push({ id: 'h-1', roles: ['财务'] }) }],
  ['权限表里同一条命令有两行：c-1 再加一行', '权3', PF, (d) => { d['权限.json'].items.push({ id: 'c-1', roles: ['财务'] }) }],
  ['命令上还写着 who：c-1', '权4', PF, (d) => { feat(d, 'c-1').who = ['照护伙伴'] }],
  ['查询上还写着 who：q-2', '权4', PF, (d) => { feat(d, 'q-2').who = ['照护伙伴'] }],
  ['权限表一行的 roles 是空的（只提醒）：q-2 那一行写成 []', '权5', PF, (d) => { perm(d, 'q-2').roles = [] }, '提醒'],
  // 行为
  ['行为的 kind 不是两类里的一类：b-2 写成「改」', '行1', PF, (d) => { beh(d, 'b-2').kind = '改' }],
  ['副作用里写了成员上没有的属性：b-2 的 effects.attrs 加「审核意见」', '行2', PF, (d) => { beh(d, 'b-2').effects.attrs.push('审核意见') }],
  ['查询的行为读了成员上没有的属性：b-4 的 reads 加「不存在的属性」', '行2', PF, (d) => { beh(d, 'b-4').reads.push('不存在的属性') }],
  ['行为的副作用里写的不是领域核心的事件：b-1 的副作用里写上 e-1（应用层事件的写法）', '行3', PF, (d) => { const e = beh(d, 'b-1').effects; e.events = [...(e.events || []), 'e-1'] }],
  ['查询的行为带了副作用：给 b-4 加 effects', '行4', PF, (d) => { beh(d, 'b-4').effects = { attrs: ['批到的分级和路径-分级'], events: [] } }],
  ['查询的行为没有谁调用：c-3 调用 b-4 的那一步改成一句话', '行4', PF, (d) => { feat(d, 'c-3').steps[1] = '定出她名下要开哪几个账户。' }],
  ['副作用里状态的取值不存在：b-2 的 state.to 改成「签完了」', '行5', PF, (d) => { beh(d, 'b-2').effects.state.to = '签完了' }],
  ['走到两个状态里的一个，其中一个不是状态的取值：b-16 的 state.to 写成 [审核通过, 审完了]', '行5', SC, (d) => { beh(d, 'b-16').effects.state.to = ['审核通过', '审完了'] }],
  ['没有状态那个属性的成员写了 state：基金账户的 b-7', '行5', FM, (d) => { beh(d, 'b-7').effects.state = { to: '扣过了' } }],
  ['修改的行为没有写副作用（只提醒）：去掉 b-8 的 effects', '行6', FM, (d) => { delete beh(d, 'b-8').effects }, '提醒'],
  ['一步改的属性不在这个行为的副作用里：b-6 第 2 步的 attrs 加上「开立的日子」', '行7', FM, (d) => { beh(d, 'b-6').steps[1].attrs.push('开立的日子') }],
  ['一步写了 attrs 没有写 say：去掉 b-6 第 2 步的 say', '行7', FM, (d) => { delete beh(d, 'b-6').steps[1].say }],
  ['查询的行为的一步写了 { say, attrs }：b-4 第 1 步', '行8', PF, (d) => { beh(d, 'b-4').steps[0] = { say: '照分级和路径定开哪几个账户', attrs: ['批到的分级和路径-分级'] } }],
  ['查询的行为调用了修改的行为：b-4 加一步调用 b-3', '行8', PF, (d) => { beh(d, 'b-4').steps.push({ kind: '调用行为', ref: 'b-3' }) }],
  ['查询的行为既不回结果、又没有一步规则的检查：去掉 b-4 的 returns', '行8', PF, (d) => { delete beh(d, 'b-4').returns }],
  ['修改的行为副作用是空的、步骤全是规则的检查（只提醒）：b-8 的步骤只留一步检查，副作用清空', '行9', FM, (d) => { const b = beh(d, 'b-8'); b.steps = [{ kind: '规则的检查', short: '先前分到的是一部分', error: '已经是全额', rule: '先前分到的是一部分才补。', note: '只判不改。' }]; b.effects = { attrs: [], events: [] } }, '提醒'],
  ['行为的 kind 还写着「公式的计算」：b-4', '行10', PF, (d) => { beh(d, 'b-4').kind = '公式的计算' }],
  ['命令里还写着「用公式」：c-3 加一步用公式 b-4', '行10', PF, (d) => { feat(d, 'c-3').steps.push({ kind: '用公式', ref: 'b-4' }) }],
  ['领域服务的一步还写着「用公式」：ds-1 第 1 步', '行10', FM, (d) => { svc(d, 'ds-1').steps[0].kind = '用公式' }],
  ['行为的一步还写着「用公式」：b-3 加一步用公式 b-4', '行10', PF, (d) => { beh(d, 'b-3').steps.push({ kind: '用公式', ref: 'b-4' }) }],
  ['调用了行为的命令没有把它产生的事件发出去（只提醒）：b-1 的副作用里也写上 de-1，调用它的命令没有发', '行11', PF, (d) => { const e = beh(d, 'b-1').effects; e.events = [...(e.events || []), 'de-1'] }, '提醒'],
  // 事件
  ['应用层的事件没有命令发出：加一个 e-1，by 写 c-2，c-2 里没有一步发出它', '事1', PF, (d) => { ownEvent(d, 'c-2') }],
  ['应用层的事件的 by 写成了行为（by 写发出它的命令）：加一个 e-1，by 写 b-2', '事1', PF, (d) => { ownEvent(d, 'b-2') }],
  ['应用层的事件的 by 写成了一个对象（别处来的事件不在这里立）：加一个 e-1', '事1', SC, (d) => { ownEvent(d, { module: PF, title: '协议已签' }) }],
  ['几条命令都发出的事件，by 的一列里有一条不发出它：加一个 e-1，c-1 发出它，by 写 c-1、c-2', '事1', SC, (d) => { ownEvent(d, ['c-1', 'c-2']); feat(d, 'c-1').steps.push({ kind: '发出事件', ref: 'e-1' }) }],
  ['领域核心的事件没有响应听、也没有标 exposed（只提醒）：去掉 de-1 的 exposed', '事2', PF, (d) => { delete coreEvents(d).find((e) => e.id === 'de-1').exposed }, '提醒'],
  ['领域核心的事件没有哪个行为产生：事件.json 里加一个 de-9', '事5', PF, (d) => { coreEvents(d).push({ id: 'de-9', name: '档案已归档', exposed: true }) }],
  ['领域核心的事件写了 by：de-1 加上 by', '事5', PF, (d) => { coreEvents(d).find((e) => e.id === 'de-1').by = 'c-2' }],
  // 路线：都写在树上
  ['路线上的一步没有写谁来办：去掉 g-1.1 的 who', '路1', PF, (d) => { delete goal(d, 'g-1.1').who }],
  ['路线上的人不在权限表许的人里：g-1.1 的 who 改成「财务」', '路1', PF, (d) => { goal(d, 'g-1.1').who = '财务' }],
  ['who 的一列里有一个不在权限表许的角色里：g-2.1 的 who 写成 [照护伙伴, 财务]，c-5 只许照护伙伴', '路1', SC, (d) => { goal(d, 'g-2.1').who = ['照护伙伴', '财务'] }],
  ['who 写成了空的一列：g-2.1 的 who 写成 []', '路1', SC, (d) => { goal(d, 'g-2.1').who = [] }],
  ['who 的一列里有不是角色名字的：g-2.1 的 who 写成 [照护伙伴, 3]', '路1', SC, (d) => { goal(d, 'g-2.1').who = ['照护伙伴', 3] }],
  ['who 的一列里同一个角色写了两次：g-2.1 的 who 写成 [照护伙伴, 照护伙伴]', '路1', SC, (d) => { goal(d, 'g-2.1').who = ['照护伙伴', '照护伙伴'] }],
  ['who 既不是一个角色也不是一列：g-2.1 的 who 写成 { 角色: 照护伙伴 }', '路1', SC, (d) => { goal(d, 'g-2.1').who = { 角色: '照护伙伴' } }],
  ['可选的一步用了查询，没有写谁来办：去掉 g-3.1 的 who', '路1', PF, (d) => { delete goal(d, 'g-3.1').who }],
  ['用只给别的模块调用的命令的一步写了 who：g-4.1（c-5 标了 exposed、权限表里没有它）写上 who', '路2', FM, (d) => { goal(d, 'g-4.1').who = '照护伙伴' }],
  ['路线上排了听自己事件的响应：加一个响应，g-2.1 改成用 h-1', '路3', SC, (d) => { addHandler(d); mgoal(d, 'g-2.1').feature = 'h-1' }],
  ['分路下面的一条路没有写 when：去掉 g-1.1.1 的 when', '路4', SC, (d) => { delete goal(d, 'g-1.1.1').when }],
  ['between 两项都是 null：g-3.1 的 between 写成 [null, null]', '路5', PF, (d) => { goal(d, 'g-3.1').between = [null, null] }],
  ['between 指着的不是同一层路线上的一步：g-3.1 的 between 写成 [null, g-3.2.1]', '路5', PF, (d) => { goal(d, 'g-3.1').between = [null, 'g-3.2.1'] }],
  ['between 只有一项：g-3.1 的 between 写成 [g-3.2]', '路5', PF, (d) => { goal(d, 'g-3.1').between = ['g-3.2'] }],
  ['不是可选的一步写了 between：g-1.2 写上 between', '路5', PF, (d) => { goal(d, 'g-1.2').between = ['g-1.1', null] }],
  ['optional 不是 true：g-3.1 的 optional 写成「是」', '路6', PF, (d) => { goal(d, 'g-3.1').optional = '是' }],
  ['stage 不是 true：g-1.1 的 stage 写成「是」', '路7', PF, (d) => { goal(d, 'g-1.1').stage = '是' }],
  ['写 stage 的一句不在事项下面、也不在另一段下面：g-4.1.1 写上 stage', '路7', FM, (d) => { goal(d, 'g-4.1.1').stage = true }],
  // 成员
  ['属性的分类不是定好的：参与者档案的「建档日期」写成「普通属性」', '成1', PF, (d) => { attr(d, PF, '建档日期').class = '普通属性' }],
  ['装着的东西的 kind 写成「子成员」：参与者档案的批到的分级和路径', '成2', PF, (d) => { kid(d, PF, '批到的分级和路径').kind = '子成员' }],
  ['many 写成 false：月结单的月结单明细', '成2', SC, (d) => { kid(d, '月结单', '月结单明细').many = false }],
  ['审计的属性指不到一组值对象：基金账户加一份操作日志，再把它改成只有一个（去掉 many）', '成3', FM, (d) => { addLog(d); delete kid(d, '基金账户', '操作日志').many }],
  ['to 的 inner 指着根成员里没有的实体：加一个指到基金账户里面的联系人的属性，再把 inner 改成「家属」', '成4', FM, (d) => { addInner(d); attr(d, '扣款记录', '通知寄给哪位联系人').to.inner = '家属' }],
  ['记了根内的号、却没有另一个属性指着那个根：加那个属性，再去掉扣款记录「基金账户」的 to', '成4', FM, (d) => { addInner(d); delete attr(d, '扣款记录', '基金账户').to }],
  ['to 指着的成员这个模块里没有：扣款记录「基金账户」指到「老人档案」', '成4', FM, (d) => { attr(d, '扣款记录', '基金账户').to = { member: '老人档案' } }],
  ['to 还写着 topic：基金账户「哪位老人名下的」', '成4', FM, (d) => { attr(d, '基金账户', '哪位老人名下的').to = { topic: PF, title: PF } }],
  ['to 的 module 写的是这个模块自己：扣款记录「基金账户」写成 { module: 她名下的钱, title: 基金账户 }', '成4', FM, (d) => { attr(d, '扣款记录', '基金账户').to = { module: FM, title: '基金账户' } }],
  ['to 指着的那个模块里没有这个成员：基金账户「哪位老人名下的」指到参与者档案的「老人档案」', '成4', FM, (d) => { attr(d, '基金账户', '哪位老人名下的').to = { module: PF, title: '老人档案' } }],
  ['to 用 { member } 指着别的模块的成员：基金账户「哪位老人名下的」写成 { member: 参与者档案 }', '成4', FM, (d) => { attr(d, '基金账户', '哪位老人名下的').to = { member: PF } }],
  ['外部成员索引没有写 to（只提醒）：去掉基金账户「服务类型」的 to', '成5', FM, (d) => { delete attr(d, '基金账户', '服务类型').to }, '提醒'],
  ['状态的属性没有写取值：去掉参与者档案「她在哪一段」的 values', '成6', PF, (d) => { delete attr(d, PF, '她在哪一段').values }],
  ['装着的东西在根成员上没有同名的属性（只提醒）：把参与者档案装着的「批到的分级和路径」改个名字', '成7', PF, (d) => { kid(d, PF, '批到的分级和路径').name = '批的级别' }, '提醒'],
  ['成员没有写说明（只提醒）：去掉基金账户的 note', '成7', FM, (d) => { delete member(d, '基金账户').note }, '提醒'],
  ['外部成员索引的 many 写成 false：参与者档案的「批了的服务类型」', '成9', PF, (d) => { attr(d, PF, '批了的服务类型').many = false }],
  ['逐行对照的表一行的格数和列数不一样：参与者档案的「共付比例」加一张两列的表，第二行写三格', '成11', PF, (d) => { attr(d, PF, '共付比例').table = { cols: ['是哪一种', '怎么算'], rows: [['全额养老金', '照低的一档'], ['部分养老金', '照中间一档', '多的一格']] } }],
  ['逐行对照的表里同一种写了两行：参与者档案的「共付比例」', '成11', PF, (d) => { attr(d, PF, '共付比例').table = { cols: ['是哪一种', '怎么算'], rows: [['全额养老金', '照低的一档'], ['全额养老金', '照中间一档']] } }],
  ['属性的 kernel 写的不是共享内核里的概念：参与者档案的「My Aged Care 编号」', '成12', PF, (d) => { attr(d, PF, 'My Aged Care 编号').kernel = '没有的概念' }],
  ['属性写了 kernel，这个上下文却没有共享内核的概念文件', '成12', PF, (d, S) => { S.kernel = null }],
  ['逐行对照的表里有取值没有对着的一行（只提醒）：「分到的是全额还是一部分」的表只写一个取值', '成13', PF, (d) => { const a = attr(d, PF, '分到的是全额还是一部分'); a.table = { cols: ['是哪一种', '怎么算'], rows: [[a.values[0], '照全额分']] } }, '提醒'],
  // 领域服务
  ['领域服务的 steps 不是数组：ds-1 的 steps 写成一句话', '服1', FM, (d) => { svc(d, 'ds-1').steps = '照档案开账户' }],
  ['领域服务用的本模块查询里有一步外部查询（只提醒）：ds-1 加一步用查询，那条查询里加一步外部查询', '服10', FM, (d) => { const q = feat(d, 'q-6'); q.steps.push({ kind: '外部查询', ref: { module: SC, title: 'x' } }); svc(d, 'ds-1').steps.unshift({ kind: '用查询', ref: 'q-6' }) }, '提醒'],
  ['领域服务里有外部命令：在 ds-1 里加一步外部命令', '服2', FM, (d) => { svc(d, 'ds-1').steps.push({ kind: '外部命令', ref: { module: SC, title: '记一笔' } }) }],
  ['领域服务里有「发出事件」：在 ds-1 里加一步', '服2', FM, (d) => { svc(d, 'ds-1').steps.push({ kind: '发出事件', ref: 'de-1' }) }],
  ['领域服务的步骤种类不是定好的：ds-1 第 1 步的 kind 改成「保存」', '服2', FM, (d) => { svc(d, 'ds-1').steps[0].kind = '保存' }],
  ['领域服务调用的行为不存在：ds-1 第 1 步调用 b-99', '服2', FM, (d) => { svc(d, 'ds-1').steps[0].ref = 'b-99' }],
  ['领域服务回答的目的在 mapping 里没有写 service：去掉 g-4.1.1 条目里的 service', '服3', FM, (d) => { delete mgoal(d, 'g-4.1.1').service }],
  ['mapping 里写了 service，树上却不是领域服务回答的目的：给 g-2.1 的条目也写上 service', '服3', FM, (d) => { mgoal(d, 'g-2.1').service = 'ds-1' }],
  ['领域服务里调用的行为，在那一句下面没有子目的：删掉 g-4.1.1.2 和它在 mapping 里的条目', '服4', FM, (d) => { dropGoal(d, 'g-4.1.1', 'g-4.1.1.2'); dropMG(d, 'g-4.1.1.2') }],
  ['命令调用的领域服务不存在：c-5 第 2 步的 ref 改成 ds-9', '服5', FM, (d) => { feat(d, 'c-5').steps[1].ref = 'ds-9' }],
  ['行为里调用了领域服务：在 b-8 里加一步调用 ds-1', '服5', FM, (d) => { beh(d, 'b-8').steps.push({ kind: '调用行为', ref: 'ds-1' }) }],
  ['领域服务没有谁调用（只提醒）：c-5 第 2 步改成一步查询', '服6', FM, (d) => { feat(d, 'c-5').steps[1] = { kind: '用查询', ref: 'q-3' } }, '提醒'],
  ['领域服务回答的目的下面挂了停在查询上的一句（只提醒）：g-4.1.1.1 的 stop 改成「一条查询办得成」', '服7', FM, (d) => { goal(d, 'g-4.1.1.1').stop = '一条查询办得成：查一下就知道。' }, '提醒'],
  ['领域服务里的计算没有写 short：ds-1 加一步计算，只写 rule', '服8', FM, (d) => { svc(d, 'ds-1').steps.push({ kind: '计算', rule: '全额减去先前分到的数。' }) }],
  ['领域服务里的计算没有写 rule：ds-1 加一步计算，只写 short', '服8', FM, (d) => { svc(d, 'ds-1').steps.push({ kind: '计算', short: '这一次要补多少' }) }],
  ['领域服务里的计算写了 ref：ds-1 加一步计算，ref 写 b-8', '服8', FM, (d) => { svc(d, 'ds-1').steps.push({ kind: '计算', short: '这一次要补多少', rule: '全额减去先前分到的数。', ref: 'b-8' }) }],
  ['领域服务里的计算写了 error：ds-1 加一步计算，带 error', '服8', FM, (d) => { svc(d, 'ds-1').steps.push({ kind: '计算', short: '这一次要补多少', rule: '全额减去先前分到的数。', error: '补不了' }) }],
  ['命令里有一步计算：c-5 加一步计算', '服8', FM, (d) => { feat(d, 'c-5').steps.push({ kind: '计算', short: '这一次要补多少', rule: '全额减去先前分到的数。' }) }],
  ['行为里有一步计算：b-8 加一步计算', '服8', FM, (d) => { beh(d, 'b-8').steps.push({ kind: '计算', short: '这一次要补多少', rule: '全额减去先前分到的数。' }) }],
  ['领域服务的一步只是一句话、没有写种类（只提醒）：ds-1 加一步', '服9', FM, (d) => { svc(d, 'ds-1').steps.push('把算好的数交回去。') }, '提醒'],
  // 待定、留言
  ['待定的号写成了查询那种：ask-1 写成 q-9', '待1', PF, (d) => { ask(d, 'ask-1').id = 'q-9' }],
  ['待定没有问的话：去掉 ask-3 的 q', '待1', PF, (d) => { delete ask(d, 'ask-3').q }],
  ['业务方案写在了下面一层的目的上：g-1.1 也写了 work', '业1', SC, (d) => { goal(d, 'g-1.1').work = { lines: [] } }],
  ['业务方案有两条主线：ln-2 也改成主线', '业1', SC, (d) => { goal(d, 'g-1').work.lines[1].kind = '主线' }],
  ['线的种类不认识：ln-2 写成「分支」', '业1', SC, (d) => { goal(d, 'g-1').work.lines[1].kind = '分支' }],
  ['出错处理既没有 back 也没有 to：ln-2 的 back 拿掉', '业1', SC, (d) => { delete goal(d, 'g-1').work.lines[1].back }],
  ['线的角色和单角色操作流对不上：ln-1 的 roles 少了财务', '业1', SC, (d) => { goal(d, 'g-1').work.lines[0].roles = ['工作者', '照护伙伴'] }],
  ['判的动作没有写规矩：ra-4 的 rule 拿掉', '业1', SC, (d) => { delete (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-4') return a; throw new Error('样板里没有动作 ra-4') })().rule }],
  ['动作的种类不认识：ra-5 写成「录入」', '业1', SC, (d) => { (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-5') return a; throw new Error('样板里没有动作 ra-5') })().kind = '录入' }],
  ['动作的号写法不对：ra-5 写成 a5', '业1', SC, (d) => { (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-5') return a; throw new Error('样板里没有动作 ra-5') })().id = 'a5' }],
  ['出错处理岔出来的动作不在：ln-2 的 at 指到 ra-99', '业2', SC, (d) => { goal(d, 'g-1').work.lines[1].at = 'ra-99' }],
  ['去向指着树上没有的目的：ra-5 指到 g-9', '业2', SC, (d) => { (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-5') return a; throw new Error('样板里没有动作 ra-5') })().to = { goal: 'g-9' } }],
  ['去向指着步骤下面最小的一句：ra-5 指到 g-1.1.1.1', '业2', SC, (d) => { (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-5') return a; throw new Error('样板里没有动作 ra-5') })().to = { goal: 'g-1.1.1.1' } }],
  ['去向指着树上没有的约束：ra-4 指到 g-1.1/c9', '业2', SC, (d) => { (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-4') return a; throw new Error('样板里没有动作 ra-4') })().to = { constraint: 'g-1.1/c9' } }],
  ['去向指着的别的模块不在：ra-5 指到「没有的模块」', '业2', SC, (d) => { (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-5') return a; throw new Error('样板里没有动作 ra-5') })().to = { module: '没有的模块', goal: 'g-1' } }],
  ['去向写了 module 却指着自己这个模块：ra-5', '业2', SC, (d) => { (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-5') return a; throw new Error('样板里没有动作 ra-5') })().to = { module: SC, goal: 'g-1.1' } }],
  ['去向指着别的模块里没有的目的：ra-5 指到参与者档案的 g-99', '业2', SC, (d) => { (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-5') return a; throw new Error('样板里没有动作 ra-5') })().to = { module: PF, goal: 'g-99' } }],
  ['去向写了 module 没有写 goal：ra-5', '业2', SC, (d) => { (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-5') return a; throw new Error('样板里没有动作 ra-5') })().to = { module: PF } }],
  ['去向写了两种：ra-7 又写上 drop', '业2', SC, (d) => { (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-7') return a; throw new Error('样板里没有动作 ra-7') })().to.drop = '不要了' }],
  ['动作的 pending 指着没有的待定：ra-6 指到 ask-99', '业2', SC, (d) => { (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-6') return a; throw new Error('样板里没有动作 ra-6') })().pending = 'ask-99' }],
  ['一步没有哪个动作的去向对着它（只提醒）：ra-8 的去向改成系统替他办了', '业4', SC, (d) => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-8') { a.to = { system: '系统替他登记了' }; return } throw new Error('样板里没有动作 ra-8') }, '提醒'],
  ['系统状态转移写了，动作还没有去向：ra-5 的 to 拿掉', '业3', SC, (d) => { delete (() => { for (const l of goal(d, 'g-1').work.lines) for (const f of l.flows) for (const a of f.actions) if (a.id === 'ra-5') return a; throw new Error('样板里没有动作 ra-5') })().to }, '提醒'],
  ['待定指着业务方案里没有的动作：ask-23 指到 ra-99', '待2', SC, (d) => { ask(d, 'ask-23').about = { action: 'ra-99' } }],
  ['待定指着树上没有的目的：ask-2 的 about 指到 g-9', '待2', PF, (d) => { ask(d, 'ask-2').about = { goal: 'g-9' } }],
  ['待定一条指了两样：ask-4 的 about 又写上 goal', '待2', PF, (d) => { ask(d, 'ask-4').about.goal = 'g-1' }],
  ['待定指着的步骤号超出了：ask-6 指到 b-3 第 9 步', '待2', PF, (d) => { ask(d, 'ask-6').about.step = 9 }],
  ['待定指着成员上没有的属性：ask-5 指到「参与者档案-不存在的属性」', '待2', PF, (d) => { ask(d, 'ask-5').about.attr = '参与者档案-不存在的属性' }],
  ['待定指着这个模块里没有的成员：ask-9 的 about 改成指「参与者档案」（那是别的模块的成员）', '待2', FM, (d) => { ask(d, 'ask-9').about = { member: PF } }],
  ['目的上又写了 doubt：给 g-2.2 写上 doubt', '待3', FM, (d) => { goal(d, 'g-2.2').doubt = '每一笔扣款要不要留一条记录，还没有问过。' }],
  ['答案那一边的步骤上写了 doubt：给 b-3 第 1 步写上 doubt', '待3', PF, (d) => { beh(d, 'b-3').steps[0].doubt = '没签协议能不能分到资金还没有定。' }],
  ['待定的选项只有一个：ask-2 的 options 只留一个', '待4', PF, (d) => { ask(d, 'ask-2').options = ['是这个目的'] }],
  ['待定的偏向不是选项里的一个（只提醒）：ask-3 的 lean 改成「再想想」', '待5', PF, (d) => { ask(d, 'ask-3').lean = '再想想' }, '提醒'],
  ['答了的待定还留在文件里（只提醒）：给 ask-5 写上 answer', '待6', PF, (d) => { const a = ask(d, 'ask-5'); a.answer = '只是留一份底，不为哪一条目的'; a.answeredAt = '2026-11-30' }, '提醒'],
  ['待定问的话不是问句（只提醒）：ask-8 的 q 改成一句陈述', '待7', FM, (d) => { ask(d, 'ask-8').q = '分到的钱怎么分到各个账户，原料里没有写。' }, '提醒'],
  ['以后再想的写成了出错处理那一类：加一条 layer 是「出错处理」的', '待8', PF, (d) => { d['待定.json'].later = [{ id: 'later-1', layer: '支线', say: '照护伙伴在建档以后撤回这份档案。', about: { goal: 'g-1' }, source: '办法第三条' }, { id: 'later-2', layer: '出错处理', say: '建档没有成功以后怎么办。' }] }],
  ['以后再想的没有写是什么事：加一条没有 say 的', '待8', PF, (d) => { d['待定.json'].later = [{ id: 'later-1', layer: '体验增强' }] }],
  ['留言没有写那句话：加一份 留言.json，里面一条没有 text', '留1', PF, (d) => { d['留言.json'] = { comments: [{ id: 'cm-1', about: { goal: 'g-1' }, at: '2026-12-02 10:00' }] } }],
  ['留言指着的那一处找不到了（只提醒）：加一条指着 g-99 的留言', '留2', PF, (d) => { d['留言.json'] = { comments: [{ id: 'cm-1', about: { goal: 'g-99' }, text: '这一句要改。', at: '2026-12-02 10:00' }] } }, '提醒'],
  ['留言指整个模块还写着 topic（只提醒）', '留2', PF, (d) => { d['留言.json'] = { comments: [{ id: 'cm-1', about: { topic: true }, text: '整个都要再看。', at: '2026-12-02 10:00' }] } }, '提醒'],
  // 测试、出处
  ['测试没有写结果：去掉 c-1/t1 的 then', '测1', PF, (d) => { delete feat(d, 'c-1').tests[0].then }],
  ['测试守的约束不存在：c-1/t1 的 guards 改成 g-9/c9', '测2', PF, (d) => { feat(d, 'c-1').tests[0].guards = 'g-9/c9' }],
  ['行为上的测试守的约束这个模块里没有：b-7/t1 的 guards 改成 g-9/c9', '测2', FM, (d) => { beh(d, 'b-7').tests[0].guards = 'g-9/c9' }],
  ['出处写到了答案那一边：给命令 c-1 写上 source', '出1', PF, (d) => { feat(d, 'c-1').source = '手册第 3 节' }],
  // 系统这一级：全局图、共享内核的概念文件
  ['全局图的 modules 不是数组', '图1', PF, (d, S) => { S.map.modules = {} }],
  ['全局图上一个模块没有写 id', '图1', PF, (d, S) => { delete S.map.modules.find((x) => x.id === '系统名录').id }],
  ['全局图上两个模块的 id 一样', '图1', PF, (d, S) => { S.map.modules.find((x) => x.id === '系统名录').id = '评估与分资金' }],
  ['全局图上还写着 topics、没有 modules', '图1', PF, (d, S) => { S.map.topics = S.map.modules; delete S.map.modules }],
  ['全局图的一条线一头不是图上的模块', '图2', PF, (d, S) => { S.map.edges.push({ from: PF, to: '没有的模块', label: 'x' }) }],
  ['全局图的一条线没有写 to', '图2', PF, (d, S) => { S.map.edges.push({ from: PF, label: 'x' }) }],
  ['角色表的 roles 不是数组', '角1', PF, (d, S) => { S.roles = { roles: {} } }],
  ['角色表里一个角色没有写他是谁', '角1', PF, (d, S) => { delete S.roles.roles[0].who }],
  ['角色表里一个角色没有写用不用这个系统', '角1', PF, (d, S) => { delete S.roles.roles[0].uses }],
  ['角色表里一个角色没有写出处', '角1', PF, (d, S) => { delete S.roles.roles[0].source }],
  ['角色表里两个角色同名', '角1', PF, (d, S) => { S.roles.roles.push({ ...S.roles.roles[0] }) }],
  ['权限表里许的一个角色不在角色表里（只提醒）：角色表去掉头一个角色', '角2', FM, (d, S) => { S.roles.roles = S.roles.roles.filter((r) => r.name !== '财务') }, '提醒'],
  ['全局图的 externals 不是数组', '图7', PF, (d, S) => { S.map.externals = {} }],
  ['全局图上外面的系统和一个模块重名', '图7', PF, (d, S) => { S.map.externals = [{ id: PF, x: 3, y: 0, say: 'x' }] }],
  ['全局图的一条线两头都是外面的系统', '图2', PF, (d, S) => { S.map.externals = [{ id: '甲系统', x: 3, y: 0, say: 'x' }, { id: '乙系统', x: 3, y: 1, say: 'x' }]; S.map.edges.push({ from: '甲系统', to: '乙系统', label: 'x' }) }],
  ['全局图写了 externals，命令里一步外部命令指着的外面的系统不在里面（只提醒）', '图8', PF, (d, S) => { S.map.externals = [{ id: '甲系统', x: 3, y: 0, say: 'x' }]; feat(d, 'c-1').steps.push({ kind: '外部命令', ref: { module: '乙系统', title: '记一笔' } }) }, '提醒'],
  ['全局图写了 externals，一个响应听的外面的系统不在里面（只提醒）', '图8', SC, (d) => { addFarHandler(d); d['应用层.json'].handlers.at(-1).listen = { module: '乙系统', title: '出了一件事' } }, '提醒'],
  ['模块文件夹的名字不是全局图上的一个 id：图上把「参与者档案」改个名字', '图3', PF, (d, S) => { S.map.modules.find((x) => x.id === PF).id = '老人的档案'; S.map.edges = [] }],
  ['全局图上一个模块的 members 里列着已经写出成员文件的成员（只提醒）：图上「她名下的钱」写上「基金账户」', '图4', FM, (d, S) => { S.map.modules.find((y) => y.id === FM).members = ['基金账户'] }, '提醒'],
  ['写了文件夹的模块，全局图上的 members 不是一列名字', '图1', FM, (d, S) => { S.map.modules.find((y) => y.id === FM).members = '预算调整单' }],
  ['只留了框的模块没有写 members', '图1', PF, (d, S) => { delete S.map.modules.find((x) => x.id === '系统名录').members }],
  ['全局图没有写背景（只提醒）', '图6', PF, (d, S) => { delete S.map.background }, '提醒'],
  ['共享内核的概念文件 concepts 不是数组', '核1', PF, (d, S) => { S.kernel = { concepts: {} } }],
  ['共享内核的概念的一条规则写成了对象却没有 error', '核1', PF, (d, S) => { S.kernel.concepts[0].rules = [{ rule: '编号不能是空的。' }] }],
  ['共享内核的概念的两条规则报同一个错误', '核1', PF, (d, S) => { S.kernel.concepts[0].rules = [{ rule: '甲。', error: '不对' }, { rule: '乙。', error: '不对' }] }],
  ['共享内核的概念的一条测试没有写 then', '核1', PF, (d, S) => { S.kernel.concepts[0].tests = [{ id: 'kt-1', given: 'x', when: 'y' }] }],
  ['共享内核的概念的两条测试同号', '核1', PF, (d, S) => { S.kernel.concepts[0].tests = [{ id: 'kt-1', given: 'x', when: 'y', then: 'z' }, { id: 'kt-1', given: 'x', when: 'y', then: 'z' }] }],
  ['共享内核的一个概念没有名字', '核1', PF, (d, S) => { S.kernel.concepts.push({ note: '没有名字的。', attrs: [] }) }],
  ['共享内核里两个概念同名', '核1', PF, (d, S) => { S.kernel.concepts.push({ ...S.kernel.concepts[0] }) }],
  ['共享内核的概念和一个成员重名：加一个叫「基金账户」的概念', '核2', PF, (d, S) => { S.kernel.concepts.push({ name: '基金账户', note: '重名的。', attrs: [{ name: '编号' }] }) }],
]
for (const [what, code, m, mutate, level] of CASES) {
  const name = '模块「' + m + '」：' + what + '〔' + code + '〕'
  let res, base
  try { base = new Set(checkT(loadS(m)).warns.map(textOf)); const d = loadS(m), S = sysOf(); mutate(d, S); res = checkT(d, S) } catch (e) { check(name, false, String(e && e.stack)); continue }
  const fresh = res.warns.filter((w) => !base.has(textOf(w)))
  const hits = level === '提醒' ? fresh : res.errs
  check(name, hits.some((e) => e.code === code) && !res.errs.some((e) => e.code === '脚本'), '该由 ' + code + ' 查出来。报的是：\n' + [...res.errs, ...fresh].map((e) => '〔' + e.code + '〕' + textOf(e)).join('\n'))
}
// tools/check-module.js 查的每一条，至少有一种改坏了能查出来的测试；登记是错的用例看的是错，登记是提醒的用例看的是提醒。「脚本」那一条是核对脚本自己出错时才报的，靠改坏数据测不到，不算在里面
{
  const tested = new Map(); for (const c of CASES) (tested.get(c[1]) ?? tested.set(c[1], new Set()).get(c[1])).add(c[4] === '提醒' ? '提醒' : '错')
  const missing = CHECKS.filter((c) => c[0] !== '脚本' && !tested.get(c[0])?.has(c[2])).map((c) => c[0])
  check('tools/check-module.js 查的每一条都有反面的测试', missing.length === 0, '这几条还没有：' + missing.join('、'))
  const unknown = [...tested.keys()].filter((k) => !CHECKS.some((c) => c[0] === k))
  check('用例里写的号都是 tools/check-module.js 里有的', unknown.length === 0, unknown.join('、'))
}
// 下面是不该报的几种
const errsOf = (res) => res.errs.map((e) => '〔' + e.code + '〕' + textOf(e)).join('\n')
{
  // 全局图上列着打算归这个模块、还没有写出成员文件的成员：不报错，也不提醒
  const base = checkT(loadS(FM)), d = loadS(FM), S = sysOf(); S.map.modules.find((y) => y.id === FM).members = ['预算调整单']
  const res = checkT(d, S)
  check('全局图上一个写了文件夹的模块列着还没有写出成员文件的成员：不报错，不提图4', res.errs.length === 0 && !res.warns.some((w) => w.code === '图4') && res.warns.length === base.warns.length, errsOf(res))
}
{
  // 段都起了名字、名字各不相同：不提树10；只列了的事项不查树1、树2、答1，不报错
  const res = checkT(loadS(SC))
  check('服务与申报：三段都起了名字、各不相同，不提树10', !res.warns.some((w) => w.code === '树10') && !res.errs.length, res.warns.filter((w) => w.code === '树10').map(textOf).join('\n'))
  const d2 = loadS(PF); d2['问题空间解构.json'].goals.push({ id: 'g-4', name: '挂失', desc: '老人的卡丢了，能先停掉。', scene: '王阿姨的卡丢了……因此要求：卡丢了能先停掉。' })
  const res2 = checkT(d2)
  check('只列了的事项没有子目的、没有 addressed、mapping 里没有它：不报错，只有一句树11', res2.errs.length === 0 && res2.warns.filter((w) => w.code === '树11').length === 1, errsOf(res2))
  const d3 = loadS(PF); d3['问题空间解构.json'].goals.push({ id: 'g-4', name: '挂失', desc: '老人的卡丢了，能先停掉。', scene: '……', addressed: 'flow' })
  check('写了 addressed 的事项不算只列了，照常查（没有子目的报错）', checkT(d3).errs.length > 0 && !checkT(d3).warns.some((w) => w.code === '树11'))
}
{
  // who 写成一列：每一个角色都在权限表那一行许的角色里，不报错；只在一列里出现的角色也算树上有的，模块.json 的 intro.roles 写它不提醒
  const base = checkT(loadS(SC))
  const d = loadS(SC); perm(d, 'c-5').roles = ['照护伙伴', '护士']; goal(d, 'g-2.1').who = ['照护伙伴', '护士']; d['模块.json'].intro.roles.push({ who: '护士', says: '来这里留下照护管理的记录。' })
  const res = checkT(d)
  check('who 写成一列、每一个都在权限表那一行许的角色里，不报错', res.errs.length === 0, errsOf(res))
  check('只在 who 的一列里出现的角色也算树上有的，intro.roles 写它不提醒', !res.warns.some((w) => w.code !== '角2' && textOf(w).includes('护士')) && res.warns.filter((w) => w.code !== '角2').length === base.warns.length, res.warns.map((e) => '〔' + e.code + '〕' + textOf(e)).join('\n'))
  const d1 = loadS(SC); goal(d1, 'g-2.1').who = ['照护伙伴']
  check('who 写成只有一个角色的一列，和写一个角色一样不报错', checkT(d1).errs.length === 0, errsOf(checkT(d1)))
  const d4 = loadS(PF); perm(d4, 'c-1').roles = ['照护伙伴', '财务']
  check('多许一个角色只改权限表、不改树：c-1 那一行加上财务，不报错', checkT(d4).errs.length === 0, errsOf(checkT(d4)))
}
{
  // 只给别的模块调用的：命令排在路线上、不写 who，不报路1、路2（样板的 g-4.1 就是）；查询标了 exposed、树上没有一句对着它，不报动2（样板的 q-6、q-3 就是）
  const res = checkT(loadS(FM))
  check('只给别的模块调用的命令排在路线上、不写 who，不报路1、路2；只给别的模块用的查询不用上树，不报动2', !res.errs.some((e) => ['路1', '路2', '动2'].includes(e.code)) && !goal(loadS(FM), 'g-4.1').who, errsOf(res))
  // 指着只留了框的模块、别的上下文、外面的系统的：那边有没有这个名字不查
  const d = loadS(PF); attr(d, PF, '决定通知书').to = { module: '评估与分资金', title: '图上没有列的成员' }; feat(d, 'c-3').steps[3].ref = { module: '聊天 app', title: '随便一条命令' }
  const base = checkT(loadS(PF)), res2 = checkT(d)
  check('指着只留了框的模块的成员、外面的系统的命令：那边有没有不查，不多报', res2.errs.length === 0 && res2.warns.length === base.warns.length, errsOf(res2) + res2.warns.map((e) => '〔' + e.code + '〕' + textOf(e)).join('\n'))
  // 两个模块里有同一个号（b-9、c-1、q-6、g-1……样板里就是）：不算重
  check('两个模块里同一个号是两样东西：不报号2', !checkT(loadS(SC)).errs.some((e) => e.code === '号2'))
  // 没有共享内核的概念文件、也没有属性写 kernel：不报
  const d5 = loadS(FM), S5 = sysOf(); S5.kernel = null; for (const m2 of [PF, SC]) for (const x of S5.other(m2)['成员.json'].members) for (const a of x.attrs) delete a.kernel
  check('没有共享内核的概念文件、也没有属性写 kernel：不报错', checkT(d5, S5).errs.length === 0, errsOf(checkT(d5, S5)))
}
{
  // 路线上一句 none 下面只剩一条路（另一句停在值上）：不是分路，不要 when
  const d = loadS(SC), fork = goal(d, 'g-1.1'), way2 = goal(d, 'g-1.1.2')
  fork['sub-goals'] = fork['sub-goals'].filter((k) => k !== way2)
  fork['sub-goals'].push({ id: 'g-1.1.3', desc: '每一次服务记下的数量查得到。', stop: '一个成员的属性记得下：记在服务记录上。', made: '推出来的' })
  delete goal(d, 'g-1.1.1').when
  const res = checkT(d)
  check('路线上一句 none 下面只剩一条路，不报路4', !res.errs.some((e) => e.code === '路4'), errsOf(res))
}
{
  // 路线上一句 none 下面只剩一条路（另一句对着一个只由行为调用的查询的行为）：也不是分路，不要 when
  const d = loadS(SC), fork = goal(d, 'g-1.1'), way2 = goal(d, 'g-1.1.2'), mb = member(d, '服务记录'), host = beh(d, 'b-9')
  fork['sub-goals'] = fork['sub-goals'].filter((k) => k !== way2)
  mb.behaviors.push({ id: 'b-92', name: '判一下', kind: '查询的行为', in: [], reads: ['数量'], steps: ['照数量判一下。'], returns: '判出来的结果。' })
  host.steps.push({ kind: '调用行为', ref: 'b-92' })
  fork['sub-goals'].push({ id: 'g-1.1.3', desc: '判得出这一次的数量怎么样。', stop: '一个成员的行为办得成：它自己判得了。', made: '推出来的' })
  d['mapping.json'].mapping.goals.push({ goal: 'g-1.1.3', action: { kind: '查询的行为', ref: 'b-92' }, fact: ['服务记录-数量'] })
  delete goal(d, 'g-1.1.1').when
  const res = checkT(d)
  check('路线上一句 none 下面另一句对着只由行为调用的查询的行为，只剩一条路，不报路4', !res.errs.some((e) => e.code === '路4'), errsOf(res))
}

// —— 装着的东西的状态变化（effects.states）〔行5〕 ——
{
  // 找样板里一个有装着的东西的成员和它的一个修改的行为；给装着的那样东西添一栏状态
  const pick = () => { for (const m of [PF, FM, SC]) { const dir = path.join(P, MA(m), '答案/领域核心'); for (const fn of fs.readdirSync(dir).filter(layout.isMemberFile)) { const d = readAbs(path.join(dir, fn)); const ch = (d.children ?? []).find((c) => c.kind === '实体') ?? (d.children ?? [])[0]; const b = (d.behaviors ?? []).find((x) => x.kind === '修改的行为' && x.effects); if (ch && b) return { rel: MA(m) + '答案/领域核心/' + fn, ch: ch.name, b: b.id } } } return null }
  clean()
  const K = pick()
  check('样板里有一个带着装着的东西、有修改的行为的成员（下面几条要用）', !!K)
  const setup = (states) => edit(K.rel, (d) => { d.children.find((c) => c.name === K.ch).attrs.push({ name: '办理状态', class: '状态', values: ['待办', '办完'], note: '这一样办到哪一步了。' }); d.behaviors.find((x) => x.id === K.b).effects.states = states })
  clean(); setup([{ of: K.ch, from: '待办', to: '办完' }]); r = run()
  check('副作用里写了装着的东西的状态变化，写得对：不报行5', r.code === 0 && !r.out.includes('〔行5〕'), r.out)
  broken('states 的 of 不是这个成员装着的东西：报错', () => setup([{ of: '没有这一样', to: '办完' }]), '不是', '装着的东西', '〔行5〕')
  broken('states 的 to 不是装着的那样东西状态那一栏的取值：报错', () => setup([{ of: K.ch, from: '待办', to: '飞了' }]), '「飞了」', '不是它状态那一栏的取值', '〔行5〕')
  broken('states 的一项没有写 of：报错', () => setup([{ to: '办完' }]), '没有写 of', '〔行5〕')
}

// —— 外部命令排在最后、一条里最多一步〔步13〕〔步14〕 ——
{
  const app = MA(PF) + '答案/应用层.json'
  const ext = () => ({ kind: '外部命令', ref: { module: FM, title: '不存在的一条命令' } })
  clean(); edit(app, (d) => { d.commands[0].steps.unshift(ext()) }); r = run()
  check('外部命令后面还有别的步骤：提醒〔步13〕', r.out.includes('〔步13〕') && r.out.includes('还不是发出事件'), r.out)
  clean(); edit(app, (d) => { d.commands[0].steps.push(ext(), ext()) }); r = run()
  check('一条命令里两步外部命令：提醒〔步14〕', r.out.includes('〔步14〕') && r.out.includes('2 步外部命令'), r.out)
  clean(); r = run()
  check('样板里没有这两种：不提醒', !r.out.includes('〔步13〕') && !r.out.includes('〔步14〕'), r.out)
}

// —— 事件、错误的名字一个系统里不重〔名1〕 ——
{
  const answerFiles = (m) => { const out = [], walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.json')) out.push(p) } }; walk(path.join(P, MA(m), '答案')); return out }
  const firstCheck = (x) => { if (Array.isArray(x)) { for (const y of x) { const r = firstCheck(y); if (r) return r } } else if (x && typeof x === 'object') { if (x.kind === '规则的检查' && typeof x.error === 'string' && x.error.trim()) return x; for (const y of Object.values(x)) { const r = firstCheck(y); if (r) return r } } return null }
  const withEvents = () => [PF, FM, SC].filter((m) => fs.existsSync(path.join(P, MA(m), '答案/领域核心/事件.json')))
  clean()
  const evMods = withEvents()
  check('样板里至少有两个模块有领域核心的事件、有规则的检查（下面两条要用）', evMods.length >= 2 && [PF, FM, SC].filter((m) => answerFiles(m).some((p) => firstCheck(readAbs(p)))).length >= 2)
  broken('两个模块各有一个同名的事件：报错，说是哪两个模块、哪个名字', () => { const [a, b] = withEvents(); const name = read(MA(a) + '答案/领域核心/事件.json').events[0].name; edit(MA(b) + '答案/领域核心/事件.json', (d) => { d.events[0].name = name }) }, '各有一个事件叫', '一个系统里事件的名字不重', '〔名1〕')
  broken('两个模块各有一个同名的错误：报错', () => { const ms = [PF, FM, SC].filter((m) => answerFiles(m).some((p) => firstCheck(readAbs(p)))); const pa = answerFiles(ms[0]).find((p) => firstCheck(readAbs(p))), pb = answerFiles(ms[1]).find((p) => firstCheck(readAbs(p))); const da = readAbs(pa), name = firstCheck(da).error; const db = readAbs(pb); firstCheck(db).error = name; fs.writeFileSync(pb, JSON.stringify(db, null, 2)) }, '各有一个错误叫', '一个系统里错误的名字不重', '〔名1〕')
}

fs.rmSync(P, { recursive: true, force: true })
if (fails.length) { for (const f of fails) console.log('✗ ' + f); console.log(`${n} 条，${fails.length} 条不过`); process.exit(1) }
console.log(`${n} 条，全过`)
