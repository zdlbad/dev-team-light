#!/usr/bin/env node
// tools/index.js 的检查：拿样板跑一遍，对着几处已知的内容看。
'use strict'
const path = require('node:path')
const { index } = require('./index.js')
const S = path.join(__dirname, '..', 'sample')
let n = 0, bad = 0
const ok = (name, cond) => { n++; if (!cond) { bad++; console.log('✗ ' + name) } }
const all = index(S, '样例系统'), one = index(S, '样例系统', 'g5')
const T = (r) => (r.lines ?? []).join('\n')
ok('整个上下文：印得出来', !all.error && all.lines.length > 20)
ok('主题：列着 g2、g5 和各自的业务事项', /g2「参与者档案与她名下的钱」/.test(T(all)) && /业务事项 g-1「服务的记录、申报与扣款」.*段：g-1\.1「记录服务」/.test(T(all)))
ok('主题：全局图上有、还没有文件夹的主题单列一行', /还没有文件夹的主题：.*g1「评估与分资金」/.test(T(all)))
ok('号：整个上下文的行为、领域服务、领域核心的事件用到了哪里', /行为 b-18　领域服务 ds-1　领域核心的事件 de-6/.test(T(all)))
ok('号：每个主题的命令、查询、待定用到了哪里', /g5：业务事项 g-3　c-9　q-5　ask-\d+/.test(T(all)))
ok('成员：行为写着回答哪一句、哪个主题用到它', /b-9 修改的行为「记录一次服务」　回答：g5 g-1\.1\.1\.1、g5 g-1\.1\.2\.1\.2\.3　用到它的主题：g5/.test(T(all)))
ok('成员：领域服务也列', /ds-1 领域服务「.*」　回答：g2 g-1\.2\.2　用到它的主题：g2/.test(T(all)))
ok('事件：领域核心的事件写着谁产生、谁发出、给外面谁', /de-1「协议已签」（领域核心）　产生它的行为：b-2　发出：g2 c-2　听：没有　给外面：聊天 app/.test(T(all)))
ok('来往：上下文地图上的线用上下文的名字', /样例系统 → 聊天 app　事件「协议已签」/.test(T(all)))
ok('不写主题号：没有只对着一个主题的两节', !/六、别处连着主题/.test(T(all)))
ok('写了主题号：多出两节', /六、别处连着主题 g5/.test(T(one)) && /七、主题 g5 用到的成员/.test(T(one)))
ok('写了主题号：全局图上连着它的线', /g5 → g2　申报行写她的编号/.test(T(one)))
ok('写了主题号：界面的小样列出来', /界面\/g5\/g-1\.1\.json　2 屏/.test(T(one)))
ok('写了主题号：一栏谁在改、别的主题的树上指着它的也列', /状态　改它的行为：b-15、b-16、b-17　树上指着它的：g2 g-2\.1\.2、g5 g-1\.2\.1/.test(T(one)))
ok('写了主题号：只列这个主题用到的成员', !/七、[\s\S]*\n  参与者档案\n/.test(T(one)))
ok('没有的上下文、没有的主题：说清是哪一样', /没有上下文/.test(index(S, '没有的').error ?? '') && /没有主题 g9/.test(index(S, '样例系统', 'g9').error ?? ''))
console.log(bad ? `${n} 条，${bad} 条不过` : `${n} 条，全过`)
process.exit(bad ? 1 : 0)
