// 「建模及编码」页的检查：先查 lib/target.js 对样板算出来的两棵树和线，再给 document 装个假的，用工作台给的数据把页面脚本跑一遍
const fs = require('fs'), path = require('path')
const ROOT = path.join(__dirname, '..', '..')
const { pageData } = require(path.join(ROOT, 'lib', 'project.js'))
const { targetOf } = require(path.join(ROOT, 'lib', 'target.js'))
const SAMPLE = path.join(ROOT, 'sample')
const D = pageData(SAMPLE, '建模及编码')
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
global.window = { DATA: { ...D, WB: { project: '样板', pages: ['总览', '建模及编码'], base: '/sample' } }, addEventListener() {} }
global.location = { hash: '#' + encodeURIComponent('样例系统/g5'), search: '' }
const html = fs.readFileSync(path.join(__dirname, '小样.html'), 'utf8')
const script = html.slice(html.indexOf('<script>', html.indexOf('</head>')) + 8, html.lastIndexOf('</script>'))
let pageErr = null
try { eval(script) } catch (e) { pageErr = e }
const main = () => els.main.innerHTML

const cases = [
  ['样板两个主题都算了', () => T.themes.length === 2 && !!g2 && !!g5 && T.code.files === 21],
  ['g2：目标里 28 样，8 个错误，两个聚合根、两个仓储', () => g2.sum.units === 28 && g2.sum.byKind['错误'] === 8 && g2.sum.byKind['聚合根'] === 2 && g2.sum.byKind['仓储接口'] === 2],
  ['g2：左边每一句最下面都落到了行为、属性、约束或者叫别的主题办的那一步', () => g2.sum.loose === 0],
  ['错误的名字用规则的检查上写的 error，同一个聚合里同一个名字只出一次', () => labels(M2, '错误').includes('基金账户余额不足') && labels(M2, '错误').includes('这个编号已经有参与者档案') && labels(M5, '错误').filter((x) => x === '申报行不是审核通过').length === 1],
  ['命令上的检查发出的错误归应用层它所在的文件夹', () => M2.has('flow:fl-1:错误') && M2.get('flow:fl-1:错误').kids.some((k) => k.label === '这个编号已经有参与者档案')],
  ['拦下的约束连到那一步检查发出的错误', () => has(g2.links, 'con:g-2.1.1/c2', 'err:agg/基金账户:基金账户余额不足')],
  ['最下面的行为连到聚合根，落在子概念上的属性连到那个值对象', () => has(g2.links, 'act:g-2.1.1', 'root:基金账户') && g2.links.some((l) => l[0].startsWith('fact:g-3.1#') && l[1] === 'kid:参与者档案/批到的分级和路径')],
  ['事项、流程、命令、领域服务都连上了', () => has(g2.links, 'goal:g-1', 'item:g-1') && has(g2.links, 'goal:g-1', 'flow:fl-1') && has(g2.links, 'goal:g-1.1', 'feat:c-1') && has(g2.links, 'goal:g-1.2.2', 'svc:ds-1')],
  ['叫别的主题办的那一步连到对着那个主题的端口', () => g2.links.some((l) => l[0].startsWith('ext:') && l[1] === 'port:服务发生与申报')],
  ['应用层先按事项分，事项下面是流程；只有一步的流程也有文件夹', () => M5.get('item:g-2')?.kids.some((k) => k.kind === '流程' && k.code === 'fl-4') && M5.get('item:g-1')?.kids.filter((k) => k.kind === '流程').length === 2],
  ['别的主题发来的事件不在这边定义', () => !labels(M2, '事件').includes('申报行审核通过') && labels(M5, '事件').includes('申报行审核通过')],
  ['放给外面调用的进 application', () => M5.get('app').kids.length === 2 && M2.get('app').kids.length === 0],
  ['没写 error 的检查先用整句的头一句顶着，带一句说明', () => { const t = JSON.parse(JSON.stringify(require(path.join(ROOT, 'lib', 'project.js')).pageData(SAMPLE, '业务').BIZ['样例系统'].MODULES.g2)); delete t.members[1].behaviors.find((b) => b.id === 'b-7').steps[1].error; const r = targetOf(t), e = [...ids(r.mid).values()].find((n) => n.id === 'err:agg/基金账户:b-7#2'); return !!e && e.note.includes('还没有写错误的名字') }],
  ['页面脚本跑得通，按地址开 g5', () => !pageErr && main().includes('服务发生与申报') && main().includes('目标代码结构') && main().includes('现有的代码') && main().includes('class="col left"')],
  ['三栏画出缩进的线，左边带约束、行为，中间带聚合、事项', () => main().includes('class="tg') && main().includes('k-约束') && main().includes('k-行为') && main().includes('k-聚合') && main().includes('k-事项')],
  ['左边栏列出主题，当前的那个亮着', () => els.nav.innerHTML.includes('服务发生与申报') && els.nav.innerHTML.includes('参与者档案与她名下的钱') && /class="sub on"[^>]*>服务发生与申报/.test(els.nav.innerHTML)],
  ['没有数据的时候说一句去工作台看', () => { const T0 = global.window.DATA; global.window.DATA = {}; let ok = false; try { eval(script); ok = main().includes('在工作台里打开') } finally { global.window.DATA = T0 } return ok }],
]
let bad = 0
for (const [name, f] of cases) { let ok = false; try { ok = f() } catch (e) { console.log('  出错：' + e.message) } if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${name}`) }
if (pageErr) console.log(pageErr)
console.log(bad ? `${bad} 条不过` : `${cases.length} 条，全过`)
process.exit(bad ? 1 : 0)
