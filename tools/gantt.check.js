// 路线甘特图（lib/gantt.js、lib/gantt.html、tools/gantt.js）的检查：拿样板的那条路线出一次图，看摘得对不对、排得对不对；再看几种写错的路线文件报不报错。
// 用法：node tools/gantt.check.js   （全过退出码 0；有不过的列出来、退出码 1）
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const ROOT = path.join(__dirname, '..')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'gantt-check-'))
const fails = []
let n = 0
const check = (name, ok, detail) => { n++; if (!ok) fails.push(name + (detail ? '\n    ' + JSON.stringify(detail).slice(0, 300) : '')) }
const sample = path.join(ROOT, 'sample')
const routeFile = path.join(sample, '上下文', '样例系统', '业务', '路线', '一位老人从建档到收到月结单.json')
const run = (file, out) => spawnSync(process.execPath, [path.join(ROOT, 'tools', 'gantt.js'), sample, file, out], { encoding: 'utf8' })

const out = path.join(TMP, '图.html')
const r = run(routeFile, out)
check('样板的路线出得了图', r.status === 0, r.stderr)
const html = r.status === 0 ? fs.readFileSync(out, 'utf8') : ''
check('页面不引外面的文件', !/<script[^>]+src=|<link[^>]+href=|url\((?!#)/.test(html))
const m = html.match(/const D = (\{.*\})\n/)
const D = m ? JSON.parse(m[1]) : { items: [], edges: [] }
check('数据写进了页面', !!m)
check('点一个框，它涉及到的亮着、别的变淡', html.includes('function related()') && html.includes("((rel && !rel.has(n.key)) || !lit(n) ? ' dim' : '')"))
check('图例只列图上真有的：四项都能照有没有藏起来', ['judged', 'call', 'opt', 'wait'].every(k => html.includes('data-has="' + k + '"')) && html.includes('el.hidden = !has[el.dataset.has]'))
// 嵌在业务页里的时候，点左边的名字把那一样的模块和号传给业务页，业务页照它选中（消息里模块的名字放在 module 上）
check('嵌着的时候点名字把模块和号传出去', html.includes("ev.target.closest('.name .t')") && html.includes('module: all[k].topic, id: all[k].id'))
check('业务页收到以后照号选中', fs.readFileSync(path.join(ROOT, 'pages', '业务', '小样.html'), 'utf8').includes('ganttShut(); pick(ev.data.go.cx, ev.data.go.module, ev.data.go.id)'))
const all = {}
const walk = x => { all[x.key] = x; x.kids.forEach(walk) }
D.items.forEach(walk)
const edge = (from, to, kind) => D.edges.some(e => e.from === from && e.to === to && e.kind === kind)
check('经过的过程：样板的路线写了三个，交给了页面；页面画讲解的卡片、顶上的横带，属于一个过程的行左边铺它的颜色', (D.phases || []).length === 3 && D.phases.every(x => x.name && x.say && x.items.length) && html.includes('class="phsay"') && html.includes('class="row ph') && html.includes('PHOF[n.key]'))
check('点一个过程或者一个模块，属于它的亮着；和点框的高亮同一时刻只留一样', html.includes("closest('[data-ph], [data-topic]')") && html.includes('picked = null   //') && html.includes('picked = picked === k ? null : k; FOCUS = null'))
check('路线里的七项都在', D.items.length === 7, D.items.map(x => x.key))
check('只取一步的那一项是一步', all['她名下的钱/g-2.1'] && all['她名下的钱/g-2.1'].kind === 'step')
check('段带着名字', all['服务与申报/g-1.1'] && all['服务与申报/g-1.1'].stageName === '记录服务' && all['服务与申报/g-1.2'].stageName === '申报')
check('图上的模块照路线上头一次出现的先后列出来', JSON.stringify(D.topics.map(t => t.id)) === JSON.stringify(['参与者档案', '她名下的钱', '服务与申报']), D.topics)
// 模块之间的调用树上记着：记下分到资金那一步里有一步外部命令，指着「她名下的钱」的一条对外提供的命令；审核完了才扣款是路线文件里写的
check('一步里叫别的模块办的，摘成树上记着的依赖；被叫的那一步标着只给别的模块调用', edge('参与者档案/g-1.2', '她名下的钱/g-4.1', 'tree') && all['她名下的钱/g-4.1'].exposed === true && edge('服务与申报/g-1.3.1', '她名下的钱/g-2.1', 'judged'), D.edges.filter(e => e.kind !== 'seq'))
check('向别的模块查的那一样不在路线上的，记在那一步用到的路线以外的东西里', (all['她名下的钱/g-2.1'].outside || []).some(x => x.includes('服务与申报')), all['她名下的钱/g-2.1'].outside)
check('路线文件里写的依赖是判断的', edge('参与者档案/g-1', '服务与申报/g-1', 'judged'))
const s = k => all[k].s, e = k => all[k].e
check('有先后的接着排', s('参与者档案/g-1.2') >= e('参与者档案/g-1.1') && s('服务与申报/g-1.2') >= e('服务与申报/g-1.1'))
check('等系统外面的事占一格', all['参与者档案/g-1.2'].wait === 1 && s('参与者档案/g-1.2') === e('参与者档案/g-1.1') + 1)
{ const walk = (n, f) => { f(n); n.kids.forEach(k => walk(k, f)) }, br = []; D.items.forEach(n => walk(n, x => { if (x.kind === 'branch') br.push(x) }))
  check('下面不止一步的一路自己占一行，它下面的步骤不各带分路的标签；只有一步的一路带', br.length === 1 && br[0].key === '服务与申报/g-1.1.2' && br[0].name.startsWith('如果') && html.includes("if (n.kind === 'branch') h += '<small>分路</small>'") && html.includes("if (n.ownWhen && n.kind === 'step')")) }
check('先后和依赖的线分开画、图例各一项', html.includes('svg.lines path.seq') && html.includes('svg.lines path.tree') && html.includes('data-has="seq"') && html.includes('data-has="tree"'))
check('分路的并排', s('服务与申报/g-1.1.1') === s('服务与申报/g-1.1.2.1.1') - 1)
check('依赖把后面的往后推：判断的和树上记着的都推', s('服务与申报/g-1') >= e('参与者档案/g-1') && s('她名下的钱/g-2.1') >= e('服务与申报/g-1.3.1') && s('她名下的钱/g-4.1') >= e('参与者档案/g-1.2'))
check('可选的一步画在它可以办的那一格，不把后面的往后推', s('服务与申报/g-1.3.3') === e('服务与申报/g-1.3.1') && s('参与者档案/g-3.1') === s('参与者档案/g-3.2'))
check('没有依赖的可以同时走', s('参与者档案/g-3') === s('服务与申报/g-2'))

const { listRoutes, ganttHtml } = require('../lib/gantt.js')
const listed = listRoutes(path.join(sample, '上下文', '样例系统', '业务'))
check('存着的路线列得出来，带名字和那一句话', listed.length === 1 && listed[0].file === '一位老人从建档到收到月结单' && listed[0].title && listed[0].say, listed)
check('没有路线文件夹的列出来是空的', listRoutes(TMP).length === 0)
let threw = ''
{ const one = ganttHtml(sample, { title: 'x', context: '样例系统', items: ['服务与申报/g-1'] }).html, P = JSON.parse(one.split('const D = ')[1].split(String.fromCharCode(10))[0]).phases
  const one1 = ganttHtml(sample, { title: 'x', context: '样例系统', items: ['服务与申报/g-1.3'] }).html, P1 = JSON.parse(one1.split('const D = ')[1].split(String.fromCharCode(10))[0]).phases
  check('只画一段、分不出两段的：一个从头到尾的过程，名字是这一段的名字，有讲解', P1.length === 1 && P1[0].name === '审核' && !!P1[0].say && P1[0].items[0] === '服务与申报/g-1.3')
  check('只画一个分了段的业务事项、没有写过程的：一段当一个过程，名字是段的名字，讲解是它的目的', P.length === 3 && P[0].name === '记录服务' && P.every(x => x.say && x.items.length === 1)) }
try { ganttHtml(sample, { title: 'x', context: '样例系统', items: ['她名下的钱/g-9'] }) } catch (e) { threw = e.message }
check('函数碰到写错的路线是抛出一句话，不是退出', threw.includes('树上没有'), threw)
const base = JSON.parse(fs.readFileSync(routeFile, 'utf8'))
const bad = (name, change, word) => {
  const x = JSON.parse(JSON.stringify(base)); change(x)
  const f = path.join(TMP, name + '.json'); fs.writeFileSync(f, JSON.stringify(x))
  const b = run(f, path.join(TMP, name + '.html'))
  check('写错的路线报错：' + name, b.status === 1 && b.stderr.includes(word), b.stderr)
}
bad('没有的模块', x => x.items.push('没有的模块/g-1'), '没有「没有的模块」这个模块')
bad('没有的号', x => x.items.push('她名下的钱/g-9'), '树上没有')
bad('依赖指到路线外面', x => x.deps.push({ from: '参与者档案/g-1', to: '她名下的钱/g-2.3', why: '随便' }), '不在路线里')
bad('依赖没有原因', x => { delete x.deps[0].why }, '没有写原因')
bad('等的不是一步', x => x.waits.push({ before: '服务与申报/g-1', text: '等' }), '不是路线里的一步')
bad('过程包着的不在路线里', x => x.phases[0].items.push('服务与申报/g-9'), '不在路线里')
bad('过程没有名字', x => { delete x.phases[1].name }, '没有写名字')
bad('过程没有讲解', x => { delete x.phases[1].say }, '没有写讲解')
bad('过程没有写包着哪几样', x => { x.phases[2].items = [] }, '没有写它包着路线上的哪几样')
bad('没有 items', x => { x.items = [] }, 'items')

// 排先后的三处：拿一个现编的小工作区，两个模块。甲的两件事各调用一次乙的「起草稿」；乙的「批」调用甲的一步可选的「冻结」；甲有一步是定时任务。
{ const layout = require('../lib/layout.js')
  const W = path.join(TMP, '小工作区'), put = (t, goals, app, map) => {
    const L = layout.mod(path.join(W, '上下文', '小系统', '业务'), t); fs.mkdirSync(L.q, { recursive: true }); fs.mkdirSync(L.a, { recursive: true })
    const w = (f, x) => fs.writeFileSync(f === '应用层.json' ? L.app : path.join(L.q, f), JSON.stringify(x))
    w('模块.json', { title: t }); w('问题空间解构.json', { goals }); w('mapping.json', { mapping: { goals: map.map(([goal, feature]) => ({ goal, feature })) } })
    w('应用层.json', { commands: [], queries: [], handlers: [], 'scheduled-sys-jobs': [], events: [], ...app }) }
  const st = (id, desc, more) => ({ id, desc, ...more }), call = title => [{ kind: '外部命令', ref: { module: '乙', title } }]
  put('甲', [
    { id: 'g-1', name: '开发', addressed: 'flow', 'sub-goals': [st('g-1.1', '提交开发申请', { who: '买手' }), st('g-1.2', '每周提醒转正'), st('g-1.3', '转正', { who: '买手' }), st('g-1.4', '冻结', { optional: true, between: null })] },
    { id: 'g-2', name: '计划', addressed: 'flow', 'sub-goals': [st('g-2.1', '提交采购计划', { who: '计划员' }), st('g-2.2', '下单', { who: '计划员' })] },
  ], { commands: [{ id: 'c-1', name: '提交开发申请', steps: call('起草稿') }, { id: 'c-2', name: '转正' }, { id: 'c-3', name: '冻结', exposed: true }, { id: 'c-4', name: '提交采购计划', steps: call('起草稿') }, { id: 'c-5', name: '下单', steps: [{ kind: '外部查询', ref: { module: '供应商系统', title: '查报价' } }] }],
    'scheduled-sys-jobs': [{ id: 'sj-1', name: '每周提醒转正', at: '每周一早上' }] },
  [['g-1.1', 'c-1'], ['g-1.2', 'sj-1'], ['g-1.3', 'c-2'], ['g-1.4', 'c-3'], ['g-2.1', 'c-4'], ['g-2.2', 'c-5']])
  put('乙', [{ id: 'g-1', name: '安检', addressed: 'flow', 'sub-goals': [st('g-1.1', '起草稿'), st('g-1.2', '批', { who: '安检员' })] }],
    { commands: [{ id: 'c-1', name: '起草稿', exposed: true }, { id: 'c-2', name: '批', steps: [{ kind: '外部命令', ref: { module: '甲', title: '冻结' } }] }] },
    [['g-1.1', 'c-1'], ['g-1.2', 'c-2']])
  const route = { title: '小路线', context: '小系统', items: ['甲/g-1', '乙/g-1', '甲/g-2'], deps: [{ from: '乙/g-1.2', to: '甲/g-2.1', why: '计划要等安检批了' }] }
  let got = null, err = ''
  try { got = ganttHtml(W, route) } catch (x) { err = x.message }
  check('有定时任务的路线、同一步被调用两次的路线出得了图', !!got, err)
  const D2 = got ? JSON.parse(got.html.split('const D = ')[1].split(String.fromCharCode(10))[0]) : { items: [], edges: [] }
  const a2 = {}; const w2 = x => { a2[x.key] = x; x.kids.forEach(w2) }; D2.items.forEach(w2)
  check('路线以外用到的东西记在那一步上', got && (a2['甲/g-2.2'].outside || []).length === 1 && a2['甲/g-2.2'].outside[0].includes('供应商系统'))
  check('定时任务办的一步摘得出来，带着什么时候办，页面上谁来办写系统', !!a2['甲/g-1.2'] && a2['甲/g-1.2'].kind === 'step' && a2['甲/g-1.2'].at === '每周一早上' && html.includes("n.at ? '系统'") && html.includes('<dt>什么时候办</dt>'))
  check('同一步被调用两次：头一次把它往后推，第二次只画线、不推，格子不多出来', got && D2.edges.some(x => x.from === '甲/g-1.1' && x.to === '乙/g-1.1' && !x.again) && D2.edges.some(x => x.from === '甲/g-2.1' && x.to === '乙/g-1.1' && x.again) && a2['乙/g-1.1'].s === a2['甲/g-1.1'].e && got.slots <= 6, got && got.slots)
  check('可选的一步被依赖推到后面，不撑长它所在的业务事项', got && a2['甲/g-1.4'].s >= a2['乙/g-1.2'].e && a2['甲/g-1'].e === a2['甲/g-1.3'].e && a2['甲/g-1'].s === a2['甲/g-1.1'].s)
  let loop = ''
  try { ganttHtml(W, { ...route, deps: route.deps.concat({ from: '甲/g-2.2', to: '乙/g-1.2', why: '编一个圈' }) }) } catch (x) { loop = x.message }
  check('依赖真绕成圈的报一句话，不把格子越拉越多', loop.includes('绕成了一个圈'), loop) }


// 别的模块的响应听这个模块的事件：listen 写成 { module, title }，响应里叫别的模块办的那一步也摘成依赖
{ const layout = require('../lib/layout.js'), W = path.join(TMP, '听事件'), biz = path.join(W, '上下文', '小系统', '业务')
  const put = (t, goals, app, map, coreEvents) => { const L = layout.mod(biz, t); fs.mkdirSync(L.q, { recursive: true }); fs.mkdirSync(L.core, { recursive: true })
    fs.writeFileSync(path.join(L.q, '模块.json'), JSON.stringify({ title: t })); fs.writeFileSync(path.join(L.q, '问题空间解构.json'), JSON.stringify({ goals })); fs.writeFileSync(path.join(L.q, 'mapping.json'), JSON.stringify({ mapping: { goals: map.map(([goal, feature]) => ({ goal, feature })) } }))
    fs.writeFileSync(L.app, JSON.stringify({ commands: [], queries: [], handlers: [], 'scheduled-sys-jobs': [], events: [], ...app })); if (coreEvents) fs.writeFileSync(L.events, JSON.stringify({ events: coreEvents })) }
  put('报销', [{ id: 'g-1', name: '审核', addressed: 'flow', 'sub-goals': [{ id: 'g-1.1', desc: '通过一张报销单', who: '审核人' }] }], { commands: [{ id: 'c-1', name: '通过一张报销单', steps: [{ kind: '发出事件', ref: 'de-1' }] }] }, [['g-1.1', 'c-1']], [{ id: 'de-1', name: '报销单已审核通过', exposed: true }])
  put('管通知', [{ id: 'g-1', name: '通知', addressed: 'flow', 'sub-goals': [{ id: 'g-1.1', desc: '发一条通知' }] }], { commands: [{ id: 'c-1', name: '发一条通知', exposed: true }], handlers: [{ id: 'h-1', name: '审核通过了就付款', listen: { module: '报销', title: '报销单已审核通过' }, steps: [{ kind: '外部命令', ref: { module: '管钱', title: '付一笔该付的钱' } }] }] }, [['g-1.1', 'c-1']])
  put('管钱', [{ id: 'g-1', name: '付款', addressed: 'flow', 'sub-goals': [{ id: 'g-1.1', desc: '付一笔该付的钱' }] }], { commands: [{ id: 'c-1', name: '付一笔该付的钱', exposed: true }] }, [['g-1.1', 'c-1']])
  let got = null, err = ''
  try { got = ganttHtml(W, { title: '听事件', context: '小系统', items: ['报销/g-1', '管钱/g-1'] }) } catch (x) { err = x.message }
  const D3 = got ? JSON.parse(got.html.split('const D = ')[1].split(String.fromCharCode(10))[0]) : { edges: [] }
  check('一步发出的事件被别的模块的响应听了，响应里叫别的模块办的摘成依赖', D3.edges.some(x => x.from === '报销/g-1.1' && x.to === '管钱/g-1.1' && x.kind === 'tree' && x.why.includes('报销单已审核通过')), err || D3.edges)
  // 还是主题的摆法的上下文：说一句要先搬
  const old = path.join(TMP, '旧摆法'); fs.mkdirSync(path.join(old, '上下文', '小系统', '业务', '问题', 'g1'), { recursive: true })
  let said = ''
  try { ganttHtml(old, { title: 'x', context: '小系统', items: ['g1/g-1'] }) } catch (x) { said = x.message }
  check('还是主题的摆法的上下文：不照旧的读，说一句要先搬成模块', said.includes('照主题摆的') && said.includes('先搬成模块'), said) }

fs.rmSync(TMP, { recursive: true, force: true })
if (fails.length) { console.log(fails.length + ' 处没过（共 ' + n + ' 处）：\n  ' + fails.join('\n  ')); process.exit(1) }
// 不写输出路径的只查不写：路线文件旁边不留 html
{ const { execFileSync } = require('child_process'), R = path.join(sample, '上下文', '样例系统', '业务', '路线'), f = fs.readdirSync(R).find((x) => x.endsWith('.json'))
  const out2 = execFileSync('node', [path.join(ROOT, 'tools', 'gantt.js'), sample, path.join(R, f)], { encoding: 'utf8' })
  check('tools/gantt.js 不写输出路径：只说出得了图，路线文件旁边不留 html', out2.includes('出得了图') && !fs.readdirSync(R).some((x) => x.endsWith('.html')), out2) }
console.log('全过，' + n + ' 处')
