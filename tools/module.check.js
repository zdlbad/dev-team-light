// 模块的卡片（lib/card.js、tools/module.js）的检查：拿现编的两个模块直接算一张卡片，再对着样板印一遍。
// 用法：node tools/module.check.js   （全过退出码 0；有不过的列出来、退出码 1）
const path = require('path'), fs = require('fs'), os = require('os')
const { spawnSync } = require('child_process')
const ROOT = path.join(__dirname, '..'), SAMPLE = path.join(ROOT, 'sample')
const { cardOf, cardLines } = require(path.join(ROOT, 'lib', 'card.js'))
const { render } = require('./module.js')
const { pageData } = require(path.join(ROOT, 'lib', 'project.js'))
const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, 'module.js'), ...args], { encoding: 'utf8' })
const fails = []
let n = 0
function check(name, ok, detail) { n++; if (!ok) fails.push(name + (detail === undefined ? '' : '\n    ' + JSON.stringify(detail).slice(0, 500))) }

// —— 现编的：「开户」对外提供一条命令、一条查询、一个对外发布的事件，向「名录」查；「记账」叫「开户」办事、听它的事件；「名录」只在全局图上留了框 ——
const open = { module: '开户', data: { title: '开户', summary: '替客户把账户开好。', intro: { duty: ['管客户的账户：开、销。', '不管账户里的钱怎么记（「记账」）。', '账户一个人只开一个。'], roles: [{ who: '柜员', says: '来这里开户。' }] },
  members: [{ name: '账户' }], commands: [{ id: 'c-1', name: '开一个账户', exposed: true, steps: [{ kind: '外部查询', ref: { module: '名录', title: '查网点' } }] }, { id: 'c-2', name: '改手机号' }],
  queries: [{ id: 'q-1', name: '查一个账户在不在', exposed: true }, { id: 'q-2', name: '列出全部账户' }], events: [{ id: 'e-1', name: '账户已开', exposed: true }, { id: 'e-2', name: '手机号已改' }], handlers: [], 'scheduled-sys-jobs': [] } }
const book = { module: '记账', data: { title: '记账', summary: '', intro: { duty: [] }, members: [{ name: '流水' }],
  commands: [{ id: 'c-1', name: '记一笔', steps: [{ kind: '外部查询', ref: { module: '开户', title: '查一个账户在不在' } }, { kind: '外部命令', ref: { module: '开户', title: '开一个账户' } }] }],
  queries: [], events: [], handlers: [{ id: 'h-1', name: '账户开了就建一本账', listen: { module: '开户', title: '账户已开' }, steps: [] }], 'scheduled-sys-jobs': [] } }
const map = { modules: [{ id: '开户', does: ['开户销户'], members: ['账户'] }, { id: '记账', does: [], members: ['流水'] }, { id: '名录', does: ['政府定的网点'], members: ['网点'], note: '还没有原料' }], edges: [{ from: '记账', to: '名录', label: '记账的时候查网点' }] }
const routes = [{ file: '一笔钱', title: '一笔钱从进来到记好', items: ['开户/g-1', '开户/g-2', '记账/g-1', '开户/g-3'] }]
const all = { mods: [open, book], map, routes }
{
  const c = cardOf('开户', all)
  check('职责的句子照开头分成管什么、不管什么，别的留在职责里', c.written === true && c.summary === '替客户把账户开好。' && c.owns.join() === '客户的账户：开、销。' && c.notOwns.join() === '账户里的钱怎么记（「记账」）。' && c.duty.join() === '账户一个人只开一个。' && c.roles[0].who === '柜员', c)
  check('成员是归这个模块的；对外提供的命令、查询、事件只列标了 exposed 的', c.members.join() === '账户' && c.commands.join() === '开一个账户' && c.queries.join() === '查一个账户在不在' && c.events.join() === '账户已开', c)
  {
    // 对外提供的命令会发出的错误：它自己的检查发出的、它调用的行为和领域服务（领域服务再调用的行为）里的检查发出的，都列；没有标 exposed 的不列
    const o2 = JSON.parse(JSON.stringify(open))
    o2.data.members = [{ name: '账户', behaviors: [{ id: 'b-1', name: '开', steps: [{ kind: '规则的检查', error: '这个人已经有账户', rule: '一个人只开一个账户。' }, '记下账户'] }] }]
    o2.data.services = [{ id: 'ds-1', name: '核对身份再开', steps: [{ kind: '规则的检查', error: '身份证号对不上', short: '身份证号和名录里的一样' }, { kind: '调用行为', ref: 'b-1' }] }]
    o2.data.commands[0].steps = [{ kind: '规则的检查', error: '网点已经停办', rule: '停办的网点不能开户。' }, { kind: '调用领域服务', ref: 'ds-1' }]
    o2.data.commands[1].steps = [{ kind: '规则的检查', error: '手机号写法不对', rule: '手机号是十一位数字。' }]
    const c2 = cardOf('开户', { ...all, mods: [o2, book] }), es = c2.errors['开一个账户'] ?? [], ls2 = cardLines(c2)
    check('对外提供的命令会发出的错误：自己的检查、调用的领域服务、领域服务调用的行为里的都列，各带那条规则的话；没有标对外的命令不列，不会发出错误的查询不在里面', es.map((e) => e.name).join() === '网点已经停办,身份证号对不上,这个人已经有账户' && es[0].when === '停办的网点不能开户。' && es[1].when === '身份证号和名录里的一样' && !('改手机号' in c2.errors) && !('查一个账户在不在' in c2.errors) && Object.keys(c.errors).length === 0, c2.errors)
    check('印成文字：一个错误一行，排在对外提供的查询后面', ls2.filter((l) => l.includes('「开一个账户」会发出的错误')).length === 3 && ls2.some((l) => l.includes('这个人已经有账户：一个人只开一个账户。')) && ls2.findIndex((l) => l.includes('会发出的错误')) > ls2.findIndex((l) => l.includes('对外提供的查询')), ls2)
  }
  check('依赖的模块：照它的步骤里指着别的模块的算', c.calls.length === 1 && c.calls[0].module === '名录' && c.calls[0].queries.join() === '查网点', c.calls)
  check('依赖它的模块：照别的模块的步骤和响应听的事件算，查询的、调用命令的、订阅事件的分开', c.calledBy.length === 1 && c.calledBy[0].module === '记账' && c.calledBy[0].queries.join() === '查一个账户在不在' && c.calledBy[0].commands.join() === '开一个账户' && c.calledBy[0].events.join() === '账户已开', c.calledBy)
  check('所在的业务路线：路线上连着的几项在同一个模块里算一个环节，一个模块可以是不止一个环节', c.lines.length === 1 && c.lines[0].gates.join() === '1,3' && c.lines[0].of === 3 && c.lines[0].items.join() === 'g-1,g-2,g-3' && c.lines[0].title === '一笔钱从进来到记好', c.lines)
  const b = cardOf('记账', all)
  check('全局图上画了线、步骤里还没有写的也算依赖的模块，带着线上的那句话', b.calls.map((x) => x.module).join() === '开户,名录' && b.calls[1].label === '记账的时候查网点' && b.lines[0].gates.join() === '2', b.calls)
  const box = cardOf('名录', all)
  check('只在全局图上留了框的模块：也有卡片，标着还没有写，职责和成员取框上写的，依赖它的模块照别的模块算', box.written === false && box.summary === '政府定的网点' && box.members.join() === '网点' && box.note === '还没有原料' && box.calledBy.map((x) => x.module).sort().join() === '开户,记账' && box.commands.length === 0, box)
  check('哪里都没有的模块：没有卡片', cardOf('没有的', all) === null)
  const ls = cardLines(c)
  check('印成文字：一行一样，没有的写「（没有）」', ls[0].startsWith('开户') && ls.some((l) => l.includes('对外提供的命令') && l.includes('开一个账户')) && ls.some((l) => l.includes('依赖它的模块') && l.includes('记账')) && cardLines(box).some((l) => l.includes('对外提供的命令') && l.includes('（没有）')) && cardLines(box)[0].includes('还没有写'), ls)
}

// —— 样板 ——
{
  const one = render(SAMPLE, '样例系统', '她名下的钱'), whole = render(SAMPLE, '样例系统')
  const has = (lines, ...parts) => lines.some((l) => parts.every((p) => l.includes(p)))
  check('样板的一个模块：印得出职责、成员、对外提供的、依赖的模块、依赖它的模块、所在的业务路线', !one.error && one.lines[0] === '她名下的钱' && has(one.lines, '成员', '基金账户、扣款记录') && has(one.lines, '对外提供的命令', '把分到的钱落到她名下的基金账户上') && has(one.lines, '依赖的模块', '服务与申报') && has(one.lines, '依赖它的模块', '参与者档案', '服务与申报') && has(one.lines, '所在的业务路线', '一位老人从建档到收到月结单'), one)
  check('样板不写模块：全局图上的六个模块都印，只留了框的（比如「系统名录」）标着还没有写', !whole.error && ['参与者档案', '她名下的钱', '服务与申报'].every((m) => whole.lines.includes(m)) && whole.lines.filter((l) => !l.startsWith(' ') && l.includes('还没有写')).length === 3 && has(whole.lines, '系统名录', '还没有写'), whole.lines.filter((l) => !l.startsWith(' ')))
  const cards = pageData(SAMPLE, '业务').BIZ['样例系统'].CARDS
  check('业务页的数据里带着同一份卡片（BIZ[上下文].CARDS，照模块的名字取）', Object.keys(cards).length === 6 && ['参与者档案', '她名下的钱', '服务与申报', '系统名录'].every((m) => cards[m]) && cards['她名下的钱'].members.join() === '基金账户,扣款记录' && cards['系统名录'].written === false, Object.keys(cards))
  const a = run(SAMPLE, '样例系统', '她名下的钱'), b = run(SAMPLE, '样例系统', '没有的'), c = run(SAMPLE, '没有的'), d = run()
  check('命令行：印得出来退出码 0；模块、上下文找不到的说一句、列出有哪几个，退出码 1；参数不够印用法', a.status === 0 && a.stdout.trim() === one.lines.join('\n').trim() && b.status === 1 && b.stderr.includes('没有的') && b.stderr.includes('她名下的钱') && c.status === 1 && c.stderr.includes('样例系统') && d.status === 1 && d.stdout.includes('用法'), [b.stderr, c.stderr])
  const f = path.join(SAMPLE, '上下文', '样例系统', '业务', '全局图.json'), t = fs.statSync(f).mtimeMs
  render(SAMPLE, '样例系统')
  check('只读：印完样板里的文件没有动，也没有多出卡片的文件', fs.statSync(f).mtimeMs === t && !fs.existsSync(path.join(SAMPLE, '上下文', '样例系统', '业务', '模块', '她名下的钱', '卡片.json')))
}
{
  // 还是主题的摆法的工作区：不照旧的读
  const OLD = fs.mkdtempSync(path.join(os.tmpdir(), 'module-check-old-'))
  fs.writeFileSync(path.join(OLD, '项目.json'), JSON.stringify({ name: '旧的', contexts: [{ id: 'c1', name: '后台' }] }))
  fs.mkdirSync(path.join(OLD, '上下文', '后台', '业务', '问题', 'g1'), { recursive: true })
  const r = run(OLD, '后台')
  check('还是主题的摆法的上下文：说要先搬成模块，退出码 1', r.status === 1 && r.stderr.includes('先搬成模块') && !r.stderr.includes('    at '), r.stderr)
  fs.rmSync(OLD, { recursive: true, force: true })
}
if (fails.length) { for (const f of fails) console.log('✗ ' + f); console.log(`${n} 条，${fails.length} 条不过`); process.exit(1) }
console.log(`${n} 条，全过`)
