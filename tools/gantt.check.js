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
const routeFile = path.join(sample, '上下文', '样例系统', '业务', '问题', '路线', '一位老人从建档到收到月结单.json')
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
// 嵌在业务页里的时候，点左边的名字把那一样的主题和号传给业务页，业务页照它选中
check('嵌着的时候点名字把主题和号传出去', html.includes("ev.target.closest('.name .t')") && html.includes('topic: all[k].topic, id: all[k].id'))
check('业务页收到以后照号选中', fs.readFileSync(path.join(ROOT, 'pages', '业务', '小样.html'), 'utf8').includes('ganttShut(); pick(ev.data.go.cx, ev.data.go.topic, ev.data.go.id)'))
const all = {}
const walk = x => { all[x.key] = x; x.kids.forEach(walk) }
D.items.forEach(walk)
const edge = (from, to, kind) => D.edges.some(e => e.from === from && e.to === to && e.kind === kind)
check('经过的过程：样板的路线写了三个，交给了页面；页面画讲解的卡片、顶上的横带，属于一个过程的行左边铺它的颜色', (D.phases || []).length === 3 && D.phases.every(x => x.name && x.say && x.items.length) && html.includes('class="phsay"') && html.includes('class="row ph') && html.includes('PHOF[n.key]'))
check('点一个过程或者一个主题，属于它的亮着；和点框的高亮同一时刻只留一样', html.includes("closest('[data-ph], [data-topic]')") && html.includes('picked = null   //') && html.includes('picked = picked === k ? null : k; FOCUS = null'))
check('路线里的六项都在', D.items.length === 6, D.items.map(x => x.key))
check('只取一步的那一项是一步', all['g2/g-2.1'] && all['g2/g-2.1'].kind === 'step')
check('段带着名字', all['g5/g-1.1'] && all['g5/g-1.1'].stageName === '记录服务' && all['g5/g-1.2'].stageName === '申报')
// 同一个上下文里的主题之间不互相调用（共用领域核心），树上摘不出主题之间的依赖；审核完了才扣款是路线文件里写的
check('同一个上下文里摘不出主题之间的调用；审核到扣款的先后是路线文件里写的', !D.edges.some(e => e.kind === 'tree' || e.kind === 'call') && edge('g5/g-1.3.1', 'g2/g-2.1', 'judged'), D.edges)
check('路线文件里写的依赖是判断的', edge('g2/g-1', 'g5/g-1', 'judged'))
const s = k => all[k].s, e = k => all[k].e
check('有先后的接着排', s('g2/g-1.2') >= e('g2/g-1.1') && s('g5/g-1.2') >= e('g5/g-1.1'))
check('等系统外面的事占一格', all['g2/g-1.2'].wait === 1 && s('g2/g-1.2') === e('g2/g-1.1') + 1)
{ const walk = (n, f) => { f(n); n.kids.forEach(k => walk(k, f)) }, br = []; D.items.forEach(n => walk(n, x => { if (x.kind === 'branch') br.push(x) }))
  check('下面不止一步的一路自己占一行，它下面的步骤不各带分路的标签；只有一步的一路带', br.length === 1 && br[0].key === 'g5/g-1.1.2' && br[0].name.startsWith('如果') && html.includes("if (n.kind === 'branch') h += '<small>分路</small>'") && html.includes("if (n.ownWhen && n.kind === 'step')")) }
check('先后和依赖的线分开画、图例各一项', html.includes('svg.lines path.seq') && html.includes('svg.lines path.tree') && html.includes('data-has="seq"') && html.includes('data-has="tree"'))
check('分路的并排', s('g5/g-1.1.1') === s('g5/g-1.1.2.1.1') - 1)
check('依赖把后面的往后推', s('g5/g-1') >= e('g2/g-1') && s('g2/g-2.1') >= e('g5/g-1.3.1'))
check('可选的一步画在它可以办的那一格，不把后面的往后推', s('g5/g-1.3.3') === e('g5/g-1.3.1') && s('g2/g-3.1') === s('g2/g-3.2'))
check('没有依赖的可以同时走', s('g2/g-3') === s('g5/g-2'))

const { listRoutes, ganttHtml } = require('../lib/gantt.js')
const listed = listRoutes(path.join(sample, '上下文', '样例系统', '业务'))
check('存着的路线列得出来，带名字和那一句话', listed.length === 1 && listed[0].file === '一位老人从建档到收到月结单' && listed[0].title && listed[0].say, listed)
check('没有路线文件夹的列出来是空的', listRoutes(TMP).length === 0)
let threw = ''
{ const one = ganttHtml(sample, { title: 'x', context: '样例系统', items: ['g5/g-1'] }).html, P = JSON.parse(one.split('const D = ')[1].split(String.fromCharCode(10))[0]).phases
  const one1 = ganttHtml(sample, { title: 'x', context: '样例系统', items: ['g5/g-1.3'] }).html, P1 = JSON.parse(one1.split('const D = ')[1].split(String.fromCharCode(10))[0]).phases
  check('只画一段、分不出两段的：一个从头到尾的过程，名字是这一段的名字，有讲解', P1.length === 1 && P1[0].name === '审核' && !!P1[0].say && P1[0].items[0] === 'g5/g-1.3')
  check('只画一个分了段的业务事项、没有写过程的：一段当一个过程，名字是段的名字，讲解是它的目的', P.length === 3 && P[0].name === '记录服务' && P.every(x => x.say && x.items.length === 1)) }
try { ganttHtml(sample, { title: 'x', context: '样例系统', items: ['g2/g-9'] }) } catch (e) { threw = e.message }
check('函数碰到写错的路线是抛出一句话，不是退出', threw.includes('树上没有'), threw)
const base = JSON.parse(fs.readFileSync(routeFile, 'utf8'))
const bad = (name, change, word) => {
  const x = JSON.parse(JSON.stringify(base)); change(x)
  const f = path.join(TMP, name + '.json'); fs.writeFileSync(f, JSON.stringify(x))
  const b = run(f, path.join(TMP, name + '.html'))
  check('写错的路线报错：' + name, b.status === 1 && b.stderr.includes(word), b.stderr)
}
bad('没有的主题', x => x.items.push('g9/g-1'), '没有 g9 这个主题')
bad('没有的号', x => x.items.push('g2/g-9'), '树上没有')
bad('依赖指到路线外面', x => x.deps.push({ from: 'g2/g-1', to: 'g2/g-2.3', why: '随便' }), '不在路线里')
bad('依赖没有原因', x => { delete x.deps[0].why }, '没有写原因')
bad('等的不是一步', x => x.waits.push({ before: 'g5/g-1', text: '等' }), '不是路线里的一步')
bad('过程包着的不在路线里', x => x.phases[0].items.push('g5/g-9'), '不在路线里')
bad('过程没有名字', x => { delete x.phases[1].name }, '没有写名字')
bad('过程没有讲解', x => { delete x.phases[1].say }, '没有写讲解')
bad('过程没有写包着哪几样', x => { x.phases[2].items = [] }, '没有写它包着路线上的哪几样')
bad('没有 items', x => { x.items = [] }, 'items')

// 排先后的三处：拿一个现编的小工作区，两个主题。甲的两件事各调用一次乙的「起草稿」；乙的「批」调用甲的一步可选的「冻结」；甲有一步是定时任务。
// 主题之间这样互相调用，照现在的规矩 check-theme 会报错（同一个上下文里的主题共用领域核心，不互相调用）；这里只拿它试甘特图排先后的那几处，画图的函数不管这条规矩
{ const W = path.join(TMP, '小工作区'), put = (t, title, goals, app, map) => {
    const biz = path.join(W, '上下文', '小系统', '业务'), d = path.join(biz, '问题', t), da = path.join(biz, '答案', '应用层'); fs.mkdirSync(d, { recursive: true }); fs.mkdirSync(da, { recursive: true })
    const w = (f, x) => fs.writeFileSync(f === '应用层.json' ? path.join(da, t + '.json') : path.join(d, f), JSON.stringify(x))
    w('主题.json', { title }); w('问题空间解构.json', { goals }); w('mapping.json', { mapping: { goals: map.map(([goal, feature]) => ({ goal, feature })) } })
    w('应用层.json', { commands: [], queries: [], handlers: [], 'scheduled-sys-jobs': [], events: [], ...app }) }
  const st = (id, desc, more) => ({ id, desc, ...more }), call = title => [{ kind: '外部命令', ref: { topic: '乙', title } }]
  put('a', '甲', [
    { id: 'g-1', name: '开发', addressed: 'flow', 'sub-goals': [st('g-1.1', '提交开发申请', { who: '买手' }), st('g-1.2', '每周提醒转正'), st('g-1.3', '转正', { who: '买手' }), st('g-1.4', '冻结', { optional: true, between: null })] },
    { id: 'g-2', name: '计划', addressed: 'flow', 'sub-goals': [st('g-2.1', '提交采购计划', { who: '计划员' }), st('g-2.2', '下单', { who: '计划员' })] },
  ], { commands: [{ id: 'c-1', name: '提交开发申请', steps: call('起草稿') }, { id: 'c-2', name: '转正' }, { id: 'c-3', name: '冻结', 'exposed-to': ['乙'] }, { id: 'c-4', name: '提交采购计划', steps: call('起草稿') }, { id: 'c-5', name: '下单', steps: [{ kind: '外部查询', ref: { topic: '供应商系统', title: '查报价' } }] }],
    'scheduled-sys-jobs': [{ id: 'sj-1', name: '每周提醒转正', at: '每周一早上' }] },
  [['g-1.1', 'c-1'], ['g-1.2', 'sj-1'], ['g-1.3', 'c-2'], ['g-1.4', 'c-3'], ['g-2.1', 'c-4'], ['g-2.2', 'c-5']])
  put('b', '乙', [{ id: 'g-1', name: '安检', addressed: 'flow', 'sub-goals': [st('g-1.1', '起草稿'), st('g-1.2', '批', { who: '安检员' })] }],
    { commands: [{ id: 'c-1', name: '起草稿', 'exposed-to': ['甲'] }, { id: 'c-2', name: '批', steps: [{ kind: '外部命令', ref: { topic: '甲', title: '冻结' } }] }] },
    [['g-1.1', 'c-1'], ['g-1.2', 'c-2']])
  const route = { title: '小路线', context: '小系统', items: ['a/g-1', 'b/g-1', 'a/g-2'], deps: [{ from: 'b/g-1.2', to: 'a/g-2.1', why: '计划要等安检批了' }] }
  let got = null, err = ''
  try { got = ganttHtml(W, route) } catch (x) { err = x.message }
  check('有定时任务的路线、同一步被调用两次的路线出得了图', !!got, err)
  const D2 = got ? JSON.parse(got.html.split('const D = ')[1].split(String.fromCharCode(10))[0]) : { items: [], edges: [] }
  const a2 = {}; const w2 = x => { a2[x.key] = x; x.kids.forEach(w2) }; D2.items.forEach(w2)
  check('路线以外用到的东西记在那一步上', got && (a2['a/g-2.2'].outside || []).length === 1 && a2['a/g-2.2'].outside[0].includes('供应商系统'))
  check('定时任务办的一步摘得出来，带着什么时候办，页面上谁来办写系统', !!a2['a/g-1.2'] && a2['a/g-1.2'].kind === 'step' && a2['a/g-1.2'].at === '每周一早上' && html.includes("n.at ? '系统'") && html.includes('<dt>什么时候办</dt>'))
  check('同一步被调用两次：头一次把它往后推，第二次只画线、不推，格子不多出来', got && D2.edges.some(x => x.from === 'a/g-1.1' && x.to === 'b/g-1.1' && !x.again) && D2.edges.some(x => x.from === 'a/g-2.1' && x.to === 'b/g-1.1' && x.again) && a2['b/g-1.1'].s === a2['a/g-1.1'].e && got.slots <= 6, got && got.slots)
  check('可选的一步被依赖推到后面，不撑长它所在的业务事项', got && a2['a/g-1.4'].s >= a2['b/g-1.2'].e && a2['a/g-1'].e === a2['a/g-1.3'].e && a2['a/g-1'].s === a2['a/g-1.1'].s)
  let loop = ''
  try { ganttHtml(W, { ...route, deps: route.deps.concat({ from: 'a/g-2.2', to: 'b/g-1.2', why: '编一个圈' }) }) } catch (x) { loop = x.message }
  check('依赖真绕成圈的报一句话，不把格子越拉越多', loop.includes('绕成了一个圈'), loop) }

fs.rmSync(TMP, { recursive: true, force: true })
if (fails.length) { console.log(fails.length + ' 处没过（共 ' + n + ' 处）：\n  ' + fails.join('\n  ')); process.exit(1) }
console.log('全过，' + n + ' 处')
