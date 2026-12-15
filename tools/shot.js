// 指挥的眼睛：把工作台的一页无头截成 png，出图之后自己看一遍有没有遮挡、重叠、裁掉。
// 用法：node tools/shot.js <地址> <输出.png> [--w 1600] [--h 1000] [--wait 800]
//   --w 最小 500；输出路径在 Windows 上可以写 C:/... 也可以写 Git Bash 的 /c/...。
//   地址可以带 #hash（页面里的视图），中文不用自己编码。
// 用机器上的 Chrome 或 Edge 不开窗口地跑（Windows、macOS、Linux 都找，找法在 tools/browser.js）；
// 装在不常见的位置的，用环境变量 DEV_TEAM_BROWSER 写明浏览器可执行文件的完整路径。--wait 是等页面画完的毫秒数。
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const args = process.argv.slice(2)
const pos = args.filter((a, i) => !a.startsWith('--') && !['--w', '--h', '--wait'].includes(args[i - 1]))
const opt = (f, d) => (args.indexOf(f) >= 0 ? args[args.indexOf(f) + 1] : d)
const [url, out] = pos
if (!url || !out) { console.error('用法：node tools/shot.js <地址> <输出.png> [--w 1600] [--h 1000] [--wait 800]'); process.exit(1) }

const { exe, why } = require('./browser.js').findBrowser()
if (!exe) { console.error(why); process.exit(1) }

// 无头截图时地址里的 # 带不到页面，改成 ?view=<hash>，工作台会在页面脚本跑之前写进 location.hash
const u = new URL(url)
if (u.hash) { u.searchParams.set('view', decodeURIComponent(u.hash.slice(1))); u.hash = '' }
// Git Bash 里写的 /c/Users/... 在 Windows 上要换成 C:/Users/...，不然浏览器把图存到别处，这边还说截了
const fixWin = (p) => (process.platform === 'win32' && /^\/[a-zA-Z]\//.test(p) ? p[1].toUpperCase() + ':' + p.slice(2) : p)
const outPath = path.resolve(fixWin(out))
// 无头的浏览器窗口最窄大约 500：再窄它也照 500 出图，页面却照你给的宽排，图就对不上。窄于 500 的不截，告诉人
const MIN_W = 500
if (+opt('--w', 1600) < MIN_W) { console.error(`--w 最小 ${MIN_W}：无头的浏览器窗口窄不过这个数。要看手机上的样子，用页面自己的手机视图，或者截 ${MIN_W} 宽`); process.exit(1) }
fs.mkdirSync(path.dirname(outPath), { recursive: true })
const flags = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  `--window-size=${opt('--w', 1600)},${opt('--h', 1000)}`, `--virtual-time-budget=${opt('--wait', 800)}`, `--screenshot=${outPath}`, u.href]
try { fs.rmSync(outPath, { force: true }) } catch {}
try { execFileSync(exe, flags, { stdio: 'ignore', timeout: 30000 }) } catch (e) { console.error('截图失败', e.message); process.exit(1) }
// 浏览器不报错也可能没出图（路径它写不进去、地址打不开）：图不在或者是空的，照失败算
if (!fs.existsSync(outPath) || !fs.statSync(outPath).size) { console.error('截图失败：浏览器跑完了，可是没有出图', outPath); process.exit(1) }
console.log('截了', outPath)
