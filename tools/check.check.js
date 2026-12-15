// tools/check.js 的检查：先起一个干净的小项目，应该一处毛病都查不出；再一次弄坏一处，看它说不说得出是哪一处。
// 用法：node tools/check.check.js   （全过退出码 0；有不过的列出来、退出码 1）
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { copyDir } = require('../lib/copy.js')   // 不用 fs.cpSync：Windows 上有的 node 版本拿它复制带中文的路径会直接退出
const { spawnSync } = require('node:child_process')

const P = fs.mkdtempSync(path.join(os.tmpdir(), 'check-check-'))
const write = (rel, data) => { const p = path.join(P, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data, null, 2)) }
const read = (rel) => JSON.parse(fs.readFileSync(path.join(P, rel), 'utf8'))
const edit = (rel, fn) => { const d = read(rel); fn(d); write(rel, d) }
const run = (...args) => { const r = spawnSync(process.execPath, [path.join(__dirname, 'check.js'), P, ...args], { encoding: 'utf8' }); return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') } }

const A = '上下文/后台/', B = '上下文/手机/'
// 新写法的主题（2026-12-14 起问题和答案分开，见 lib/layout.js）：问题/<主题>/ 四个文件，答案/应用层/<主题>.json，成员和领域服务在 答案/领域核心/。
// 干净的小项目里放在后台的 g1 下面，内容抄 sample 里的样板主题 g2；手机那个上下文的 m1 也抄一份，给界面指到别的主题、别的上下文时用
const layout = require('../lib/layout.js')
const T1 = A + '业务/问题/g1/', T2 = B + '业务/问题/m1/', GM_A = A + '业务/问题/全局图.json', GM_B = B + '业务/问题/全局图.json'
// 名字文件两份（一个上下文一个模块）：领域核心那一份（模块、成员、领域服务、端口）、主题那一份（主题的文件夹、事项、段、命令和查询、事件、应用层的错误）
const NAMES_SRC = path.join(__dirname, '..', 'sample', '上下文', '样例系统', '模型', 'g2', '名字.json'), CORE_SRC = path.join(__dirname, '..', 'sample', '上下文', '样例系统', '模型', '领域核心', '名字.json')
const CN = A + '模型/领域核心/名字.json', TN = A + '模型/g1/名字.json'
const THEME_FILES = ['主题.json', '问题空间解构.json', '应用层.json', '成员.json', 'mapping.json', '待定.json']
const SAMPLE_BIZ = path.join(__dirname, '..', 'sample', '上下文', '样例系统', '业务')
// 样板主题合成六样（键是原来的六个文件名，成员.json 是 { members, services }），照工作台合的那一份（lib/project.js 的 themes()）：
// 成员、领域服务只放这个主题用到的，成员上的行为也只留这个主题用到的；指着没放进来的成员的栏，改写成指着用它的那个主题 { topic, title }。这样一个主题单拿出来也是齐的
function sampleTheme(t) {
  const all = require('../lib/project.js').themes(SAMPLE_BIZ), th = all.find((x) => x.topic === t), d = JSON.parse(JSON.stringify(th.data))
  const used = layout.usedBy(d, th.core), names = new Set(d.members.map((m) => m.name))
  const ownerOf = (name) => all.find((x) => x.topic !== t && x.data.members.some((m) => m.name === name))?.data.title ?? '别的主题'
  const fixTo = (a) => { if (a?.to?.member && !names.has(a.to.member)) a.to = { topic: ownerOf(a.to.member), title: a.to.member } }
  const members = d.members.map((m) => ({ ...m, behaviors: m.behaviors.filter((b) => used.behaviors.has(b.id)) }))
  for (const m of members) { for (const a of m.attrs ?? []) fixTo(a); for (const c of m.children ?? []) for (const a of c.attrs ?? []) fixTo(a) }
  const pick = (keys) => Object.fromEntries(keys.filter((k) => k in d).map((k) => [k, d[k]]))
  return { '主题.json': pick(['title', 'note', 'summary', 'intro']), '问题空间解构.json': pick(['goals']), '应用层.json': { ...pick(['commands', 'queries', 'handlers', 'scheduled-sys-jobs']), events: (d.events ?? []).filter((e) => !e.core) },
    '成员.json': { members, services: d.services, events: (d.events ?? []).filter((e) => e.core).map(({ core, by, ...e }) => e) }, 'mapping.json': { mapping: d.mapping }, '待定.json': { asks: d.asks },
    // 权限表里这个主题的那几行（不带 topic，写的时候 lib/layout.js 的 splitBundle 照写进去的主题号补上）
    '权限.json': { items: d.perm ?? [] } }
}
// 六样写成新摆法：biz 是 <上下文>/业务/ 的相对路径；领域核心里已经有的成员合在一起（行为照号、属性和装着的照名字，已有的不动），领域服务照号合
function writeBundle(biz, topic, bundle) {
  for (const [rel, data] of Object.entries(layout.splitBundle(topic, bundle))) {
    const p = path.join(P, biz, rel)
    if (fs.existsSync(p) && rel.startsWith(layout.A)) {
      const old = JSON.parse(fs.readFileSync(p, 'utf8')), byKey = (a, b, k) => [...(a ?? []), ...(b ?? []).filter((x) => !(a ?? []).some((y) => y?.[k] === x?.[k]))]
      if ('services' in data) write(path.join(biz, rel), { services: byKey(old.services, data.services, 'id') })
      else if ('items' in data) write(path.join(biz, rel), { ...old, items: [...(old.items ?? []), ...data.items.filter((x) => !(old.items ?? []).some((y) => y?.topic === x.topic && y?.id === x.id))] })
      else if ('events' in data) write(path.join(biz, rel), { events: byKey(old.events, data.events, 'id') })
      else write(path.join(biz, rel), { ...old, attrs: byKey(old.attrs, data.attrs, 'name'), children: byKey(old.children, data.children, 'name'), behaviors: byKey(old.behaviors, data.behaviors, 'id') })
    } else write(path.join(biz, rel), data)
  }
}
function clean() {
  fs.rmSync(P, { recursive: true, force: true })
  write('项目.json', { name: '检查用', contexts: [{ id: 'c1', name: '后台' }, { id: 'c2', name: '手机' }], kernel: { concepts: [] } })
  write('现场.json', { now: [], waiting: [] })
  // 界面：一个派活的单位一份。后台 g1 的事项 g-1（没有分段，整个事项是一个派活的单位）：一屏对着树上写了谁来办的一步（写目的号），一屏对着这个事项用到的一条命令，
  // 最后一步指到手机 m1 的事项 g-3 那一份里的一屏；手机 m1 的 g-3 那一份，一屏对着一条查询
  write(A + '界面/g1/g-1.json', { topic: 'g1', goal: 'g-1', views: [{ who: '照护伙伴', screens: [
    { id: 'a', title: '填表', file: 'a.html', step: 'g-1.1', shows: [], does: [{ act: '保存', to: 'b' }], asks: [{ id: 'a-1', q: '放几栏？' }] },
    { id: 'b', title: '存好了', step: 'c-3', shows: [], does: [{ act: '去看协议', to: '手机/m1/g-3/x' }, { act: '完', to: '完' }] }] }] })
  write(A + '界面/g1/g-1/a.html', '<input data-ask="a-1">')
  write(A + '界面/g1/g-1/b.html', '<p>好了</p>')
  write(B + '界面/m1/g-3.json', { topic: 'm1', goal: 'g-3', views: [{ who: '照护伙伴', screens: [{ id: 'x', title: '看协议', step: 'q-2', shows: [], does: [] }] }] })
  write(B + '界面/m1/g-3/x.html', '<p>看协议</p>')
  // 架构：g1 抄了样板主题，英文名也抄样板的两份；对照里一个文件认成了领域核心里的基金账户（写了 has：类里的属性和方法各认到哪一样），一个是不看的
  // 抄来的 g1 只带着它用到的行为（申报行只有 b-17），领域核心那一份名字文件里别的主题用的那几个行为、它们的错误跟着拿掉
  const core = JSON.parse(fs.readFileSync(CORE_SRC, 'utf8')), names = JSON.parse(fs.readFileSync(NAMES_SRC, 'utf8')), mine = sampleTheme('g2')['成员.json'].members
  for (const [name, v] of Object.entries(core.members)) {
    const m = mine.find((x) => x.name === name); if (!m) continue
    const ids = new Set(m.behaviors.map((b) => b.id)), errs = new Set(m.behaviors.flatMap((b) => (b.steps ?? []).map((x) => x?.error).filter(Boolean)))
    v.behaviors = Object.fromEntries(Object.entries(v.behaviors ?? {}).filter(([k]) => ids.has(k))); v.errors = Object.fromEntries(Object.entries(v.errors ?? {}).filter(([k]) => errs.has(k)))
  }
  write(CN, core); write(TN, names)
  write(A + '代码/对照.json', { base: '../packages', files: [{ path: 'backend/src/fund-account.ts', is: [{ topic: '领域核心', name: 'FundAccount' }], has: { attrs: [{ code: 'serviceType', is: '服务类型' }, { code: 'balance', is: '余额' }], methods: [{ code: 'deduct', is: 'b-7' }] } }, { path: 'backend/src/app.ts', infra: true }] })
  // 业务：两个主题，g2 分了两个子主题
  write(GM_A, { background: '银行替人存钱，存了多少、取了多少都要记得清', topics: [{ id: 'g1', title: '开户', x: 0, y: 0, does: [], concepts: [] }, { id: 'g2', title: '记账', x: 1, y: 0, does: [], concepts: [] }], edges: [] })
  write(A + '业务/概念/g2.json', { topic: 'g2', title: '记账', subs: [{ id: 'g2-1', title: '入账', x: 0, y: 0 }, { id: 'g2-2', title: '对账', x: 1, y: 0 }], edges: [{ from: 'g2-1', to: 'g2-2', label: 'x' }] })
  write(A + '业务/概念/g2/g2-1.json', { topic: 'g2', sub: 'g2-1', title: '入账', concepts: [], external: [], edges: [] })
  write(A + '业务/概念/g2/g2-2.json', { topic: 'g2', sub: 'g2-2', title: '对账', concepts: [], external: [], edges: [] })
  // 后台的 g1、手机的 m1 都是新写法的主题，抄 sample 里样板主题 g2 合成的六样
  const g2 = sampleTheme('g2')
  writeBundle(A + '业务/', 'g1', g2); writeBundle(B + '业务/', 'm1', g2)
  write(GM_B, { background: '用的人要先登录才能聊天', topics: [{ id: 'm1', title: '登录' }], edges: [] })
  write('原料/坏的.json', '{ 这不是 JSON')   // 原料不看
}

const fails = []
let n = 0
// 干净的项目也有的提醒：抄来的样板 g2 的 c-1 第 2 步是命令里的一步规则的检查，只提醒〔步11〕，后台的 g1、手机的 m1 各一句。BASE 是只查后台时的那一句
const BASE = 1, ALL = 2
const W = (n, base = ALL) => '0 处错，' + (n + base) + ' 处提醒'
const quiet = (r, base = ALL) => r.code === 0 && r.out.includes(W(0, base)) && r.out.split('\n').filter((l) => l.includes('提醒：')).every((l) => l.includes('〔步11〕'))
function check(name, ok, detail) { n++; if (!ok) fails.push(name + (detail ? '\n    ' + String(detail).trim().split('\n').join('\n    ') : '')) }
// 弄坏一处，输出里要有这几个字，退出码 1
function broken(name, breakIt, ...words) {
  clean(); breakIt()
  const r = run()
  check(name, r.code === 1 && words.every((w) => r.out.includes(w)), r.out)
}

clean()
let r = run()
check('干净的项目：没有错，退出码 0，提醒只有抄来的样板里命令的一步规则的检查〔步11〕（原料里的不看；指到别的上下文的主题、连着写的几屏都认）', quiet(r), r.out)
r = run('不存在')
check('上下文名写错了就说有哪几个', r.code === 1 && r.out.includes('后台'), r.out)
r = spawnSync(process.execPath, [path.join(__dirname, 'check.js'), path.join(P, '上下文')], { encoding: 'utf8' })
check('给的不是工作区就说用法', r.status === 1 && (r.stderr ?? '').includes('用法'))

// —— 界面：新写法一个派活的单位一份 界面/<主题>/<号>.json ——
const UI1 = A + '界面/g1/g-1.json'
broken('JSON 读不出', () => write(UI1, '{ "topic": '), 'JSON 读不出', 'g-1.json')
broken('屏的小样文件不在', () => fs.rmSync(path.join(P, A, '界面/g1/g-1/b.html')), '屏 b 的小样文件不在')
broken('does 的 to 指不到屏', () => edit(UI1, (d) => d.views[0].screens[0].does[0].to = 'zz'), '指到的屏 zz')
broken('小样放在不是主题的文件夹里', () => { copyDir(path.join(P, A, '界面/g1'), path.join(P, A, '界面/g9')) }, '界面/g9/ 这个文件夹的名字不是照新结构写的主题')
broken('topic 和文件夹名对不上', () => edit(UI1, (d) => d.topic = 'g2'), 'topic 要写主题号 g1（和文件夹名一样），写的是 "g2"')
broken('goal 和文件名对不上', () => edit(UI1, (d) => d.goal = 'g-2'), 'goal 要写这一份对着的派活的单位的号 g-1（和文件名一样），写的是 "g-2"')
broken('文件名的号不是一个派活的单位', () => { fs.renameSync(path.join(P, UI1), path.join(P, A, '界面/g1/g-1.1.json')); fs.renameSync(path.join(P, A, '界面/g1/g-1'), path.join(P, A, '界面/g1/g-1.1')); edit(A + '界面/g1/g-1.1.json', (d) => d.goal = 'g-1.1') }, 'g-1.1 不是主题 g1 里的一个派活的单位', 'g-1「参与者建档与资金分配登记」')
broken('几个视角之间屏号重了', () => edit(UI1, (d) => d.views.push({ who: '财务', screens: [{ id: 'a', title: '又一个填表', file: 'a.html' }] })), '屏号重复：a（几个视角之间也不能重）')
broken('step 写的目的不是树上有人办的一步', () => edit(UI1, (d) => d.views[0].screens[0].step = 'g-1.1.1'), '屏 a 对着的 g-1.1.1：主题 g1 的树上这一句没有写谁来办（who）')
broken('step 写的目的树上没有', () => edit(UI1, (d) => d.views[0].screens[0].step = 'g-9.1'), '屏 a 对着的 g-9.1：主题 g1 的树上没有这一句目的')
broken('step 写的目的不在这个派活的单位下面', () => edit(UI1, (d) => d.views[0].screens[0].step = 'g-3.1'), '屏 a 对着的 g-3.1 不在这个派活的单位（g-1「参与者建档与资金分配登记」）下面')
broken('step 写的命令这个主题里没有', () => edit(UI1, (d) => d.views[0].screens[1].step = 'c-99'), '屏 b 对着的「c-99」：主题 g1 里没有这个号的命令或者查询')
broken('step 带了主题号', () => edit(UI1, (d) => d.views[0].screens[0].step = 'g1/c-3'), '只写号，不带主题号')
broken('小样里标的问题不在 asks 里', () => edit(UI1, (d) => d.views[0].screens[0].asks = []), 'data-ask="a-1"')
broken('to 指到别的小样，写的段数不对', () => edit(UI1, (d) => d.views[0].screens[1].does[0].to = '手机/m1'), '别的小样写成 <上下文>/<主题>/<号>')
broken('to 指到项目里没有的上下文', () => edit(UI1, (d) => d.views[0].screens[1].does[0].to = '网页/m1/g-3'), '项目里没有上下文「网页」')
broken('to 指到那个上下文里没有的主题', () => edit(UI1, (d) => d.views[0].screens[1].does[0].to = '手机/m9/g-3'), '上下文「手机」的 业务/问题/ 下没有照新结构写的主题 m9')
broken('to 指到不是派活的单位的号', () => edit(UI1, (d) => d.views[0].screens[1].does[0].to = '手机/m1/g-3.1'), '主题 m1 的树上没有这个派活的单位 g-3.1')
broken('to 指到那一份里没有的屏', () => edit(UI1, (d) => d.views[0].screens[1].does[0].to = '手机/m1/g-3/zz'), '那一份小样里没有屏 zz')
clean(); edit(UI1, (d) => d.views[0].screens[1].does[0].to = '手机/m1/g-2')
r = run()
check('界面：to 指到别的派活的单位、那一段的小样还没有出：只提醒', r.code === 0 && r.out.includes('那一段的小样还没有出') && r.out.includes(W(1)), r.out)
clean(); edit(UI1, (d) => d.views[0].screens[1].step = 'c-2')
r = run()
check('界面：step 写的命令这个主题里有，可这个派活的单位下面没有哪一步用到它：只提醒', r.code === 0 && r.out.includes('屏 b 对着的「c-2」：这个派活的单位（g-1「参与者建档与资金分配登记」）下面没有哪一步用到它') && r.out.includes(W(1)), r.out)
clean(); edit(UI1, (d) => d.views[0].screens[0].step = 'q-1')
r = run()
check('界面：屏对着一条查询、这个派活的单位用到的命令里有一步用这条查询：不提', quiet(r), r.out)
clean(); edit(UI1, (d) => { d.req = 'N-1'; d.title = '开账户'; d.finds = []; d.views[0].note = 'x' })
r = run()
check('界面：小样最外面、视角上有不认识的键：只提醒，req、title、finds 各说一句为什么不写', r.code === 0 && r.out.includes('不认识的键「req」') && r.out.includes('照段出的小样不写需求编号') && r.out.includes('不认识的键「finds」') && r.out.includes('发现的事由指挥记成那个主题的留言') && r.out.includes('视角「照护伙伴」上有不认识的键「note」') && r.out.includes(W(4)), r.out)
// 直接放在 界面/ 下面的 json 不是照新结构放的小样：只提醒一句要放进主题的文件夹，里面写得再乱也不查
clean(); write(A + '界面/N-1.json', { req: 'N-1', title: '开账户', topic: 'g9', views: [{ who: '管理员', screens: [{ id: 'a', step: 'g-9' }, { id: 'a' }] }] })
r = run()
check('界面：直接放在 界面/ 下面的 json，只提醒一句要放进主题的文件夹，里面的毛病不查', r.code === 0 && r.out.includes('界面/ 下面的小样要放在主题的文件夹里：界面/<主题>/<号>.json') && r.out.includes('界面/N-1.json') && !r.out.includes('旧写法') && !r.out.includes('需求编号') && r.out.includes(W(1)), r.out)
// 照段出的小样：拿 g5 的拷贝（分了三段），一段一份
const withG3UI = (goal, screens) => { clean(); edit(GM_A, (d) => d.topics.push({ id: 'g3', title: '服务发生与申报', x: 2, y: 0, does: [], concepts: [] })); writeBundle(A + '业务/', 'g3', sampleTheme('g5')); write(A + '界面/g3/' + goal + '.json', { topic: 'g3', goal, views: [{ who: '照护伙伴', screens }] }); for (const sc of screens) write(A + '界面/g3/' + goal + '/' + sc.id + '.html', '<p></p>') }
withG3UI('g-1.1', [{ id: 'a', title: '记一次服务', step: 'g-1.1.1', shows: [], does: [{ act: '下一段', to: '后台/g3/g-1.2' }] }])
r = run()
check('界面：照段出的小样，屏对着这一段里有人办的一步、指到下一段（还没有出）：不报这一份的错，只提醒那一段还没有出', !r.out.includes('不在这个派活的单位') && !r.out.includes('没有写谁来办') && r.out.includes('那一段的小样还没有出（上下文/后台/界面/g3/g-1.2.json）'), r.out)
withG3UI('g-1.2', [{ id: 'a', title: '记一次服务', step: 'g-1.1.1', shows: [], does: [] }])
r = run()
check('界面：照段出的小样，屏对着的一步在别的段里：报错，说出是哪一段', r.code === 1 && r.out.includes('屏 a 对着的 g-1.1.1 不在这个派活的单位（g-1.2「') && r.out.includes('界面/g3/g-1.2.json'), r.out)
broken('名字文件里类的名字写法不对', () => edit(CN, (d) => d.events['de-1'] = 'agreementSigned'), '「agreementSigned」写法不对', '模型/领域核心/名字.json')
broken('领域核心的事件的英文名写进了主题那一份：报错，说写在领域核心那一份', () => edit(TN, (d) => { d.events['de-1'] = 'AgreementSigned2' }), '事件 de-1 是领域核心的事件', '模型/g1/名字.json')
broken('名字文件指着业务模型里没有的成员', () => edit(CN, (d) => d.members['没有的成员'] = { name: 'Ghost' }), '成员「没有的成员」业务模型里没有', '模型/领域核心/名字.json')
broken('主题的名字文件还是一个主题一个模块时的老样子（写着 module、members）：报错，说用搬家的脚本搬', () => edit(TN, (d) => { d.module = 'x'; d.members = {} }), '一个主题一个模块时的名字文件', '名字和对照提到上下文一层.js', '模型/g1/名字.json')
broken('领域核心那一份写了主题一层的东西（items）：报错，说写在主题那一份', () => edit(CN, (d) => { d.items = { 'g-1': 'x' } }), '「items」不写在这一份', '模型/<主题>/名字.json')
broken('一个上下文一个模块：应用层的命令和领域核心那一份里的成员重名，报错', () => edit(TN, (d) => { d.features['c-1'] = 'FundAccount' }), '都叫 FundAccount', '应用层的类不和领域层、端口的重名')
broken('对照的 is 把上下文一层的东西（成员）写成主题号：报错，说 topic 写「领域核心」', () => edit(A + '代码/对照.json', (d) => { d.files[0].is[0].topic = 'g1' }), 'FundAccount 不是主题 g1 的名字文件里起的名字', 'topic 写「领域核心」')
broken('对照指着名字文件里没有的名字', () => edit(A + '代码/对照.json', (d) => d.files[0].is[0].name = 'Nope'), 'Nope', '代码/对照.json')
broken('对照里认不出的文件没写它是什么', () => edit(A + '代码/对照.json', (d) => d.files.push({ path: 'backend/src/x.ts' })), 'backend/src/x.ts 认不出的话')
// 同一个上下文里的几个主题：后台再放一个主题 g3，抄样板的 g5（领域核心和 g1 合在一起：申报行两个主题各用几个行为）。
// 同一个上下文里的外部查询、外部命令（步10）、exposed-to（动5）由 tools/check-theme.js 报，这里看 tools/check.js 报出来、报在对的文件上
const withG3 = () => { clean(); edit(GM_A, (d) => d.topics.push({ id: 'g3', title: '服务发生与申报', x: 2, y: 0, does: [], concepts: [] })); writeBundle(A + '业务/', 'g3', sampleTheme('g5')) }
withG3(); r = run()
check('同一个上下文里两个主题共用领域核心（申报行 g1 用一个行为、g3 用两个）：没有错', r.code === 0 && !r.out.includes('错：'), r.out)
withG3(); edit(A + '业务/答案/应用层/g3.json', (d) => { d.commands[0]['exposed-to'] = ['参与者档案与她名下的钱'] }); r = run()
check('同一个上下文里：命令的 exposed-to 写了同一个上下文里的主题，报错〔动5〕，报在那个主题的应用层上', r.code === 1 && r.out.includes('〔动5〕') && r.out.includes('业务 · 上下文/后台/业务/答案/应用层/g3.json'), r.out)
withG3(); edit(A + '业务/答案/应用层/g1.json', (d) => { d.commands.find((c) => c.id === 'c-4').steps.push({ kind: '外部命令', ref: { topic: '服务发生与申报', title: '将一行申报行登记为已扣款' } }) }); r = run()
check('同一个上下文里：外部命令指着同一个上下文里的主题，报错〔步10〕', r.code === 1 && r.out.includes('〔步10〕') && r.out.includes('指着「服务发生与申报」，那是同一个上下文里的主题') && r.out.includes('业务/答案/应用层/g1.json'), r.out)
clean(); edit(A + '业务/答案/应用层/g1.json', (d) => { d.commands.find((c) => c.id === 'c-2').steps[0] = { kind: '外部查询', ref: { topic: '服务方与协议', title: '查一份服务协议' } } }); r = run()
check('外部查询指着不在这个上下文里的主题（别的上下文、外面的系统）：不报步10', !r.out.includes('〔步10〕'), r.out)
withG3(); edit(A + '业务/答案/领域核心/服务记录.json', (d) => { d.behaviors[0].id = 'b-1' }); r = run()
check('两个主题用的成员里行为号重了（行为号在整个上下文里不重复）：报错〔号2〕，报在领域核心上', r.code === 1 && r.out.includes('〔号2〕') && r.out.includes('号 b-1 用了两次') && r.out.includes('业务 · 上下文/后台/业务/答案/领域核心'), r.out)
clean(); write(A + '业务/答案/领域核心/基金账户二.json', read(A + '业务/答案/领域核心/基金账户.json')); r = run()
check('领域核心里两个文件写的是同名的成员：报错〔号2〕，文件名和成员名对不上的提醒〔文2〕', r.code === 1 && r.out.includes('成员「基金账户」出现了两次') && r.out.includes('文件名该是 基金账户.json'), r.out)
clean(); write(A + '业务/答案/应用层/g8.json', { commands: [], queries: [], handlers: [], 'scheduled-sys-jobs': [], events: [] }); r = run()
check('答案/应用层/ 下有一份没有对着的主题：报错〔文1〕', r.code === 1 && r.out.includes('这一份应用层没有对着的主题：问题/g8/ 不在') && r.out.includes('答案/应用层/g8.json'), r.out)
clean(); write(A + '业务/答案/领域核心/说明.txt', '随手记的'); r = run()
check('领域核心里放了不是 .json 的文件：只提醒〔文2〕', r.code === 0 && r.out.includes('答案/领域核心/ 里只放成员的文件') && r.out.includes(W(1)), r.out)
broken('还留着搬之前的摆法：模块业务/<主题>/ 文件夹', () => write(A + '业务/模块业务/g7/主题.json', { title: '旧的' }), '模块业务/g7/ 还是搬之前的摆法', '先搬成新摆法')
broken('还留着搬之前的全局图：业务/全局图.json', () => write(A + '业务/全局图.json', read(GM_A)), '全局图在 业务/问题/全局图.json', '两份都在')
clean(); fs.mkdirSync(path.join(P, A, '业务/问题/g1/子文件夹'))
r = spawnSync(process.execPath, [path.join(__dirname, 'check-theme.js'), path.join(P, A, '业务/模块业务/g1')], { encoding: 'utf8' })
check('单跑 tools/check-theme.js 给的不是 问题/<主题>/：报错〔文1〕，说一个主题的文件摆在哪', r.status === 1 && r.stdout.includes('这不是一个主题的文件夹') && r.stdout.includes('业务/问题/<主题>/'), r.stdout + r.stderr)
clean(); write(A + '代码/规范/结构设计.json', { layers: [], modules: [{ topic: 'g1', dir: 'participant-file' }] })
r = run()
check('结构设计里这个上下文的主题对着的模块文件夹和领域核心那一份名字文件的 module 不一样：提醒', r.code === 0 && r.out.includes('提醒') && r.out.includes('modules 里主题 g1 的文件夹写的是「participant-file」') && r.out.includes('home-care'), r.out)
clean(); write(A + '代码/规范/结构设计.json', { layers: [], modules: [{ topic: 'g1', dir: 'home-care' }, { dir: 'file-storage', holds: '存文件' }, { topic: 'g9', dir: 'ledger' }] })
r = run()
check('结构设计里模块的文件夹照名字文件的 module 写的、不是这个上下文的主题、技术模块：不提', quiet(r), r.out)
clean(); write(A + '代码/规范/结构设计-前端.json', { app: [], features: [], sample: [] }); write(A + '代码/规范/文件命名-前端.json', { sample: [] })
r = run()
check('前端的两份规范（结构设计-前端、文件命名-前端）：认得，不提', quiet(r), r.out)
clean(); write(A + '代码/规范/结构设计.json', { kind: '前端', app: [], features: [], sample: [] })
r = run()
check('结构设计.json 里写着 kind「前端」：提醒挪进 结构设计-前端.json', r.code === 0 && r.out.includes('代码 · 上下文/') && r.out.includes('写着 kind「前端」') && r.out.includes('结构设计-前端.json'), r.out)
clean(); write(A + '代码/规范/前端结构.json', { sample: [] })
r = run()
check('代码/规范/ 下有不认识的文件名：提醒只认五个', r.code === 0 && r.out.includes('规范只认五个文件名') && r.out.includes('前端结构.json'), r.out)
broken('名字文件里还写着 flows', () => edit(TN, (d) => { d.flows = { 'g-1': 'x' } }), 'flows 这一栏没有了', 'stages')
clean(); edit(TN, (d) => { delete d.features['q-5'] })
r = run()
check('名字文件里少起一样：只提醒', r.code === 0 && r.out.includes('还有 1 样没有起英文名'), r.out)
// 同一个错误由两个成员的行为发出：基金账户 b-7 第 2 步的错误改成参与者档案 b-3 发出的「参与者档案已经停用」，名字文件只在参与者档案下面起了名
const shareErr = () => { edit(A + '业务/答案/领域核心/基金账户.json', (d) => { d.behaviors.find((b) => b.id === 'b-7').steps[1].error = '参与者档案已经停用' }); edit(CN, (d) => { delete d.members['基金账户'].errors['基金账户余额不足'] }) }
clean(); shareErr()
r = run()
check('同一个错误由几处发出、名字文件只在一处起了名：不报错、不算没起名', quiet(r), r.out)
clean(); shareErr(); edit(CN, (d) => { d.members['基金账户'].errors['参与者档案已经停用'] = 'ParticipantFileDeactivated' })
r = run()
check('同一个错误在几处下面写了同一个英文名：不算重名', quiet(r), r.out)
broken('同一个错误在几处下面写了不同的英文名：报错', () => { shareErr(); edit(CN, (d) => { d.members['基金账户'].errors['参与者档案已经停用'] = 'FileDeactivated' }) }, '错误「参与者档案已经停用」在成员「参与者档案」和成员「基金账户」下面起了两个英文名', 'ParticipantFileDeactivated、FileDeactivated', '模型/领域核心/名字.json')
// 类里的属性和方法：名字文件的 attrs、领域服务的 method，对照的 has。规矩本身的用例照费用报销编，在 pages/架构与代码/check.js；这里看 tools/check.js 接没接上
broken('名字文件里写了成员没有的属性：报错', () => edit(CN, (d) => { d.members['基金账户'].attrs['没有的属性'] = 'ghost' }), '成员「基金账户」没有属性「没有的属性」', '模型/领域核心/名字.json')
clean(); edit(CN, (d) => { delete d.members['基金账户'].attrs['余额']; delete d.services['ds-1'].method })
r = run()
check('名字文件里少起一个属性、一个领域服务的方法：只提醒，数出差几样', r.code === 0 && r.out.includes('还有 2 样没有起英文名'), r.out)
broken('对照的 has 认到目标里没有的属性：报错', () => edit(A + '代码/对照.json', (d) => { d.files[0].has.attrs[0].is = '没有的属性' }), '认到的「没有的属性」不是 FundAccount 在目标里的属性', '代码/对照.json')
clean(); edit(A + '代码/对照.json', (d) => { delete d.files[0].has })
r = run()
check('对照里对着成员的文件没写 has：只提醒', r.code === 0 && r.out.includes('提醒：文件 backend/src/fund-account.ts 对着聚合根 FundAccount，没有写 has') && r.out.includes(W(1)), r.out)

const G2 = A + '业务/概念/g2.json'
broken('子主题号重复', () => edit(G2, (d) => d.subs.push({ id: 'g2-1', title: '又一个' })), '子主题号重复：g2-1', 'g2.json')
broken('子主题号跟主题号撞了', () => { edit(G2, (d) => d.subs.push({ id: 'g1', title: '撞了' })); write(A + '业务/概念/g2/g1.json', { topic: 'g2', sub: 'g1' }) }, '子主题号 g1 跟全局图上的主题号撞了')
broken('子主题没有自己的概念文件', () => fs.rmSync(path.join(P, A, '业务/概念/g2/g2-2.json')), '子主题 g2-2（对账）没有自己的概念文件')
broken('子主题之间的线一头不是子主题', () => edit(G2, (d) => d.edges.push({ from: 'g2-1', to: 'g9', label: 'x' })), 'g9 不是这个主题的子主题')
broken('子文件夹里有图上没有的文件', () => write(A + '业务/概念/g2/g2-3.json', { topic: 'g2', sub: 'g2-3' }), '子主题图上没有 g2-3', 'g2-3.json')
broken('子主题文件的 sub 写错了', () => edit(A + '业务/概念/g2/g2-2.json', (d) => { d.sub = 'g2-1' }), 'sub 要写子主题号 g2-2', 'g2-2.json')
broken('主题没分子主题却有子文件夹', () => { write(A + '业务/概念/g1.json', { topic: 'g1', title: '开户', concepts: [], external: [], edges: [] }); write(A + '业务/概念/g1/g1-1.json', { topic: 'g1', sub: 'g1-1' }) }, '概念/g1/ 下有子主题的文件', 'g1.json')

// —— 业务：全局图；旧写法的流程文件 ——
clean(); edit(GM_A, (d) => { delete d.background })
r = run()
check('全局图没写背景：只提醒', r.code === 0 && r.out.includes('全局图没写背景（background）'), r.out)
// 业务/流程/ 下还留着旧写法的流程文件：里面写得再乱也不查，只提醒一句
clean(); write(A + '业务/流程/01-开户.json', { file: '01-开户', title: '开户', topic: 'g9', steps: [{ id: 1, title: '填表', rules: [{ id: 'r-1' }, { id: 'r-1' }] }, { id: 1, title: '存', alt: '存得进吗' }], exits: [{ text: '去存钱', step: 7, flow: '00-没有' }] })
r = run()
check('旧写法的流程文件：只提醒一句并进主题，里面的毛病不再查', r.code === 0 && r.out.includes('旧写法的流程文件，主题改写时把内容并进主题（问题/<主题>/ 和 答案/）') && r.out.includes('业务/流程/01-开户.json') && r.out.includes(W(1)), r.out)
// 照段出的小样还写着指旧流程文件的 flow：只提醒，不算错
clean(); edit(UI1, (d) => { d.flow = '01-开户' })
r = run()
check('界面还写着 flow：只提醒，说改照段出', r.code === 0 && r.out.includes('不认识的键「flow」') && r.out.includes('flow 指着旧写法的流程文件，改照段出') && r.out.includes('界面/g1/g-1.json') && r.out.includes(W(1)), r.out)

// —— 做不做和先后（工作区根下，人在业务页上填）——
const DF = '做不做和先后.json'
const rowsOk = () => [{ context: '后台', topic: 'g1', goal: 'g-2', decision: '做', order: 1, at: '2026-12-08' }, { context: '后台', topic: 'g1', goal: 'g-1', decision: '做', order: 2, at: '2026-12-08' }, { context: '手机', topic: 'm1', goal: 'g-1', decision: '不做', why: '手机上不开户', at: '2026-12-08' }, { context: '后台', topic: 'g1', goal: 'g-3', decision: '再看', at: '2026-12-08' }]
clean(); write(DF, { items: rowsOk() })
r = run()
check('做不做和先后：写得对的，不提', quiet(r), r.out)
const brokenDF = (name, rows, ...words) => broken('做不做和先后：' + name, () => write(DF, rows), ...words)
brokenDF('JSON 读不出', '{ "items": ', 'JSON 读不出', DF)
brokenDF('没有 items', { rows: [] }, '现在没有 items 这一列')
brokenDF('一行不是对象', { items: ['做'] }, '第 1 行不是一个对象')
brokenDF('decision 不是做、不做、再看', { items: [{ context: '后台', topic: 'g1', goal: 'g-1', decision: '先做', at: '2026-12-08' }] }, 'decision 写的是 "先做"：只写做、不做、再看里的一个')
brokenDF('一个事项两行', { items: [...rowsOk(), { context: '后台', topic: 'g1', goal: 'g-1', decision: '不做', at: '2026-12-08' }] }, '有两行（第 2 行和第 5 行）')
brokenDF('「做」的没写先后', { items: [{ context: '后台', topic: 'g1', goal: 'g-1', decision: '做', at: '2026-12-08' }] }, '是「做」的，没有写 order（先后）')
brokenDF('先后不是正整数', { items: [{ context: '后台', topic: 'g1', goal: 'g-1', decision: '做', order: 0, at: '2026-12-08' }] }, 'order 写的是 0：先后是 1 起的正整数')
brokenDF('两个「做」的排同一位', { items: [{ context: '后台', topic: 'g1', goal: 'g-1', decision: '做', order: 1, at: '2026-12-08' }, { context: '手机', topic: 'm1', goal: 'g-1', decision: '做', order: 1, at: '2026-12-08' }] }, '都排第 1')
clean(); write(DF, { items: [{ context: '后台', topic: 'g1', goal: 'g-3', decision: '再看', order: 3, at: '2026-12-08' }, { context: '网页', topic: 'g1', goal: 'g-1', decision: '不做', at: '2026-12-08' }, { context: '后台', topic: 'g7', goal: 'g-1', decision: '不做', at: '2026-12-08' }, { context: '后台', topic: 'g1', goal: 'g-9', decision: '不做', at: '2026-12-08' }] })
r = run()
check('做不做和先后：不是「做」的写了先后、指不到上下文、主题、业务事项的：只提醒', r.code === 0 && r.out.includes('是「再看」的，却写了 order') && r.out.includes('项目里没有上下文「网页」') && r.out.includes('里没有照新结构写的主题 g7') && r.out.includes('主题 g1 的树上没有业务事项 g-9') && r.out.includes(W(4)), r.out)
clean(); write(DF, { items: [{ context: '后台', topic: 'g1', goal: 'g-1', decision: '先做', at: '2026-12-08' }] })
r = run('手机')
check('做不做和先后：只查一个上下文时也查（它是整个项目的）', r.code === 1 && r.out.includes('decision 写的是 "先做"'), r.out)

// —— 新写法的主题由 tools/check-theme.js 查（整个上下文的领域核心查一次，每个主题查一次）；这里看 tools/check.js 把它查出来的照样报出来，报在对的文件上 ——
// 干净的小项目里 g1 是抄 sample 里样板主题 g2 合成的六样。下面一次改坏一处：d 是六样（键是原来的文件名），改完照新摆法写回去（后台的 问题/g1/、答案/ 先拿掉）；删掉一个键就是没有那个文件
const loadT = () => sampleTheme('g2')
const saveT = (d) => { for (const x of [A + '业务/问题/g1', A + '业务/答案']) fs.rmSync(path.join(P, x), { recursive: true, force: true }); writeBundle(A + '业务/', 'g1', d) }
// 按号找：目的、命令和查询、成员、行为、领域服务、mapping 里的条目、待定。样板里的号变了，这里找不到会直接报出来
const goal = (d, id) => { let hit = null; (function w(l) { for (const n of l) { if (n.id === id) hit = n; w(n['sub-goals'] || []) } })(d['问题空间解构.json'].goals); if (!hit) throw new Error('样板里没有目的 ' + id); return hit }
const feat = (d, id) => { const a = d['应用层.json'], o = [...a.commands, ...a.queries, ...a.handlers, ...a['scheduled-sys-jobs']].find((x) => x.id === id); if (!o) throw new Error('样板里没有 ' + id); return o }
const member = (d, name) => { const m = d['成员.json'].members.find((x) => x.name === name); if (!m) throw new Error('样板里没有成员 ' + name); return m }
const beh = (d, id) => { for (const m of d['成员.json'].members) for (const b of m.behaviors) if (b.id === id) return b; throw new Error('样板里没有行为 ' + id) }
const svc = (d, id) => { const x = (d['成员.json'].services || []).find((y) => y.id === id); if (!x) throw new Error('样板里没有领域服务 ' + id); return x }
const mgoal = (d, id) => d['mapping.json'].mapping.goals.find((x) => x.goal === id)
const mcons = (d, id) => d['mapping.json'].mapping.constraints.find((x) => x.constraint === id)
const ask = (d, id) => { const a = d['待定.json'].asks.find((x) => x.id === id); if (!a) throw new Error('样板里没有待定 ' + id); return a }
// 权限表里这个主题的一行（按命令、查询的号找）；拿掉一行
const perm = (d, id) => { const x = d['权限.json'].items.find((y) => y.id === id); if (!x) throw new Error('样板的权限表里没有 ' + id); return x }
const dropPerm = (d, id) => { perm(d, id); d['权限.json'].items = d['权限.json'].items.filter((y) => y.id !== id) }
// 每一种：改坏了什么、该由 tools/check-theme.js 的哪一条查出来、怎么改；第四栏写「提醒」的，那一条是当提醒报的（同一处改动别的条目报不报错不管）
const THEME_CASES = [
  ['领域服务里有外部命令：在 ds-1 里加一步外部命令', '服2', d => { svc(d, 'ds-1').steps.push({ kind: '外部命令', ref: { topic: '服务发生与申报', title: '记一笔' } }); }],
  ['领域服务里有「发出事件」：在 ds-1 里加一步', '服2', d => { svc(d, 'ds-1').steps.push({ kind: '发出事件', ref: 'de-1' }); }],
  ['领域服务的步骤种类不是定好的：ds-1 第 1 步的 kind 改成「保存」', '服2', d => { svc(d, 'ds-1').steps[0].kind = '保存'; }],
  ['领域服务调用的行为不存在：ds-1 第 3 步调用 b-99', '服2', d => { svc(d, 'ds-1').steps[2].ref = 'b-99'; }],
  ['命令调用的领域服务不存在：c-3 第 3 步的 ref 改成 ds-9', '服5', d => { feat(d, 'c-3').steps[2].ref = 'ds-9'; }],
  ['行为里调用了领域服务：在 b-3 里加一步调用 ds-1', '服5', d => { beh(d, 'b-3').steps.push({ kind: '调用行为', ref: 'ds-1' }); }],
  ['领域服务回答的目的在 mapping 里没有写 service：去掉 g-1.2.2 条目里的 service', '服3', d => { delete mgoal(d, 'g-1.2.2').service; }],
  ['mapping 里写了 service，树上却不是领域服务回答的目的：给 g-3.2 的条目也写上 service', '服3', d => { mgoal(d, 'g-3.2').service = 'ds-1'; }],
  ['领域服务里调用的行为，在那一句下面没有子目的：删掉 g-1.2.2.4 和它在 mapping 里的条目', '服4', d => { const p = goal(d, 'g-1.2.2'); p['sub-goals'] = p['sub-goals'].filter(k => k.id !== 'g-1.2.2.4'); const g = d['mapping.json'].mapping.goals; g.splice(g.findIndex(x => x.goal === 'g-1.2.2.4'), 1); }],
  ['查询的行为的目的挂在领域服务回答的目的下面，可那项领域服务没有调用它：把 ds-1 调用 b-5 的那一步改成一句话', '答4', d => { svc(d, 'ds-1').steps[1] = '算出这一次分到多少钱。'; }],
  ['领域服务的号写法不对：ds-1 写成 s-1（命令里、mapping 里跟着改）', '号1', d => { svc(d, 'ds-1').id = 's-1'; feat(d, 'c-3').steps[2].ref = 's-1'; mgoal(d, 'g-1.2.2').service = 's-1'; }],
  ['领域服务对着的那一句写成了最下面的目的：g-1.2.2 去掉子目的，写上 stop「一项领域服务办得成」', '树2', d => { const g = goal(d, 'g-1.2.2'); delete g['sub-goals']; delete g.addressed; delete g.plan; g.stop = '一项领域服务办得成：照档案落到基金上。'; }],
  ['领域服务的 steps 不是数组：ds-1 的 steps 写成一句话', '服1', d => { svc(d, 'ds-1').steps = '照档案开账户'; }],
  ['领域服务没有谁调用（只提醒）：c-3 第 3 步改成一步查询', '服6', d => { feat(d, 'c-3').steps[2] = { kind: '用查询', ref: 'q-3' }; }, '提醒'],
  ['领域服务回答的目的下面挂了停在查询上的一句（只提醒）：g-1.2.2.1 的 stop 改成「一条查询办得成」', '服7', d => { goal(d, 'g-1.2.2.1').stop = '一条查询办得成：查一下就知道。'; }, '提醒'],
  // 事件、属性上的几处小规矩（2026-11-30 照常理先定的）
  ['领域核心的事件没有响应听、也没有标给外面听（只提醒）：去掉 de-1 的 exposed-to', '事2', d => { delete d['成员.json'].events.find(e => e.id === 'de-1')['exposed-to']; }, '提醒'],
  ['逐行对照的表一行的格数和列数不一样：参与者档案的「共付比例」加一张两列的表，第二行写三格', '成11', d => { member(d, '参与者档案').attrs.find(a => a.name === '共付比例').table = { cols: ['是哪一种', '怎么算'], rows: [['全额养老金', '照低的一档'], ['部分养老金', '照中间一档', '多的一格']] }; }],
  ['逐行对照的表里同一种写了两行：参与者档案的「共付比例」', '成11', d => { member(d, '参与者档案').attrs.find(a => a.name === '共付比例').table = { cols: ['是哪一种', '怎么算'], rows: [['全额养老金', '照低的一档'], ['全额养老金', '照中间一档']] }; }],
  ['事件的 exposed-to 不是数组：de-1 的 exposed-to 写成一句话', '事4', d => { d['成员.json'].events.find(e => e.id === 'de-1')['exposed-to'] = '聊天 app'; }],
  ['行为的副作用里写的不是领域核心的事件：b-1 的副作用里写上 e-1（主题事件表的写法）', '行3', d => { const e = beh(d, 'b-1').effects; e.events = [...(e.events || []), 'e-1']; }],
  ['调用了行为的命令没有把它产生的事件发出去（只提醒）：b-1 的副作用里也写上 de-1，调用它的命令没有发', '行11', d => { const e = beh(d, 'b-1').effects; e.events = [...(e.events || []), 'de-1']; }, '提醒'],
  ['领域核心的事件没有哪个行为产生：事件.json 里加一个 de-9', '事5', d => { d['成员.json'].events.push({ id: 'de-9', name: '档案已归档', 'exposed-to': ['聊天 app'] }); }],
  ['领域核心的事件写了 by：de-1 加上 by', '事5', d => { d['成员.json'].events.find(e => e.id === 'de-1').by = 'c-2'; }],
  ['领域核心的事件的号写成了 e-7', '号1', d => { d['成员.json'].events.push({ id: 'e-7', name: '档案已归档', 'exposed-to': ['聊天 app'] }); }],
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
  check('新写法的主题：' + what, r.out.includes('〔' + code + '〕') && /业务\/(问题\/g1|答案\/)/.test(r.out) && (level === '提醒' ? r.out.split('\n').some((l) => l.includes('提醒：') && l.includes('〔' + code + '〕')) : r.code === 1), r.out)
}
// —— 新写法的主题，第二批：直接叫 tools/check-theme.js 查一个文件夹。拿 sample 里两个样板主题 g2、g5 的拷贝，一次改坏一处，看该报的那一条报不报 ——
// 两个样板里都没有的东西（定时任务、操作日志、指到别的根里面一个实体的栏），先往拷贝上加一小块（加完应该还是没有错），再改坏
const { check: checkTheme, CHECKS: THEME_CHECKS } = require('./check-theme.js')
// 单拿一个样板主题查：六样照新摆法写进一个临时的 业务/ 文件夹（只有这一个主题，领域核心是它用到的那几个成员），查 问题/<主题>/（两种范围都查）
const TOPIC = new WeakMap()
const loadS = (t) => { const d = sampleTheme(t); TOPIC.set(d, t); return d }
const TB = path.join(P, '_业务')
const checkT = (d) => { const t = TOPIC.get(d) ?? 'g2'; fs.rmSync(TB, { recursive: true, force: true }); for (const [rel, data] of Object.entries(layout.splitBundle(t, d))) { fs.mkdirSync(path.dirname(path.join(TB, rel)), { recursive: true }); fs.writeFileSync(path.join(TB, rel), JSON.stringify(data, null, 2)) } const r = checkTheme(path.join(TB, layout.Q, t)); fs.rmSync(TB, { recursive: true, force: true }); return r }
const attr = (d, m, name) => { const a = member(d, m).attrs.find((x) => x.name === name); if (!a) throw new Error('样板里成员 ' + m + ' 没有属性 ' + name); return a }
const kid = (d, m, name) => { const c = (member(d, m).children || []).find((x) => x.name === name); if (!c) throw new Error('样板里成员 ' + m + ' 没有装着 ' + name); return c }
// 样板的事件都是行为产生的、在领域核心里；主题自己的事件（命令查过、判断过才有的）用例里现加一个
const ownEvent = (d, by) => { const e = { id: 'e-1', name: '这件事已经判过', by, carries: [] }; d['应用层.json'].events.push(e); return e }
const dropMG = (d, id) => { const g = d['mapping.json'].mapping.goals; g.splice(g.findIndex((x) => x.goal === id), 1) }
// 加的三小块
const addJob = (d) => {   // 一项定时任务：它自己只有一步外部命令，对着一句停在「别的上下文的一条命令办得成」的目的
  goal(d, 'g-2')['sub-goals'].push({ id: 'g-2.4', desc: '余额快用完的基金账户，每天有人被提醒到。', stop: '别的上下文的一条命令办得成：提醒由聊天 app 发，这边只能请它发。', made: '推出来的' })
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
const addHandler = (d) => {   // g5：审核通过以后系统接着办的一个响应，只有一步外部命令（请聊天 app 告诉老人），挂在登记审核结果那一步下面
  goal(d, 'g-1.3.1')['sub-goals'].push({ id: 'g-1.3.1.2', desc: '审核通过的这一行申报，告诉老人一声。', stop: '别的上下文的一条命令办得成：通知由聊天 app 发，这边只能请它发。', made: '推出来的' })
  d['应用层.json'].handlers.push({ id: 'h-1', name: '申报行审核通过以后告诉老人', listen: 'de-6', steps: [{ kind: '外部命令', ref: { topic: '聊天 app', title: '发一条通知' }, note: '带着是哪一行申报行。' }] })
  d['mapping.json'].mapping.goals.push({ goal: 'g-1.3.1.2', feature: 'h-1' })
}
const addExternal = (d) => {   // g2：扣款的命令最后加一步外部命令（请聊天 app 告诉老人扣了一笔），对着一句停在外部调用上的目的
  feat(d, 'c-4').steps.push({ kind: '外部命令', ref: { topic: '聊天 app', title: '告诉老人扣了一笔' }, from: [3], note: '带着扣了多少、还剩多少。' })
  goal(d, 'g-2.1')['sub-goals'].push({ id: 'g-2.1.3', desc: '扣了一笔以后，老人收到一条通知。', stop: '别的上下文的一条命令办得成：通知由聊天 app 发，这边只能请它发。', made: '推出来的' })
  d['mapping.json'].mapping.goals.push({ goal: 'g-2.1.3', external: { in: 'c-4', step: 4 } })
}
const addCalc = (d) => {   // 领域服务里一步计算：照档案上批到的分级和先前分到的数，算出这一次要补多少（领域服务自己算的，不是哪个成员的查询的行为）
  svc(d, 'ds-1').steps.push({ kind: '计算', short: '这一次要补多少', rule: '这一级一季的全额，减去这个账户先前已经分到的数；先前分到的已经是全额的，补零。', from: [2] })
}
const addQueryByCommand = (d) => {   // 基金账户上一个查询的行为「这一笔够不够扣」：只判、不改，由扣款的命令最后一步调用；树上那一句和修改的行为一样挂在扣款那一步下面
  member(d, '基金账户').behaviors.push({ id: 'b-90', name: '判这一笔够不够扣', kind: '查询的行为', in: [{ name: '金额', note: '要扣的这一笔' }], reads: ['余额'], steps: [{ kind: '规则的检查', short: '余额够扣这一笔', error: '基金账户余额不足', rule: '余额不少于这一笔的金额。', note: '扣之前先问一声，页面上好先告诉财务。' }] })
  feat(d, 'c-4').steps.push({ kind: '调用行为', ref: 'b-90', from: [2], note: '扣完再判一次下一笔够不够，只看不改。' })
  goal(d, 'g-2.1')['sub-goals'].push({ id: 'g-2.1.3', desc: '扣一笔之前，判得出这个账户够不够扣。', stop: '一个成员的行为办得成：账户自己判得了够不够。', made: '推出来的' })
  d['mapping.json'].mapping.goals.push({ goal: 'g-2.1.3', action: { kind: '查询的行为', ref: 'b-90' }, fact: ['基金账户-余额'] })
}
const addQueryByBehavior = (d) => {   // 基金账户上一个查询的行为「还差多少」：算出一个数回出去，只由补足额度（b-8）的一步调用；树上那一句挂在写 none 的 g-2 下面
  member(d, '基金账户').behaviors.push({ id: 'b-91', name: '算还差多少', kind: '查询的行为', in: [], reads: ['余额'], steps: ['这一级一季的全额减去余额。'], returns: '还差多少钱（澳元）。' })
  beh(d, 'b-8').steps.unshift({ kind: '调用行为', ref: 'b-91' })
  goal(d, 'g-2')['sub-goals'].push({ id: 'g-2.4', desc: '补额度之前算得出还差多少。', stop: '一个成员的行为办得成：账户自己算得出。', made: '推出来的' })
  d['mapping.json'].mapping.goals.push({ goal: 'g-2.4', action: { kind: '查询的行为', ref: 'b-91' }, fact: ['基金账户-余额'] })
}
for (const [what, t, add] of [['g2 原样', 'g2'], ['g2 的领域服务加一步计算', 'g2', addCalc], ['g2 的扣款命令调用一个查询的行为', 'g2', addQueryByCommand], ['g2 的补足额度调用一个查询的行为', 'g2', addQueryByBehavior], ['g5 原样', 'g5'], ['g5 加一个审核通过以后接着办的响应', 'g5', addHandler], ['g2 的扣款加一步外部命令', 'g2', addExternal], ['g2 加一项定时任务', 'g2', addJob], ['g2 的基金账户加一份操作日志', 'g2', addLog], ['g2 加一栏指到参与者档案里面的一位联系人', 'g2', addInner], ['g2 加一步可选的查询', 'g2', addOptional], ['g2 路线上的两步各写成一段，第二段下面再套一段', 'g2', (d) => { goal(d, 'g-1.1').stage = true; goal(d, 'g-1.2').stage = true; goal(d, 'g-1.2.2').stage = true }]]) {
  const d = loadS(t); if (add) add(d); const res = checkT(d)
  check('样板主题没有错：' + what, res.errs.length === 0, res.errs.map((e) => e.text).join('\n'))
}
// 每一种：改坏了什么、该由哪一条查出来、拿哪个样板、怎么改；第五栏写「提醒」的，看的是新多出来的提醒
const THEME_CASES2 = [
  // 领域服务里的「计算」
  ['领域服务里的计算没有写 short：ds-1 加一步计算，只写 rule', '服8', 'g2', (d) => { svc(d, 'ds-1').steps.push({ kind: '计算', rule: '全额减去先前分到的数。' }) }],
  ['领域服务里的计算没有写 rule：ds-1 加一步计算，只写 short', '服8', 'g2', (d) => { svc(d, 'ds-1').steps.push({ kind: '计算', short: '这一次要补多少' }) }],
  ['领域服务里的计算写了 ref：ds-1 加一步计算，ref 写 b-5', '服8', 'g2', (d) => { svc(d, 'ds-1').steps.push({ kind: '计算', short: '这一次要补多少', rule: '全额减去先前分到的数。', ref: 'b-5' }) }],
  ['领域服务里的计算写了 error：ds-1 加一步计算，带 error', '服8', 'g2', (d) => { svc(d, 'ds-1').steps.push({ kind: '计算', short: '这一次要补多少', rule: '全额减去先前分到的数。', error: '补不了' }) }],
  ['命令里有一步计算：c-3 加一步计算', '服8', 'g2', (d) => { feat(d, 'c-3').steps.push({ kind: '计算', short: '这一次要补多少', rule: '全额减去先前分到的数。' }) }],
  ['行为里有一步计算：b-3 加一步计算', '服8', 'g2', (d) => { beh(d, 'b-3').steps.push({ kind: '计算', short: '这一次要补多少', rule: '全额减去先前分到的数。' }) }],
  ['领域服务的一步只是一句话、没有写种类（只提醒）：ds-1 加一步', '服9', 'g2', (d) => { svc(d, 'ds-1').steps.push('把算好的数交回去。') }, '提醒'],
  // 文件、号
  ['文件夹里多了一个文件（只提醒）：多放一个 概念.json', '文2', 'g2', (d) => { d['概念.json'] = { concepts: [] } }, '提醒'],
  ['顶层少了一个键：去掉 应用层.json 的 events', '文3', 'g2', (d) => { delete d['应用层.json'].events }],
  ['顶层的键放错了文件：把 events 挪到 mapping.json 里', '文4', 'g2', (d) => { d['mapping.json'].events = d['应用层.json'].events; delete d['应用层.json'].events }],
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
  ['领域服务回答的目的写了 scene：给 g-1.2.2 写上 scene', '树1', 'g2', (d) => { goal(d, 'g-1.2.2').scene = '分到的钱要落到账户上。' }],
  ['领域服务回答的目的没有写 plan.route：去掉 g-1.2.2 的 plan', '树1', 'g2', (d) => { delete goal(d, 'g-1.2.2').plan }],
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
  ['行为办得成的那一句，action 的 kind 和行为对不上：g-1.2.2.1 的 action.kind 写成修改的行为（b-4 是查询的行为）', '答3', 'g2', (d) => { mgoal(d, 'g-1.2.2.1').action.kind = '修改的行为' }],
  ['mapping 里 action 的 kind 还写着「公式的计算」：g-1.2.2.1', '答3', 'g2', (d) => { mgoal(d, 'g-1.2.2.1').action.kind = '公式的计算' }],
  ['树上 stop 的开头还写着「一个公式算得出」：g-1.2.2.1', '树2', 'g2', (d) => { goal(d, 'g-1.2.2.1').stop = '一个公式算得出：分级和路径定了，开哪几个账户就定了。' }],
  ['对着行为的那一句挂错了地方：g-3.2.1 指到 b-3，可上面那一步的命令没有调用 b-3', '答4', 'g2', (d) => { mgoal(d, 'g-3.2.1').action.ref = 'b-3' }],
  ['只落在值上的目的挂到了一个步骤下面：把 g-2.2 挪到 g-2.1 下面', '答5', 'g2', (d) => { const p = goal(d, 'g-2'), x = goal(d, 'g-2.2'); p['sub-goals'] = p['sub-goals'].filter((k) => k.id !== 'g-2.2'); x.id = 'g-2.1.3'; goal(d, 'g-2.1')['sub-goals'].push(x); mgoal(d, 'g-2.2').goal = 'g-2.1.3'; for (const a of d['待定.json'].asks) if (a.about?.goal === 'g-2.2') a.about.goal = 'g-2.1.3' }],
  ['停在查询上的目的指着一条命令：g-2.3 的 feature 改成 c-1', '答6', 'g2', (d) => { mgoal(d, 'g-2.3').feature = 'c-1' }],
  ['停在外部调用的目的指着的不是外部命令：扣款加一步外部命令，g-2.1.3 的 external 改成第 3 步', '答7', 'g2', (d) => { addExternal(d); mgoal(d, 'g-2.1.3').external.step = 3 }],
  ['fact 里写了成员上没有的属性：g-2.2 的 fact 加一个「基金账户-不存在的一栏」', '答8', 'g2', (d) => { mgoal(d, 'g-2.2').fact.push('基金账户-不存在的一栏') }],
  ['fact 里写了事件表里没有的事件：g-3.2.1 的 fact 加 e-9', '答8', 'g2', (d) => { mgoal(d, 'g-3.2.1').fact.push('e-9') }],
  ['挂在一步下面的响应，听的不是那一步发出的事件：加一个响应，h-1 的 listen 改成 de-5', '答9', 'g5', (d) => { addHandler(d); feat(d, 'h-1').listen = 'de-5' }],
  ['行为对着的几处句子不一样：改掉 g-1.1.2.1.2.3 的句子（它和 g-1.1.1.1 对着同一个行为）', '答10', 'g5', (d) => { goal(d, 'g-1.1.2.1.2.3').desc = '核对无误的这一行另外记了一笔。' }],
  ['多了一个不对着树上哪一句的行为：给基金账户加一个 b-9', '答10', 'g2', (d) => { member(d, '基金账户').behaviors.push({ id: 'b-9', name: '停用', kind: '修改的行为', in: [], steps: ['把这个账户记成停用。'], effects: { attrs: ['余额'], events: [] } }) }],
  ['对着行为的条目，fact 和行为的副作用不一样（只提醒）：把 g-3.2.1 的 fact 清空', '答11', 'g2', (d) => { mgoal(d, 'g-3.2.1').fact = [] }, '提醒'],
  ['mapping 的一条写了两种回答：g-3.2 又写 feature 又写 action', '答12', 'g2', (d) => { mgoal(d, 'g-3.2').action = { kind: '修改的行为', ref: 'b-2' } }],
  // 约束
  ['约束在 mapping 里没有条目：删掉 g-2.1/c1 的那一条', '约1', 'g2', (d) => { const c = d['mapping.json'].mapping.constraints; c.splice(c.findIndex((x) => x.constraint === 'g-2.1/c1'), 1) }],
  ['约束没有出处：去掉 g-1.1/c1 的 source', '约1', 'g2', (d) => { delete goal(d, 'g-1.1').constraints[0].source }],
  ['约束的 way 不是三种里的一种：g-1.1/c1 写成「挡住」', '约2', 'g2', (d) => { mcons(d, 'g-1.1/c1').way = '挡住' }],
  ['拦下的约束指着的不是规则的检查：g-2.1/c1 指到 c-4 第 3 步（调用行为）', '约3', 'g2', (d) => { mcons(d, 'g-2.1/c1').rule = { in: 'c-4', step: 3 } }],
  ['约束指着的那一步找不到：g-2.1/c1 指到 c-4 第 9 步', '约3', 'g2', (d) => { mcons(d, 'g-2.1/c1').rule = { in: 'c-4', step: 9 } }],
  ['约束的回答不在挂着它的目的下面：g-1.1/c1 指到 c-4 第 2 步', '约4', 'g2', (d) => { mcons(d, 'g-1.1/c1').rule = { in: 'c-4', step: 2 } }],
  ['不提供行为的约束，covers 里的属性有行为会改：g-1.1.1/c1 的 covers 写上「参与者档案-她在哪一段」', '约5', 'g2', (d) => { mcons(d, 'g-1.1.1/c1').covers = ['参与者档案-她在哪一段'] }],
  ['不提供行为的约束写了测试：g-1.1.1/c1 加 tests', '约5', 'g2', (d) => { mcons(d, 'g-1.1.1/c1').tests = ['b-1/t1'] }],
  ['不提供行为的约束 covers 空着（只提醒）：g-1.1.1/c1', '约6', 'g2', (d) => { mcons(d, 'g-1.1.1/c1').covers = [] }, '提醒'],
  ['拦下的约束没有测试（只提醒）：g-2.1/c1 的 tests 清空，测试上的 guards 也拿掉', '约7', 'g2', (d) => { mcons(d, 'g-2.1/c1').tests = []; for (const x of beh(d, 'b-17').tests) if (x.guards === 'g-2.1/c1') delete x.guards }, '提醒'],
  ['约束指着的测试不在回答它的命令上：g-1.1/c1 的 tests 加 b-17/t1', '约8', 'g2', (d) => { mcons(d, 'g-1.1/c1').tests.push('b-17/t1') }],
  ['一条约束有两种回答：给拦下的 g-1.1/c1 再写上 covers', '约9', 'g2', (d) => { mcons(d, 'g-1.1/c1').covers = ['参与者档案-My Aged Care 编号'] }],
  ['测试的 guards 和 mapping 对不上：从 g-1.1/c1 的 tests 里拿掉 c-1/t1', '约10', 'g2', (d) => { const m = mcons(d, 'g-1.1/c1'); m.tests = m.tests.filter((x) => x !== 'c-1/t1') }],
  ['约束没有写为什么（只提醒）：去掉 g-2.1/c2 的 why', '约11', 'g2', (d) => { delete goal(d, 'g-2.1').constraints[1].why }, '提醒'],
  ['不守约束的检查没有写为了什么（只提醒）：去掉 b-2 第 1 步的 note', '约12', 'g2', (d) => { delete beh(d, 'b-2').steps[0].note }, '提醒'],
  // 步骤
  ['步骤的种类不是定好的：c-1 第 1 步的 kind 改成「查一下」', '步1', 'g2', (d) => { feat(d, 'c-1').steps[0].kind = '查一下' }],
  ['行为里有外部命令：在 b-2 里加一步外部命令', '步1', 'g2', (d) => { beh(d, 'b-2').steps.push({ kind: '外部命令', ref: { topic: '聊天 app', title: '放进一条' } }) }],
  ['命令里还写着「用公式」：c-3 加一步用公式 b-4', '行10', 'g2', (d) => { feat(d, 'c-3').steps.push({ kind: '用公式', ref: 'b-4' }) }],
  ['行为里有「发出事件」：在 b-2 里加一步', '步2', 'g2', (d) => { beh(d, 'b-2').steps.push({ kind: '发出事件', ref: 'de-1' }) }],
  ['命令的一步只是一句话、没有写种类（只提醒）：c-3 加一步', '步3', 'g2', (d) => { feat(d, 'c-3').steps.push('最后把结果给回页面。') }, '提醒'],
  ['查询里改了东西（只提醒）：q-2 加一步调用行为 b-2', '步3', 'g2', (d) => { feat(d, 'q-2').steps.push({ kind: '调用行为', ref: 'b-2' }) }, '提醒'],
  ['步骤的 ref 指着不存在的号：c-1 第 3 步调用 b-99', '步4', 'g2', (d) => { feat(d, 'c-1').steps[2].ref = 'b-99' }],
  ['删掉一个行为：把 b-7「扣」从成员里删掉', '步4', 'g2', (d) => { const m = member(d, '基金账户'); m.behaviors = m.behaviors.filter((b) => b.id !== 'b-7') }],
  ['用的查询不存在：c-1 第 1 步用 q-99', '步5', 'g2', (d) => { feat(d, 'c-1').steps[0].ref = 'q-99' }],
  ['发出的领域核心的事件不是它调用的行为产生的：c-1 加一步发出 de-1', '步5', 'g2', (d) => { feat(d, 'c-1').steps.push({ kind: '发出事件', ref: 'de-1' }) }],
  ['发出的主题自己的事件不是这条命令的：加一个 e-1（by 写 c-2、c-2 发出它），c-1 也加一步发出它', '步5', 'g2', (d) => { ownEvent(d, 'c-2'); feat(d, 'c-2').steps.push({ kind: '发出事件', ref: 'e-1' }); feat(d, 'c-1').steps.push({ kind: '发出事件', ref: 'e-1' }) }],
  ['规则的检查没有短话：去掉 c-1 第 2 步的 short', '步6', 'g2', (d) => { delete feat(d, 'c-1').steps[1].short }],
  ['规则的检查没有写错误的名字（只提醒）：去掉 c-1 第 2 步的 error', '步9', 'g2', (d) => { delete feat(d, 'c-1').steps[1].error }, '提醒'],
  ['from 指着后面的步骤：c-1 第 2 步的 from 写成 [5]', '步7', 'g2', (d) => { feat(d, 'c-1').steps[1].from = [5] }],
  ['外部命令的 ref 没有写全：扣款加一步外部命令，再去掉它 ref 的 title', '步7', 'g2', (d) => { addExternal(d); delete feat(d, 'c-4').steps[3].ref.title }],
  ['外部命令指着同一个上下文里的主题：扣款加一步外部命令，topic 改成这个主题自己的名字', '步10', 'g2', (d) => { addExternal(d); feat(d, 'c-4').steps[3].ref.topic = '参与者档案与她名下的钱' }],
  ['命令里又加了一步规则的检查（只提醒）：c-4 加一步检查交来的申报行在不在', '步11', 'g2', (d) => { feat(d, 'c-4').steps.push({ kind: '规则的检查', short: '交来的申报行在', rule: '交来的号要指着一行申报行。', error: '申报行不在', note: '交来的号指着的东西要在。' }) }, '提醒'],
  ['命令里多了一步没有目的对着的外部命令：c-1 加一步外部命令', '步8', 'g2', (d) => { feat(d, 'c-1').steps.push({ kind: '外部命令', ref: { topic: '聊天 app', title: '放进一条' } }) }],
  // 命令、查询、响应、定时任务
  ['响应听的事件不存在：加一个响应，h-1 的 listen 改成 e-99', '动1', 'g5', (d) => { addHandler(d); feat(d, 'h-1').listen = 'e-99' }],
  ['定时任务没有写什么时候：加一项定时任务，再去掉它的 at', '动1', 'g2', (d) => { addJob(d); delete feat(d, 'sj-1').at }],
  ['多了一条不对着树上哪一句的命令：加一条 c-16', '动2', 'g2', (d) => { d['应用层.json'].commands.push({ id: 'c-16', name: '多出来的一条命令', in: [], steps: [] }) }],
  ['多了一项不对着树上哪一句的定时任务：加一项，mapping 里不写', '动2', 'g2', (d) => { addJob(d); dropMG(d, 'g-2.4'); const p = goal(d, 'g-2'); p['sub-goals'] = p['sub-goals'].filter((k) => k.id !== 'g-2.4') }],
  ['命令上还写着的 who 没有写成数组：c-1 的 who 写成一个字', '动3', 'g2', (d) => { feat(d, 'c-1').who = '照护伙伴' }],
  ['命令没有名字：去掉 c-2 的 name', '动3', 'g2', (d) => { delete feat(d, 'c-2').name }],
  ['命令在权限表里没有一行、也没有写给哪个主题调用（只提醒）：权限表里拿掉 c-4 那一行', '动4', 'g2', (d) => { dropPerm(d, 'c-4') }, '提醒'],
  // 权限表（答案/权限.json）
  ['权限表一行的 roles 不是一列：c-1 那一行写成一个名字', '权1', 'g2', (d) => { perm(d, 'c-1').roles = '照护伙伴' }],
  ['权限表一行的 roles 里同一个角色写了两次：c-1 那一行', '权1', 'g2', (d) => { perm(d, 'c-1').roles = ['照护伙伴', '照护伙伴'] }],
  ['权限表一行没有写号：c-1 那一行去掉 id', '权1', 'g2', (d) => { delete perm(d, 'c-1').id }],
  ['权限表的 items 不是数组', '权1', 'g2', (d) => { d['权限.json'] = { items: {} } }],
  ['权限表一行指着应用层里没有的命令：加一行 c-99', '权2', 'g2', (d) => { d['权限.json'].items.push({ id: 'c-99', roles: ['照护伙伴'] }) }],
  ['权限表一行指着这个上下文里没有的主题：加一行 topic 写 g9', '权2', 'g2', (d) => { d['权限.json'].items.push({ topic: 'g9', id: 'c-1', roles: ['照护伙伴'] }) }],
  ['权限表一行指着一个响应：加一个响应，再加一行 h-1', '权2', 'g5', (d) => { addHandler(d); d['权限.json'].items.push({ id: 'h-1', roles: ['财务'] }) }],
  ['权限表里同一条命令有两行：c-1 再加一行', '权3', 'g2', (d) => { d['权限.json'].items.push({ id: 'c-1', roles: ['财务'] }) }],
  ['命令上还写着 who，和权限表里那一行对不上：c-1 写 who [财务]，权限表那一行是照护伙伴', '权4', 'g2', (d) => { feat(d, 'c-1').who = ['财务'] }],
  ['权限表一行的 roles 是空的（只提醒）：q-2 那一行写成 []', '权5', 'g2', (d) => { perm(d, 'q-2').roles = [] }, '提醒'],
  ['应用层里还有命令写着 who（只提醒）：c-1 写上和权限表一样的 who', '权6', 'g2', (d) => { feat(d, 'c-1').who = ['照护伙伴'] }, '提醒'],
  ['查询的 exposed-to 写了同一个上下文里的主题：q-1 写给这个主题自己', '动5', 'g2', (d) => { feat(d, 'q-1')['exposed-to'] = ['参与者档案与她名下的钱'] }],
  // 行为
  ['行为的 kind 不是两类里的一类：b-2 写成「改」', '行1', 'g2', (d) => { beh(d, 'b-2').kind = '改' }],
  ['副作用里写了成员上没有的属性：b-2 的 effects.attrs 加「审核意见」', '行2', 'g2', (d) => { beh(d, 'b-2').effects.attrs.push('审核意见') }],
  ['查询的行为读了成员上没有的属性：b-4 的 reads 加「不存在的一栏」', '行2', 'g2', (d) => { beh(d, 'b-4').reads.push('不存在的一栏') }],
  ['行为的副作用里写了不是它产生的事件：b-3 的 events 写上 e-1', '行3', 'g2', (d) => { beh(d, 'b-3').effects.events = ['e-1'] }],
  ['查询的行为带了副作用：给 b-4 加 effects', '行4', 'g2', (d) => { beh(d, 'b-4').effects = { attrs: ['批到的分级和路径-分级'], events: [] } }],
  ['查询的行为没有谁调用：ds-1 调用 b-4 的那一步改成一句话', '行4', 'g2', (d) => { svc(d, 'ds-1').steps[0] = '定出她名下要开哪几个账户。' }],
  ['查询的行为的一步写了 { say, attrs }：b-4 第 1 步', '行8', 'g2', (d) => { beh(d, 'b-4').steps[0] = { say: '照分级和路径定开哪几个账户', attrs: ['批到的分级和路径-分级'] } }],
  ['查询的行为调用了修改的行为：b-4 加一步调用 b-3', '行8', 'g2', (d) => { beh(d, 'b-4').steps.push({ kind: '调用行为', ref: 'b-3' }) }],
  ['查询的行为既不回结果、又没有一步规则的检查：去掉 b-4 的 returns', '行8', 'g2', (d) => { delete beh(d, 'b-4').returns }],
  ['修改的行为副作用是空的、步骤全是规则的检查（只提醒）：b-8 的步骤只留一步检查，副作用清空', '行9', 'g2', (d) => { const b = beh(d, 'b-8'); b.steps = [{ kind: '规则的检查', short: '先前分到的是一部分', error: '已经是全额', rule: '先前分到的是一部分才补。', note: '只判不改。' }]; b.effects = { attrs: [], events: [] } }, '提醒'],
  ['行为的 kind 还写着「公式的计算」：b-4', '行10', 'g2', (d) => { beh(d, 'b-4').kind = '公式的计算' }],
  ['领域服务的一步还写着「用公式」：ds-1 第 1 步', '行10', 'g2', (d) => { svc(d, 'ds-1').steps[0].kind = '用公式' }],
  ['行为的一步还写着「用公式」：b-3 加一步用公式 b-4', '行10', 'g2', (d) => { beh(d, 'b-3').steps.push({ kind: '用公式', ref: 'b-4' }) }],
  ['副作用里状态的取值不存在：b-2 的 state.to 改成「签完了」', '行5', 'g2', (d) => { beh(d, 'b-2').effects.state.to = '签完了' }],
  ['走到两个状态里的一个，其中一个不是状态的取值：b-16 的 state.to 写成 [审核通过, 审完了]', '行5', 'g5', (d) => { beh(d, 'b-16').effects.state.to = ['审核通过', '审完了'] }],
  ['没有状态那一栏的成员写了 state：基金账户的 b-7', '行5', 'g2', (d) => { beh(d, 'b-7').effects.state = { to: '扣过了' } }],
  ['修改的行为没有写副作用（只提醒）：去掉 b-8 的 effects', '行6', 'g2', (d) => { delete beh(d, 'b-8').effects }, '提醒'],
  ['一步改的栏不在这个行为的副作用里：b-6 第 2 步的 attrs 加上「开立的日子」', '行7', 'g2', (d) => { beh(d, 'b-6').steps[1].attrs.push('开立的日子') }],
  ['一步写了 attrs 没有写 say：去掉 b-6 第 2 步的 say', '行7', 'g2', (d) => { delete beh(d, 'b-6').steps[1].say }],
  // 事件
  ['主题自己的事件没有命令发出：加一个 e-1，by 写 c-2，c-2 里没有一步发出它', '事1', 'g2', (d) => { ownEvent(d, 'c-2') }],
  ['主题自己的事件的 by 写成了行为（by 写发出它的命令）：加一个 e-1，by 写 b-2', '事1', 'g2', (d) => { ownEvent(d, 'b-2') }],
  ['几条命令都发出的事件，by 的一列里有一条不发出它：加一个 e-1，c-1 发出它，by 写 c-1、c-2', '事1', 'g5', (d) => { ownEvent(d, ['c-1', 'c-2']); feat(d, 'c-1').steps.push({ kind: '发出事件', ref: 'e-1' }) }],
  // 路线：都写在树上
  ['路线上的一步没有写谁来办：去掉 g-1.1 的 who', '路1', 'g2', (d) => { delete goal(d, 'g-1.1').who }],
  ['路线上的人不在命令许的人里：g-1.1 的 who 改成「财务」', '路1', 'g2', (d) => { goal(d, 'g-1.1').who = '财务' }],
  ['who 的一列里有一个不在命令许的角色里：g-2.1 的 who 写成 [照护伙伴, 财务]，c-5 只许照护伙伴', '路1', 'g5', (d) => { goal(d, 'g-2.1').who = ['照护伙伴', '财务'] }],
  ['who 写成了空的一列：g-2.1 的 who 写成 []', '路1', 'g5', (d) => { goal(d, 'g-2.1').who = [] }],
  ['who 的一列里有不是角色名字的：g-2.1 的 who 写成 [照护伙伴, 3]', '路1', 'g5', (d) => { goal(d, 'g-2.1').who = ['照护伙伴', 3] }],
  ['who 的一列里同一个角色写了两次：g-2.1 的 who 写成 [照护伙伴, 照护伙伴]', '路1', 'g5', (d) => { goal(d, 'g-2.1').who = ['照护伙伴', '照护伙伴'] }],
  ['who 既不是一个角色也不是一列：g-2.1 的 who 写成 { 角色: 照护伙伴 }', '路1', 'g5', (d) => { goal(d, 'g-2.1').who = { 角色: '照护伙伴' } }],
  ['可选的一步用了查询，没有写谁来办：加一步可选的查询，再去掉它的 who', '路1', 'g2', (d) => { addOptional(d); delete goal(d, 'g-1.3').who }],
  ['用只给别的系统调用的命令的一步写了 who：c-4 改成只写 exposed-to（聊天 app）、权限表里拿掉它那一行，g-2.1 的 who 留着', '路2', 'g2', (d) => { dropPerm(d, 'c-4'); feat(d, 'c-4')['exposed-to'] = ['聊天 app'] }],
  ['stage 不是 true：g-1.1 的 stage 写成「是」', '路7', 'g2', (d) => { goal(d, 'g-1.1').stage = '是' }],
  ['写 stage 的一句不在事项下面、也不在另一段下面：g-1.2.2 写上 stage', '路7', 'g2', (d) => { goal(d, 'g-1.2.2').stage = true }],
  ['路线上排了听自己事件的响应：加一个响应，g-2.1 改成用 h-1', '路3', 'g5', (d) => { addHandler(d); mgoal(d, 'g-2.1').feature = 'h-1' }],
  ['分路下面的一条路没有写 when：去掉 g-1.1.1 的 when', '路4', 'g5', (d) => { delete goal(d, 'g-1.1.1').when }],
  ['between 两项都是 null：加一步可选的查询，between 写成 [null, null]', '路5', 'g2', (d) => { addOptional(d); goal(d, 'g-1.3').between = [null, null] }],
  ['between 指着的不是同一层路线上的一步：加一步可选的查询，between 写成 [g-1.2.1, null]', '路5', 'g2', (d) => { addOptional(d); goal(d, 'g-1.3').between = ['g-1.2.1', null] }],
  ['between 只有一项：加一步可选的查询，between 写成 [g-1.2]', '路5', 'g2', (d) => { addOptional(d); goal(d, 'g-1.3').between = ['g-1.2'] }],
  ['不是可选的一步写了 between：g-1.2 写上 between', '路5', 'g2', (d) => { goal(d, 'g-1.2').between = ['g-1.1', null] }],
  ['optional 不是 true：g-2.3 的 optional 写成「是」', '路6', 'g2', (d) => { goal(d, 'g-2.3').optional = '是' }],
  ['留言没有写那句话：加一份 留言.json，里面一条没有 text', '留1', 'g2', (d) => { d['留言.json'] = { comments: [{ id: 'cm-1', about: { goal: 'g-1' }, at: '2026-12-02 10:00' }] } }],
  ['留言指着的那一处找不到了（只提醒）：加一条指着 g-99 的留言', '留2', 'g2', (d) => { d['留言.json'] = { comments: [{ id: 'cm-1', about: { goal: 'g-99' }, text: '这一句要改。', at: '2026-12-02 10:00' }] } }, '提醒'],
  ['树最上面一层的目的没有写名字（只提醒）：g-1 去掉 name', '树6', 'g2', (d) => { delete goal(d, 'g-1').name }, '提醒'],
  ['树上还写着速览（只提醒）：g-1 写上 tours', '树12', 'g5', (d) => { goal(d, 'g-1').tours = [{ title: '一次服务从记录到扣款', note: '照护伙伴记下，财务申报，审核通过以后扣款。', picks: ['g-1.1.1'] }] }, '提醒'],
  // 成员
  ['属性的分类不是定好的：参与者档案的「建档日期」写成「普通属性」', '成1', 'g2', (d) => { attr(d, '参与者档案', '建档日期').class = '普通属性' }],
  ['装着的东西的 kind 写成「子成员」：参与者档案的批到的分级和路径', '成2', 'g2', (d) => { kid(d, '参与者档案', '批到的分级和路径').kind = '子成员' }],
  ['many 写成 false：月结单的月结单明细', '成2', 'g5', (d) => { kid(d, '月结单', '月结单明细').many = false }],
  ['审计那一栏指不到一组值对象：基金账户加一份操作日志，再把它改成只有一个（去掉 many）', '成3', 'g2', (d) => { addLog(d); delete kid(d, '基金账户', '操作日志').many }],
  ['to 的 inner 指着根成员里没有的实体：加一栏指到参与者档案里面的联系人，再把 inner 改成「家属」', '成4', 'g2', (d) => { addInner(d); attr(d, '基金账户', '对账单寄给哪位联系人').to.inner = '家属' }],
  ['记了根内的号、却没有另一栏指着那个根：加那一栏，再去掉基金账户「哪位老人名下的」的 to', '成4', 'g2', (d) => { addInner(d); delete attr(d, '基金账户', '哪位老人名下的').to }],
  ['to 指着的成员不存在：基金账户「哪位老人名下的」指到「老人档案」', '成4', 'g2', (d) => { attr(d, '基金账户', '哪位老人名下的').to = { member: '老人档案' } }],
  ['to 写了同一个上下文里的主题和已有的根成员（只提醒）：基金账户「哪位老人名下的」写成 { topic: 这个主题, title: 参与者档案 }', '成10', 'g2', (d) => { attr(d, '基金账户', '哪位老人名下的').to = { topic: '参与者档案与她名下的钱', title: '参与者档案' } }, '提醒'],
  ['两个成员的行为用了同一个号：基金账户的第一个行为也写成 b-1（行为号在整个上下文里不重复）', '号2', 'g2', (d) => { member(d, '基金账户').behaviors[0].id = 'b-1' }],
  ['外部成员索引没有写 to（只提醒）：去掉基金账户「服务类型」的 to', '成5', 'g2', (d) => { delete attr(d, '基金账户', '服务类型').to }, '提醒'],
  ['状态那一栏没有写取值：去掉参与者档案「她在哪一段」的 values', '成6', 'g2', (d) => { delete attr(d, '参与者档案', '她在哪一段').values }],
  ['装着的东西在根成员上没有同名的一栏（只提醒）：把参与者档案装着的「批到的分级和路径」改个名字', '成7', 'g2', (d) => { kid(d, '参与者档案', '批到的分级和路径').name = '批的级别' }, '提醒'],
  ['成员没有写说明（只提醒）：去掉基金账户的 note', '成7', 'g2', (d) => { delete member(d, '基金账户').note }, '提醒'],
  // 测试、出处
  ['测试没有写结果：去掉 c-1/t1 的 then', '测1', 'g2', (d) => { delete feat(d, 'c-1').tests[0].then }],
  ['测试守的约束不存在：c-1/t1 的 guards 改成 g-9/c9', '测2', 'g2', (d) => { feat(d, 'c-1').tests[0].guards = 'g-9/c9' }],
  ['领域核心里的测试守的约束哪个主题都没有：b-17/t1 的 guards 改成 g-9/c9', '测2', 'g2', (d) => { beh(d, 'b-17').tests[0].guards = 'g-9/c9' }],
  ['领域核心里的测试守的约束，那个主题的 mapping 里没有列它：g-2.1/c1 的 tests 清空', '约10', 'g2', (d) => { mcons(d, 'g-2.1/c1').tests = [] }],
  ['出处写到了答案那一边：给命令 c-1 写上 source', '出1', 'g2', (d) => { feat(d, 'c-1').source = '手册第 3 节' }],
  // 段的名字、只列了的业务事项
  ['一段没有写名字（只提醒）：g-1.1 写成一段，不写 name', '树10', 'g2', (d) => { goal(d, 'g-1.1').stage = true }, '提醒'],
  ['段的名字超过八个字（只提醒）：g-1.1 的名字写成一整句', '树10', 'g5', (d) => { goal(d, 'g-1.1').name = '把服务记下来再交上去申报' }, '提醒'],
  ['同一个事项下面两段同名（只提醒）：g-1.1、g-1.2 都叫「申报」', '树10', 'g5', (d) => { goal(d, 'g-1.1').name = '申报'; goal(d, 'g-1.2').name = '申报' }, '提醒'],
  ['只列了的业务事项（只提醒）：加一个只写了 name、desc、scene 的事项', '树11', 'g2', (d) => { d['问题空间解构.json'].goals.push({ id: 'g-4', name: '挂失', desc: '老人的卡丢了，能先停掉。', scene: '王阿姨的卡丢了……因此要求：卡丢了能先停掉。' }) }, '提醒'],
  ['只列了的业务事项也没有写场景（只提醒）', '树11', 'g2', (d) => { d['问题空间解构.json'].goals.push({ id: 'g-4', name: '挂失', desc: '老人的卡丢了，能先停掉。' }) }, '提醒'],
]
for (const [what, code, t, mutate, level] of THEME_CASES2) {
  const base = new Set(checkT(loadS(t)).warns.map((w) => w.text))
  const d = loadS(t); let res
  try { mutate(d); res = checkT(d) } catch (e) { check('新写法的主题（' + t + '）：' + what, false, String(e && e.stack)); continue }
  const list = level === '提醒' ? res.warns.filter((w) => !base.has(w.text)) : res.errs
  check('新写法的主题（' + t + '）：' + what, list.some((e) => e.code === code) && !res.errs.some((e) => e.code === '脚本'), '该由 ' + code + ' 查出来。报的是：\n' + [...res.errs, ...res.warns.filter((w) => !base.has(w.text))].map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
}
// 段都起了名字、名字各不相同：不提树10；只列了的事项不查树1、树2、答1，不报错
{
  const d = loadS('g5'); goal(d, 'g-1.1').name = '记服务'; goal(d, 'g-1.2').name = '申报'; goal(d, 'g-1.3').name = '扣款'
  const res = checkT(d)
  check('新写法的主题（g5）：三段都起了名字、各不相同，不提树10', !res.warns.some((w) => w.code === '树10') && !res.errs.length, res.warns.filter((w) => w.code === '树10').map((w) => w.text).join('\n'))
  const d2 = loadS('g2'); d2['问题空间解构.json'].goals.push({ id: 'g-4', name: '挂失', desc: '老人的卡丢了，能先停掉。', scene: '王阿姨的卡丢了……因此要求：卡丢了能先停掉。' })
  const res2 = checkT(d2)
  check('新写法的主题（g2）：只列了的事项没有子目的、没有 addressed、mapping 里没有它：不报错，只有一句树11', res2.errs.length === 0 && res2.warns.filter((w) => w.code === '树11').length === 1, res2.errs.map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
  const d3 = loadS('g2'); d3['问题空间解构.json'].goals.push({ id: 'g-4', name: '挂失', desc: '老人的卡丢了，能先停掉。', scene: '……', addressed: 'flow' })
  check('新写法的主题（g2）：写了 addressed 的事项不算只列了，照常查（没有子目的报错）', checkT(d3).errs.length > 0 && !checkT(d3).warns.some((w) => w.code === '树11'))
}
// who 写成一列：每一个角色都在那条命令许的角色里，不报错；只在一列里出现的角色也算树上有的，主题.json 的 intro.roles 写它不提醒
{
  const base = checkT(loadS('g5'))
  const d = loadS('g5'); perm(d, 'c-5').roles = ['照护伙伴', '护士']; goal(d, 'g-2.1').who = ['照护伙伴', '护士']; d['主题.json'].intro.roles.push({ who: '护士', says: '来这里留下照护管理的记录。' })
  const res = checkT(d)
  check('新写法的主题（g5）：who 写成一列、每一个都在权限表那一行许的角色里，不报错', res.errs.length === base.errs.length && !res.errs.some((e) => e.code === '路1'), res.errs.map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
  check('新写法的主题（g5）：只在 who 的一列里出现的角色也算树上有的，intro.roles 写它不提醒', !res.warns.some((w) => w.text.includes('护士')) && res.warns.length === base.warns.length, res.warns.map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
  const d1 = loadS('g5'); goal(d1, 'g-2.1').who = ['照护伙伴']
  check('新写法的主题（g5）：who 写成只有一个角色的一列，和写一个角色一样不报错', checkT(d1).errs.length === base.errs.length, checkT(d1).errs.map((e) => e.text).join('\n'))
}
// 只给别的系统调用的命令排在路线上、不写 who，不报路1、路2
{
  const d = loadS('g2'); dropPerm(d, 'c-4'); feat(d, 'c-4')['exposed-to'] = ['聊天 app']; delete goal(d, 'g-2.1').who
  const res = checkT(d)
  check('新写法的主题（g2）：只给别的系统调用的命令排在路线上、不写 who，不报路1、路2', !res.errs.some((e) => ['路1', '路2'].includes(e.code)), res.errs.map((e) => e.text).join('\n'))
}
// 过渡期：命令、查询上还写着 who、权限表里没有它那一行的，照旧拿命令上的 who 用，不报错，只提醒一句该挪了（权6）
{
  const base = checkT(loadS('g2'))
  const d = loadS('g2'); for (const x of d['权限.json'].items) feat(d, x.id).who = x.roles; d['权限.json'].items = []
  const res = checkT(d)
  check('过渡期（g2）：谁能做都还写在命令、查询上、权限表是空的，错的条数和搬完的一样', res.errs.length === base.errs.length, res.errs.map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
  check('过渡期（g2）：只多一句提醒该挪了（权6），一个主题一句', res.warns.length === base.warns.length + 1 && res.warns.filter((w) => w.code === '权6').length === 1, res.warns.map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
  const d2 = loadS('g2'); for (const x of d2['权限.json'].items) feat(d2, x.id).who = x.roles; delete d2['权限.json']
  check('过渡期（g2）：没有权限表这个文件、谁能做都写在命令上，错的条数和搬完的一样', checkT(d2).errs.length === base.errs.length, checkT(d2).errs.map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
  const d3 = loadS('g2'); dropPerm(d3, 'c-1'); feat(d3, 'c-1').who = ['财务']
  check('过渡期（g2）：权限表里没有 c-1、命令上写着只许财务，树上照护伙伴来办的那一步照命令上的 who 报路1', checkT(d3).errs.some((e) => e.code === '路1' && e.text.includes('还没挪进权限表')), checkT(d3).errs.map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
  const d4 = loadS('g2'); perm(d4, 'c-1').roles = ['照护伙伴', '财务']
  check('多许一个角色只改权限表、不改树：c-1 那一行加上财务，不报错', checkT(d4).errs.length === base.errs.length, checkT(d4).errs.map((e) => '〔' + e.code + '〕' + e.text).join('\n'))
}
// 路线上一句 none 下面只剩一条路（另一句停在值上）：不是分路，不要 when
{
  const d = loadS('g5'), fork = goal(d, 'g-1.1'), way2 = goal(d, 'g-1.1.2')
  fork['sub-goals'] = fork['sub-goals'].filter((k) => k !== way2)
  fork['sub-goals'].push({ id: 'g-1.1.3', desc: '每一次服务记下的数量查得到。', stop: '一个成员的属性记得下：记在服务记录上。', made: '推出来的' })
  delete goal(d, 'g-1.1.1').when
  const res = checkT(d)
  check('新写法的主题（g5）：路线上一句 none 下面只剩一条路，不报路4', !res.errs.some((e) => e.code === '路4'), res.errs.map((e) => e.text).join('\n'))
}
// 路线上一句 none 下面只剩一条路（另一句对着一个只由行为调用的查询的行为）：也不是分路，不要 when
{
  const d = loadS('g5'), fork = goal(d, 'g-1.1'), way2 = goal(d, 'g-1.1.2'), m = d['成员.json'].members.find((x) => x.behaviors.some((b) => b.kind === '修改的行为' && b.effects))
  const host = m.behaviors.find((b) => b.kind === '修改的行为' && b.effects), seen = (m.attrs || []).find((a) => a && a.name)
  fork['sub-goals'] = fork['sub-goals'].filter((k) => k !== way2)
  m.behaviors.push({ id: 'b-92', name: '判一下', kind: '查询的行为', in: [], reads: [seen.name], steps: ['照这一栏判一下。'], returns: '判出来的结果。' })
  host.steps.push({ kind: '调用行为', ref: 'b-92' })
  fork['sub-goals'].push({ id: 'g-1.1.3', desc: '判得出这一栏怎么样。', stop: '一个成员的行为办得成：它自己判得了。', made: '推出来的' })
  d['mapping.json'].mapping.goals.push({ goal: 'g-1.1.3', action: { kind: '查询的行为', ref: 'b-92' }, fact: [m.name + '-' + seen.name] })
  delete goal(d, 'g-1.1.1').when
  const res = checkT(d)
  check('新写法的主题（g5）：路线上一句 none 下面另一句对着只由行为调用的查询的行为，只剩一条路，不报路4', !res.errs.some((e) => e.code === '路4'), res.errs.map((e) => e.text).join('\n'))
}
// tools/check-theme.js 查的每一条，至少有一种改坏了能查出来的测试。「脚本」那一条是核对脚本自己出错时才报的，靠改坏数据测不到，不算在里面
{
  const tested = new Set([...THEME_CASES.map((c) => c[1]), ...THEME_CASES2.map((c) => c[1])])
  const missing = THEME_CHECKS.map((c) => c[0]).filter((c) => c !== '脚本' && !tested.has(c))
  check('tools/check-theme.js 查的每一条都有反面的测试', missing.length === 0, '这几条还没有：' + missing.join('、'))
}
clean(); write(A + '业务/模块业务/g2.json', { topic: 'g9', groups: [], asks: [{ id: 'q-1' }, { id: 'q-1' }] })
r = run()
check('旧写法的主题（一个主题一个文件）：只提醒一句还是旧写法，里面的毛病不再查', r.code === 0 && r.out.includes('这个主题还是旧写法，要照新结构改写') && r.out.includes('模块业务/g2.json') && r.out.includes(W(1)), r.out)
broken('问题/ 下文件夹的名字不是全局图上的主题', () => copyDir(path.join(P, T1), path.join(P, A, '业务/问题/g7')), 'g7 不是全局图上的主题', '问题/g7/主题.json')
broken('同一个主题又有 问题/<主题>/ 又有旧写法的文件', () => write(A + '业务/模块业务/g1.json', { topic: 'g1', groups: [] }), '主题 g1 已经有新写法的 问题/g1/', '模块业务/g1.json')
clean(); write(A + '业务/概念/g1.json', { topic: 'g1', title: '开户', concepts: [], external: [], edges: [] })
r = run()
check('新写法的主题还留着概念文件：只提醒拿掉', r.code === 0 && r.out.includes('概念图由页面照领域核心（答案/领域核心/）算，这一份概念文件拿掉') && r.out.includes('业务/概念/g1.json') && r.out.includes(W(1)), r.out)
clean(); copyDir(path.join(P, T1), path.join(P, A, '业务/问题/g2')); write(A + '业务/答案/应用层/g2.json', read(A + '业务/答案/应用层/g1.json'))
edit(A + '业务/答案/权限.json', (d) => { d.items.push(...d.items.filter((x) => x.topic === 'g1').map((x) => ({ ...x, topic: 'g2' }))) })
for (const t of ['g1', 'g2']) edit(A + '业务/问题/' + t + '/问题空间解构.json', (d) => { d.goals[0].source = '代码 src/account/open.ts' })
r = run()
check('目的的出处里写着的代码文件也在别的主题的出处里：只提醒，写着文件和主题', r.code === 0 && r.out.includes('出处里写着的 src/account/open.ts 也在别的主题（g2）的出处里') && r.out.includes('出处里写着的 src/account/open.ts 也在别的主题（g1）的出处里') && r.out.includes(W(2, ALL + 1)), r.out)
clean()
r = spawnSync(process.execPath, [path.join(__dirname, 'check-theme.js'), path.join(P, T1)], { encoding: 'utf8' })
check('单跑 tools/check-theme.js 查一个主题的文件夹：印出数，没有错，退出码 0', r.status === 0 && r.stdout.includes('错：没有。') && r.stdout.includes('数：目的 '), r.stdout + r.stderr)
r = spawnSync(process.execPath, [path.join(__dirname, 'check-theme.js'), '--list'], { encoding: 'utf8' })
check('tools/check-theme.js --list：一条一行，号、错还是提醒、查的是什么', r.status === 0 && r.stdout.trim().split('\n').length === require('./check-theme.js').CHECKS.length + 1 && r.stdout.includes('| 文1 | 错 |'), r.stdout.slice(0, 400))


clean(); write(A + '界面/g1/g-1/旧的.html', '<p>没人用</p>')
r = run()
check('哪一屏都没用到的小样文件：只提醒，不算错', r.code === 0 && r.out.includes('提醒') && r.out.includes('旧的.html'), r.out)
clean(); edit(B + '界面/m1/g-3.json', (d) => d.views[0].screens[0].does = [{ act: 'x', to: 'nope' }])
r = run('后台')
check('只查一个上下文时，别的上下文的毛病不报', r.code === 0, r.out)

fs.rmSync(P, { recursive: true, force: true })
if (fails.length) { for (const f of fails) console.log('✗ ' + f); console.log(`${n} 条，${fails.length} 条不过`); process.exit(1) }
console.log(`${n} 条，全过`)
