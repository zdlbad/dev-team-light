// 新起一个项目目录：node tools/new-project.js <目录> <项目名> <第一个上下文名> [原料目录] [--ends 网页,手机]
// 一个上下文是一个系统；--ends 写它的端（不写就是一个「网页」），以后要改直接改 项目.json 里那个上下文的 ends
// 只放空壳：项目.json、现场.json、日志/、派工/；原料目录给了就整个复制到 原料/。做不做和先后.json 由人在业务页上第一次填的时候才有
const fs = require('node:fs')
const path = require('node:path')
const { copyDir } = require('../lib/copy.js')   // 不用 fs.cpSync：Windows 上有的 node 版本拿它复制带中文的路径会直接退出
const argv = process.argv.slice(2), ei = argv.indexOf('--ends')
const ends = ei >= 0 ? String(argv[ei + 1] ?? '').split(/[,，、]/).map((x) => x.trim()).filter(Boolean) : ['网页']
const [dir, name, cx, raw] = argv.filter((x, i) => ei < 0 || (i !== ei && i !== ei + 1))
if (!dir || !name || !cx || !ends.length) { console.error('用法：node tools/new-project.js <目录> <项目名> <第一个上下文名> [原料目录] [--ends 网页,手机]'); process.exit(1) }
const P = path.resolve(dir)
const w = (rel, data) => { const p = path.join(P, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n'); console.log('写', rel) }
if (fs.existsSync(path.join(P, '项目.json'))) { console.error('已经有项目了：' + P); process.exit(1) }
w('项目.json', { name, contexts: [{ id: 'c1', name: cx, role: '', c: 2, ends }] })
w('现场.json', { now: [], waiting: [] })
for (const d of ['日志', '派工', path.join('上下文', cx)]) fs.mkdirSync(path.join(P, d), { recursive: true })
if (raw) { copyDir(path.resolve(raw), path.join(P, '原料')); console.log('原料复制自', raw) }
fs.writeFileSync(path.join(P, '.gitignore'), '原料/\n')
console.log('项目在', P)
