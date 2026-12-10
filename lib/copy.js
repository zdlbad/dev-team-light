// 复制一个文件夹（或者一个文件）到另一处，一个文件一个文件地复制。
// 不用 fs.cpSync：Windows 上有的 node 版本拿它复制带中文的路径，进程会直接退出，没有任何输出。
const fs = require('node:fs')
const path = require('node:path')

function copyDir(from, to) {
  if (!fs.statSync(from).isDirectory()) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); return }
  fs.mkdirSync(to, { recursive: true })
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name)
    if (e.isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b)
  }
}

module.exports = { copyDir }
