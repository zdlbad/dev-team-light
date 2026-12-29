// scene.js 的检查：在临时目录里起一个空项目，把每个命令跑一遍，看印出来的、现场.json、派工/、日志/ 对不对。
// 用法：node tools/scene.check.js   （全过退出码 0；有不过的列出来、退出码 1）
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const SCENE = path.join(__dirname, 'scene.js')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scene-check-'))
const P = path.join(root, 'design')          // 工作区
const pad = (n) => String(n).padStart(2, '0')
const d = new Date(), today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

const write = (rel, data) => { const p = path.join(P, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data, null, 2)); return p }
const read = (rel) => JSON.parse(fs.readFileSync(path.join(P, rel), 'utf8'))
const logs = () => { const p = path.join(P, '日志', today + '.jsonl'); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)) : [] }
const run = (...args) => { const r = spawnSync(process.execPath, [SCENE, P, ...args], { encoding: 'utf8' }); return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') } }
const brief = (name, data) => write(`_briefs/${name}.json`, data)

// 空项目
write('现场.json', { now: [], waiting: [] })

const fails = []
let n = 0
function check(name, ok, detail) { n++; if (!ok) fails.push(name + (detail ? '\n    ' + String(detail).trim().split('\n').join('\n    ') : '')) }

// —— dispatch ——
let r = run('dispatch', brief('biz', { role: '业务建模', context: '后台', task: '后台/报销/g-1', stage: '业务', step: '写模块的业务', reads: ['a'], writes: ['上下文/后台/业务/模块/报销/问题/问题空间解构.json'], stop: '停' }))
check('dispatch：印派出和「现在就起」', r.code === 0 && r.out.includes('派出 业务建模') && r.out.includes(`派工/${today}-01.json`) && r.out.includes('现在就起业务建模'), r.out)
check('dispatch：task 写派活的单位的键（带斜杠），不提醒', !r.out.includes('提醒'), r.out)
check('dispatch：现场多一项、派工书存一份、日志记派出', read('现场.json').now.length === 1 && read('现场.json').now[0].step === '写模块的业务' && read(`派工/${today}-01.json`).role === '业务建模' && logs().at(-1).kind === '派出')
r = run('dispatch', brief('biz2', { role: '业务建模', context: '后台', step: '再来一件' }))
check('dispatch：同一个角色同一个上下文还在干就不让派', r.code === 1 && r.out.includes('还在干'), r.out)
r = run('dispatch', brief('biz3', { role: '业务建模', context: '手机', step: '另一个上下文的' }))
check('dispatch：同一个角色换一个上下文可以派', r.code === 0 && r.out.includes('同时在干'), r.out)
fs.writeFileSync(path.join(P, '派工', '备注.txt'), 'x')
r = run('dispatch', brief('ui', { role: 'UI 设计', context: '后台', task: 'N-1', step: '出小样', writes: ['上下文/后台/界面/报销/g-1.1.json、g-1.1/'] }))
check('dispatch：序号接着当天最大的往下排，夹着别的文件也不撞', r.code === 0 && r.out.includes(`派工/${today}-03.json`), r.out)
check('dispatch：task 写成需求编号那种（不带斜杠）的照派，印一行提醒', r.code === 0 && r.out.includes('task 现在写派活的单位：<上下文>/<模块>/<号>') && r.out.includes('「N-1」') && logs().at(-1).task === 'N-1', r.out)

// —— dispatch 软件工程师：只列代码目录就行，不再要伪代码 ——
let o = run('dispatch', brief('eng', { role: '软件工程师', context: '后台', step: '写代码', writes: ['../packages/backend/src/'] })).out; run('back', 'x', '--role', '软件工程师')
check('dispatch：派软件工程师只列代码目录，不提醒', o.includes('派出 软件工程师') && !o.includes('提醒'), o)

// —— back ——
r = run('back', '交了')
check('back：几个人在干时要 --role', r.code === 1 && r.out.includes('要 --role'), r.out)
r = run('back', '交了', '--role', '业务建模')
check('back：同一个角色在几个上下文都在干时要 --context', r.code === 1 && r.out.includes('要 --context'), r.out)
const asks = brief('asks', [{ q: '这一屏放哪些栏？', lean: '放三栏' }, { to: '业务建模', q: '这一步谁做？' }, { to: '你', q: '这个小样的 a-1 怎么办？' }])
r = run('back', '小样出了', '--role', 'UI 设计', '--asks', asks, '--files', 'a,b')
check('back：问人的进等你答，问上游的不进、印一行转给谁', r.code === 0 && r.out.includes('1 条转给 业务建模') && read('现场.json').waiting.length === 2 && read('现场.json').waiting.map((q) => q.id).join() === 'q-1,q-3', r.out)
check('back：问题带内部字眼就提醒，并且写明已经挂上了', r.out.includes('q-3 已经挂上了') && r.out.includes('带内部字眼') && r.out.includes('小样'), r.out)
check('back：日志记交回（带 files）和每条问，问上游的带 to', logs().filter((e) => e.kind === '问').length === 3 && logs().find((e) => e.q === 'q-2').to === '业务建模' && logs().find((e) => e.kind === '交回' && e.role === 'UI 设计').files.join() === 'a,b')
check('back：交回的角色从现场去掉，别人还在', read('现场.json').now.map((x) => x.role + x.context).join() === '业务建模后台,业务建模手机')

// —— upstream、--answers、answered ——
r = run('upstream')
check('upstream：列还开着的问上游的问题，按问谁分组', r.out.includes('问业务建模') && r.out.includes('q-2') && r.out.includes('UI 设计问') && !r.out.includes('q-1 '), r.out)
const before = logs().length
r = run('back', '答了', '--role', '业务建模', '--context', '后台', '--answers', 'q-2,q-9')
check('--answers：编号不在开着的里就报错，什么都不记', r.code === 1 && r.out.includes('q-9') && logs().length === before && read('现场.json').now.length === 2, r.out)
r = run('back', '答了', '--role', '业务建模', '--context', '后台', '--answers', 'q-2')
check('--answers：日志记一条答，role 是答的角色', r.code === 0 && logs().at(-1).kind === '答' && logs().at(-1).role === '业务建模' && logs().at(-1).q === 'q-2', r.out)
check('upstream：答了就不再列', run('upstream').out.includes('没有开着的'))
run('ask', brief('asks2', [{ to: '架构', q: '这一样叫什么名字？' }, { to: '业务建模', q: '这条规则怎么算？' }]), '--role', '软件工程师', '--context', '后台')
r = run('answered', 'q-4', '--role', '架构', '看了名字文件')
check('answered：事后补记答了', r.code === 0 && logs().at(-1).kind === '答' && logs().at(-1).role === '架构' && logs().at(-1).text.includes('看了名字文件'), r.out)
r = run('answered', 'q-4', '--role', '架构')
check('answered：答过的再记就报错', r.code === 1, r.out)
r = run('answered', 'q-5')
check('answered：要 --role', r.code === 1, r.out)

// —— ask、drop ——
{ const sc = read('现场.json'), had = sc._qn; delete sc._qn; write('现场.json', sc)
  const before = read('现场.json').waiting.map((q) => q.id)
  r = run('ask', brief('asks2b', [{ q: '旧的现场没有记发到几号，新挂的会不会撞号？' }]), '--role', '指挥')
  const got = read('现场.json').waiting.at(-1).id
  check('ask：现场上没有记发到几号、却已经有问题的，从最大的号接着发，不撞号', r.code === 0 && !before.includes(got), r.out + ' ' + got)
  run('drop', got, '测试完了'); const sc2 = read('现场.json'); sc2._qn = Math.max(had ?? 0, sc2._qn ?? 0); write('现场.json', sc2) }
r = run('ask', brief('asks3', [{ q: '先做哪一条？' }]), '--role', '指挥')
check('ask：不交回也能挂给人', r.code === 0 && read('现场.json').waiting.at(-1).role === '指挥' && r.out.includes('挂上 1'), r.out)
r = run('ask', brief('asks4', [{ q: 'x' }]))
check('ask：要 --role', r.code === 1, r.out)
r = run('drop', 'q-1', '记进模块的待定里了')
check('drop：撤等你答里的，日志记撤问', r.code === 0 && !read('现场.json').waiting.some((q) => q.id === 'q-1') && logs().at(-1).kind === '撤问' && logs().at(-1).q === 'q-1', r.out)
r = run('drop', 'q-5', '改记进模块的留言了')
check('drop：也能撤还开着的问上游的问题', r.code === 0 && logs().at(-1).kind === '撤问' && logs().at(-1).q === 'q-5' && run('upstream').out.includes('没有开着的'), r.out)
r = run('drop', 'q-99', 'x')
check('drop：两边都没有的编号报错', r.code === 1 && r.out.includes('q-99'), r.out)

// —— 一个模块：done、note、pending 都照它 ——
// 后台的模块「报销」：事项 g-1 分两段（g-1.1「填单提交」、g-1.2「审核」），另有一步 g-1.3 不在段里；事项 g-2 没有分段；事项 g-3 只列了
const TH = '上下文/后台/业务/模块/报销/问题/', ANS = '上下文/后台/业务/模块/报销/答案/'
write('项目.json', { name: '检查用', contexts: [{ id: 'c1', name: '后台', ends: ['网页'] }] })
write(TH + '模块.json', { title: '报销', summary: '定下垫付的钱该不该付' })
write(TH + '问题空间解构.json', { goals: [
  { id: 'g-1', name: '费用报销的提交与支付', desc: '垫付的钱交得上来、审得清楚', addressed: 'flow', 'sub-goals': [
    { id: 'g-1.1', name: '填单提交', stage: true, desc: '申请人交上报销单', addressed: 'feature', who: '申请人', constraints: [{ id: 'g-1.1/c1', desc: '一张单子至少一行费用' }], 'sub-goals': [] },
    { id: 'g-1.2', name: '审核', stage: true, desc: '经理审过', addressed: 'feature', who: '部门经理', 'sub-goals': [] },
    { id: 'g-1.3', desc: '还没付的单子收得回来', optional: true, addressed: 'feature', who: '申请人', 'sub-goals': [] }] },
  { id: 'g-2', name: '部门预算的设立', desc: '每个部门一年有一笔预算', addressed: 'flow', 'sub-goals': [{ id: 'g-2.1', desc: '财务设好预算', stop: '一个成员的行为办得成：设预算' }] },
  { id: 'g-3', name: '出差借款的冲销', desc: '借的备用金都冲销清楚', scene: '小王借了五千元……' }] })
// 应用层在 答案/应用层.json；成员一个根一个文件、领域服务一份，在 答案/领域核心/，都归这个模块
write(ANS + '应用层.json', { commands: [{ id: 'c-1', name: '交报销单', steps: [{ kind: '调用行为', ref: 'b-1' }, { kind: '调用行为', ref: 'ds-1' }] }], queries: [{ id: 'q-1', name: '看一张报销单' }] })
write(ANS + '领域核心/报销单.json', { name: '报销单', behaviors: [{ id: 'b-1', name: '交上来' }] })
write(ANS + '领域核心/领域服务.json', { services: [{ id: 'ds-1', name: '算能报多少' }] })

// —— done：照派活的单位记 ——
r = run('done', '后台/报销/g-1.2', '代码交回，测试过了，原型打得开')
check('done：一段做完，日志记一条做完，task 是这一段的键，context 是上下文，role 是指挥', r.code === 0 && logs().at(-1).kind === '做完' && logs().at(-1).task === '后台/报销/g-1.2' && logs().at(-1).context === '后台' && logs().at(-1).role === '指挥' && r.out.includes('「审核」'), r.out)
r = run('done', '后台/报销/g-1.2')
check('done：记过的再记就报错', r.code === 1 && r.out.includes('已经记过'), r.out)
check('done：分了段的事项里不在哪一段里的几步，用事项的号记', run('done', '后台/报销/g-1').code === 0 && logs().at(-1).task === '后台/报销/g-1')
check('done：没有分段的事项，用事项的号记', run('done', '后台/报销/g-2').code === 0 && logs().at(-1).task === '后台/报销/g-2')
r = run('done', 'N-9')
check('done：需求编号那种（不是 <上下文>/<模块>/<号>）报错，说照段记', r.code === 1 && r.out.includes('N-9') && r.out.includes('照段记做完：<上下文>/<模块>/<段的号>'), r.out)
r = run('done', '后台/报销/g-1.2.1')
check('done：号不是一个派活的单位（段里面的一步）报错，列出这个模块里有哪几个', r.code === 1 && r.out.includes('没有派活的单位 g-1.2.1') && r.out.includes('g-1.1「填单提交」'), r.out)
r = run('done', '后台/报销/g-3')
check('done：只列了的事项报错', r.code === 1 && r.out.includes('「出差借款的冲销」只列了'), r.out)
check('done：上下文、模块找不到，都报错', run('done', '手机/报销/g-1').code === 1 && run('done', '后台/没有的/g-1').code === 1 && run('done', '后台/没有的/g-1').out.includes('没有模块「没有的」'))
check('done：要说哪个派活的单位', run('done').code === 1)

// —— note：指挥替人或者角色记一条留言 ——
const CMF = TH + '留言.json', cms = () => read(CMF).comments
r = run('note', '后台/报销', '经理出差的时候，单子能不能转给副经理审', '--about', 'g-1.2', '--from', '你')
check('note：写进模块的 留言.json，起号 cm-1，指着那一句目的，带 from', r.code === 0 && cms()[0].id === 'cm-1' && cms()[0].about.goal === 'g-1.2' && cms()[0].from === '你' && cms()[0].text === '经理出差的时候，单子能不能转给副经理审', r.out)
check('note：日志记一条「留言」，role 是指挥，q 是 module/<模块>/<留言号>', logs().at(-1).kind === '留言' && logs().at(-1).role === '指挥' && logs().at(-1).q === 'module/报销/cm-1' && logs().at(-1).context === '后台')
r = run('note', '后台/报销', '比一句话大的一件事')
check('note：不写 --about 指着整个模块，不写 --from 算「你」', r.code === 0 && cms()[1].about.module === true && cms()[1].from === '你', r.out)
run('note', '后台/报销', '约束上的一句', '--about', 'g-1.1/c1', '--from', 'UI 设计'); run('note', '后台/报销', '命令上的一句', '--about', 'c-1'); run('note', '后台/报销', '行为上的一句', '--about', 'b-1'); run('note', '后台/报销', '领域服务上的一句', '--about', 'ds-1')
check('note：约束号指着约束，命令、行为、领域服务的号指着那一样（in），from 写角色的名字', cms()[2].about.constraint === 'g-1.1/c1' && cms()[2].from === 'UI 设计' && cms()[3].about.in === 'c-1' && cms()[4].about.in === 'b-1' && cms()[5].about.in === 'ds-1', JSON.stringify(cms()))
r = run('note', '后台/报销', 'x', '--about', 'g-9.9')
check('note：号在模块里找不到，报错，不记', r.code === 1 && r.out.includes('g-9.9') && cms().length === 6, r.out)
check('note：模块找不到的报错；没有那句话的说用法', run('note', '后台/没有的', 'x').code === 1 && run('note', '后台/没有的', 'x').out.includes('没有模块「没有的」') && run('note', '后台/报销').out.includes('用法'))
{ const s0 = read('现场.json'); write('现场.json', { ...s0, now: [...s0.now, { role: '业务建模', context: '后台', step: '改模块', since: '2026-01-01 09:00', writes: ['上下文/后台/业务/模块/报销/'] }] })
  r = run('note', '后台/报销', '这时候记')
  check('note：那个模块正被一个角色写着，报错「<角色>正在改这个模块，等它交回再记」', r.code === 1 && r.out.includes('业务建模正在改这个模块，等它交回再记') && cms().length === 6, r.out)
  write('现场.json', s0) }
r = run('notes')
check('notes：一个模块一组，写着留言在哪个文件里；指挥记的带上是谁说的', r.out.includes('「后台」业务 · 报销（业务/模块/报销/问题/留言.json）') && r.out.includes('经理出差的时候，单子能不能转给副经理审（你 说的，指挥记）') && r.out.includes('（UI 设计 说的，指挥记）'), r.out)

// —— pending：一个派活的单位一行 ——
write('上下文/后台/界面/报销/g-1.2.json', { module: '报销', goal: 'g-1.2', views: [{ who: '部门经理', screens: [{ id: 'todo', title: '待审', decidedAt: '2026-01-01' }, { id: 'approve', title: '审一张' }] }] })
write('上下文/后台/界面/N-1.json', { req: 'N-1', title: '直接放在界面下面的', views: [{ who: '管理员', screens: [{ id: 'a', title: '没定的' }] }] })
write('上下文/后台/界面/报销/g-1.2/留言.json', { comments: [{ id: 'cm-1', screen: 'approve', text: '按钮放右边', at: '2026-01-01 10:00' }] })
r = run('pending')
check('pending：一个派活的单位一行，写「模块名 › 事项名 › 段名」，键和几屏没定，指到第一屏没定的；直接放在 界面/ 下面的 json 不列；末尾带待处理留言几条', r.code === 0 && r.out.includes('报销 › 费用报销的提交与支付 › 审核  （后台/报销/g-1.2）  · 1 / 2 屏没定  → #后台/报销/g-1.2/approve') && !r.out.includes('N-1') && r.out.includes('待处理留言 7 条'), r.out)
r = run('notes')
check('notes：小样上的留言一份小样一组，带屏和文件', r.out.includes('「后台」界面 · 小样 报销/g-1.2（界面/报销/g-1.2/留言.json）') && r.out.includes('指着 屏 approve：按钮放右边'), r.out)
// —— 还是主题的摆法的上下文：读业务文件的命令说一句要先搬 ——
{ const old = 'x'; fs.mkdirSync(path.join(P, '上下文', '后台', '业务', '问题', 'g1'), { recursive: true })
  const a = run('done', '后台/报销/g-1.1'), b = run('note', '后台/报销', old), c = run('pending'), d2 = run('notes')
  check('上下文还是主题的摆法（业务/问题 还在）：done、note、pending、notes 都不照旧的读，说一句要先搬成模块，退出码 1', [a, b, c, d2].every((x) => x.code === 1 && x.out.includes('照主题摆的') && x.out.includes('先搬成模块')), a.out + b.out + c.out + d2.out)
  fs.rmSync(path.join(P, '上下文', '后台', '业务', '问题'), { recursive: true }) }

// —— show、pending 之外的 ——
const sc = read('现场.json'); sc.now.push({ role: '架构', context: '后台', step: '老的一件', since: '2020-01-01 08:00' }); write('现场.json', sc)
r = run('show')
check('show：一行一个在干的角色，派出很久的标出来', r.out.includes('架构（后台） 在干') && r.out.includes('很久了') && r.out.split('\n').find((l) => l.startsWith('业务建模（手机）')) && !r.out.split('\n').find((l) => l.startsWith('业务建模（手机）')).includes('很久了'), r.out)
check('show：后面照旧是整份现场', (() => { try { return JSON.parse(r.out.slice(r.out.indexOf('{'))).now.length === 2 } catch { return false } })(), r.out)
// 老日志里问上游的问题 to 还是旧名字「业务」：upstream 照「业务建模」列，和新问的在同一组
fs.writeFileSync(path.join(P, '日志', '2000-01-01.jsonl'), JSON.stringify({ ts: '09:00', kind: '问', role: '架构', context: '后台', q: 'q-old', text: '老日志里问的', to: '业务' }) + '\n')
r = run('upstream')
check('upstream：老日志里 to 写「业务」的，列在「问业务建模」那一组', r.out.includes('q-old') && r.out.split('\n').filter((l) => l === '问业务建模').length === 1 && !r.out.split('\n').includes('问业务'), r.out)
fs.rmSync(path.join(P, '日志', '2000-01-01.jsonl'))
r = run('没有的命令')
check('不认识的命令报错', r.code === 1, r.out)

// —— 同一个角色在同一个上下文同时干两件：写的文件不一样才让派，交回照派工书的号分 ——
write('现场.json', { now: [], waiting: [] })
r = run('dispatch', brief('two1', { role: '架构', context: '后台', step: '第一件', writes: ['上下文/后台/模型/报销/'] }))
const ord1 = read('现场.json').now[0].order
r = run('dispatch', brief('two2', { role: '架构', context: '后台', step: '第二件', writes: ['上下文/后台/模型/管钱/'] }))
check('dispatch：同一个角色同一个上下文，写的文件不一样可以再派一件；现场上各记着派工书的号', r.code === 0 && read('现场.json').now.length === 2 && /^\d{4}-\d\d-\d\d-\d+$/.test(ord1) && read('现场.json').now[1].order !== ord1, r.out)
r = run('dispatch', brief('two3', { role: '架构', context: '后台', step: '第三件', writes: ['上下文/后台/模型/管钱/'] }))
check('dispatch：写的文件有一样的不让派', r.code === 1 && r.out.includes('还在干') && r.out.includes('有一样的'), r.out)
r = run('dispatch', brief('two4', { role: '架构', context: '后台', step: '第四件', writes: ['上下文/后台/模型/管钱/名字.json'] }))
check('dispatch：写的是在干的那一份的文件夹下面的文件，也不让派', r.code === 1 && r.out.includes('有一样的'), r.out)
r = run('dispatch', brief('two5', { role: '架构', context: '后台', step: '第五件', writes: ['上下文/后台/模型/词表.md（只添报销的两个词）'] }))
r = run('dispatch', brief('two6', { role: '架构', context: '后台', step: '第六件', writes: ['上下文/后台/模型/词表.md（只添管钱的一个词）'] }))
check('dispatch：两份写同一个文件、各用括号写明只动哪一处的可以一起派，印出来请指挥留意', r.code === 0 && r.out.includes('留意') && r.out.includes('只添管钱的一个词') && r.out.includes('只添报销的两个词'), r.out)
r = run('dispatch', brief('two7', { role: '架构', context: '后台', step: '第七件', writes: ['上下文/后台/模型/词表.md'] }))
check('dispatch：写同一个文件、有一份没写明只动哪一处的不让派', r.code === 1 && r.out.includes('有一样的'), r.out)
for (const o of read('现场.json').now.slice(2).map((x) => x.order)) run('back', '交了', '--role', '架构', '--context', '后台', '--order', o)
r = run('back', '交了', '--role', '架构', '--context', '后台')
check('back：同一个角色在同一个上下文干着两件时要 --order', r.code === 1 && r.out.includes('要 --order'), r.out)
r = run('back', '交了', '--role', '架构', '--context', '后台', '--order', ord1)
check('back：给了 --order 只收那一件', r.code === 0 && read('现场.json').now.length === 1 && read('现场.json').now[0].step === '第二件', r.out)

fs.rmSync(root, { recursive: true, force: true })
if (fails.length) { for (const f of fails) console.log('✗ ' + f); console.log(`${n} 条，${fails.length} 条不过`); process.exit(1) }
console.log(`${n} 条，全过`)
