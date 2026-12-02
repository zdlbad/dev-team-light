#!/usr/bin/env node
// 核对一个主题的模块业务：一个主题是一个文件夹 上下文/<名>/业务/模块业务/<主题>/，里面固定七个文件。只读这一个文件夹，不看工作区里别的东西。
// tools/check.js 对每个新写法的主题调它一次（check(文件夹)，交回 { counts, errs, warns }），角色平时跑 tools/check.js 就查到了；
// 只想看一个主题时可以单跑：
// 用法：node tools/check-theme.js <主题文件夹>     查一个主题，印出数、错、提醒；有错时退出码是 1
//       node tools/check-theme.js --list          列出一共查哪几条（号、是错还是提醒、查的是什么）
// 每一条有一个号（文1、树2、约3……），报出来的每一句最后的〔〕里就是它；tools/check.check.js 照这个号看每一条查不查得出来。
'use strict';
const fs = require('fs');
const path = require('path');

// ================= 定好的东西 =================
const FILES = {
  '主题.json': ['title', 'note', 'summary', 'intro'],
  '目的.json': ['goals'],
  '流程.json': ['flows', 'tours'],
  '应用层.json': ['commands', 'queries', 'handlers', 'scheduled-sys-jobs', 'events'],
  '成员.json': ['members', 'services'],
  'mapping.json': ['mapping'],
  '待定.json': ['asks'],
};
const ARRAYS = ['goals', 'flows', 'tours', 'commands', 'queries', 'handlers', 'scheduled-sys-jobs', 'events', 'members', 'services', 'asks'];
const OPTIONAL = ['services']; // 可以不写的顶层键：没有领域服务的主题不写 services
const HOME = k => Object.keys(FILES).find(f => FILES[f].includes(k));
const STOP = {
  b: '一个成员的行为办得成', v: '一个成员的属性记得下', f: '一个公式算得出',
  x: '别的主题的一条命令办得成', q: '一条查询办得成',
};
const STEP_KINDS = ['调用行为', '用查询', '规则的检查', '外部查询', '外部命令', '发出事件'];
const SERVICE_STEP_KINDS = ['调用行为', '用公式', '规则的检查', '用查询'];
const ADDRESSED = ['none', 'flow', 'feature', 'service'];
const CLASSES = ['标识', '状态', '业务属性', '外部成员索引', '业务概念', '审计'];
const WAYS = ['拦下', '修回来', '不提供行为'];
const NO_BEHAVIOR = '不提供会破坏它的行为';
const FEAT_TYPES = ['commands', 'queries', 'handlers', 'scheduled-sys-jobs'];
const TYPE_NAME = { commands: '命令', queries: '查询', handlers: '响应', 'scheduled-sys-jobs': '定时任务' };
const ID_RE = { commands: /^c-\d+$/, queries: /^q-\d+$/, handlers: /^h-\d+$/ };
const ID_SAY = { commands: 'c-1', queries: 'q-1', handlers: 'h-1' };
// 每一种记录认得的键；不在里面的给提醒
const KEYS = {
  goal: ['id', 'desc', 'name', 'why', 'how', 'addressed', 'expl', 'sub-goals', 'stop', 'constraints', 'source', 'made', 'stages', 'stage', 'enters', 'route'],
  constraint: ['id', 'desc', 'why', 'source'],
  flow: ['id', 'name', 'steps'],
  flowStep: ['goal', 'who', 'use', 'when', 'note', 'routes'],
  route: ['goal', 'who', 'use', 'when', 'note'],
  tour: ['title', 'note', 'picks', 'case', 'holds', 'flows'],
  commands: ['id', 'name', 'who', 'exposed-to', 'in', 'steps', 'returns', 'tests', 'note', 'made'],
  queries: ['id', 'name', 'who', 'exposed-to', 'in', 'steps', 'returns', 'tests', 'note', 'made'],
  handlers: ['id', 'name', 'listen', 'steps', 'tests', 'note', 'made'],
  'scheduled-sys-jobs': ['id', 'name', 'at', 'steps', 'tests', 'note', 'made'],
  event: ['id', 'name', 'by', 'carries', 'exposed-to', 'note'],
  step: ['kind', 'ref', 'when', 'note', 'from', 'rule', 'short', 'error'],
  test: ['id', 'guards', 'given', 'when', 'then'],
  input: ['name', 'note'],
  member: ['name', 'note', 'attrs', 'children', 'behaviors'],
  attr: ['name', 'class', 'note', 'values', 'to'],
  attrIndex: ['name', 'class', 'note', 'values', 'to', 'many'],
  child: ['name', 'kind', 'many', 'rel', 'note', 'attrs'],
  behavior: ['id', 'name', 'kind', 'in', 'steps', 'effects', 'reads', 'returns', 'tests', 'made'],
  effects: ['note', 'attrs', 'state', 'events'],
  mapGoal: ['goal', 'flow', 'feature', 'service', 'action', 'fact', 'external'],
  service: ['id', 'name', 'in', 'steps', 'returns', 'tests', 'note', 'made'],
  mapCons: ['constraint', 'way', 'rule', 'tests', 'covers', 'note'],
  intro: ['context', 'duty'],
  ask: ['id', 'q', 'lean', 'options', 'about', 'answer', 'answeredAt'],
  about: ['goal', 'constraint', 'attr', 'in', 'step', 'member'],
};

// ================= 一共查哪几条 =================
// 一条四栏：号、搬或者补（核对时用不到）、错还是提醒、查的是什么
const CHECKS = [
  ['文1', '补', '错', '七个文件都在，都读得成 JSON，顶层是一个对象'],
  ['文2', '补', '提醒', '文件夹里没有七个文件以外的东西'],
  ['文3', '补', '错', '每个文件顶层该有的键都在，形状对（目的、流程、速览、命令、查询、响应、定时任务、事件、成员、待定是数组，没有东西的也留空数组；mapping 里有 goals、constraints 两张表；主题有 title）；每一条记录是一个对象'],
  ['文4', '搬', '错', '顶层的一个键只在它该在的那个文件里，不在两个文件里都有'],
  ['文5', '补', '提醒', '顶层和每一种记录里没有不认识的键'],
  ['文6', '补', '提醒', '主题.json 写了 summary 和 intro'],
  ['号1', '补', '错', '每种号的写法：目的 g-1、子目的在上级的号后面加一段；命令 c-、查询 q-、响应 h-、事件 e-、流程 fl-、行为 b-；每一样都有号'],
  ['号2', '补', '错', '号不重复；成员的名字不重复，同一个成员里属性、装着的东西、行为的名字不重复'],
  ['号3', '补', '错', '约束的号接在它挂着的那个目的的号后面（g-1.3/c1）；测试的号接在它所在的命令或者行为的号后面（c-3/t1）'],
  ['树1', '搬', '错', '有子目的的目的：addressed 是 none、flow、feature、service 里的一个，写了 expl，不写 stop'],
  ['树2', '搬', '错', '没有子目的的目的：写了 stop，stop 的开头是定好的五种里的一种（领域服务对着的那一句有子目的，不算在里面）'],
  ['树3', '补', '提醒', '没有子目的的目的不写 addressed、expl；stop 开头后面接着写了为什么到这里就够了'],
  ['树4', '搬', '错', '每个目的有一句 desc；同一个目的下面并列的几句不一样'],
  ['树6', '补', '提醒', '树最上面一层的每一句目的是一个业务事项，写了名字（name）、来由（why）、办法（how）'],
  ['树7', '补', '错', '分段：stages 只写在有一条主线的业务事项上，每段有 id（st-1 这样的）、name、desc，id 不重；stage 只写在这条主线下面的目的上，enters 只写在事项下一层、主线以外的一句上；route 要先有 enters，写的是主线上分路的地方的一条路；指着的段都是这个事项列着的'],
  ['树8', '补', '提醒', '分段：主线上用动作的一步都落在一段里（自己或者上面几层写了 stage）；每一段里有主线的步骤，或者有会在这一段进来的一句'],
  ['树5', '补', '提醒', '步骤下面的子目的只是：最下面的目的、停在外部调用的目的、对着响应的那一句、跨成员的目的（对着领域服务的）'],
  ['答1', '搬', '错', '拆成子空间的目的在 mapping 里没有条目，别的每个目的正好一条；条目指着的目的在树上有'],
  ['答2', '搬', '错', '被流程回答的目的指着一条有的流程；步骤指着一个有的命令、响应或者定时任务，不指查询'],
  ['答3', '搬', '错', '停在行为、公式上的目的指着一个有的行为，种类对得上（行为办得成的指修改的行为，公式算得出的指公式）'],
  ['答4', '搬', '错', '对着修改的行为的那一句，挂在调用它的那一步下面；只被别的行为调用的专门行为，它的那一句挂在拆成子空间的目的下面'],
  ['答5', '搬', '错', '公式的目的挂在拆成子空间的目的下面，或者挂在用它的领域服务对着的那一句下面；只落在值上的目的挂在拆成子空间的目的下面，只写 fact'],
  ['答6', '搬', '错', '停在查询上的目的指着一条查询'],
  ['答7', '搬', '错', '停在外部调用上的目的：指着上面那一步的动作里的一步外部命令；或者指着一个响应、定时任务，它里面不调用行为、正好一步外部命令'],
  ['答8', '搬', '错', 'fact 里写的属性在成员上有，写的事件在事件表里有'],
  ['答9', '搬', '错', '挂在一步下面的响应，听的事件是上面那一步的动作发出的'],
  ['答10', '搬', '错', '一个行为只对着一句目的（几处照抄的要一字不差，带的约束也一样）；每个行为、每个公式都对着树上的一句'],
  ['答11', '补', '提醒', '对着行为的条目，fact 写的就是这个行为改的属性和产生的事件（公式是它读的属性）'],
  ['答12', '补', '错', 'mapping 的一条只写一种回答：flow、feature、service、action、external 不同时写'],
  ['答13', '补', '提醒', '一句目的在 mapping 里没有条目、但有一条还没答的待定指着它的，只提醒：它还找不到回答，在等人答'],
  ['约1', '搬', '错', '树上每条约束有 desc 和出处，在 mapping 里正好一条；mapping 里指着的约束树上有'],
  ['约2', '搬', '错', '每条约束标了是哪一种回答：拦下、修回来、不提供行为'],
  ['约3', '搬', '错', '拦下的指着一步规则的检查；修回来的指着一步调用行为或者外部命令；指着的那一步找得到'],
  ['约4', '搬', '错', '回答约束的那一步，在挂着这条约束的那个目的和它下面的答案里'],
  ['约5', '搬', '错', '不提供行为的那一种：规则那一格写「不提供会破坏它的行为」，不写测试，covers 里的属性存在，没有哪个行为改这几个属性（新建的不算）'],
  ['约6', '搬', '提醒', '不提供行为的那一种，covers 空着的检查工具查不了'],
  ['约7', '搬', '提醒', '拦下的、修回来的约束有测试'],
  ['约8', '搬', '错', 'mapping 里约束指着的测试存在，写在回答它的那条命令或者那个行为上'],
  ['约9', '补', '错', '一条约束只有一种回答：拦下的、修回来的不写 covers，规则那一格写的是哪一步'],
  ['约10', '补', '错', '测试的 guards 和 mapping 里约束的 tests 两边对得上'],
  ['约11', '补', '提醒', '每条约束写了为什么（why）：外面的哪件事，打破了它谁会疼在哪'],
  ['约12', '补', '提醒', '不守约束的检查在说明里写了为了什么'],
  ['步1', '搬', '错', '步骤的种类是定好的：命令、响应、定时任务、查询里是那六种，命令不直接用公式；行为里是规则的检查、调用行为、用公式和一句话，不能有外部命令'],
  ['步2', '补', '错', '行为里没有「发出事件」这一步（行为只产生事件，写在副作用里；发出去是命令里的一步）'],
  ['步3', '补', '提醒', '命令、响应、定时任务的每一步都写了种类；行为里不向外取数；查询里不改东西'],
  ['步4', '搬', '错', '调用的行为存在，是修改的行为；命令调用的行为，在对着这条命令的那一步下面有它的目的；行为里只调用同一个成员的行为'],
  ['步5', '搬', '错', '用的公式、用的查询、发出的事件都存在；发出的事件是这条命令自己的，或者它调用的行为产生的'],
  ['步6', '搬', '错', '规则的检查写了 rule（整句）和 short（短话）'],
  ['步7', '搬', '错', '外部查询、外部命令的 ref 写全了主题和名字；from 指着前面的步骤'],
  ['步8', '搬', '错', '命令、响应、定时任务里的每一步外部命令都对着树上的一句'],
  ['步9', '补', '提醒', '规则的检查写了 error（拦下时发出的那个错误的名字）'],
  ['动1', '搬', '错', '响应听的事件存在；定时任务写了什么时候'],
  ['动2', '搬', '错', '每条命令、查询、响应、定时任务都对着树上的一句，或者是被别的动作用到的查询'],
  ['动3', '补', '错', '命令、查询、响应、定时任务有名字，steps 是数组；who、exposed-to 写成数组'],
  ['动4', '补', '提醒', '命令写了谁能做，或者写了给哪个主题调用'],
  ['行1', '补', '错', '行为有名字，kind 是修改的行为或者公式的计算，steps 是数组'],
  ['行2', '搬', '错', '行为的副作用里写的属性、公式读的属性，在它那个成员上有'],
  ['行3', '搬', '错', '行为的副作用里写的事件在事件表里有，而且发出这个事件的那条命令调用了这个行为（直接调用，或者经领域服务）'],
  ['行4', '搬', '错', '公式没有副作用；每个公式都有行为或者领域服务用'],
  ['行5', '补', '错', '副作用里状态的 from、to 是这个成员状态那一栏的取值；成员没有状态那一栏的不写 state'],
  ['行6', '补', '提醒', '修改的行为写了副作用'],
  ['事1', '搬', '错', '事件的 by 写的是发出它的命令（不写行为），那条命令存在，里面真有一步发出它；外面的事件有响应听'],
  ['事2', '搬', '提醒', '这边发出的事件有响应听；写了 exposed-to（给别的主题听）的不提'],
  ['事4', '补', '错', '事件的 exposed-to（给哪几个主题或者外面的系统听）写成数组'],
  ['流1', '搬', '错', '流程有名字；每条流程正好回答一个目的'],
  ['流2', '搬', '错', '流程的步骤和它回答的那个目的的子目的一一对上，先后一样'],
  ['流3', '搬', '错', '流程的每一步写法对：对着一段的不写 use；对着并列的目的的写 routes；别的写 use，和 mapping 里一样，谁做在那条命令许的人里面；排进流程的响应只能是听外面事件的'],
  ['流4', '补', '错', 'routes 里的每条路是那个并列的目的的子目的；用命令或者查询的一步写了谁做'],
  ['流5', '补', '错', '只给别的主题调用的命令、查询（只写了 exposed-to、没有 who）不排进流程'],
  ['流6', '补', '提醒', '并列的目的下面的每个子目的都排成了一条路'],
  ['览1', '搬', '错', '速览的 picks 每一个是一条路；它走到的流程里每个分路的地方正好选一条（写了 flows 的，走到的是点名的几条和它们里面套着的；没写的是全部流程）'],
  ['览2', '搬', '错', '速览的 holds 里写的是带条件的流程步骤的目的号，或者带条件才发出的事件号'],
  ['览3', '补', '错', '速览有标题，picks 是数组；写了 flows 的，flows 是一列这个主题里有的流程的号'],
  ['览4', '补', '提醒', '速览写了 holds 的，也写了 case（这条速览走的是哪种情况）'],
  ['成1', '补', '错', '成员有名字，attrs、behaviors 是数组；属性有名字，分类是标识、状态、业务属性、外部成员索引、业务概念、审计里的一种'],
  ['成2', '搬', '错', '装着的东西的 kind 只有实体、值对象；many 只能写 true 或者不写'],
  ['成3', '搬', '错', '根成员上分类是审计的那一栏，有同名的装着的东西的（操作日志），那一样是值对象、一组的；没有同名的是成员自身的审计属性，不查'],
  ['成9', '补', '错', '外部成员索引的一栏记着几个别处的东西的写 many: true；many 只能写 true'],
  ['成4', '补', '错', '属性的 to 写法对：别的主题的写主题和名字；这个主题里的写 member，那个成员存在；带 inner 的，那个根成员里有这个实体，而且同一个成员上另有一栏指着那个根成员'],
  ['成5', '补', '提醒', '外部成员索引写了 to；别的分类的属性不写 to'],
  ['成6', '补', '错', '状态那一栏写了有哪几个取值'],
  ['成7', '补', '提醒', '一个成员只有一栏状态；成员写了说明；装着的东西在根成员上有同名的一栏（业务概念或者审计），业务概念的一栏有同名的装着的东西'],
  ['服1', '补', '错', '领域服务写在 成员.json 的 services 里（可以不写这个键）：每项有号（ds-1 这样的）、名字，steps、in 是数组'],
  ['服2', '补', '错', '领域服务的步骤只许调用行为、用公式、规则的检查、用查询和一句话；外部查询、外部命令、发出事件不许（叫别的主题、发事件、保存留在命令里）；调用的行为、用的公式、用的查询都存在'],
  ['服3', '补', '错', '跨成员的目的（addressed 是 service）在 mapping 里写 service，指着一项有的领域服务；一项领域服务只对着一句目的（几处照抄的要一字不差），每项都对着树上的一句'],
  ['服4', '补', '错', '领域服务步骤里调用的每个行为、用的每个公式，在它对着的那一句下面都有一句子目的'],
  ['服5', '补', '错', '调用行为那一步的 ref 写的是领域服务的号的，那项领域服务存在；命令调用的领域服务，在对着这条命令的那一步下面有它的那一句；行为里不调用领域服务'],
  ['服6', '补', '提醒', '每项领域服务都有命令（或者别的领域服务）的一步调用它'],
  ['服7', '补', '提醒', '跨成员的目的下面的子目的只是：行为办得成的、公式算得出的，或者另一句跨成员的目的'],
  ['待1', '补', '错', '待定写在 待定.json 的 asks 里（没有待定也留空数组）：每条有号（ask-1 这样的，不和别的号重复）、有一句问的话 q'],
  ['待2', '补', '错', '待定的 about 只指一样：goal、constraint、attr、in（可以带 step）、member 里写一种；指着的那一样找得到（步骤号在那一样的步骤数以内）'],
  ['留1', '补', '错', '留言写在 留言.json 的 comments 里（这个文件可以没有）：每条有号（cm-1 这样的，不重复）、有一句话 text；done 是 { at, say }，say 是一句话'],
  ['留2', '补', '提醒', '留言的 about 指着的那一处找得到；找不到的留言照旧留着，只提醒'],
  ['待3', '补', '错', '哪里都不再写 doubt：疑点一律写成 待定.json 里的一条，用 about 指着它问的那一样'],
  ['待4', '补', '错', '待定的 options 写了就是数组，至少两个，每个是一句话；lean、answer 写了就是一句话'],
  ['待5', '补', '提醒', '待定的偏向 lean 是选项里的一个（照抄，或者是某个选项的开头）'],
  ['待6', '补', '提醒', '答了的待定（有 answer）不留在文件里：答完要收进它问的那一样里，再把这一条拿掉'],
  ['待7', '补', '提醒', '待定问的话是一句问句（里面有问号）；写了 answeredAt 的也写了 answer'],
  ['测1', '补', '错', '测试写了 given、when、then'],
  ['测2', '搬', '错', '测试的 guards 指着的约束存在'],
  ['出1', '补', '错', '出处 source 只写在目的和约束上'],
  ['脚本', '补', '错', '核对脚本自己没有出错（出错时把出错的地方报出来，不悄悄跳过）'],
];
const CHECK_BY = new Map(CHECKS.map(c => [c[0], c]));

// ================= 小工具 =================
const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const arr = x => (Array.isArray(x) ? x : []);
const many = x => (x === undefined || x === null ? [] : [].concat(x));
const str = x => typeof x === 'string' && x.trim() !== '';
const brief = (s, n = 18) => { s = String(s === undefined || s === null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };

function check(dir) {
  const errs = []; const warns = [];
  const put = (list, level) => (code, file, msg) => {
    const c = CHECK_BY.get(code);
    if (!c) throw new Error('没有登记的核对：' + code);
    if (c[2] !== level) throw new Error(code + ' 登记的是' + c[2] + '，却当成' + level + '报');
    list.push({ code, file, msg, text: '【' + file + '】' + msg + '〔' + code + '〕' });
  };
  const err = put(errs, '错'); const warn = put(warns, '提醒');

  // ---------- 读七个文件 ----------
  const doc = {}; const at = {}; // at[k]：顶层的键 k 是从哪个文件读来的
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    err('文1', dir, '这不是一个文件夹。一个主题是一个文件夹，里面固定七个文件：' + Object.keys(FILES).join('、') + '。');
    return { counts: null, errs, warns };
  }
  for (const [fname, keys] of Object.entries(FILES)) {
    const p = path.join(dir, fname);
    if (!fs.existsSync(p)) { err('文1', fname, '文件夹里没有这个文件。一个主题固定七个文件：' + Object.keys(FILES).join('、') + '。'); continue; }
    let j;
    try { j = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^﻿/, '')); } catch (e) { err('文1', fname, '这个文件读不成 JSON：' + e.message); continue; }
    if (!isObj(j)) { err('文1', fname, '这个文件的顶层不是一个对象。顶层该是 { ' + keys.join(', ') + ' }。'); continue; }
    for (const k of Object.keys(j)) {
      const home = HOME(k);
      if (!home) { warn('文5', fname, '顶层有一个不认识的键「' + k + '」。这个文件顶层只认 ' + keys.join('、') + '。'); continue; }
      if (home !== fname) err('文4', fname, '顶层的「' + k + '」该放在 ' + home + ' 里，不该在这个文件里。');
      if (k in doc) { err('文4', fname, '顶层的「' + k + '」在 ' + at[k] + ' 里也有，只能在一个文件里。'); continue; }
      doc[k] = j[k]; at[k] = fname;
    }
    for (const k of keys) {
      if (k in j) continue;
      if (fname === '主题.json') { if (k === 'title') err('文3', fname, '没有写 title（主题的名字）。'); else if (k !== 'note') warn('文6', fname, '没有写 ' + k + (k === 'summary' ? '（一两句话说这个主题管什么）' : '（背景和模块职责）') + '。'); }
      else if (!OPTIONAL.includes(k)) err('文3', fname, '顶层缺「' + k + '」。没有东西的也要留着，写成空的。');
    }
  }
  for (const name of fs.readdirSync(dir)) if (!(name in FILES)) warn('文2', name, '文件夹里多出这一样。一个主题的文件夹里固定是七个文件，没有子文件夹，检查工具不读它。');
  const F = k => at[k] || HOME(k); // 报错时说是哪个文件
  for (const k of ARRAYS) {
    if (k in doc && !Array.isArray(doc[k])) { err('文3', F(k), '「' + k + '」该是一个数组，现在不是。'); doc[k] = []; }
    if (!(k in doc)) doc[k] = [];
    const keep = [];
    doc[k].forEach((x, i) => { if (isObj(x)) keep.push(x); else err('文3', F(k), '「' + k + '」里第 ' + (i + 1) + ' 项不是一个对象。'); });
    doc[k] = keep;
  }
  if ('mapping' in doc && !isObj(doc.mapping)) { err('文3', F('mapping'), '「mapping」该是一个对象，里面是 goals、constraints 两张表。'); doc.mapping = {}; }
  if (!('mapping' in doc)) doc.mapping = {};
  for (const k of ['goals', 'constraints']) {
    if (at.mapping && !(k in doc.mapping)) err('文3', F('mapping'), 'mapping 里缺「' + k + '」这张表。没有东西的也要留着，写成空数组。');
    else if (k in doc.mapping && !Array.isArray(doc.mapping[k])) err('文3', F('mapping'), 'mapping 里的「' + k + '」该是一个数组。');
    doc.mapping[k] = arr(doc.mapping[k]).filter(isObj);
  }
  for (const k of Object.keys(doc.mapping)) if (!['goals', 'constraints'].includes(k)) warn('文5', F('mapping'), 'mapping 里有一个不认识的键「' + k + '」。mapping 里只有 goals、constraints 两张表。');
  if (at.title && !str(doc.title)) err('文3', F('title'), 'title 是空的，要写主题的名字。');
  if (isObj(doc.intro)) for (const k of Object.keys(doc.intro)) if (!KEYS.intro.includes(k)) warn('文5', F('intro'), 'intro 里有一个不认识的键「' + k + '」。intro 里只认 ' + KEYS.intro.join('、') + '。');

  const unk = (o, kind, file, what) => { for (const k of Object.keys(o)) if (k !== 'doubt' && !KEYS[kind].includes(k)) warn('文5', file, what + '上有一个不认识的键「' + k + '」。这一种记录只认 ' + KEYS[kind].join('、') + '。'); };

  // ---------- 把东西排成表 ----------
  const fG = F('goals'), fL = F('flows'), fA = F('commands'), fM = F('members'), fP = F('mapping');
  const used = new Map(); // 号 → 它是什么，查重用
  const claim = (id, what, file) => {
    if (!str(id)) return false;
    if (used.has(id)) { err('号2', file, '号 ' + id + ' 用了两次：' + used.get(id) + '，和' + what + '。号不能重复。'); return false; }
    used.set(id, what); return true;
  };

  // 目的的树
  const nodes = new Map(); const order = []; const cons = new Map(); const consList = [];
  (function walk(list, parent, pathSay) {
    arr(list).forEach((n, i) => {
      const here = pathSay + '第 ' + (i + 1) + ' 个';
      if (!isObj(n)) { err('文3', fG, here + '目的不是一个对象。'); return; }
      const r = { n, id: n.id, desc: n.desc, parent, kids: [], cons: [] };
      const say = str(n.id) ? n.id + '「' + brief(n.desc) + '」' : here + '目的「' + brief(n.desc) + '」';
      r.say = say;
      unk(n, 'goal', fG, say);
      if (!str(n.id)) err('号1', fG, say + '没有号。每个目的都有号：最上面的是 g-1、g-2，往下一层在上级的号后面加一段。');
      else {
        const want = parent && str(parent.id) ? new RegExp('^' + parent.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.\\d+$') : /^g-\d+$/;
        if (!(parent && !str(parent.id)) && !want.test(n.id)) err('号1', fG, say + '的号写法不对。' + (parent && str(parent.id) ? '它在 ' + parent.id + ' 下面，号该是 ' + parent.id + ' 后面加一段，比如 ' + parent.id + '.' + (i + 1) + '。' : '最上面的目的号是 g- 加数字，比如 g-' + (i + 1) + '。'));
        if (claim(n.id, '目的「' + brief(n.desc) + '」', fG)) nodes.set(n.id, r);
      }
      order.push(r); if (parent) parent.kids.push(r);
      if ('constraints' in n && !Array.isArray(n.constraints)) err('文3', fG, say + '的 constraints 该是一个数组。');
      arr(n.constraints).forEach((c, k) => {
        if (!isObj(c)) { err('文3', fG, say + '的第 ' + (k + 1) + ' 条约束不是一个对象。'); return; }
        const cr = { c, id: c.id, goal: r, say: (str(c.id) ? c.id : say + '的第 ' + (k + 1) + ' 条约束') + '「' + brief(c.desc) + '」' };
        unk(c, 'constraint', fG, '约束 ' + cr.say);
        r.cons.push(cr); consList.push(cr);
        if (!str(c.id)) err('号1', fG, '约束 ' + cr.say + '没有号。约束的号接在它挂着的那个目的的号后面，比如 ' + (n.id || 'g-1') + '/c' + (k + 1) + '。');
        else {
          if (str(n.id) && !new RegExp('^' + n.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/c\\d+$').test(c.id)) err('号3', fG, '约束 ' + cr.say + '挂在 ' + n.id + ' 上，它的号该是 ' + n.id + '/c 加数字，比如 ' + n.id + '/c' + (k + 1) + '。');
          if (claim(c.id, '约束「' + brief(c.desc) + '」', fG)) cons.set(c.id, cr);
        }
      });
      if ('sub-goals' in n && !Array.isArray(n['sub-goals'])) err('文3', fG, say + '的 sub-goals 该是一个数组。');
      walk(n['sub-goals'], r, say + '下面');
    });
  })(doc.goals, null, '最上面');
  const G = id => (nodes.has(id) ? nodes.get(id).say : id + '（树上没有这个目的）');
  const adOf = r => (r.kids.length ? r.n.addressed : undefined); // 没有子目的的不看 addressed
  const stopKey = r => { const s = String(r.n.stop || ''); return Object.keys(STOP).find(k => s.startsWith(STOP[k])); };

  // 应用层的动作
  const feats = new Map(); const featList = [];
  for (const type of FEAT_TYPES) doc[type].forEach((o, i) => {
    const r = { o, id: o.id, type, say: TYPE_NAME[type] + ' ' + (str(o.id) ? o.id : '第 ' + (i + 1) + ' 个') + '「' + brief(o.name, 22) + '」' };
    featList.push(r); unk(o, type, fA, r.say);
    if (!str(o.id)) err('号1', fA, r.say + '没有号。');
    else {
      if (ID_RE[type] && !ID_RE[type].test(o.id)) err('号1', fA, r.say + '的号写法不对。' + TYPE_NAME[type] + '的号是 ' + ID_SAY[type] + ' 这样的。');
      if (claim(o.id, r.say, fA)) feats.set(o.id, r);
    }
  });
  const FE = id => (feats.has(id) ? feats.get(id).say : id + '（没有这个命令、查询、响应或者定时任务）');
  // 事件
  const events = new Map();
  doc.events.forEach((e, i) => {
    const say = '事件 ' + (str(e.id) ? e.id : '第 ' + (i + 1) + ' 个') + '「' + brief(e.name, 22) + '」';
    unk(e, 'event', fA, say); e.__say = say;
    if (!str(e.id)) err('号1', fA, say + '没有号。');
    else { if (!/^e-\d+$/.test(e.id)) err('号1', fA, say + '的号写法不对。事件的号是 e-1 这样的。'); if (claim(e.id, say, fA)) events.set(e.id, e); }
  });
  const EV = id => (events.has(id) ? events.get(id).__say : '事件 ' + id + '（事件表里没有）');
  // 成员、属性、行为
  const members = new Map(); const behaviors = new Map(); const behList = []; const attrNames = new Set();
  doc.members.forEach((m, i) => {
    const msay = '成员「' + (str(m.name) ? m.name : '第 ' + (i + 1) + ' 个') + '」';
    unk(m, 'member', fM, msay);
    if (!str(m.name)) err('成1', fM, msay + '没有名字。');
    else if (members.has(m.name)) err('号2', fM, msay + '出现了两次。成员的名字不能重复。');
    else members.set(m.name, m);
    for (const k of ['attrs', 'behaviors']) if (!Array.isArray(m[k])) err('成1', fM, msay + '的 ' + k + ' 该是一个数组' + (k in m ? '。' : '，现在没有写；没有东西也留空数组。'));
    if ('children' in m && !Array.isArray(m.children)) err('成1', fM, msay + '的 children 该是一个数组。');
    if (!str(m.note)) warn('成7', fM, msay + '没有写说明。说明只留一两句：它是什么。');
    const seenA = new Set();
    arr(m.attrs).forEach((a, k) => {
      if (!isObj(a)) { err('文3', fM, msay + '的第 ' + (k + 1) + ' 个属性不是一个对象。'); return; }
      unk(a, a.class === '外部成员索引' ? 'attrIndex' : 'attr', fM, msay + '的属性「' + a.name + '」');
      if (!str(a.name)) { err('成1', fM, msay + '的第 ' + (k + 1) + ' 个属性没有名字。'); return; }
      if (seenA.has(a.name)) err('号2', fM, msay + '里属性「' + a.name + '」出现了两次。'); seenA.add(a.name);
      attrNames.add(m.name + '-' + a.name);
    });
    const seenC = new Set();
    arr(m.children).forEach((c, k) => {
      if (!isObj(c)) { err('文3', fM, msay + '装着的第 ' + (k + 1) + ' 样不是一个对象。'); return; }
      unk(c, 'child', fM, msay + '装着的「' + c.name + '」');
      if (!str(c.name)) { err('成1', fM, msay + '装着的第 ' + (k + 1) + ' 样没有名字。'); return; }
      if (seenC.has(c.name)) err('号2', fM, msay + '里装着的「' + c.name + '」出现了两次。'); seenC.add(c.name);
      if (!Array.isArray(c.attrs)) err('成1', fM, msay + '装着的「' + c.name + '」的 attrs 该是一个数组。');
      const seenCA = new Set();
      arr(c.attrs).forEach((a, x) => {
        if (!isObj(a)) { err('文3', fM, msay + '装着的「' + c.name + '」的第 ' + (x + 1) + ' 个属性不是一个对象。'); return; }
        unk(a, a.class === '外部成员索引' ? 'attrIndex' : 'attr', fM, msay + '装着的「' + c.name + '」的属性「' + a.name + '」');
        if (!str(a.name)) { err('成1', fM, msay + '装着的「' + c.name + '」的第 ' + (x + 1) + ' 个属性没有名字。'); return; }
        if (seenCA.has(a.name)) err('号2', fM, msay + '装着的「' + c.name + '」里属性「' + a.name + '」出现了两次。'); seenCA.add(a.name);
        attrNames.add(m.name + '-' + c.name + '-' + a.name);
      });
    });
    const seenB = new Set();
    arr(m.behaviors).forEach((b, k) => {
      if (!isObj(b)) { err('文3', fM, msay + '的第 ' + (k + 1) + ' 个行为不是一个对象。'); return; }
      const r = { b, id: b.id, m, say: (b.kind === '公式的计算' ? '公式 ' : '行为 ') + (str(b.id) ? b.id : '第 ' + (k + 1) + ' 个') + '「' + (m.name || '') + '-' + brief(b.name, 22) + '」' };
      behList.push(r); unk(b, 'behavior', fM, r.say);
      if (str(b.name)) { if (seenB.has(b.name)) err('号2', fM, msay + '里行为「' + b.name + '」出现了两次。'); seenB.add(b.name); }
      if (!str(b.id)) err('号1', fM, r.say + '没有号。行为有号，全主题排一个顺序：b-1、b-2。');
      else { if (!/^b-\d+$/.test(b.id)) err('号1', fM, r.say + '的号写法不对。行为的号是 b-1 这样的。'); if (claim(b.id, r.say, fM)) behaviors.set(b.id, r); }
    });
  });
  const BE = id => (behaviors.has(id) ? behaviors.get(id).say : '行为 ' + id + '（成员里没有这个行为）');
  // 领域服务：记录里用 b 这个名字装它，这样取步骤、取测试的小工具和行为共用；svc: true 标出它不是行为
  const services = new Map(); const svcList = [];
  doc.services.forEach((d, i) => {
    const r = { b: d, id: d.id, svc: true, say: '领域服务 ' + (str(d.id) ? d.id : '第 ' + (i + 1) + ' 项') + '「' + brief(d.name, 22) + '」' };
    svcList.push(r); unk(d, 'service', fM, r.say);
    if (!str(d.id)) err('号1', fM, r.say + '没有号。领域服务的号是 ds-1 这样的。');
    else { if (!/^ds-\d+$/.test(d.id)) err('号1', fM, r.say + '的号写法不对。领域服务的号是 ds-1 这样的。'); if (claim(d.id, r.say, fM)) services.set(d.id, r); }
  });
  const DS = id => (services.has(id) ? services.get(id).say : '领域服务 ' + id + '（成员.json 的 services 里没有）');
  // 流程
  const flows = new Map();
  doc.flows.forEach((f, i) => {
    f.__say = '流程 ' + (str(f.id) ? f.id : '第 ' + (i + 1) + ' 条') + (str(f.name) ? '「' + brief(f.name, 22) + '」' : '');
    for (const k of Object.keys(f)) if (k !== '__say' && !KEYS.flow.includes(k)) warn('文5', fL, f.__say + '上有一个不认识的键「' + k + '」。这一种记录只认 ' + KEYS.flow.join('、') + '。');
    if (!str(f.id)) err('号1', fL, f.__say + '没有号。');
    else { if (!/^fl-\d+$/.test(f.id)) err('号1', fL, f.__say + '的号写法不对。流程的号是 fl-1 这样的。'); if (claim(f.id, f.__say, fL)) flows.set(f.id, f); }
    if (!Array.isArray(f.steps)) { err('文3', fL, f.__say + '的 steps 该是一个数组。'); f.steps = []; }
    f.steps = f.steps.filter((s, k) => { if (isObj(s)) return true; err('文3', fL, f.__say + '的第 ' + (k + 1) + ' 步不是一个对象。'); return false; });
    f.steps.forEach((s, k) => {
      unk(s, 'flowStep', fL, f.__say + '第 ' + (k + 1) + ' 步');
      if ('routes' in s && !Array.isArray(s.routes)) { err('文3', fL, f.__say + '第 ' + (k + 1) + ' 步的 routes 该是一个数组。'); delete s.routes; }
      if (s.routes) { s.routes = s.routes.filter(isObj); s.routes.forEach((r, x) => unk(r, 'route', fL, f.__say + '第 ' + (k + 1) + ' 步的第 ' + (x + 1) + ' 条路')); }
    });
  });
  const FLW = id => (flows.has(id) ? flows.get(id).__say : '流程 ' + id + '（没有这条流程）');
  // 步骤、测试
  const typed = r => arr((r.o || r.b).steps).map((s, i) => ({ s, n: i + 1 })).filter(x => isObj(x.s));
  const stepSay = (r, n) => r.say + '第 ' + n + ' 步';
  const emitted = r => typed(r).filter(x => x.s.kind === '发出事件').map(x => x.s.ref);
  const tests = new Map(); const testList = [];
  for (const r of [...featList, ...behList, ...svcList]) {
    const o = r.o || r.b; const file = r.o ? fA : fM;
    if ('tests' in o && !Array.isArray(o.tests)) err('文3', file, r.say + '的 tests 该是一个数组。');
    arr(o.tests).forEach((t, i) => {
      if (!isObj(t)) { err('文3', file, r.say + '的第 ' + (i + 1) + ' 条测试不是一个对象。'); return; }
      const tr = { t, id: t.id, owner: r, file, say: '测试 ' + (str(t.id) ? t.id : r.say + '的第 ' + (i + 1) + ' 条') + '「' + brief(t.given, 16) + '」' };
      testList.push(tr); unk(t, 'test', file, tr.say);
      if (!str(t.id)) err('号1', file, tr.say + '没有号。测试的号接在它所在的命令或者行为的号后面，比如 ' + (r.id || 'c-1') + '/t' + (i + 1) + '。');
      else {
        if (str(r.id) && !new RegExp('^' + r.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/t\\d+$').test(t.id)) err('号3', file, tr.say + '写在 ' + r.say + ' 上，它的号该是 ' + r.id + '/t 加数字。');
        if (claim(t.id, tr.say, file)) tests.set(t.id, tr);
      }
      for (const k of ['given', 'when', 'then']) if (!str(t[k])) err('测1', file, tr.say + '没有写 ' + k + '。测试照「在什么情况下（given）、做了什么（when）、结果怎样（then）」写。');
    });
  }
  // mapping
  const mg = new Map(); const mc = new Map();
  doc.mapping.goals.forEach((m, i) => {
    unk(m, 'mapGoal', fP, 'goals 表第 ' + (i + 1) + ' 条（' + m.goal + '）');
    if (!str(m.goal) || !nodes.has(m.goal)) { err('答1', fP, 'goals 表第 ' + (i + 1) + ' 条指着的目的 ' + m.goal + ' 树上没有。'); return; }
    if (mg.has(m.goal)) { err('答1', fP, G(m.goal) + '在 goals 表里有两条。一个目的在 mapping 里正好一条。'); return; }
    mg.set(m.goal, m);
  });
  doc.mapping.constraints.forEach((m, i) => {
    unk(m, 'mapCons', fP, 'constraints 表第 ' + (i + 1) + ' 条（' + m.constraint + '）');
    if (!str(m.constraint) || !cons.has(m.constraint)) { err('约1', fP, 'constraints 表第 ' + (i + 1) + ' 条指着的约束 ' + m.constraint + ' 树上没有。'); return; }
    if (mc.has(m.constraint)) { err('约1', fP, '约束 ' + cons.get(m.constraint).say + '在 constraints 表里有两条。一条约束在 mapping 里正好一条。'); return; }
    mc.set(m.constraint, m);
  });
  const nodesOfFeat = new Map(); // 动作 → 对着它的那几个目的
  for (const [g, m] of mg) if (str(m.feature)) (nodesOfFeat.get(m.feature) || nodesOfFeat.set(m.feature, []).get(m.feature)).push(nodes.get(g));
  const fullAttrs = r => (r.b.effects ? arr(r.b.effects.attrs) : arr(r.b.reads)).map(a => r.m.name + '-' + a);
  const helperBehaviors = new Set(behList.flatMap(r => typed(r).filter(x => x.s.kind === '调用行为').map(x => x.s.ref)));
  const svcOfNode = r => { const m = mg.get(r.id) || {}; return r.kids.length && r.n.addressed === 'service' ? services.get(m.service) : undefined; }; // 一句跨成员的目的对着的那项领域服务
  const svcUses = (d, kind, ref) => typed(d).some(x => x.s.kind === kind && x.s.ref === ref);

  const group = (name, fn) => { try { fn(); } catch (e) { err('脚本', 'tools/check-theme.js', '查「' + name + '」这一组的时候脚本自己出了错，这一组后面的没有查完：' + (e && e.stack ? e.stack.split('\n').slice(0, 2).join(' ') : e)); } };

  // ---------- 树 ----------
  group('树的形状', () => {
    for (const r of order) {
      const n = r.n;
      if (arr(doc.goals).includes(n)) { const lack = ['name', 'why', 'how'].filter(k => !str(n[k])); if (lack.length) warn('树6', fG, r.say + '在树的最上面一层，是一个业务事项，没有写' + lack.map(k => ({ name: '名字（name）', why: '来由（why）', how: '办法（how）' })[k]).join('、') + '。名字说这件事是什么，来由写为什么要有这件事，办法写谁怎么办。'); }
      if (!str(n.desc)) err('树4', fG, r.say + '没有写 desc。树上每一句都是一个业务目的，要有一句话。');
      if (r.kids.length) {
        if (!ADDRESSED.includes(n.addressed)) err('树1', fG, r.say + '有子目的，addressed ' + (n.addressed === undefined ? '没有写' : '写的是「' + n.addressed + '」') + '。有子目的的目的要写明是 none（拆成子空间）、flow（被一条流程回答）、feature（被一个应用层的动作回答）还是 service（跨成员的目的，被一项领域服务回答）。');
        if (!str(n.expl)) err('树1', fG, r.say + '有子目的，没有写 expl。要写为什么这样拆成这几个子目的。');
        if (n.stop !== undefined) err('树1', fG, r.say + '有子目的，又写了 stop。stop 是没有子目的的目的才写的。');
        const seen = new Set();
        for (const k of r.kids) { if (str(k.desc) && seen.has(k.desc)) err('树4', fG, r.say + '下面有两句一样的：「' + brief(k.desc, 30) + '」。并列的两句一样，说明目的拆得不好，或者没有说出是哪条路。'); seen.add(k.desc); }
        if (n.addressed === 'service') for (const k of r.kids) {
          if (k.kids.length ? k.n.addressed !== 'service' : !['b', 'f'].includes(stopKey(k))) warn('服7', fG, k.say + '挂在跨成员的目的 ' + r.id + ' 下面，' + (k.kids.length ? '自己又有子目的，却不是另一句跨成员的目的。' : '可它停在「' + String(k.n.stop || '').split('：')[0] + '」。') + '跨成员的目的下面，是领域服务里调用的行为、用的公式各对着的一句。');
        }
        if (n.addressed === 'feature') for (const k of r.kids) {
          if (!k.kids.length) { if (!['b', 'x'].includes(stopKey(k))) warn('树5', fG, k.say + '挂在步骤 ' + r.id + ' 下面，可它停在「' + String(k.n.stop || '').split('：')[0] + '」。步骤下面一般只是最下面的目的（行为办得成的）和停在外部调用的目的；公式的目的、只落在值上的目的挂在拆成子空间的目的下面。'); }
          else if (k.n.addressed === 'service') { /* 跨成员的目的，对着这一步调用的领域服务，下面另查 */ }
          else if (k.n.addressed !== 'feature' || (feats.get((mg.get(k.id) || {}).feature) || {}).type !== 'handlers') warn('树5', fG, k.say + '挂在步骤 ' + r.id + ' 下面，自己又有子目的。步骤下面有子目的的只能是：这一步做完以后系统接着办的事（对着一个响应），或者一句跨成员的目的（对着这一步调用的领域服务）。');
        }
      } else {
        if (!str(n.stop)) err('树2', fG, r.say + '没有子目的，没有写 stop。没有子目的的目的要写它为什么不再往下拆。');
        else if (!stopKey(r)) err('树2', fG, r.say + '的 stop 开头不是定好的几种。开头要是这五句里的一句：' + Object.values(STOP).join('／') + '。' + (String(n.stop).startsWith('一项领域服务办得成') ? '领域服务对着的那一句不是最下面的目的：它是一句跨成员的目的，addressed 写 service，下面还有子目的，由领域服务里调用的行为、用的公式各对着一句。' : ''));
        else { const rest = n.stop.slice(STOP[stopKey(r)].length).replace(/^[：:\s]+/, ''); if (!rest) warn('树3', fG, r.say + '的 stop 只写了开头，后面没有接一句为什么到这里就够了。'); }
        for (const k of ['addressed', 'expl']) if (n[k] !== undefined) warn('树3', fG, r.say + '没有子目的，却写了 ' + k + '。没有子目的的目的只写 stop；它是哪一种由 stop 的开头认。');
      }
    }
  });

  // ---------- mapping：每个目的的回答 ----------
  group('每个目的的回答', () => {
    for (const r of order) {
      if (!str(r.id) || !nodes.has(r.id) || nodes.get(r.id) !== r) continue;
      const n = r.n; const m = mg.get(r.id); const par = r.parent; const ad = adOf(r);
      if (ad === 'none') { if (m) err('答1', fP, G(r.id) + '是拆成子空间的目的，它由下面的子目的合起来回答，mapping 里不该有它的条目。'); continue; }
      if (!m) {
        const waiting = arr(doc.asks).filter(isObj).find(a => isObj(a.about) && a.about.goal === r.id && !str(a.answer));
        if (waiting) warn('答13', fP, G(r.id) + '在 mapping 的 goals 表里没有条目，有一条待定（' + (str(waiting.id) ? waiting.id : '没有号') + '）指着它在问。人答了以后，给它找到回答，写进 mapping，或者把这一句拿掉。');
        else err('答1', fP, G(r.id) + '在 mapping 的 goals 表里没有条目。除了拆成子空间的目的，每个目的正好一条。还找不到回答的，在 待定.json 里写一条待定，about 指着这一句，问人。');
        continue;
      }
      const kinds = ['flow', 'feature', 'service', 'action', 'external'].filter(k => m[k] !== undefined);
      if (kinds.length > 1) err('答12', fP, G(r.id) + '的条目同时写了 ' + kinds.join('、') + '。一条只写一种回答。');
      if ('fact' in m && !Array.isArray(m.fact)) err('文3', fP, G(r.id) + '的 fact 该是一个数组。');
      if (ad === 'flow' && !flows.has(m.flow)) err('答2', fP, G(r.id) + '是被流程回答的目的，条目里' + (m.flow === undefined ? '没有写 flow' : '写的流程 ' + m.flow + ' 不存在') + '。');
      if (ad === 'service') {
        const d = services.get(m.service);
        if (!d) err('服3', fP, G(r.id) + '是跨成员的目的，条目里' + (m.service === undefined ? '没有写 service' : '写的 ' + m.service + ' 不是一项有的领域服务') + '。该写 service：领域服务的号（ds-1 这样的）。');
        else {
          const pf = par && adOf(par) === 'feature' && feats.get((mg.get(par.id) || {}).feature); const pd = par && svcOfNode(par);
          if (!pf && !pd) err('服5', fP, G(r.id) + '对着 ' + d.say + '，上面一层' + (par ? '（' + par.id + '）' : '') + '却不是调用它的那一步。跨成员的目的挂在调用这项领域服务的那一步下面。');
          else if (!svcUses(pf || pd, '调用行为', d.id)) err('服5', fP, G(r.id) + '对着 ' + d.say + '，可上面那一层的 ' + (pf || pd).say + ' 里没有调用它。');
        }
      } else if (m.service !== undefined) err('服3', fP, G(r.id) + '的条目写了 service，可它在树上不是跨成员的目的（addressed 不是 service，或者没有子目的）。领域服务对着的那一句有子目的，addressed 写 service。');
      if (ad === 'feature') {
        const f = feats.get(m.feature);
        if (!f) err('答2', fP, G(r.id) + '是步骤，条目里' + (m.feature === undefined ? '没有写 feature' : '写的 ' + m.feature + ' 不存在') + '。步骤要指着一条命令、一个响应或者一项定时任务。');
        else if (f.type === 'queries') err('答2', fP, G(r.id) + '有子目的，却指着一条查询（' + f.say + '）。只是查看的查询对着的目的在这一层停，不往下拆。');
      }
      if (!r.kids.length && str(n.stop)) {
        const k = stopKey(r);
        if (k === 'b' || k === 'f') {
          const b = isObj(m.action) && behaviors.get(m.action.ref);
          if (!b) err('答3', fP, G(r.id) + '停在「' + STOP[k] + '」，条目里' + (isObj(m.action) ? '指着的 ' + m.action.ref + ' 不是一个有的行为' : '没有写 action') + '。该写 action：{ kind, ref }，ref 是行为的号。');
          else {
            if (k === 'f' && b.b.kind !== '公式的计算') err('答3', fP, G(r.id) + '说一个公式算得出，指着的 ' + b.say + ' 不是公式。');
            if (k === 'b' && b.b.kind !== '修改的行为') err('答3', fP, G(r.id) + '说一个成员的行为办得成，指着的 ' + b.say + ' 不是修改的行为。');
            if (m.action.kind !== undefined && m.action.kind !== b.b.kind) err('答3', fP, G(r.id) + '的 action 里 kind 写的是「' + m.action.kind + '」，可 ' + b.say + ' 的 kind 是「' + b.b.kind + '」。');
            if ((k === 'b' || k === 'f') && par && adOf(par) === 'service') {
              const d = svcOfNode(par);
              if (d && !svcUses(d, k === 'b' ? '调用行为' : '用公式', b.id)) err('答4', fP, G(r.id) + '对着 ' + b.say + '，挂在跨成员的目的 ' + par.id + ' 下面，可那一句对着的 ' + d.say + ' 里没有' + (k === 'b' ? '调用' : '用') + '它。');
            } else if (k === 'b' && par && adOf(par) === 'none') {
              if (!helperBehaviors.has(b.id)) err('答4', fP, G(r.id) + '对着 ' + b.say + '，挂在拆成子空间的目的 ' + par.id + ' 下面，可没有哪个行为调用它。只有只被别的行为调用的专门行为才这样挂；被命令调用的行为，它的那一句挂在那一步下面。');
              const direct = featList.find(f => typed(f).some(x => x.s.kind === '调用行为' && x.s.ref === b.id));
              if (direct) err('答4', fP, G(r.id) + '对着的 ' + b.say + ' 有命令直接调用（' + direct.say + '），这一句该挂在对着那条命令的那一步下面。');
            } else if (k === 'b') {
              const pf = par && adOf(par) === 'feature' && feats.get((mg.get(par.id) || {}).feature);
              if (!pf) err('答4', fP, G(r.id) + '对着行为 ' + b.say + '，上面一层' + (par ? '（' + par.id + '）' : '') + '却不是一个步骤。对着行为的那一句挂在调用它的那一步下面。');
              else if (!typed(pf).some(x => x.s.kind === '调用行为' && x.s.ref === b.id)) err('答4', fP, G(r.id) + '对着 ' + b.say + '，可上面那一步的 ' + pf.say + ' 里没有调用它。');
            }
            if (k === 'f' && par && !['none', 'service'].includes(adOf(par))) err('答5', fP, G(r.id) + '是公式的目的，该挂在拆成子空间的目的下面，或者挂在用它的领域服务对着的那一句下面，不在步骤下面。');
            const want = new Set([...fullAttrs(b), ...arr((b.b.effects || {}).events)]); const got = new Set(arr(m.fact));
            const miss = [...want].filter(x => !got.has(x)); const extra = [...got].filter(x => !want.has(x));
            if (miss.length || extra.length) warn('答11', fP, G(r.id) + '的 fact 和 ' + b.say + (b.b.kind === '公式的计算' ? ' 读的属性' : ' 的副作用') + '不一样：' + (miss.length ? 'fact 里少了 ' + miss.join('、') + '；' : '') + (extra.length ? 'fact 里多了 ' + extra.join('、') + '；' : '') + 'fact 写的就是这个行为改的属性和产生的事件（公式是它读的属性）。');
          }
        } else if (k === 'v') {
          if (m.action !== undefined || m.feature !== undefined || !arr(m.fact).length) err('答5', fP, G(r.id) + '只落在值上，条目里该只写 fact（记着它的那几个属性），不写 action、feature。');
          if (par && adOf(par) !== 'none') err('答5', fP, G(r.id) + '只落在值上，该挂在拆成子空间的目的下面，不在步骤下面。');
        } else if (k === 'q') {
          if ((feats.get(m.feature) || {}).type !== 'queries') err('答6', fP, G(r.id) + '说一条查询办得成，条目里' + (m.feature === undefined ? '没有写 feature' : '写的 ' + m.feature + ' 不是一条查询') + '。');
        } else if (k === 'x') {
          if (m.external !== undefined) {
            const e = isObj(m.external) ? m.external : {};
            const f = feats.get(e.in); const s = f && arr(f.o.steps)[e.step - 1];
            if (!isObj(s) || s.kind !== '外部命令') err('答7', fP, G(r.id) + '的 external 写的是 ' + e.in + ' 第 ' + e.step + ' 步，那一步不是一步外部命令。');
            if (!par || (mg.get(par.id) || {}).feature !== e.in) err('答7', fP, G(r.id) + '指着的外部命令在 ' + e.in + ' 里，可上面那一步' + (par ? '（' + par.id + '）' : '') + '对着的不是这个动作。停在外部调用的目的挂在包着那一步外部命令的那个动作下面。');
          } else {
            const f = feats.get(m.feature);
            if (!f || !['handlers', 'scheduled-sys-jobs'].includes(f.type)) err('答7', fP, G(r.id) + '说别的主题的一条命令办得成，条目里要么写 external（哪个动作的第几步外部命令），要么写 feature 指着一个响应或者定时任务；现在' + (m.feature === undefined ? '两样都没有写' : '写的 ' + m.feature + ' 不是响应也不是定时任务') + '。');
            else {
              if (typed(f).some(x => x.s.kind === '调用行为')) err('答7', fP, G(r.id) + '停在外部调用上，可它指着的 ' + f.say + ' 里调用了行为。涉及领域层的要写两层：上面一句对着这个动作，下面一句对着行为。');
              if (typed(f).filter(x => x.s.kind === '外部命令').length !== 1) err('答7', fP, G(r.id) + '停在外部调用上，它指着的 ' + f.say + ' 里要正好一步外部命令，现在是 ' + typed(f).filter(x => x.s.kind === '外部命令').length + ' 步。');
            }
          }
        }
      }
      for (const a of arr(m.fact)) if (!attrNames.has(a) && !events.has(a)) err('答8', fP, G(r.id) + '的 fact 里写的「' + a + '」找不到。属性写成「成员-属性」或者「成员-装着的-属性」，事件写事件的号。');
      const f = str(m.feature) && feats.get(m.feature);
      if (f && f.type === 'handlers' && par && adOf(par) === 'feature') {
        const pf = feats.get((mg.get(par.id) || {}).feature);
        if (pf && !emitted(pf).includes(f.o.listen)) err('答9', fP, G(r.id) + '挂在步骤 ' + par.id + ' 下面，它的 ' + f.say + ' 听的 ' + EV(f.o.listen) + ' 却不是上面那一步的 ' + pf.say + ' 发出的。');
      }
    }
    // 一个行为只对一句目的
    const byB = new Map(); const consByB = new Map();
    for (const [g, m] of mg) if (isObj(m.action) && str(m.action.ref)) {
      const r = nodes.get(g);
      (byB.get(m.action.ref) || byB.set(m.action.ref, new Map()).get(m.action.ref)).set(r.desc, g);
      (consByB.get(m.action.ref) || consByB.set(m.action.ref, new Map()).get(m.action.ref)).set(r.cons.map(c => c.c.desc).join('｜'), g);
    }
    for (const [b, set] of byB) if (set.size > 1) err('答10', fP, BE(b) + '对着的句子不止一种：' + [...set].map(([d, g]) => g + '「' + brief(d, 24) + '」').join(' ／ ') + '。一个行为只对着一句目的；几处调用它的，对着它的那一句处处照抄，一字不差。');
    for (const r of behList) if (str(r.id) && !byB.has(r.id)) err('答10', fP, r.say + '不对着树上的任何一句。每个行为、每个公式在 mapping 里都要有目的指着它。');
    // 一项领域服务只对一句目的，每项都对着树上的一句
    const byD = new Map();
    for (const [g, m] of mg) if (str(m.service)) (byD.get(m.service) || byD.set(m.service, new Map()).get(m.service)).set(nodes.get(g).desc, g);
    for (const [d, set] of byD) if (set.size > 1) err('服3', fP, DS(d) + '对着的句子不止一种：' + [...set].map(([x, g]) => g + '「' + brief(x, 24) + '」').join(' ／ ') + '。一项领域服务只对着一句跨成员的目的；几处调用它的，那一句处处照抄。');
    for (const r of svcList) if (str(r.id) && !byD.has(r.id)) err('服3', fP, r.say + '不对着树上的任何一句。每项领域服务对着一句跨成员的目的（addressed 写 service），mapping 里那一句写 service 指着它。');
    for (const [b, set] of consByB) if (set.size > 1) err('答10', fP, BE(b) + '对着的几处目的（' + [...set.values()].join('、') + '），带的约束不一样。照抄的几处，约束也要一样。');
  });

  // ---------- 步骤 ----------
  group('步骤', () => {
    const checkSteps = (r) => {
      const isFeat = !!r.o; const o = r.o || r.b; const file = isFeat ? fA : fM;
      arr(o.steps).forEach((s, i) => {
        const n = i + 1; const here = stepSay(r, n);
        if (typeof s === 'string') { if (isFeat && r.type !== 'queries') warn('步3', file, here + '只是一句话，没有写种类。' + TYPE_NAME[r.type] + '的每一步是六种里的一种：' + STEP_KINDS.join('、') + '。'); return; }
        if (!isObj(s)) { err('文3', file, here + '不是一句话，也不是一个对象。'); return; }
        unk(s, 'step', file, here);
        if (isFeat) {
          if (s.kind === '用公式') err('步1', file, here + '直接用了公式。命令不直接用公式，公式由成员的行为用。');
          else if (!STEP_KINDS.includes(s.kind)) err('步1', file, here + '的种类' + (s.kind === undefined ? '没有写' : '「' + s.kind + '」不是定好的') + '。步骤只有六种：' + STEP_KINDS.join('、') + '。');
          if (r.type === 'queries' && ['调用行为', '外部命令', '发出事件'].includes(s.kind)) warn('步3', file, here + '是「' + s.kind + '」。查询只是查看，里面一般不改东西、不叫别人办事。');
        } else {
          if (s.kind === '外部命令') err('步1', file, here + '是一步外部命令。行为里不能有外部命令，叫别的主题办事是命令里的一步。');
          else if (s.kind === '发出事件') err('步2', file, here + '是「发出事件」。行为只产生事件，写在副作用的 events 里；把它发出去是命令里的一步。');
          else if (['用查询', '外部查询'].includes(s.kind)) warn('步3', file, here + '是「' + s.kind + '」。行为里一般不向外取数，要用的数据由调用它的命令取来交给它。');
          else if (!['规则的检查', '调用行为', '用公式'].includes(s.kind)) err('步1', file, here + '的种类' + (s.kind === undefined ? '没有写' : '「' + s.kind + '」不是定好的') + '。行为里带种类的步骤只有规则的检查、调用行为、用公式，别的写成一句话。');
        }
        if (s.kind === '调用行为' && (services.has(s.ref) || /^ds-/.test(String(s.ref)))) {
          const d = services.get(s.ref);
          if (!d) err('服5', file, here + '调用的领域服务 ' + s.ref + ' 不存在。领域服务写在 成员.json 的 services 里。');
          else if (!isFeat) err('服5', file, here + '调用了 ' + d.say + '。行为里不调用领域服务：领域服务在成员外面，由命令的一步调用。');
          else if (!(nodesOfFeat.get(r.id) || []).some(nd => nd.kids.some(k => (mg.get(k.id) || {}).service === s.ref))) err('服5', file, here + '调用了 ' + d.say + '，可树上对着' + r.say + '的那一步下面，没有对着这项领域服务的那一句跨成员的目的。');
        } else if (s.kind === '调用行为') {
          const b = behaviors.get(s.ref);
          if (!b) err('步4', file, here + '调用的行为 ' + s.ref + ' 不存在。');
          else if (b.b.kind !== '修改的行为') err('步4', file, here + '调用的 ' + b.say + ' 不是修改的行为。');
          else if (isFeat) {
            const ok = (nodesOfFeat.get(r.id) || []).some(nd => nd.kids.some(k => ((mg.get(k.id) || {}).action || {}).ref === s.ref));
            if (!ok) err('步4', file, here + '调用了 ' + b.say + '，可树上对着' + r.say + '的那一步下面，没有对着这个行为的目的。命令调用的每个行为，在那一步下面有它的一句。');
          } else if (b.m !== r.m) err('步4', file, here + '调用了别的成员的行为（' + b.say + '）。行为里只能调用自己这个成员的行为。');
        } else if (s.kind === '用公式') {
          if ((behaviors.get(s.ref) || { b: {} }).b.kind !== '公式的计算') err('步5', file, here + '用的公式 ' + s.ref + ' 不存在，或者它不是公式。');
        } else if (s.kind === '用查询') {
          if ((feats.get(s.ref) || {}).type !== 'queries') err('步5', file, here + '用的查询 ' + s.ref + ' 不存在，或者它不是查询。');
        } else if (s.kind === '发出事件' && isFeat) {
          const e = events.get(s.ref);
          if (!e) err('步5', file, here + '发出的事件 ' + s.ref + ' 事件表里没有。');
          else if (!many(e.by).includes(r.id) && !typed(r).some(x => x.s.kind === '调用行为' && many(e.by).includes(x.s.ref))) err('步5', file, here + '发出的 ' + EV(s.ref) + ' 不是它自己的，也不是它调用的行为产生的（事件表里这个事件的 by 写的是 ' + JSON.stringify(e.by) + '）。');
        } else if (s.kind === '规则的检查') {
          if (!str(s.rule)) err('步6', file, here + '是规则的检查，没有写 rule（规则的整句）。');
          if (!str(s.short)) err('步6', file, here + '是规则的检查，没有写 short（十来个字的短话，写要成立的是什么，图上的框里用）。');
        }
        if (['外部查询', '外部命令'].includes(s.kind)) {
          if (!isObj(s.ref) || !str(s.ref.topic) || !str(s.ref.title)) err('步7', file, here + '的 ref 没有写全。' + s.kind + '的 ref 写成 { topic: 哪个主题, title: 它的哪一样 }。');
          if (s.kind === '外部命令' && isFeat) {
            const ns = nodesOfFeat.get(r.id) || [];
            const ok = ns.some(nd => !nd.kids.length && str(nd.n.stop)) || ns.some(nd => nd.kids.some(k => { const e = (mg.get(k.id) || {}).external; return isObj(e) && e.in === r.id && e.step === n; }));
            if (!ok) err('步8', file, here + '是一步外部命令，可树上没有哪一句对着它。每一步外部命令都对着一个停在外部调用的目的：它挂在对着这个动作的那一步下面，mapping 里写 external: { in: "' + r.id + '", step: ' + n + ' }。');
          }
        }
        if ('from' in s) {
          if (!Array.isArray(s.from)) err('步7', file, here + '的 from 该是一个数组，里面是前面步骤的序号，比如 [1, 2]。');
          else for (const k of s.from) if (!Number.isInteger(k) || k < 1 || k >= n) err('步7', file, here + '的 from 里写的 ' + JSON.stringify(k) + ' 不对。from 只能指着它前面的步骤' + (n === 1 ? '，这是第 1 步，前面没有步骤。' : n === 2 ? '，也就是第 1 步。' : '（第 1 步到第 ' + (n - 1) + ' 步）。'));
        }
      });
    };
    for (const r of featList) {
      const o = r.o;
      if (!str(o.name)) err('动3', fA, r.say + '没有名字。');
      if (!Array.isArray(o.steps)) err('动3', fA, r.say + '的 steps 该是一个数组。');
      for (const k of ['who', 'exposed-to']) if (k in o && !Array.isArray(o[k])) err('动3', fA, r.say + '的 ' + k + ' 该写成一个数组。');
      if ('in' in o && !Array.isArray(o.in)) err('动3', fA, r.say + '的 in 该是一个数组，每一项是 { name, note }。');
      arr(o.in).forEach((x, i) => { if (isObj(x)) unk(x, 'input', fA, r.say + '的第 ' + (i + 1) + ' 个输入'); });
      checkSteps(r);
      if (r.type === 'handlers' && !events.has(o.listen)) err('动1', fA, r.say + (o.listen === undefined ? '没有写 listen（它听哪个事件）。' : '听的事件 ' + o.listen + ' 事件表里没有。'));
      if (r.type === 'scheduled-sys-jobs' && !str(o.at)) err('动1', fA, r.say + '没有写 at（什么时候做）。');
      if (r.type === 'commands' && !arr(o.who).length && !arr(o['exposed-to']).length) warn('动4', fA, r.say + '没有写谁能做（who），也没有写给哪个主题调用（exposed-to）。');
      if (str(r.id) && !nodesOfFeat.has(r.id) && !(r.type === 'queries' && [...featList, ...svcList].some(g => typed(g).some(x => x.s.kind === '用查询' && x.s.ref === r.id)))) err('动2', fA, r.say + '不对着树上的哪一句' + (r.type === 'queries' ? '，也没有被别的动作用到' : '') + '。mapping 的 goals 表里要有一个目的的 feature 指着它。');
    }
    for (const r of behList) {
      const b = r.b; const msay = '成员「' + r.m.name + '」';
      if (!str(b.name)) err('行1', fM, r.say + '没有名字。');
      if (!['修改的行为', '公式的计算'].includes(b.kind)) err('行1', fM, r.say + '的 kind ' + (b.kind === undefined ? '没有写' : '写的是「' + b.kind + '」') + '。行为只有两类：修改的行为、公式的计算。');
      if (!Array.isArray(b.steps)) err('行1', fM, r.say + '的 steps 该是一个数组。');
      if ('in' in b && !Array.isArray(b.in)) err('行1', fM, r.say + '的 in 该是一个数组。');
      checkSteps(r);
      const ef = b.effects;
      if (ef !== undefined && !isObj(ef)) { err('行1', fM, r.say + '的 effects 该是一个对象：{ note, attrs, state, events }。'); continue; }
      if (ef) unk(ef, 'effects', fM, r.say + '的副作用');
      for (const a of arr((ef || {}).attrs)) if (!attrNames.has(r.m.name + '-' + a)) err('行2', fM, r.say + '的副作用里写的属性「' + a + '」，' + msay + '上没有。装着的东西里的属性写成「装着的-属性」。');
      for (const a of arr(b.reads)) if (!attrNames.has(r.m.name + '-' + a)) err('行2', fM, r.say + '读的属性「' + a + '」，' + msay + '上没有。');
      for (const e of arr((ef || {}).events)) {
        if (!events.has(e)) { err('行3', fM, r.say + '的副作用里写它产生 ' + EV(e) + '。'); continue; }
        // 这个行为产生的事件，要由调用它的命令发出去：事件的 by 写的那几条命令里，至少有一条调用了它（直接调用，或者经领域服务）
        const callsIt = x => typed(x).some(y => y.s.kind === '调用行为' && (y.s.ref === r.id || (services.has(y.s.ref) && typed(services.get(y.s.ref)).some(z => z.s.kind === '调用行为' && z.s.ref === r.id))));
        const bys = many(events.get(e).by).filter(id => feats.has(id));
        if (bys.length && !bys.some(id => callsIt(feats.get(id)))) err('行3', fM, r.say + '的副作用里写它产生 ' + EV(e) + '，可发出这个事件的' + bys.map(FE).join('、') + '里没有哪一步调用这个行为。行为产生事件，调用它的命令把事件发出去。');
      }
      if (b.kind === '公式的计算') {
        if (ef) err('行4', fM, r.say + '是公式，不该有副作用。公式只算不存；把结果存到属性上的是修改的行为。');
        if (![...behList, ...svcList].some(x => typed(x).some(y => y.s.kind === '用公式' && y.s.ref === r.id))) err('行4', fM, r.say + '没有哪个行为、哪项领域服务用它。公式由行为或者领域服务在步骤里用（种类写「用公式」）。');
      }
      if (b.kind === '修改的行为' && !ef) warn('行6', fM, r.say + '是修改的行为，没有写副作用（effects：改了哪几个属性、状态从哪走到哪、产生的事件）。');
      const st = (ef || {}).state;
      if (st !== undefined) {
        const sa = arr(r.m.attrs).filter(a => isObj(a) && a.class === '状态');
        if (!isObj(st)) err('行5', fM, r.say + '的副作用里 state 该写成 { from, to }；新建的没有 from。');
        else if (!sa.length) err('行5', fM, r.say + '的副作用里写了状态怎么走，可' + msay + '没有分类是状态的那一栏。');
        else {
          const vals = new Set(sa.flatMap(a => arr(a.values)));
          if (!('to' in st)) err('行5', fM, r.say + '的副作用里 state 没有写 to（走到哪个状态）。');
          for (const k of ['from', 'to']) for (const v of many(st[k])) if (!vals.has(v)) err('行5', fM, r.say + '的副作用里状态的 ' + k + ' 写的「' + v + '」，不是' + msay + '状态那一栏的取值（' + [...vals].join('、') + '）。');
        }
      }
    }
  });

  // ---------- 领域服务 ----------
  group('领域服务', () => {
    for (const r of svcList) {
      const d = r.b;
      if (!str(d.name)) err('服1', fM, r.say + '没有名字。');
      if (!Array.isArray(d.steps)) err('服1', fM, r.say + '的 steps 该是一个数组。');
      if ('in' in d && !Array.isArray(d.in)) err('服1', fM, r.say + '的 in 该是一个数组，每一项是 { name, note }：交给它的是哪几个成员。');
      arr(d.in).forEach((x, i) => { if (isObj(x)) unk(x, 'input', fM, r.say + '的第 ' + (i + 1) + ' 个输入'); });
      const node = [...mg].filter(([, m]) => m.service === r.id).map(([g]) => nodes.get(g))[0];
      arr(d.steps).forEach((s, i) => {
        const n = i + 1; const here = stepSay(r, n);
        if (typeof s === 'string') return;
        if (!isObj(s)) { err('文3', fM, here + '不是一句话，也不是一个对象。'); return; }
        unk(s, 'step', fM, here);
        if (['外部查询', '外部命令', '发出事件'].includes(s.kind)) { err('服2', fM, here + '是「' + s.kind + '」。领域服务只管跨成员的业务逻辑：它不叫别的主题、不发事件、不保存，这些留在调用它的命令里。'); return; }
        if (!SERVICE_STEP_KINDS.includes(s.kind)) { err('服2', fM, here + '的种类' + (s.kind === undefined ? '没有写' : '「' + s.kind + '」不是定好的') + '。领域服务里带种类的步骤只有四种：' + SERVICE_STEP_KINDS.join('、') + '，别的写成一句话。'); return; }
        const kidHas = pick => !!node && node.kids.some(pick);
        if (s.kind === '调用行为') {
          if (services.has(s.ref)) { if (node && !kidHas(k => (mg.get(k.id) || {}).service === s.ref)) err('服4', fM, here + '调用了 ' + DS(s.ref) + '，可 ' + G(node.id) + ' 下面没有对着它的那一句。'); }
          else {
            const b = behaviors.get(s.ref);
            if (!b) err('服2', fM, here + '调用的行为 ' + s.ref + ' 不存在。');
            else if (b.b.kind !== '修改的行为') err('服2', fM, here + '调用的 ' + b.say + ' 不是修改的行为。公式写成「用公式」。');
            else if (node && !kidHas(k => ((mg.get(k.id) || {}).action || {}).ref === s.ref)) err('服4', fM, here + '调用了 ' + b.say + '，可这项领域服务对着的 ' + G(node.id) + ' 下面，没有对着这个行为的子目的。领域服务里调用的每个行为，在那一句下面有它的一句。');
          }
        } else if (s.kind === '用公式') {
          const b = behaviors.get(s.ref);
          if (!b || b.b.kind !== '公式的计算') err('服2', fM, here + '用的公式 ' + s.ref + ' 不存在，或者它不是公式。');
          else if (node && !kidHas(k => ((mg.get(k.id) || {}).action || {}).ref === s.ref)) err('服4', fM, here + '用了 ' + b.say + '，可这项领域服务对着的 ' + G(node.id) + ' 下面，没有对着这个公式的子目的。领域服务里用的每个公式，在那一句下面有它的一句。');
        } else if (s.kind === '用查询') {
          if ((feats.get(s.ref) || {}).type !== 'queries') err('服2', fM, here + '用的查询 ' + s.ref + ' 不存在，或者它不是查询。');
        } else if (s.kind === '规则的检查') {
          if (!str(s.rule)) err('步6', fM, here + '是规则的检查，没有写 rule（规则的整句）。');
          if (!str(s.short)) err('步6', fM, here + '是规则的检查，没有写 short（十来个字的短话，写要成立的是什么，图上的框里用）。');
        }
        if ('from' in s) {
          if (!Array.isArray(s.from)) err('步7', fM, here + '的 from 该是一个数组，里面是前面步骤的序号，比如 [1, 2]。');
          else for (const k of s.from) if (!Number.isInteger(k) || k < 1 || k >= n) err('步7', fM, here + '的 from 里写的 ' + JSON.stringify(k) + ' 不对。from 只能指着它前面的步骤。');
        }
      });
      if (str(r.id) && ![...featList, ...svcList].some(x => x !== r && typed(x).some(y => y.s.kind === '调用行为' && y.s.ref === r.id))) warn('服6', fM, r.say + '没有哪条命令（或者别的领域服务）的一步调用它。领域核心的动作不外露，由应用层的一个动作包着去调用。');
    }
  });

  // ---------- 事件 ----------
  group('事件', () => {
    for (const e of doc.events) {
      if (!str(e.id)) continue;
      const say = e.__say;
      const listened = featList.some(f => f.type === 'handlers' && f.o.listen === e.id);
      if (isObj(e.by) && e.by.topic) { if (!listened) err('事1', fA, say + '是外面的事件（' + e.by.topic + ' 的），这边没有响应听它。'); continue; }
      const senderIds = featList.filter(f => emitted(f).includes(e.id)).map(f => f.id);
      if (!many(e.by).length) err('事1', fA, say + '没有写 by。by 写发出它的那条命令的号' + (senderIds.length ? '，现在发出它的是 ' + senderIds.join('、') + '。' : '；现在也没有哪条命令里有一步「发出事件」把它发出去。'));
      for (const by of many(e.by)) {
        if (behaviors.has(by)) { err('事1', fA, say + '的 by 写的是 ' + BE(by) + '。by 写发出它的命令，不写行为：行为产生它，写在行为的副作用（effects.events）里' + (senderIds.length ? '；发出它的是 ' + senderIds.map(FE).join('、') + '，by 该写它的号。' : '；现在还没有哪条命令里有一步「发出事件」把它发出去。')); continue; }
        if (!feats.has(by)) { err('事1', fA, say + '的 by 写的 ' + JSON.stringify(by) + ' 不存在。by 写发出它的那条命令的号。'); continue; }
        if (!emitted(feats.get(by)).includes(e.id)) err('事1', fA, say + '的 by 写的是' + FE(by) + '，可那条命令里没有一步「发出事件」把它发出去。');
      }
      const exposed = 'exposed-to' in e;
      if (exposed && !Array.isArray(e['exposed-to'])) err('事4', fA, say + '的 exposed-to 该写成一个数组：哪几个主题或者外面的系统听它。');
      if (!listened && !arr(e['exposed-to']).length) warn('事2', fA, say + '发出了，这边没有响应听它，也没有写 exposed-to（给哪个主题或者外面的系统听）。');
    }
  });

  // ---------- 约束 ----------
  group('约束', () => {
    const guardSteps = new Set();
    for (const cr of consList) {
      if (!str(cr.id) || cons.get(cr.id) !== cr) continue;
      const c = cr.c; const say = '约束 ' + cr.say;
      if (!str(c.desc)) err('约1', fG, say + '没有写 desc（要保持的那个关系，一句话）。');
      if (!str(c.source)) err('约1', fG, say + '没有出处（source）。约束是业务本来就有的关系，要写它是原料哪里来的，或者人哪天说的。');
      if (!str(c.why)) warn('约11', fG, say + '没有写为什么（why）。写一句：外面的哪件事，打破了它谁会疼在哪。');
      const m = mc.get(cr.id);
      if (!m) { err('约1', fP, say + '在 mapping 的 constraints 表里没有条目。每条约束正好一条，写它是怎么回答的。'); continue; }
      if (!WAYS.includes(m.way)) err('约2', fP, say + '的 way ' + (m.way === undefined ? '没有写' : '写的是 ' + JSON.stringify(m.way)) + '。一条约束只有一种回答，way 写这三种里的一种：' + WAYS.join('、') + '。');
      const under = new Set();
      (function w(x) { const a = mg.get(x.id) || {}; if (str(a.feature)) under.add(a.feature); if (str(a.service)) under.add(a.service); if (isObj(a.action)) under.add(a.action.ref); x.kids.forEach(w); })(cr.goal);
      if (m.way === '不提供行为') {
        if (m.rule !== NO_BEHAVIOR) err('约5', fP, say + '是不提供行为的那一种，规则那一格（rule）该写「' + NO_BEHAVIOR + '」。');
        if (arr(m.tests).length) err('约5', fP, say + '是不提供行为的那一种，不写测试。');
        if (!arr(m.covers).length) warn('约6', fP, say + '是「不提供会破坏它的行为」那一种，没有可以写进 covers 的属性，检查工具查不了它。');
        for (const a of arr(m.covers)) {
          if (!attrNames.has(a)) { err('约5', fP, say + '的 covers 里写的属性「' + a + '」找不到。'); continue; }
          for (const b of behList) if (b.b.effects && fullAttrs(b).includes(a) && !/^新建/.test(b.b.effects.note || '')) err('约5', fP, say + '说不提供会破坏它的行为，可 ' + b.say + ' 会改「' + a + '」。');
        }
        continue;
      }
      if ('covers' in m) err('约9', fP, say + '是' + (m.way || '') + '的，却写了 covers。covers 是「不提供行为」那一种才写的；一条约束只有一种回答，两种都要的分成两条约束。');
      const rules = many(m.rule);
      if (!rules.length) err('约3', fP, say + '没有写 rule（守它的是哪条命令或者哪个行为的第几步）。');
      for (const ru of rules) {
        if (!isObj(ru)) { err('约9', fP, say + '是' + (m.way || '') + '的，rule 却写的是 ' + JSON.stringify(ru) + '。该写 { in: 命令或者行为的号, step: 第几步 }。'); continue; }
        const o = feats.get(ru.in) || behaviors.get(ru.in) || services.get(ru.in); const s = o && arr((o.o || o.b).steps)[ru.step - 1];
        const where = (o ? o.say : ru.in + '（不存在）') + '第 ' + ru.step + ' 步';
        if (m.way === '拦下') { if (!isObj(s) || s.kind !== '规则的检查') err('约3', fP, say + '是拦下的，它指着的' + where + (isObj(s) ? '是「' + s.kind + '」，不是一步规则的检查。' : '找不到。')); else guardSteps.add(ru.in + '#' + ru.step); }
        if (m.way === '修回来' && (!isObj(s) || !['调用行为', '外部命令'].includes(s.kind))) err('约3', fP, say + '是修回来的，它指着的' + where + (isObj(s) ? '是「' + s.kind + '」，不是一步调用行为或者外部命令。' : '找不到。'));
        if (!under.has(ru.in)) err('约4', fP, say + '挂在 ' + cr.goal.id + ' 上，回答它的那一步却在' + (o ? o.say : ' ' + ru.in + ' ') + '里，不在这个目的和它下面的答案里。约束挂在哪一层的目的上，就由那一层下面的动作守。');
      }
      if (!arr(m.tests).length) warn('约7', fP, say + '（' + (m.way || '') + '）没有测试。约束守没守住由测试保证。');
      for (const tid of arr(m.tests)) {
        const t = tests.get(tid);
        if (!t) { err('约8', fP, say + '指着的测试 ' + tid + ' 不存在。'); continue; }
        if (!rules.some(ru => isObj(ru) && ru.in === t.owner.id)) err('约8', fP, say + '指着的 ' + t.say + ' 写在 ' + t.owner.say + ' 上，不在回答这条约束的那条命令或者那个行为上。');
        if (!many(t.t.guards).includes(cr.id)) err('约10', t.file, t.say + '在 mapping 里被 ' + cr.id + ' 指着，可它自己的 guards 里没有写这条约束。两边要对得上。');
      }
    }
    for (const t of testList) for (const g of many(t.t.guards)) {
      if (!cons.has(g)) { err('测2', t.file, t.say + '的 guards 写的约束 ' + g + ' 树上没有。'); continue; }
      if (!arr((mc.get(g) || {}).tests).includes(t.id)) err('约10', fP, t.say + '的 guards 写着它守 ' + g + '，可 mapping 里这条约束的 tests 没有列它。两边要对得上。');
    }
    // 规则的检查：守约束的、不守约束的
    for (const r of [...featList, ...behList, ...svcList]) for (const { s, n } of typed(r)) if (s.kind === '规则的检查') {
      const file = r.o ? fA : fM;
      if (!str(s.error)) warn('步9', file, stepSay(r, n) + '「' + brief(s.short || s.rule) + '」是规则的检查，没有写 error（拦下时发出的那个错误的名字，一个名词短语，比如「报销单不是已提交」）。');
      // 守约束的检查可以带说明（拿什么来比、数从哪来），它为了什么就是那条约束；不守约束的要在说明里写为了什么
      if (guardSteps.has(r.id + '#' + n)) continue;
      if (!str(s.note)) warn('约12', file, stepSay(r, n) + '「' + brief(s.short || s.rule) + '」不守哪条约束，说明（note）里没有写它为了什么。不守约束的检查是我们设计的状态怎么走、谁能做、定做法时的决定，为了什么写在这一步的说明里。');
    }
  });

  // ---------- 流程和速览 ----------
  group('流程和速览', () => {
    const answers = new Map(); // 流程 → 回答的目的
    for (const [g, m] of mg) if (m.flow !== undefined) (answers.get(m.flow) || answers.set(m.flow, []).get(m.flow)).push(g);
    for (const f of doc.flows) {
      if (!str(f.name)) err('流1', fL, f.__say + '没有名字（name）。');
      const a = answers.get(f.id) || [];
      if (!a.length) err('流1', fL, f.__say + '不回答哪个目的。mapping 的 goals 表里要有一个被流程回答的目的的 flow 指着它。');
      if (a.length > 1) err('流1', fL, f.__say + '被 ' + a.join('、') + ' 几个目的同时指着。一个被流程回答的目的正好一条流程，一条流程也只回答一个。');
    }
    for (const [g, m] of mg) if (m.flow !== undefined && flows.has(m.flow)) {
      const fl = flows.get(m.flow); const node = nodes.get(g);
      const want = node.kids.map(k => k.id); const got = fl.steps.map(s => s.goal);
      if (want.join() !== got.join()) err('流2', fL, fl.__say + '的步骤对着的目的是 ' + (got.join('、') || '（没有）') + '，可它回答的 ' + G(g) + ' 的子目的是 ' + (want.join('、') || '（没有）') + '。流程的步骤就是那个目的的子目的，一步对一个，先后一样。');
      fl.steps.forEach((s, i) => {
        const here = fl.__say + '第 ' + (i + 1) + ' 步';
        const sn = nodes.get(s.goal);
        if (!sn) { err('流3', fL, here + '对着的目的 ' + s.goal + ' 树上没有。'); return; }
        if (s.routes && adOf(sn) !== 'none') err('流3', fL, here + '在 ' + G(s.goal) + ' 上分了路，可它不是并列的目的（addressed 不是 none）。');
        if (s.routes) {
          const kids = sn.kids.map(k => k.id); const has = s.routes.map(r => r.goal);
          for (const x of has) if (!kids.includes(x)) err('流4', fL, here + '的路里写的 ' + x + ' 不是 ' + G(s.goal) + ' 的子目的。每条路对着那个并列的目的下面的一个子目的。');
          for (const x of kids) if (!has.includes(x)) warn('流6', fL, here + '的路里没有 ' + G(x) + '。它是 ' + s.goal + ' 下面并列的子目的之一，没有排成一条路。');
        }
        for (const r of s.routes || [s]) {
          const n = nodes.get(r.goal); if (!n) { if (r !== s) err('流3', fL, here + '的路对着的目的 ' + r.goal + ' 树上没有。'); continue; }
          const ad = adOf(n); const rs = r === s ? here : here + '的路 ' + r.goal;
          if (ad === 'flow') { if (r.use !== undefined) err('流3', fL, rs + '对着的 ' + G(r.goal) + ' 是一段（它自己由一条流程回答），这一步不该再写 use。'); continue; }
          if (ad === 'none') { if (!r.routes) err('流3', fL, rs + '对着的 ' + G(r.goal) + ' 是并列的目的，这一步该写 routes（下面每条路一项），不直接写 use。'); continue; }
          const f = feats.get(r.use);
          if (!f) { err('流3', fL, rs + (r.use === undefined ? '没有写 use（用哪条命令、查询或者响应）。' : '用的 ' + r.use + ' 不存在。')); continue; }
          if ((mg.get(r.goal) || {}).feature !== r.use) err('流3', fL, rs + '用的是 ' + f.say + '，可 mapping 里 ' + G(r.goal) + ' 指着的是 ' + ((mg.get(r.goal) || {}).feature || '（没有写 feature）') + '。两处要一样。');
          const who = arr(f.o.who); const exp = arr(f.o['exposed-to']);
          if (!who.length && exp.length) err('流5', fL, rs + '用的' + f.say + '是只给别的主题（' + exp.join('、') + '）调用的，没有这边的人去做，不排进这边的流程。');
          else if (['commands', 'queries'].includes(f.type) && !str(r.who)) err('流4', fL, rs + '用了 ' + f.say + '，没有写谁做（who）。');
          if (who.length && str(r.who) && !who.includes(r.who)) err('流3', fL, rs + '写的是「' + r.who + '」做，可' + f.say + '许的人是' + who.join('、') + '。流程上的角色要在命令许的角色里面。');
          if (f.type === 'handlers' && !isObj((events.get(f.o.listen) || {}).by)) err('流3', fL, rs + '排了 ' + f.say + '，它听的不是外面的事件。流程只排人走的步骤和听外面事件的响应；一步做完以后系统接着办的响应不排进流程。');
        }
      });
    }
    const forksIn = (list) => { const out = []; for (const f of list) for (const s of f.steps) if (s.routes) out.push(s.routes.map(r => r.goal)); return out; };
    const forks = forksIn(doc.flows);
    // 一条流程走到的流程：它自己，加上它的步骤、路里套着的（那一步对着的目的由另一条流程回答）
    const reach = (ids) => { const seen = new Set(); const go = (id) => { if (seen.has(id) || !flows.has(id)) return; seen.add(id); for (const st of flows.get(id).steps) for (const r of [st, ...(st.routes || [])]) { const m = mg.get(r.goal); if (m && str(m.flow)) go(m.flow); } }; ids.forEach(go); return [...seen].map(id => flows.get(id)); };
    const cond = new Set();
    for (const f of doc.flows) for (const s of f.steps) if (str(s.when)) cond.add(s.goal);
    for (const f of featList) if (f.type === 'commands') for (const { s } of typed(f)) if (s.kind === '发出事件' && str(s.when)) cond.add(s.ref);
    doc.tours.forEach((t, i) => {
      const say = '速览 ' + (i + 1) + '「' + brief(t.title, 22) + '」';
      unk(t, 'tour', fL, say);
      if (!str(t.title)) err('览3', fL, say + '没有标题。');
      if (!Array.isArray(t.picks)) err('览3', fL, say + '的 picks 该是一个数组，里面是每个分路的地方选的那条路对着的目的的号。');
      if ('holds' in t && !Array.isArray(t.holds)) err('览3', fL, say + '的 holds 该是一个数组。');
      const picks = arr(t.picks);
      let myForks = forks;
      if ('flows' in t) {
        if (!Array.isArray(t.flows)) err('览3', fL, say + '的 flows 该是一个数组，里面是这条速览走的流程的号，照走的先后。');
        else { for (const id of t.flows) if (!flows.has(id)) err('览3', fL, say + '的 flows 里写的 ' + id + ' 这个主题里没有这条流程。'); myForks = forksIn(reach(t.flows.filter(id => flows.has(id)))); }
      }
      for (const h of arr(t.holds)) if (!cond.has(h)) err('览2', fL, say + '的 holds 里写的 ' + h + ' 不对。holds 里只能写这种情况下成立的、带条件的东西：流程里带「才做」的步骤的目的号，或者命令里带「才做」才发出的事件号。');
      for (const p of picks) if (!myForks.some(f => f.includes(p))) err('览1', fL, say + '的 picks 里写的 ' + p + ' 不是一条路。picks 写的是流程里分路的地方选中的那条路对着的目的的号。');
      for (const f of myForks) { const k = f.filter(x => picks.includes(x)).length; if (k !== 1) err('览1', fL, say + '在分路 ' + f.join('／') + ' 上' + (k ? '选了 ' + k + ' 条' : '没有选') + '。流程里每个分路的地方要正好选一条。'); }
      if (arr(t.holds).length && !str(t.case)) warn('览4', fL, say + '写了 holds，没有写 case（一句话说这条速览走的是哪种情况）。');
    });
  });

  // ---------- 分段 ----------
  // 一个业务事项（树最上面一层）的主线：它自己由一条流程回答，就是它自己；不然是它下一层里由一条流程回答的那一句（正好一句才算有主线）
  group('分段', () => {
    const roots = order.filter(r => !r.parent);
    const rootOf = (r) => { while (r.parent) r = r.parent; return r; };
    const isFlow = (r) => str((mg.get(r.id) || {}).flow);
    const mainOf = (root) => { if (isFlow(root)) return root; const fs2 = root.kids.filter(isFlow); return fs2.length === 1 ? fs2[0] : null; };
    const under = (r, top) => { for (let x = r.parent; x; x = x.parent) if (x === top) return true; return false; };
    const stagesOf = new Map(); // 事项 → 段的号
    for (const root of roots) {
      const n = root.n;
      if (!('stages' in n)) continue;
      const main = mainOf(root);
      if (!main) { err('树7', fG, root.say + '写了 stages，可它下面没有一条主线（它自己或者下一层正好一句由一条流程回答）。分段只给有主线的事项；下面都是各办各的事的不分段。'); continue; }
      if (!Array.isArray(n.stages) || !n.stages.length) { err('树7', fG, root.say + '的 stages 该是一个数组，一段一项 { id, name, desc }。'); continue; }
      const ids = new Set();
      n.stages.forEach((st, i) => {
        const say = root.say + '的第 ' + (i + 1) + ' 段';
        if (!isObj(st)) { err('树7', fG, say + '不是一个对象。'); return; }
        for (const k of Object.keys(st)) if (!['id', 'name', 'desc'].includes(k)) warn('文5', fG, say + '上有一个不认识的键「' + k + '」。一段只写 id、name、desc。');
        if (!str(st.id) || !/^st-\d+$/.test(st.id)) err('树7', fG, say + '的号' + (str(st.id) ? '「' + st.id + '」写法不对' : '没有写') + '。段的号是 st-1、st-2 这样的，照先后排。');
        else if (ids.has(st.id)) err('树7', fG, say + '的号 ' + st.id + ' 重了。'); else ids.add(st.id);
        if (!str(st.name)) err('树7', fG, say + '没有写 name（几个字，页面拿它当小页签）。');
        if (!str(st.desc)) err('树7', fG, say + '没有写 desc（一句话：这一段要办成什么）。');
      });
      stagesOf.set(root, { ids, main });
    }
    for (const r of order) {
      const n = r.n, root = rootOf(r), info = stagesOf.get(root);
      if (r.parent && 'stages' in n) err('树7', fG, r.say + '写了 stages。段只列在业务事项（树最上面一层）上。');
      if ('stage' in n) {
        if (!info) err('树7', fG, r.say + '写了 stage，可它所在的事项 ' + root.id + ' 没有列段（stages）。');
        else if (!under(r, info.main)) err('树7', fG, r.say + '写了 stage，可它不在事项 ' + root.id + ' 的主线 ' + info.main.id + ' 下面。主线以外的一句写 enters（会在哪一段进来）。');
        else if (!info.ids.has(n.stage)) err('树7', fG, r.say + '的 stage 写的「' + n.stage + '」，事项 ' + root.id + ' 没有列这一段。');
      }
      if ('enters' in n) {
        if (!info) err('树7', fG, r.say + '写了 enters，可它所在的事项 ' + root.id + ' 没有列段（stages）。');
        else if (r.parent !== root || r === info.main) err('树7', fG, r.say + '写了 enters。enters 只写在事项下一层、主线以外的一句上；主线下面的目的写 stage。');
        else if (!info.ids.has(n.enters)) err('树7', fG, r.say + '的 enters 写的「' + n.enters + '」，事项 ' + root.id + ' 没有列这一段。');
      }
      if ('route' in n) {
        if (!('enters' in n)) err('树7', fG, r.say + '写了 route，没有写 enters。先写它会在哪一段进来，只在主线的一条路上才进来的再写 route。');
        else if (info) {
          const routeGoals = new Set(); for (const x of order) if ((x === info.main || under(x, info.main)) && isFlow(x) && flows.has(mg.get(x.id).flow)) for (const st of flows.get(mg.get(x.id).flow).steps) for (const ro of st.routes || []) routeGoals.add(ro.goal);
          if (!routeGoals.has(n.route)) err('树7', fG, r.say + '的 route 写的「' + n.route + '」不是主线上分路的地方的一条路。route 写流程里那条路对着的目的的号。');
        }
      }
    }
    // 提醒：主线上用动作的一步都落在一段里；每一段里有东西
    for (const [root, { ids, main }] of stagesOf) {
      const stageOf = (r) => { for (let x = r; x && x !== main.parent; x = x.parent) { if (str(x.n.stage)) return x.n.stage; if (x === main) break; } return null; };
      const count = new Map([...ids].map(id => [id, 0]));
      for (const x of order) {
        if (!(x === main || under(x, main)) || !isFlow(x) || !flows.has(mg.get(x.id).flow)) continue;
        for (const st of flows.get(mg.get(x.id).flow).steps) for (const ro of st.routes || [st]) {
          if (!str(ro.use)) continue;
          const node = nodes.get(ro.goal); if (!node) continue;
          const sg = stageOf(node);
          if (!sg) warn('树8', fG, node.say + '是主线上用 ' + ro.use + ' 的一步，没有落在哪一段。给它或者它上面的一句写 stage。');
          else if (count.has(sg)) count.set(sg, count.get(sg) + 1);
        }
      }
      for (const k of root.kids) if (str(k.n.enters) && count.has(k.n.enters)) count.set(k.n.enters, count.get(k.n.enters) + 1);
      for (const [id, c] of count) if (!c) warn('树8', fG, root.say + '的段 ' + id + ' 里既没有主线的步骤，也没有会在这一段进来的一句。');
    }
  });

  // ---------- 成员 ----------
  group('成员', () => {
    for (const m of doc.members) {
      if (!str(m.name)) continue;
      const msay = '成员「' + m.name + '」';
      const checkAttr = (a, where, isRoot) => {
        if (!isObj(a) || !str(a.name)) return;
        const say = where + '的属性「' + a.name + '」';
        if (!CLASSES.includes(a.class)) err('成1', fM, say + '的分类（class）' + (a.class === undefined ? '没有写' : '写的是「' + a.class + '」') + '。一个属性只归一类：' + CLASSES.join('、') + '。');
        if (a.class === '状态' && !arr(a.values).length) err('成6', fM, say + '是状态，没有写 values（有哪几个状态）。');
        if ('values' in a && !Array.isArray(a.values)) err('成6', fM, say + '的 values 该是一个数组。');
        if (a.class === '外部成员索引' && 'many' in a && a.many !== true) err('成9', fM, say + '的 many 写的是 ' + JSON.stringify(a.many) + '。这一栏记着几个别处的东西的写 many: true，只记一个的就不写。');
        if (a.class === '外部成员索引' && !('to' in a)) warn('成5', fM, say + '是外部成员索引，没有写 to（它指着谁）。别的主题的写 { topic, title }，这个主题里另一个根成员写 { member }。');
        if (a.class !== '外部成员索引' && 'to' in a && CLASSES.includes(a.class)) warn('成5', fM, say + '的分类是「' + a.class + '」，却写了 to。指着别的根成员或者别的主题的数据的，分类是外部成员索引。');
        if ('to' in a) {
          const to = a.to;
          if (!isObj(to)) { err('成4', fM, say + '的 to 该是一个对象：别的主题的写 { topic, title }，这个主题里的写 { member }。'); return; }
          for (const k of Object.keys(to)) if (!['topic', 'title', 'member', 'inner'].includes(k)) warn('文5', fM, say + '的 to 里有一个不认识的键「' + k + '」。');
          if (to.topic !== undefined || to.title !== undefined) {
            if (!str(to.topic) || !str(to.title)) err('成4', fM, say + '的 to 指着别的主题的东西，要把 topic（哪个主题）和 title（它的哪一样）都写上。');
            if (to.member !== undefined) err('成4', fM, say + '的 to 又写了 topic 又写了 member。指着别的主题的写 { topic, title }，指着这个主题里的写 { member }，只写一种。');
          } else if (!str(to.member)) err('成4', fM, say + '的 to 没有写指着谁。');
          else {
            const tm = members.get(to.member);
            if (!tm) err('成4', fM, say + '的 to 指着的成员「' + to.member + '」不存在。聚合外面只指根成员。');
            else if (to.inner !== undefined) {
              const ch = arr(tm.children).find(c => isObj(c) && c.name === to.inner);
              if (!ch) err('成4', fM, say + '的 to 指着成员「' + to.member + '」里面的「' + to.inner + '」，可那个根成员没有装着这一样。');
              else if (ch.kind !== '实体') err('成4', fM, say + '的 to 指着「' + to.member + '」里面的「' + to.inner + '」，它不是实体。只有实体有自己在根里面的号，才指得到。');
              if (isRoot && !arr(m.attrs).some(x => isObj(x) && x !== a && isObj(x.to) && x.to.member === to.member && x.to.inner === undefined)) err('成4', fM, say + '记的是「' + to.member + '」里面「' + to.inner + '」的号，可' + msay + '上没有另一栏指着根成员「' + to.member + '」。聚合外面只指聚合根；要指到它里面的实体，先有一栏记着根，再记一栏那个实体在根里面的号。');
            }
          }
        }
      };
      arr(m.attrs).forEach(a => checkAttr(a, msay, true));
      const states = arr(m.attrs).filter(a => isObj(a) && a.class === '状态');
      if (states.length > 1) warn('成7', fM, msay + '有 ' + states.length + ' 栏状态（' + states.map(a => a.name).join('、') + '）。一般一个成员只有一栏状态。');
      for (const c of arr(m.children)) {
        if (!isObj(c) || !str(c.name)) continue;
        const csay = msay + '装着的「' + c.name + '」';
        if (!['实体', '值对象'].includes(c.kind)) err('成2', fM, csay + '的 kind ' + (c.kind === undefined ? '没有写' : '写的是「' + c.kind + '」') + '。装着的东西只分两种：实体、值对象；是一组的另外写 many: true。');
        if ('many' in c && c.many !== true) err('成2', fM, csay + '的 many 写的是 ' + JSON.stringify(c.many) + '。many 只能写 true，是一个的就不写。');
        arr(c.attrs).forEach(a => checkAttr(a, csay, false));
        const own = arr(m.attrs).find(a => isObj(a) && a.name === c.name);
        if (!own) warn('成7', fM, csay + '在' + msay + '的属性里没有同名的一栏。装着的东西在根成员上有一栏对着它，分类是业务概念（操作日志是审计）。');
        else if (!['业务概念', '审计'].includes(own.class)) warn('成7', fM, msay + '的属性「' + own.name + '」对着装着的东西，分类却是「' + own.class + '」。对着装着的东西的那一栏，分类是业务概念（操作日志是审计）。');
      }
      for (const a of arr(m.attrs)) {
        if (!isObj(a)) continue;
        const c = arr(m.children).find(x => isObj(x) && x.name === a.name);
        if (a.class === '审计' && c && (c.kind !== '值对象' || c.many !== true)) err('成3', fM, msay + '的审计那一栏「' + a.name + '」对着装着的「' + c.name + '」，它该是值对象、一组的（现在 kind 是' + (c.kind === undefined ? '没有写' : '「' + c.kind + '」') + '，many ' + (c.many === true ? '写了' : '没有写 true') + '）。操作日志是一组值对象。');
        if (a.class === '业务概念' && !c) warn('成7', fM, msay + '的属性「' + a.name + '」分类是业务概念，可装着的东西里没有同名的一样。业务概念是一组属性构成的值对象，或者里面的实体，要在 children 里写出来。');
      }
    }
  });

  // ---------- 待定 ----------
  const fQ = F('asks');
  group('待定', () => {
    const one = '一条待定只指一样：指一句目的写 { goal }，指一条约束写 { constraint }，指一个属性写 { attr: "成员-属性" }，指一步写 { in, step }，指一整样动作写 { in }，指一个成员写 { member }。';
    doc.asks.forEach((a, i) => {
      const say = '待定 ' + (str(a.id) ? a.id : '第 ' + (i + 1) + ' 条') + '「' + brief(a.q, 20) + '」';
      unk(a, 'ask', fQ, say);
      if (!str(a.id)) err('待1', fQ, say + '没有号。待定的号是 ask-1 这样的。');
      else { if (!/^ask-\d+$/.test(a.id)) err('待1', fQ, say + '的号写法不对。待定的号是 ask-1 这样的（q- 开头的是查询的号）。'); claim(a.id, say, fQ); }
      if (!str(a.q)) err('待1', fQ, say + '没有写问的话（q）。问的话是一句完整的问句，让没看过别处的人读得懂。');
      else if (!/[？?]/.test(a.q)) warn('待7', fQ, say + '问的话里没有问号。待定是要人答的一问，写成问句。');
      if ('lean' in a && !str(a.lean)) err('待4', fQ, say + '的偏向（lean）不是一句话。没有偏向就不写这一栏。');
      if ('answer' in a && !str(a.answer)) err('待4', fQ, say + '的 answer 不是一句话。这一栏是人答了以后写回来的，没答就不写。');
      if ('options' in a) {
        if (!Array.isArray(a.options)) err('待4', fQ, say + '的 options 该是一个数组。');
        else if (a.options.length < 2) err('待4', fQ, say + '的选项只有 ' + a.options.length + ' 个。选项至少两个才算选项；只有一个想法的写成偏向（lean），不写 options。');
        else if (a.options.some(o => !str(o))) err('待4', fQ, say + '的选项里有一个不是一句话。');
        else if (str(a.lean) && !a.options.some(o => o === a.lean || o.startsWith(a.lean) || a.lean.startsWith(o))) warn('待5', fQ, say + '的偏向「' + brief(a.lean, 20) + '」不是选项里的哪一个。偏向照抄它偏向的那个选项。');
      }
      if (str(a.answer)) warn('待6', fQ, say + '已经答了（' + brief(a.answer, 20) + '），还留在文件里。答完要把答案收进它问的那一样里，再把这一条拿掉。');
      if ('answeredAt' in a && !str(a.answer)) warn('待7', fQ, say + '写了 answeredAt，却没有 answer。');
      if (!('about' in a)) return;
      const b = a.about;
      if (!isObj(b)) { err('待2', fQ, say + '的 about 不是一个对象。' + one); return; }
      for (const k of Object.keys(b)) if (!KEYS.about.includes(k)) warn('文5', fQ, say + '的 about 里有一个不认识的键「' + k + '」。about 里只认 ' + KEYS.about.join('、') + '。');
      const kinds = ['goal', 'constraint', 'attr', 'in', 'member'].filter(k => k in b);
      if (kinds.length !== 1) { err('待2', fQ, say + '的 about ' + (kinds.length ? '同时写了 ' + kinds.join('、') : '里什么都没有指') + '。' + one + '不问具体哪一样的，不写 about。'); return; }
      if ('step' in b && !('in' in b)) err('待2', fQ, say + '的 about 写了 step，却没有写 in。指一步要写它在哪个命令、查询、响应、定时任务、行为或者领域服务里。');
      if ('goal' in b && !nodes.has(b.goal)) err('待2', fQ, say + '指着的目的 ' + b.goal + ' 树上没有。');
      if ('constraint' in b && !cons.has(b.constraint)) err('待2', fQ, say + '指着的约束 ' + b.constraint + ' 树上没有。');
      if ('attr' in b && !attrNames.has(b.attr)) err('待2', fQ, say + '指着的属性「' + b.attr + '」成员上没有。属性写成「成员-属性」，装着的东西里的写成「成员-装着的-属性」。');
      if ('member' in b && !members.has(b.member)) err('待2', fQ, say + '指着的成员「' + b.member + '」没有。');
      if ('in' in b) {
        const r = feats.get(b.in) || behaviors.get(b.in) || services.get(b.in);
        if (!r) err('待2', fQ, say + '指着的 ' + b.in + ' 没有。in 写命令、查询、响应、定时任务、行为或者领域服务的号。');
        else if ('step' in b) {
          const n = arr((r.o || r.b).steps).length;
          if (!Number.isInteger(b.step) || b.step < 1 || b.step > n) err('待2', fQ, say + '指着 ' + r.say + '的第 ' + JSON.stringify(b.step) + ' 步，它一共只有 ' + n + ' 步。');
        }
      }
    });
    // 哪里都不再写 doubt
    const scan = (x, file, where, unit) => {
      if (Array.isArray(x)) x.forEach((y, i) => scan(y, file, isObj(y) && (y.id || y.name || y.title) ? '「' + (y.id || y.name || y.title) + (y.id && (y.name || y.desc) ? ' ' + brief(y.name || y.desc, 16) : '') + '」' : where + '第 ' + (i + 1) + ' ' + (unit || '项')));
      else if (isObj(x)) for (const k of Object.keys(x)) { if (k === '__say') continue; if (k === 'doubt') err('待3', file, where.trim() + '上写了 doubt。疑点不再写在这里：挪到 待定.json 里写成一条，写成问句，用 about 指着它问的这一样。'); else scan(x[k], file, where, k === 'steps' ? '步' : undefined); }
    };
    for (const k of Object.keys(doc)) if (k !== 'asks') scan(doc[k], F(k), k + ' ');
  });

  // ---------- 出处只在问题那一边 ----------
  group('出处', () => {
    const scan = (x, file, where) => {
      if (Array.isArray(x)) x.forEach((y, i) => scan(y, file, where + (isObj(y) && (y.id || y.name || y.title) ? '「' + (y.id || y.name || y.title) + '」' : '第 ' + (i + 1) + ' 项')));
      else if (isObj(x)) for (const k of Object.keys(x)) { if (k === '__say') continue; if (k === 'source') err('出1', file, where.trim() + '上写了 source。出处只写在问题那一边（目的和约束上）；答案靠 mapping 找到问题，找到来由。'); else scan(x[k], file, where + (Array.isArray(x[k]) ? ' 的 ' + k + ' ' : '')); }
    };
    for (const k of Object.keys(doc)) if (k !== 'goals') { if (k === 'source') err('出1', F(k), '顶层写了 source。'); scan(doc[k], F(k), k + ' '); }
  });

  // ---------- 留言：人在页面上指着一处留的话，第八个文件，可以没有 ----------
  group('留言', () => {
    const fC = '留言.json', p = path.join(dir, fC);
    if (!fs.existsSync(p)) return;
    let j;
    try { j = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { err('留1', fC, '这个文件读不成 JSON：' + e.message); return; }
    if (!isObj(j) || !Array.isArray(j.comments)) { err('留1', fC, '顶层该是 { comments: [ … ] }。'); return; }
    const seen = new Set();
    j.comments.forEach((c, i) => {
      const say = '第 ' + (i + 1) + ' 条留言' + (isObj(c) && str(c.id) ? '（' + c.id + '）' : '');
      if (!isObj(c)) { err('留1', fC, say + '不是一个对象。'); return; }
      if (!str(c.id) || !/^cm-\d+$/.test(c.id)) err('留1', fC, say + '的号写法不对。留言的号是 cm-1 这样的，由页面起。');
      else if (seen.has(c.id)) err('留1', fC, say + '的号和前面的重了。'); else seen.add(c.id);
      if (!str(c.text)) err('留1', fC, say + '没有写 text（人留的那句话）。');
      if ('done' in c && (!isObj(c.done) || !str(c.done.say))) err('留1', fC, say + '的 done 该是 { at, say }：say 是一句话，写改了什么，或者为什么没有改。');
      const b = c.about;
      if (!isObj(b)) { warn('留2', fC, say + '没有写它指着哪一处（about）。'); return; }
      if (b.topic) return;
      let gone = '';
      if ('goal' in b && !nodes.has(b.goal)) gone = '目的 ' + b.goal;
      else if ('constraint' in b && !cons.has(b.constraint)) gone = '约束 ' + b.constraint;
      else if ('attr' in b && !attrNames.has(b.attr)) gone = '属性「' + b.attr + '」';
      else if ('member' in b && !members.has(b.member)) gone = '成员「' + b.member + '」';
      else if ('in' in b) { const r = feats.get(b.in) || behaviors.get(b.in) || services.get(b.in); if (!r) gone = b.in; else if ('step' in b && !(Number.isInteger(b.step) && b.step >= 1 && b.step <= arr((r.o || r.b).steps).length)) gone = r.say + '的第 ' + JSON.stringify(b.step) + ' 步'; }
      else if (!['goal', 'constraint', 'attr', 'member', 'in'].some(k => k in b)) gone = '（about 里没有写指着哪一样）';
      if (gone) warn('留2', fC, say + '指着的' + gone + '现在找不到了。留言留着；它说的事办了没有，看它的 done。');
    });
  });

  // ---------- 数 ----------
  const sentences = new Set(consList.map(c => c.c.desc));
  const counts = {
    目的: order.length, 约束的句子: sentences.size, 约束的处数: consList.length, 流程: doc.flows.length, 速览: doc.tours.length,
    命令: doc.commands.length, 查询: doc.queries.length, 响应: doc.handlers.length, 定时任务: doc['scheduled-sys-jobs'].length,
    成员: doc.members.length, 领域服务: svcList.length, 行为: behList.filter(r => r.b.kind !== '公式的计算').length, 公式: behList.filter(r => r.b.kind === '公式的计算').length,
    事件: doc.events.length, 测试: testList.length, 待定: doc.asks.length, 答了的待定: doc.asks.filter(a => str(a.answer)).length,
  };
  return { counts, errs, warns };
}

function report(dir) {
  const { counts, errs, warns } = check(dir);
  const out = [];
  out.push('核对的文件夹：' + dir);
  if (counts) out.push('数：目的 ' + counts.目的 + '；约束 ' + counts.约束的句子 + ' 句 ' + counts.约束的处数 + ' 处；流程 ' + counts.流程 + '；速览 ' + counts.速览 + '；命令 ' + counts.命令 + '；查询 ' + counts.查询 + '；响应 ' + counts.响应 + '；定时任务 ' + counts.定时任务 + '；成员 ' + counts.成员 + '；领域服务 ' + counts.领域服务 + '；行为 ' + counts.行为 + '；公式 ' + counts.公式 + '；事件 ' + counts.事件 + '；测试 ' + counts.测试 + '；待定 ' + counts.待定 + ' 条' + (counts.答了的待定 ? '（答了 ' + counts.答了的待定 + ' 条）' : ''));
  out.push(errs.length ? '错 ' + errs.length + ' 条：' : '错：没有。');
  for (const e of errs) out.push('  ' + e.text);
  out.push(warns.length ? '提醒 ' + warns.length + ' 条：' : '提醒：没有。');
  for (const w of warns) out.push('  ' + w.text);
  return { text: out.join('\n'), errs, warns };
}

module.exports = { check, report, CHECKS, FILES };

if (require.main === module) {
  const arg = process.argv[2];
  if (arg === '--list') {
    console.log('一共查 ' + CHECKS.length + ' 条。');
    for (const [code, , level, say] of CHECKS) console.log('| ' + code + ' | ' + level + ' | ' + say + ' |');
    process.exit(0);
  }
  if (!arg) { console.error('用法：node tools/check-theme.js <主题文件夹>'); process.exit(2); }
  const r = report(path.resolve(arg));
  console.log(r.text);
  process.exit(r.errs.length ? 1 : 0);
}
