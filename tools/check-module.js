#!/usr/bin/env node
// 核对一个模块的业务（文件怎么摆见 lib/layout.js）：业务/模块/<模块>/问题/ 里是模块、问题空间解构、mapping、待定（另外可以有人在页面上留的 留言.json），
// 业务/模块/<模块>/答案/应用层.json 是这个模块的命令、查询、响应、定时任务、事件，答案/领域核心/ 里是这个模块的成员（一个根成员一个文件）、领域服务.json、事件.json。
// 成员、行为、领域服务、领域核心的事件都归这一个模块，号在一个模块里排。系统这一级（业务/ 下面）另有全局图.json、共享内核/概念.json，整个上下文一份；权限表一个模块一份，在模块的 答案/权限.json。
// 只读这个上下文的 业务/ 文件夹，不看工作区里别的东西。
// 查的东西分两种范围：模块的（这个模块问题、答案两边的文件，和它指着别的模块、全局图、权限表、共享内核的那几处），
// 系统的（全局图、权限表、共享内核的概念文件自己的写法，成员的名字在整个上下文里重不重复）。
// tools/check.js 对一个上下文调一次 check(业务文件夹, { mode: 'system' })，再对每个模块调 check(模块/<模块>, { mode: 'module' })，交回 { counts, errs, warns }；
// 单跑一个模块时两种都查（mode 不写就是 'all'）：
// 用法：node tools/check-module.js <上下文/<名>/业务/模块/<模块>>   查一个模块（连同系统这一级的几份），印出数、错、提醒；有错时退出码是 1
//       node tools/check-module.js --list           列出一共查哪几条（号、是错还是提醒、查的是什么）
// 每一条有一个号（文1、树2、约3……），报出来的每一句最后的〔〕里就是它；tools/check.check.js 照这个号看每一条查不查得出来。
'use strict';
const fs = require('fs');
const path = require('path');
const layout = require('../lib/layout.js');

// ================= 定好的东西 =================
// 一个模块问题这一边的四个文件和它的应用层，各放哪几个顶层的键（应用层的文件是 答案/应用层.json）
const FILES = {
  [layout.MODULE_FILE]: ['title', 'note', 'summary', 'intro'],
  '问题空间解构.json': ['goals'],
  '应用层.json': ['commands', 'queries', 'handlers', 'scheduled-sys-jobs', 'events'],
  'mapping.json': ['mapping'],
  '待定.json': ['asks', 'later'],
};
const CORE_KEYS = ['members', 'services']; // 领域核心：一个成员一个文件，领域服务在 领域服务.json
const ARRAYS = ['goals', 'commands', 'queries', 'handlers', 'scheduled-sys-jobs', 'events', 'members', 'services', 'asks', 'later'];
const OPTIONAL_TOP = ['later']; // 没有东西可以不写的顶层的键
const LATER_LAYERS = ['支线', '体验增强', '细枝末节']; // 以后再想的只有这三类：主线和它的出错处理当轮就做；细枝末节是推演出来的少见情形，记一句，碰到再做
const HOME = k => (CORE_KEYS.includes(k) ? '领域核心' : Object.keys(FILES).find(f => FILES[f].includes(k)));
const STOP = {
  b: '一个成员的行为办得成', v: '一个成员的属性记得下',
  x: '别的模块的一条命令办得成', q: '一条查询办得成',
};
const OLD_STOP_X = '别的上下文的一条命令办得成'; // 去掉主题以前的那一句开头，还写着的报错并说改成什么
// 行为只分两种：改不改自己。旧的写法（公式的计算、用公式、停在「一个公式算得出」）不再认，报错时说改成什么
const BKINDS = ['修改的行为', '查询的行为'];
const OLD_FORMULA = { kind: '公式的计算', step: '用公式', stop: '一个公式算得出' };
const STEP_KINDS = ['调用行为', '用查询', '规则的检查', '外部查询', '外部命令', '发出事件'];
const SERVICE_STEP_KINDS = ['调用行为', '规则的检查', '用查询', '计算']; // 「计算」只在领域服务里许：这项领域服务自己照交进来的几样东西算出一个值
const ADDRESSED = ['none', 'flow', 'feature', 'service'];
const LINE_KINDS = ['主线', '出错处理', '支线'], ACTION_KINDS = ['拿到', '做', '查', '判', '交']; // 业务方案里线和单角色操作动作的种类
const MADE = ['推出来的', '设计的']; // 问题那一边（目的、方案、约束）的 made 只写这两个值；答案那一边的 made 照旧写 true
const OLD_FILES = { '主题.json': '改名叫 模块.json', '目的.json': '改名叫 问题空间解构.json', '流程.json': '路线、谁来办都写到 问题空间解构.json 的树上，这个文件拿掉', '应用层.json': '应用层挪到这个模块的 答案/应用层.json', '成员.json': '成员挪到这个模块的 答案/领域核心/，一个根成员一个文件，领域服务放 领域服务.json' };
const CLASSES = ['标识', '状态', '业务属性', '外部成员索引', '业务概念', '审计'];
const WAYS = ['拦下', '修回来', '不提供行为'];
const NO_BEHAVIOR = '不提供会破坏它的行为';
const FEAT_TYPES = ['commands', 'queries', 'handlers', 'scheduled-sys-jobs'];
const TYPE_NAME = { commands: '命令', queries: '查询', handlers: '响应', 'scheduled-sys-jobs': '定时任务' };
const ID_RE = { commands: /^c-\d+$/, queries: /^q-\d+$/, handlers: /^h-\d+$/, 'scheduled-sys-jobs': /^sj-\d+$/ };
const ID_SAY = { commands: 'c-1', queries: 'q-1', handlers: 'h-1', 'scheduled-sys-jobs': 'sj-1' };
// 指着别的模块、别的上下文里的模块、外面的系统的一样东西：{ module, title }。还写着 topic 的是去掉主题以前的写法
const OLD_TOPIC_REF = '还写着 topic，那是去掉主题以前的写法：把 topic 这个键改成 module，值写那个模块的名字（别的上下文里的模块在名字后面的括号里带上它的上下文，外面的系统写那个系统的名字）。';
const OLD_EXPOSED = '还写着 exposed-to，那是去掉主题以前的写法：对外提供的只写 exposed: true，不列给谁用（谁在用它，工具从用它的那一边算），把 exposed-to 拿掉。';
// 每一种记录认得的键；不在里面的给提醒
const KEYS = {
  goal: ['id', 'desc', 'name', 'addressed', 'scene', 'plan', 'who', 'note', 'when', 'optional', 'between', 'stage', 'sub-goals', 'stop', 'constraints', 'source', 'made', 'work'],
  plan: ['end', 'route', 'made'],
  work: ['lines', 'source', 'made'],
  workLine: ['id', 'kind', 'roles', 'from', 'to', 'case', 'at', 'back', 'made', 'flows'],
  workFlow: ['id', 'who', 'when', 'wait', 'trigger', 'handoff', 'actions'],
  workAction: ['id', 'kind', 'does', 'why', 'rule', 'to', 'source', 'made', 'pending'],
  workTo: ['goal', 'constraint', 'system', 'drop', 'outside'],
  constraint: ['id', 'desc', 'why', 'source', 'made'],
  commands: ['id', 'name', 'exposed', 'in', 'steps', 'returns', 'tests', 'note', 'made'],
  queries: ['id', 'name', 'exposed', 'in', 'steps', 'returns', 'tests', 'note', 'made'],
  handlers: ['id', 'name', 'listen', 'steps', 'tests', 'note', 'made'],
  'scheduled-sys-jobs': ['id', 'name', 'at', 'steps', 'tests', 'note', 'made'],
  event: ['id', 'name', 'by', 'carries', 'exposed', 'note'],
  coreEvent: ['id', 'name', 'carries', 'exposed', 'note'],
  step: ['kind', 'ref', 'when', 'note', 'from', 'rule', 'short', 'error', 'say', 'attrs'],
  test: ['id', 'guards', 'given', 'when', 'then'],
  input: ['name', 'note'],
  member: ['name', 'note', 'attrs', 'children', 'behaviors'],
  attr: ['name', 'class', 'note', 'values', 'to', 'kernel', 'table'],
  attrIndex: ['name', 'class', 'note', 'values', 'to', 'many', 'kernel', 'table'],
  child: ['name', 'kind', 'many', 'rel', 'note', 'attrs'],
  behavior: ['id', 'name', 'kind', 'in', 'steps', 'effects', 'reads', 'returns', 'tests', 'made'],
  effects: ['note', 'attrs', 'state', 'states', 'events'],
  mapGoal: ['goal', 'feature', 'service', 'action', 'fact', 'external'],
  service: ['id', 'name', 'in', 'steps', 'returns', 'tests', 'note', 'made'],
  mapCons: ['constraint', 'way', 'rule', 'tests', 'covers', 'note'],
  intro: ['roles', 'duty'],
  ask: ['id', 'q', 'lean', 'options', 'about', 'answer', 'answeredAt'],
  later: ['id', 'layer', 'say', 'about', 'source'],
  about: ['goal', 'constraint', 'attr', 'in', 'step', 'member', 'action'],
  mapModule: ['id', 'c', 'x', 'y', 'does', 'members', 'note'],
  mapEdge: ['from', 'to', 'label'],
  mapExternal: ['id', 'x', 'y', 'say'],
  concept: ['name', 'note', 'attrs', 'rules', 'tests'],
};

// ================= 一共查哪几条 =================
// 一条四栏：号、搬或者补（核对时用不到）、错还是提醒、查的是什么
const CHECKS = [
  ['文1', '补', '错', '给的是 业务/模块/<模块>/ 这个文件夹；它的 问题/ 里四个文件（模块、问题空间解构、mapping、待定）和 答案/应用层.json 都在，都读得成 JSON，顶层是一个对象；答案/领域核心/ 里每个文件读得成 JSON，成员文件顶层是一个成员，领域服务.json 顶层是 { services }，事件.json 顶层是 { events }'],
  ['文2', '补', '提醒', '问题/ 里没有四个文件和 留言.json 以外的东西（旧形状的 主题.json、目的.json、流程.json、应用层.json、成员.json 另说该怎么改）；答案/ 里只有 应用层.json、权限.json 和 领域核心/；答案/领域核心/ 里没有 .json 以外的东西，成员文件的名字就是成员名'],
  ['文3', '补', '错', '每个文件顶层该有的键都在，形状对（目的、命令、查询、响应、定时任务、事件、待定是数组，没有东西的也留空数组；mapping 里有 goals、constraints 两张表；模块有 title；领域服务.json 的 services、事件.json 的 events 是数组）；每一条记录是一个对象'],
  ['文4', '搬', '错', '顶层的一个键只在它该在的那个文件里，不在两个文件里都有'],
  ['文5', '补', '提醒', '顶层和每一种记录里没有不认识的键'],
  ['文6', '补', '提醒', '模块.json 写了 summary 和 intro（intro 是 { roles, duty }）；roles 每一项有 who、says，who 是树上写过的角色；duty 是一条一句的一列'],
  ['文7', '补', '错', '模块.json 的 title 和这个模块文件夹的名字一样；intro 里不写 scene、line（整条线讲在路线文件里）'],
  ['号1', '补', '错', '每种号的写法：目的 g-1、子目的在上级的号后面加一段；命令 c-、查询 q-、响应 h-、定时任务 sj-、应用层的事件 e-、行为 b-、领域服务 ds-、领域核心的事件 de-；每一样都有号'],
  ['号2', '补', '错', '号在一个模块里不重复（两个模块里可以有同一个号）；成员的名字在整个上下文里不重复，同一个成员里属性、装着的东西、行为的名字不重复'],
  ['号3', '补', '错', '约束的号接在它挂着的那个目的的号后面（g-1.3/c1）；测试的号接在它所在的命令、行为或者领域服务的号后面（c-3/t1）'],
  ['树1', '搬', '错', '有子目的的目的：addressed 是 none、flow、feature、service 里的一个，不写 stop；none、flow 的写 scene 和 plan（end、route）；feature 的写 scene，不写 plan；service 的只写 plan.route，不写 scene、plan.end'],
  ['业1', '补', '错', '业务方案（work）只写在最上面一层的目的上；lines 是一列线，线的 kind 是主线、出错处理、支线里的一个，正好一条主线；主线写 from、to，不写 case、at、back；出错处理、支线写 case，back 和 to 写一样；roles 不空、不重复，和这条线里单角色操作流的 who 对得上；单角色操作流写 who（一个角色）、trigger、handoff、actions；单角色操作动作的 kind 是拿到、做、查、判、交里的一个，写了 does、why，判的写 rule、别的不写；线、单角色操作流、单角色操作动作的号是 ln-、rf-、ra- 加数字'],
  ['业2', '补', '错', '业务方案里指着的东西都在：at、back 指着这个业务方案里的一个动作；去向 to 只写 goal、constraint、system、drop、outside 里的一种，goal 指着树上的一个步骤或者有人去查的查询，constraint 指着树上的一条约束，另外三种是一句话；人在这个上下文的别的模块里办的写 { module, goal }，module 是别的一个模块，goal 是那个模块树上的一个步骤或者有人去查的查询；pending 指着待定里的一条'],
  ['业4', '补', '提醒', '业务方案的主线已经补了去向的，这个业务事项下面每一步（写 feature 的那一句）都有一个动作的去向对着它，或者对着它下面的一条约束；没有的，要么业务方案里漏了人的这一下，要么这一步是有了系统才有的'],
  ['业3', '补', '提醒', '业务方案的一条线上已经有动作写了去向（to）的，这条线上每一个动作要么有 to，要么写了 pending，要么有一条待定用 about 指着它（整条线都没有 to 的是还在等人认，不提醒）'],
  ['树2', '搬', '错', '没有子目的的目的：写了 stop，stop 的开头是定好的四种里的一种（领域服务对着的那一句有子目的，不算在里面；还写着「一个公式算得出」「别的上下文的一条命令办得成」的，说改成什么）'],
  ['树3', '补', '提醒', '没有子目的的目的不写 addressed、plan；stop 开头后面接着写了为什么到这里就够了'],
  ['树4', '搬', '错', '每个目的有一句 desc；同一个目的下面并列的几句不一样'],
  ['树6', '补', '提醒', '树最上面一层的每一句目的是一个业务事项，写了名字（name）'],
  ['树10', '补', '提醒', '写 stage: true 的一句（一段）写了名字（name）：两到六个字，说这一段办成的那件事，不超过八个字；同一个事项下面几段的名字不重'],
  ['树11', '补', '提醒', '只列了的业务事项（最上面一层的一句，写了 name、desc、scene，addressed、plan、sub-goals、stop 一样都没有写）：提醒一句它还没有往下写，树1、树2、答1 不查它；没有写 scene 的也提醒'],
  ['树12', '补', '提醒', '树上不再写速览（tours）：还写着的，把这一样删掉'],
  ['树9', '补', '错', '问题那一边的 made（目的上、plan 上、约束上）只写「推出来的」或者「设计的」'],
  ['树5', '补', '提醒', '步骤下面的子目的只是：最下面的目的、停在外部调用的目的、对着响应的那一句、领域服务回答的目的（对着领域服务的）'],
  ['答1', '搬', '错', '写 none、flow 的目的在 mapping 里没有条目，别的每个目的正好一条；条目指着的目的在树上有'],
  ['答2', '搬', '错', '步骤（写 feature 的目的）指着一个有的命令、响应或者定时任务，不指查询'],
  ['答3', '搬', '错', '停在「一个成员的行为办得成」的目的指着一个有的行为，action 的 kind 写的是修改的行为或者查询的行为，和那个行为的 kind 对得上'],
  ['答4', '搬', '错', '对着行为（修改的、查询的都算）的那一句，挂在调用它的那一步下面，或者挂在调用它的领域服务对着的那一句下面；只被这个成员自己的行为调用的，它的那一句挂在写 none 的目的下面'],
  ['答5', '搬', '错', '只落在值上的目的挂在写 none 的目的下面，只写 fact'],
  ['答6', '搬', '错', '停在查询上的目的指着一条查询'],
  ['答7', '搬', '错', '停在「别的模块的一条命令办得成」的目的：指着上面那一步的动作里的一步外部命令；或者指着一个响应、定时任务，它里面不调用行为、正好一步外部命令'],
  ['答8', '搬', '错', 'fact 里写的属性在成员上有，写的事件在事件表里有'],
  ['答9', '搬', '错', '挂在一步下面的响应，听的事件是上面那一步的动作发出的'],
  ['答10', '搬', '错', '一个行为在树上只对着一句目的（几处照抄的要一字不差，带的约束也一样）；每个行为都对着这个模块树上的一句'],
  ['答11', '补', '提醒', '对着行为的条目，fact 写的就是这个行为改的属性和产生的事件（查询的行为是它读的属性，没有事件）'],
  ['答12', '补', '错', 'mapping 的一条只写一种回答：feature、service、action、external 不同时写'],
  ['答13', '补', '提醒', '一句目的在 mapping 里没有条目、但有一条还没答的待定指着它的，只提醒：它还找不到回答，在等人答'],
  ['约1', '搬', '错', '树上每条约束有 desc 和出处，在 mapping 里正好一条；mapping 里指着的约束树上有'],
  ['约2', '搬', '错', '每条约束标了是哪一种回答：拦下、修回来、不提供行为'],
  ['约3', '搬', '错', '拦下的指着一步规则的检查；修回来的指着一步调用行为或者外部命令；指着的那一步找得到'],
  ['约4', '搬', '错', '回答约束的那一步，在挂着这条约束的那个目的和它下面的答案里'],
  ['约5', '搬', '错', '不提供行为的那一种：规则那一格写「不提供会破坏它的行为」，不写测试，covers 里的属性存在，没有哪个行为改这几个属性（新建的不算）'],
  ['约6', '搬', '提醒', '不提供行为的那一种，covers 空着的检查工具查不了'],
  ['约7', '搬', '提醒', '拦下的、修回来的约束有测试'],
  ['约8', '搬', '错', 'mapping 里约束指着的测试存在，写在回答它的那条命令、那个行为或者那项领域服务上'],
  ['约9', '补', '错', '一条约束只有一种回答：拦下的、修回来的不写 covers，规则那一格写的是哪一步'],
  ['约10', '补', '错', '测试的 guards 和 mapping 里约束的 tests 两边对得上（命令、行为、领域服务上的测试都算）'],
  ['约11', '补', '提醒', '每条约束写了为什么（why）：外面的哪件事，打破了它谁会疼在哪'],
  ['约12', '补', '提醒', '不守约束的检查在说明里写了为了什么（命令、行为、领域服务里的检查，哪条约束都不指着它的才算不守约束）'],
  ['步1', '搬', '错', '步骤的种类是定好的：命令、响应、定时任务、查询里是那六种；行为里是规则的检查、调用行为和一句话（修改的行为还可以写 { say, attrs }），不能有外部命令'],
  ['步2', '补', '错', '行为里没有「发出事件」这一步（行为只产生事件，写在副作用里；发出去是命令里的一步）'],
  ['步3', '补', '提醒', '命令、响应、定时任务的每一步都写了种类；行为里不向外取数；查询里不改东西'],
  ['步4', '搬', '错', '调用的行为存在（修改的行为、查询的行为都可以调用）；命令调用的行为，在对着这条命令的那一步下面有它的目的；行为里只调用同一个成员的行为'],
  ['步5', '搬', '错', '用的查询、发出的事件都存在；发出的事件是应用层事件表里这条命令自己的，或者是领域核心的事件、由它调用的行为（直接，或者经领域服务）产生'],
  ['步6', '搬', '错', '规则的检查写了 rule（整句）和 short（短话）'],
  ['步7', '搬', '错', '外部查询、外部命令的 ref 写成 { module, title }，两样都写了（还写着 topic 的说怎么换）；from 指着前面的步骤'],
  ['步8', '搬', '错', '命令、响应、定时任务里的每一步外部命令都对着树上的一句'],
  ['步9', '补', '提醒', '规则的检查写了 error（拦下时发出的那个错误的名字）'],
  ['步10', '补', '错', '外部查询、外部命令只指别的模块、别的上下文里的模块和外面的系统：ref 的 module 写的是这个模块自己的报错；这个模块里，要改的直接调用成员的行为或者领域服务，要取的数用这个模块自己的一条查询'],
  ['步11', '补', '提醒', '命令里有一步规则的检查：守业务约束的检查该在行为或者领域服务里，命令里只留不带业务规矩的一般检查（交来的号指着的东西在不在、数据全不全）；工具分不出是哪一种，只提醒'],
  ['步13', '补', '提醒', '外部命令排在这一条自己的检查和改动之后，它后面只有发出事件：排在中间的，对方办成以后这一边再被拦下，对方那一笔退不回来'],
  ['步14', '补', '提醒', '一条命令、响应、定时任务里最多一步外部命令：叫别的模块办两件事的，前一件办成、后一件被拒绝，前一件退不回来，由人定怎么办'],
  ['步12', '补', '提醒', '外部查询、外部命令指着这个上下文里一个写了文件夹的模块的：那个模块里有这个名字的查询、命令，并且标了 exposed（那个模块可能还没有补上，所以只提醒）'],
  ['动1', '搬', '错', '响应的 listen：听这个模块自己的事件写它的号，那个事件存在；听别的模块的事件写成 { module, title }，两样都写了，module 不是这个模块自己（还写着 topic 的说怎么换）；定时任务写了什么时候'],
  ['动2', '搬', '错', '每条命令、响应、定时任务都对着树上的一句；一条查询对着树上的一句，或者被别的动作用到，或者标了 exposed（只对外提供的）'],
  ['动3', '补', '错', '命令、查询、响应、定时任务有名字，steps 是数组，in 写了就是数组'],
  ['动4', '补', '提醒', '命令在权限表里有一行（谁能做），或者标了 exposed（给别的模块调用）'],
  ['动5', '补', '错', '命令、查询、事件上对外提供的标记写 exposed: true（写了就是 true）；还写着 exposed-to 的报错并说怎么换'],
  ['动7', '补', '提醒', '标了 exposed 的命令、查询，这个上下文里别的模块有一步外部命令、外部查询叫它：用它的一方改了业务、去掉了那一步以后，这一条和树上讲谁来问的那一句还留着，看不出是旧的（别的上下文在用的，工具看不到，所以只提醒）'],
  ['动6', '补', '提醒', '响应听的是这个上下文里一个写了文件夹的模块的事件的：那个模块里有这个名字的事件，并且标了 exposed（那个模块可能还没有补上，所以只提醒）'],
  ['行1', '补', '错', '行为有名字，kind 是修改的行为或者查询的行为，steps 是数组'],
  ['行2', '搬', '错', '行为的副作用里写的属性、查询的行为读的属性，在它那个成员上有'],
  ['行3', '搬', '错', '行为的副作用里写的事件是这个模块领域核心的事件：答案/领域核心/事件.json 里有，号是 de-N'],
  ['行11', '补', '提醒', '调用了一个行为的命令、响应、定时任务，把这个行为产生的领域核心的事件发出去（有一步「发出事件」）'],
  ['行4', '搬', '错', '查询的行为不写副作用；每个查询的行为都有命令、行为或者领域服务调用它'],
  ['行5', '补', '错', '副作用里状态的 from、to 是这个成员状态那一栏的取值；成员没有状态那一栏的不写 state；装着的东西的状态变化写在 states 里，一项 { of, from?, to }，of 是这个成员装着的一样东西，它有状态那一栏，from、to 是那一栏的取值'],
  ['行6', '补', '提醒', '修改的行为写了副作用'],
  ['行7', '补', '错', '行为里写了它自己改哪几栏的一步（{ say, attrs }）：say 是一句话，attrs 是不空的数组，里面每一栏都在这个行为副作用的 attrs 里'],
  ['行8', '补', '错', '查询的行为一栏都不改：步骤里不写 { say, attrs }，不调用修改的行为；它回一个结果（returns），或者至少有一步规则的检查，两样都没有的什么都没做'],
  ['行9', '补', '提醒', '修改的行为的副作用是空的（attrs、events 都空，没有 state）、步骤又全是规则的检查的：它一栏都不改，该写成查询的行为'],
  ['行10', '补', '错', '不再写旧的写法：行为的 kind 不写「公式的计算」（改成查询的行为），步骤的种类不写「用公式」（改成调用行为）'],
  ['事1', '搬', '错', '应用层的事件的 by 写的是发出它的命令的号（不写行为，也不写成一个对象），那条命令存在，里面真有一步发出它'],
  ['事2', '搬', '提醒', '这边发出的事件有这个模块自己的响应听，或者标了 exposed（给别的模块、别的上下文听）'],
  ['事5', '补', '错', '领域核心的事件（答案/领域核心/事件.json）有名字，不写 by，至少有一个行为的副作用里写着它：行为一做就有的事件才放在这里'],
  ['路1', '补', '错', '排在路线上、或者是可选的一步、用命令或者查询的一步写了 who（照规矩通常由谁来办）：通常是一个角色，同一步照规矩有几个角色各办各的写成一列（至少一个，不重复）；写的每一个角色都在权限表里那条命令、查询许的角色里'],
  ['路2', '补', '错', '用的是只给别的模块调用的命令、查询（标了 exposed，权限表里没有它那一行）的那一句，不写 who'],
  ['路3', '补', '错', '排在路线上的响应听的是这个模块以外的事件（listen 写成 { module, title }）；一步做完以后系统接着办的响应挂在那一步下面，不排进路线'],
  ['路4', '补', '错', '分路下面的每一条路写了 when：路线上一句 none 的目的，不算可选的一步、不算停在「一个成员的属性记得下」的、不算对着只由行为调用的查询的行为的，剩下两句以上的才是分路'],
  ['路5', '补', '错', 'between 只写在可选的一步上，是两项，不是两项都是 null；不是 null 的那一项是同一层路线上的一步'],
  ['路6', '补', '错', 'optional 写了就是 true'],
  ['路7', '补', '错', 'stage 写了就是 true；写 stage 的那一句挂在事项（树最上面一层）下面，或者挂在另一段下面'],
  ['权1', '补', '错', '权限表（模块的 答案/权限.json，一个模块一份，可以没有）读得成 JSON，顶层是 { note?, items }，items 是数组；每一行是对象，写了 id（命令或者查询的号）和 roles（一列角色的名字，每一项是一句话，不重复），不写 module；系统这一级还留着整个上下文一份的 业务/权限.json 的，说怎么分'],
  ['权2', '补', '错', '权限表一行的号是这个模块应用层里的一条命令或者查询（响应、定时任务不进权限表）'],
  ['权3', '补', '错', '一个模块的权限表里同一条命令、查询只有一行'],
  ['权4', '补', '错', '命令、查询上不写 who：程序许哪几个角色做写在权限表里，一条一行'],
  ['权5', '补', '提醒', '权限表一行的 roles 是空的（哪个角色都不许）'],
  ['成1', '补', '错', '成员有名字，attrs、behaviors 是数组；属性有名字，分类是标识、状态、业务属性、外部成员索引、业务概念、审计里的一种'],
  ['成2', '搬', '错', '装着的东西的 kind 只有实体、值对象；many 只能写 true 或者不写'],
  ['成3', '搬', '错', '根成员上分类是审计的那一栏，有同名的装着的东西的（操作日志），那一样是值对象、一组的；没有同名的是成员自身的审计属性，不查'],
  ['成9', '补', '错', '外部成员索引的一栏记着几个别处的东西的写 many: true；many 只能写 true'],
  ['成4', '补', '错', '属性的 to 写法对：这个模块里的另一个根成员写 { member }，那个成员存在；带 inner 的，那个根成员里有这个实体，而且同一个成员上另有一栏指着那个根成员；别的模块、别的上下文、外面的系统的写 { module, title }，两样都写了，module 不是这个模块自己（还写着 topic 的说怎么换）；module 是这个上下文里一个写了文件夹的模块的，那个模块里有这个成员'],
  ['成5', '补', '提醒', '外部成员索引写了 to；别的分类的属性不写 to'],
  ['成6', '补', '错', '状态那一栏写了有哪几个取值'],
  ['成11', '补', '错', '属性上逐行对照的一张表（table）写成 { cols, rows }：cols 至少两列，rows 一行的格数和 cols 一样多，第一列写是哪一种、不重复，这一栏有 values 的第一列写的是 values 里的'],
  ['成13', '补', '提醒', '属性上逐行对照的一张表里，这一栏 values 的每个取值都有对着的一行'],
  ['成12', '补', '错', '属性上的 kernel 写的是共享内核里一个概念的名字：业务/共享内核/概念.json 的 concepts 里有它'],
  ['成7', '补', '提醒', '一个成员只有一栏状态；成员写了说明；装着的东西在根成员上有同名的一栏（业务概念或者审计），业务概念的一栏有同名的装着的东西'],
  ['服1', '补', '错', '领域服务写在这个模块的 答案/领域核心/领域服务.json 的 services 里（没有领域服务的模块可以没有这个文件）：每项有号（ds-1 这样的）、名字，steps、in 是数组'],
  ['服10', '补', '提醒', '领域服务用的本模块查询里没有外部查询：有的话它是绕了一道去问别的模块，该由命令先查好、写进领域服务的 in'],
  ['服2', '补', '错', '领域服务的步骤只许调用行为、规则的检查、用查询、计算这四种；外部查询、外部命令、发出事件不许（叫别的模块、发事件、保存留在命令里）；调用的行为存在（修改的行为、查询的行为都可以），用的查询在这个模块的应用层里有'],
  ['服3', '补', '错', '领域服务回答的目的（addressed 是 service）在 mapping 里写 service，指着一项有的领域服务；一项领域服务在树上只对着一句目的（几处照抄的要一字不差），每项都对着这个模块树上的一句'],
  ['服4', '补', '错', '领域服务步骤里调用的每个行为，在它对着的那一句下面都有一句子目的'],
  ['服5', '补', '错', '调用行为那一步的 ref 写的是领域服务的号的，那项领域服务存在；命令调用的领域服务，在对着这条命令的那一步下面有它的那一句；行为里不调用领域服务'],
  ['服6', '补', '提醒', '每项领域服务都有这个模块的命令（或者别的领域服务）的一步调用它'],
  ['服7', '补', '提醒', '领域服务回答的目的下面的子目的只是：行为办得成的，或者另一句领域服务回答的目的'],
  ['服8', '补', '错', '领域服务里「计算」的那一步写了 short（算出的是什么）和 rule（照什么、怎么算的整句），不写 ref 和 error；命令、行为里没有「计算」这一种步骤'],
  ['服9', '补', '提醒', '领域服务里的每一步都写了种类，不是一句不带种类的话'],
  ['待1', '补', '错', '待定写在 待定.json 的 asks 里（没有待定也留空数组）：每条有号（ask-1 这样的，不和别的号重复）、有一句问的话 q'],
  ['待2', '补', '错', '待定的 about 只指一样：goal、constraint、attr、in（可以带 step）、member、action 里写一种；指着的那一样找得到（步骤号在那一样的步骤数以内）'],
  ['留1', '补', '错', '留言写在 留言.json 的 comments 里（这个文件可以没有）：每条有号（cm-1 这样的，不重复）、有一句话 text；done 是 { at, say }，say 是一句话'],
  ['留2', '补', '提醒', '留言的 about 指着的那一处找得到（指整个模块的写 { module: true }）；找不到的留言照旧留着，只提醒'],
  ['待3', '补', '错', '哪里都不再写 doubt：疑点一律写成 待定.json 里的一条，用 about 指着它问的那一样'],
  ['待4', '补', '错', '待定的 options 写了就是数组，至少两个，每个是一句话；lean、answer 写了就是一句话'],
  ['待5', '补', '提醒', '待定的偏向 lean 是选项里的一个（照抄，或者是某个选项的开头）'],
  ['待6', '补', '提醒', '答了的待定（有 answer）不留在文件里：答完要收进它问的那一样里，再把这一条拿掉'],
  ['待7', '补', '提醒', '待定问的话是一句问句（里面有问号）；写了 answeredAt 的也写了 answer'],
  ['待8', '补', '错', '以后再想的写在 待定.json 的 later 里（没有可以不写）：每条有号（later-1 这样的，不和别的号重复）、layer 写支线、体验增强或者细枝末节、有一句话 say；source 写了就是一句话；about 和待定的写法一样'],
  ['测1', '补', '错', '测试写了 given、when、then'],
  ['测2', '搬', '错', '测试的 guards 指着的约束在这个模块的树上有'],
  ['出1', '补', '错', '出处 source 只写在目的和约束上（待定文件里以后再想的一条也可以写，写原料里明写着它的地方）'],
  ['角1', '补', '错', '角色表（业务/角色.json，整个上下文一份，可以没有）写了就读得成 JSON，顶层是 { roles: [{ name, who, uses, source, made? }] }：name 不重复，who 写这个角色是谁，uses 写 true 或者 false（他自己用不用这个系统），source 写出处'],
  ['角2', '补', '提醒', '有角色表的上下文：这个模块的权限表、树上的 who、业务方案里写到的角色，在角色表里有（名字一字不差）'],
  ['图1', '补', '错', '全局图（业务/全局图.json，整个上下文一份）在，读得成 JSON，顶层是 { background, modules, edges }，modules、edges 是数组；modules 的每一项是对象，写了 id（模块的名字，不重复），members 是一列成员的名字，does 写了就是数组'],
  ['图2', '补', '错', '全局图 edges 的每一项写了 from、to，都是 modules 里的一个 id 或者 externals 里的一个 id，两头至少有一头是模块'],
  ['图7', '补', '错', '全局图的 externals（外面的系统：这个项目以外的系统、同一个项目里别的上下文）写了就是数组，每一项是对象，写了 id，不重复，也不和模块重名'],
  ['图8', '补', '提醒', '全局图写了 externals 的：命令、查询里外部查询、外部命令指着的，响应听的，成员的属性指着的外面的系统、别的上下文，在 externals 里有（全局图没有写 externals 的不查）'],
  ['图3', '补', '错', '模块文件夹的名字是全局图 modules 里的一个 id'],
  ['图4', '补', '提醒', '全局图上一个模块的 members 只列打算归它、还没有写出成员文件的成员；名字已经在那个模块的领域核心里写出来的，提醒拿掉'],
  ['图6', '补', '提醒', '全局图写了背景（background）：用一两句话写整个上下文所处的情形'],
  ['核1', '补', '错', '共享内核的概念文件（业务/共享内核/概念.json，可以没有）读得成 JSON，顶层是 { concepts }，concepts 是数组；每个概念是对象，有名字（不重复），attrs 是数组、每一项有名字，rules 写了就是一列：一条是一句话，或者 { rule, error }（rule 是整句，error 是不合这一条时报的错误的名字，同一个概念里不重）；tests 写了就是一列 { id, given, when, then }，id 在这个概念里不重'],
  ['核2', '补', '错', '共享内核里概念的名字不和这个上下文里哪个成员重名'],
  ['脚本', '补', '错', '核对脚本自己没有出错（出错时把出错的地方报出来，不悄悄跳过）'],
];
const CHECK_BY = new Map(CHECKS.map(c => [c[0], c]));

// ================= 小工具 =================
const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const arr = x => (Array.isArray(x) ? x : []);
const many = x => (x === undefined || x === null ? [] : [].concat(x));
const str = x => typeof x === 'string' && x.trim() !== '';
// 树上一句的 who：一个角色（字符串），或者几个角色的一列。回里面写了的那几个角色
const whoList = x => (Array.isArray(x) ? x : [x]).filter(str);
const brief = (s, n = 18) => { s = String(s === undefined || s === null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };

// 读一个 JSON 文件，读不出的回 null；列出一个文件夹里的子文件夹；读一份可以没有的文件（在不在、读出来的、读不出时的原因）
const readOr = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return null; } };
const dirsIn = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name).sort(); } catch (e) { return []; } };
const optional = p => { const r = { exists: fs.existsSync(p), json: null, error: null }; if (r.exists) { try { r.json = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { r.error = e.message; } } return r; };
// 报错时写的文件，都写成相对 业务/ 的路径，用正斜杠
const relOf = (...parts) => parts.join('/');

// 整个上下文读一遍：每个写了文件夹的模块的应用层、成员、领域核心的事件（指着别的模块的那几处要到那边去对），
// 和系统这一级的全局图、权限表、共享内核的概念文件。读不出的当成空的，读不出由查那个模块、查系统这一级时报
function readContext(b) {
  const L = layout.at(b);
  const modules = layout.modulesIn(b, dirsIn).map(name => {
    const M = layout.mod(b, name), members = [];
    if (fs.existsSync(M.core)) for (const f of fs.readdirSync(M.core).filter(layout.isMemberFile).sort()) { const j = readOr(path.join(M.core, f)); if (isObj(j)) members.push(j); }
    return { name, perm: optional(M.perm), app: readOr(M.app) || {}, tree: readOr(path.join(M.q, '问题空间解构.json')), members, coreEvents: arr((readOr(M.events) || {}).events).filter(isObj) };
  });
  const map = optional(L.map), perm = optional(L.oldPerm), kernel = optional(L.kernel), roles = optional(L.roles);
  roles.names = new Set(isObj(roles.json) ? arr(roles.json.roles).filter(isObj).map(x => String(x.name || '').trim()).filter(Boolean) : []);
  map.modules = isObj(map.json) ? arr(map.json.modules).filter(isObj) : [];
  // perm 是系统这一级还留着的那一份旧的权限表（有就报）；rows 是各个模块自己那一份里的行，带上是哪个模块的
  perm.rows = modules.flatMap(m => (isObj(m.perm.json) ? arr(m.perm.json.items).filter(isObj).map(x => ({ ...x, module: m.name })) : []));
  kernel.concepts = isObj(kernel.json) ? arr(kernel.json.concepts).filter(isObj) : [];
  return { modules, byName: new Map(modules.map(m => [m.name, m])), map, perm, kernel, roles };
}

function check(dir, opts = {}) {
  const errs = []; const warns = [];
  // 范围：module 只报这个模块的，system 只报系统这一级的（这时 dir 是 业务/ 文件夹），all 两种都报。正在查的那一段属于哪种范围记在 scope 里，报出来的带着它
  const mode = opts.mode || 'all';
  let scope = mode === 'system' ? 'system' : 'module';
  const put = (list, level) => (code, file, msg) => {
    const c = CHECK_BY.get(code);
    if (!c) throw new Error('没有登记的核对：' + code);
    if (c[2] !== level) throw new Error(code + ' 登记的是' + c[2] + '，却当成' + level + '报');
    list.push({ code, file, msg, scope, text: '【' + file + '】' + msg + '〔' + code + '〕' });
  };
  const err = put(errs, '错'); const warn = put(warns, '提醒');
  const readJ = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  const group = (name, fn) => { try { fn(); } catch (e) { err('脚本', 'tools/check-module.js', '查「' + name + '」这一组的时候脚本自己出了错，这一组后面的没有查完：' + (e && e.stack ? e.stack.split('\n').slice(0, 2).join(' ') : e)); } };

  // ---------- 找到这个上下文的 业务/ 文件夹和这个模块 ----------
  let b, MOD = null;
  if (mode === 'system') b = dir;
  else {
    MOD = path.basename(dir); b = path.dirname(path.dirname(dir));
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory() || path.basename(path.dirname(dir)) !== layout.MODULE_DIR) {
      err('文1', dir, '这不是一个模块的文件夹。一个模块的文件在 业务/模块/<模块的名字>/ 里：问题/ 下面是 ' + layout.QUESTION_FILES.join('、') + '，答案/ 下面是 应用层.json 和 领域核心/。' + ([layout.Q, layout.A].includes(path.basename(path.dirname(dir))) || path.basename(path.dirname(dir)) === '模块业务' ? '这个文件夹还是主题的摆法，工具不照旧的读：先把这个上下文搬成模块的摆法（成员、领域服务、领域核心的事件各归一个模块，号在一个模块里重新排）。' : ''));
      return { counts: null, errs, warns };
    }
  }
  const CX = readContext(b), LB = layout.at(b);
  const fMap = '全局图.json', fPm = layout.PERM_FILE, fK = relOf(layout.KERNEL_DIR, '概念.json');
  // 这个上下文里所有模块的成员的名字 → 它在哪几个模块里
  const memberHomes = new Map();
  for (const m of CX.modules) for (const x of m.members) if (str(x.name)) (memberHomes.get(x.name) || memberHomes.set(x.name, []).get(x.name)).push(m.name);

  // ---------- 系统这一级：全局图、权限表、共享内核的概念文件，成员的名字在整个上下文里不重复 ----------
  const systemChecks = () => {
    const was = scope; scope = 'system';
    group('角色表', () => {
      const P = CX.roles, fR = fMap.replace('全局图.json', '角色.json'), SHAPE = '角色表的样子是 { roles: [{ name, who, uses, source, made? }] }：一个角色一项，name 是角色的名字，who 用一两句话写他是谁（在机构里是哪一种人，或者是机构外面的哪一方），uses 写 true 或者 false（他自己用不用这个系统），source 写出处。';
      if (!P.exists) return;
      if (P.error) { err('角1', fR, '这个文件读不成 JSON：' + P.error); return; }
      if (!isObj(P.json) || !Array.isArray(P.json.roles)) { err('角1', fR, '顶层该是一个对象，里面的 roles 是一个数组。' + SHAPE); return; }
      for (const k of Object.keys(P.json)) if (k !== 'roles') warn('文5', fR, '顶层有一个不认识的键「' + k + '」。' + SHAPE);
      const seen = new Set();
      P.json.roles.forEach((x, i) => { const at = '第 ' + (i + 1) + ' 个角色';
        if (!isObj(x)) { err('角1', fR, at + '不是一个对象。' + SHAPE); return; }
        if (!str(x.name)) { err('角1', fR, at + '没有写 name。' + SHAPE); return; }
        if (seen.has(x.name.trim())) err('角1', fR, '角色「' + x.name + '」写了两次。一个角色一项。'); seen.add(x.name.trim());
        if (!str(x.who)) err('角1', fR, '角色「' + x.name + '」没有写 who：用一两句话写他是谁。');
        if (x.uses !== true && x.uses !== false) err('角1', fR, '角色「' + x.name + '」的 uses 写 true 或者 false：他自己用不用这个系统。');
        if (!str(x.source)) err('角1', fR, '角色「' + x.name + '」没有写 source：照原料写的写原料的位置，照人的话写的写他哪一天说的和原话。');
        if ('made' in x && !['推出来的', '设计的'].includes(x.made)) err('角1', fR, '角色「' + x.name + '」的 made 只写「推出来的」「设计的」两个值。');
        for (const k of Object.keys(x)) if (!['name', 'who', 'uses', 'source', 'made'].includes(k)) warn('文5', fR, '角色「' + x.name + '」上有一个不认识的键「' + k + '」。' + SHAPE);
      });
    });
    group('全局图', () => {
      const P = CX.map, SHAPE = '全局图的样子是 { background, modules: [{ id, c, x, y, does, members, note? }], externals?: [{ id, x, y, say }], edges: [{ from, to, label }] }。';
      if (!P.exists) { if (CX.modules.length) err('图1', fMap, '没有全局图。这个上下文有哪几个模块、各管哪几个成员、在哪里接上，写在 业务/全局图.json 里。' + SHAPE); return; }
      if (P.error) { err('图1', fMap, '这个文件读不成 JSON：' + P.error); return; }
      const j = P.json;
      if (!isObj(j)) { err('图1', fMap, '顶层不是一个对象。' + SHAPE); return; }
      for (const k of Object.keys(j)) if (!['background', 'modules', 'externals', 'edges'].includes(k)) warn('文5', fMap, '顶层有一个不认识的键「' + k + '」。全局图顶层只认 background、modules、externals、edges。' + (k === 'topics' ? 'topics 是去掉主题以前的写法：改叫 modules，每一项的 id 写模块的名字，concepts 改成 members（这个模块管着的根成员）。' : ''));
      for (const k of ['modules', 'edges']) if (!Array.isArray(j[k])) err('图1', fMap, '「' + k + '」' + (k in j ? '该是一个数组' : '没有写') + '。' + SHAPE);
      if (arr(j.modules).length && !str(j.background)) warn('图6', fMap, '全局图没写背景（background）：用一两句话写整个上下文所处的情形');
      const ids = new Set();
      arr(j.modules).forEach((x, i) => {
        const say = 'modules 第 ' + (i + 1) + ' 项' + (isObj(x) && str(x.id) ? '（' + x.id + '）' : '');
        if (!isObj(x)) { err('图1', fMap, say + '不是一个对象。'); return; }
        for (const k of Object.keys(x)) if (!KEYS.mapModule.includes(k)) warn('文5', fMap, say + '上有一个不认识的键「' + k + '」。一个模块只认 ' + KEYS.mapModule.join('、') + '。');
        if (!str(x.id)) err('图1', fMap, say + '没有写 id。id 是模块的名字，也是它文件夹的名字。');
        else if (ids.has(x.id)) err('图1', fMap, say + '的 id 和前面的重了。一个模块在全局图上只有一项。');
        else ids.add(x.id);
        const written = str(x.id) ? CX.modules.find(m => m.name === x.id) : null;
        if (written && 'members' in x) {
          if (!Array.isArray(x.members) || x.members.some(v => !str(v))) err('图1', fMap, say + '的 members 写的是 ' + JSON.stringify(x.members) + '。members 是一列成员的名字，一项一个名字：打算归这个模块、还没有写出成员文件的那几样。');
          else { const have = x.members.filter(v => written.members.some(k => k.name === v)); if (have.length) warn('图4', fMap, say + '的 members 里，' + have.map(v => '「' + v + '」').join('、') + '已经在这个模块的领域核心里写出了成员文件，工具照成员文件读它。下一趟要写全局图的时候，把' + (have.length > 1 ? '这几个名字' : '这个名字') + '从 members 里拿掉。'); }
        }
        else if (written) {}
        else if (!Array.isArray(x.members) || x.members.some(v => !str(v))) err('图1', fMap, say + '的 members ' + ('members' in x ? '写的是 ' + JSON.stringify(x.members) : '没有写') + '。这个模块还没有写文件夹，members 先写打算归它的那几样成员的名字，一项一个名字。');
        if ('does' in x && !Array.isArray(x.does)) err('图1', fMap, say + '的 does 该是一个数组，一项一句话。');
      });
      const exts = new Set();
      if ('externals' in j && !Array.isArray(j.externals)) err('图7', fMap, '「externals」该是一个数组，一个外面的系统一项 { id, x, y, say }。');
      arr(j.externals).forEach((x, i) => {
        const say = 'externals 第 ' + (i + 1) + ' 项' + (isObj(x) && str(x.id) ? '（' + x.id + '）' : '');
        if (!isObj(x)) { err('图7', fMap, say + '不是一个对象。一个外面的系统写成 { id, x, y, say }。'); return; }
        for (const k of Object.keys(x)) if (!KEYS.mapExternal.includes(k)) warn('文5', fMap, say + '上有一个不认识的键「' + k + '」。一个外面的系统只认 ' + KEYS.mapExternal.join('、') + '。');
        if (!str(x.id)) err('图7', fMap, say + '没有写 id。id 是那个系统的名字，和命令里外部查询、外部命令指着它时写的是同一个名字。');
        else if (ids.has(x.id)) err('图7', fMap, say + '和一个模块重名了。外面的系统不是这个系统里的模块，换一个说得出它是谁的名字。');
        else if (exts.has(x.id)) err('图7', fMap, say + '的 id 和前面的重了。一个外面的系统在全局图上只有一项。');
        else exts.add(x.id);
      });
      arr(j.edges).forEach((e, i) => {
        const say = 'edges 第 ' + (i + 1) + ' 项';
        if (!isObj(e)) { err('图2', fMap, say + '不是一个对象。一条线写成 { from, to, label }。'); return; }
        for (const k of Object.keys(e)) if (!KEYS.mapEdge.includes(k)) warn('文5', fMap, say + '上有一个不认识的键「' + k + '」。一条线只认 ' + KEYS.mapEdge.join('、') + '。');
        for (const k of ['from', 'to']) if (!str(e[k]) || !(ids.has(e[k]) || exts.has(e[k]))) err('图2', fMap, say + '的 ' + k + ' ' + (str(e[k]) ? '写的是「' + e[k] + '」，modules、externals 里都没有这个 id' : '没有写') + '。from 是用的一方，to 是被用的一方，写模块的名字或者外面的系统的名字。');
        if (str(e.from) && str(e.to) && exts.has(e.from) && exts.has(e.to)) err('图2', fMap, say + '的两头「' + e.from + '」「' + e.to + '」都是外面的系统。全局图只画这个系统的模块和外面的来往，一条线至少有一头是模块。');
      });
    });
    group('权限表', () => {
      if (CX.perm.exists) err('权1', fPm, '权限表现在一个模块一份，放在模块的文件夹里（' + relOf(layout.MODULE_DIR, '<模块>', layout.A, layout.PERM_FILE) + '），一行写 { id, roles, note? }，不写 module。把这一份里的行照 module 分到各个模块的那一份里，再把这个文件删掉；没分之前，工具不读它，树上写的谁来办都会报对不上。');
    });
    group('共享内核', () => {
      const P = CX.kernel;
      if (!P.exists) return;
      if (P.error) { err('核1', fK, '这个文件读不成 JSON：' + P.error); return; }
      const j = P.json, SHAPE = '概念文件的样子是 { concepts: [{ name, note, attrs: [{ name, note? }], rules?: [一条一句] }] }。';
      if (!isObj(j) || !Array.isArray(j.concepts)) { err('核1', fK, '顶层该是 { concepts: [ … ] }。' + SHAPE); return; }
      for (const k of Object.keys(j)) if (k !== 'concepts') warn('文5', fK, '顶层有一个不认识的键「' + k + '」。概念文件顶层只有 concepts。');
      const seen = new Set();
      j.concepts.forEach((c, i) => {
        const say = '概念' + (isObj(c) && str(c.name) ? '「' + c.name + '」' : '第 ' + (i + 1) + ' 个');
        if (!isObj(c)) { err('核1', fK, say + '不是一个对象。' + SHAPE); return; }
        for (const k of Object.keys(c)) if (!KEYS.concept.includes(k)) warn('文5', fK, say + '上有一个不认识的键「' + k + '」。一个概念只认 ' + KEYS.concept.join('、') + '；概念没有状态那一栏，没有行为，没有号。');
        if (!str(c.name)) { err('核1', fK, say + '没有名字。'); }
        else if (seen.has(c.name)) err('核1', fK, say + '出现了两次。概念的名字不重复。');
        else { seen.add(c.name); if (memberHomes.has(c.name)) err('核2', fK, say + '和模块「' + memberHomes.get(c.name).join('、') + '」的成员重名。有状态、有人管着它的记录的是成员，归一个模块；到处一样、不会变、只是一个值的才是共享内核里的概念，两样不用同一个名字。'); }
        if (!Array.isArray(c.attrs)) err('核1', fK, say + '的 attrs 该是一个数组' + ('attrs' in c ? '。' : '，现在没有写；每一项是 { name, note? }。'));
        else c.attrs.forEach((a, k) => { if (!isObj(a) || !str(a.name)) err('核1', fK, say + '的第 ' + (k + 1) + ' 个属性要写成 { name, note? }，name 是它的名字。'); });
        if ('rules' in c && !Array.isArray(c.rules)) err('核1', fK, say + '的 rules 该是一列，一条是一句话，或者 { rule, error }：它自己就判得了的规矩。');
        else { const es = new Set(); arr(c.rules).forEach((v, k) => { const at = say + '的第 ' + (k + 1) + ' 条规则';
          if (str(v)) return;
          if (!isObj(v) || !str(v.rule)) { err('核1', fK, at + '要写成一句话，或者 { rule, error }：rule 是整句，error 是不合这一条时报的错误的名字。'); return; }
          for (const x of Object.keys(v)) if (!['rule', 'error'].includes(x)) warn('文5', fK, at + '上有一个不认识的键「' + x + '」，只认 rule、error。');
          if (!str(v.error)) err('核1', fK, at + '写成了 { rule }，没有写 error。不报错误的规则直接写成一句话；要拦下的写上 error：不合这一条时报的错误的名字。');
          else if (es.has(v.error.trim())) err('核1', fK, at + '的 error「' + v.error + '」和这个概念的另一条规则重了。一条规则一个错误。'); else es.add(v.error.trim()); }); }
        if ('tests' in c) { if (!Array.isArray(c.tests)) err('核1', fK, say + '的 tests 该是一列 { id, given, when, then }。');
          else { const ids = new Set(); c.tests.forEach((t, k) => { const at = say + '的第 ' + (k + 1) + ' 条测试';
            if (!isObj(t)) { err('核1', fK, at + '要写成 { id, given, when, then }。'); return; }
            for (const x of Object.keys(t)) if (!['id', 'given', 'when', 'then'].includes(x)) warn('文5', fK, at + '上有一个不认识的键「' + x + '」，只认 id、given、when、then。');
            for (const x of ['id', 'given', 'when', 'then']) if (!str(t[x])) err('核1', fK, at + '没有写 ' + x + '。概念的测试写成 { id, given, when, then }：given 是拿什么值，when 是做什么，then 是该怎样（合规矩的收下，不合的报哪个错误）。');
            if (str(t.id)) { if (ids.has(t.id)) err('核1', fK, at + '的 id「' + t.id + '」重了。'); ids.add(t.id); } }); } }
      });
    });
    group('成员的名字', () => {
      for (const [n, homes] of memberHomes) { const hs = [...new Set(homes)]; if (hs.length > 1) err('号2', relOf(layout.MODULE_DIR), '成员「' + n + '」在几个模块里都有：' + hs.join('、') + '。成员的名字在整个上下文里不重复，一个成员只归一个模块；别的模块要它变，叫那个模块的命令，要知道，问那个模块的查询。'); }
    });
    scope = was;
  };
  if (mode === 'system') { systemChecks(); return { counts: null, errs, warns }; }

  const M = layout.mod(b, MOD);
  const mq = name => relOf(layout.MODULE_DIR, MOD, layout.Q, name);        // 报错时写的文件：模块/<模块>/问题/<文件>
  const fApp = relOf(layout.MODULE_DIR, MOD, layout.A, '应用层.json');
  const fCore = relOf(layout.MODULE_DIR, MOD, layout.A, '领域核心') + '/', fSvc = fCore + layout.SERVICE_FILE, fE = fCore + layout.EVENT_FILE;
  const label = f => (f === '应用层.json' ? fApp : mq(f));
  const fT = mq(layout.MODULE_FILE);

  // ---------- 读：这个模块问题这一边的四个文件和它的应用层 ----------
  const doc = {}; const at = {}; // at[k]：顶层的键 k 是从哪个文件读来的
  for (const [fname, keys] of Object.entries(FILES)) {
    const p = fname === '应用层.json' ? M.app : path.join(M.q, fname), fl = label(fname);
    if (!fs.existsSync(p)) { err('文1', fl, '没有这个文件。一个模块问题这一边是 问题/ 里的 ' + layout.QUESTION_FILES.join('、') + '，应用层是 答案/应用层.json。' + (fname === layout.MODULE_FILE && fs.existsSync(path.join(M.q, '主题.json')) ? '这个文件夹里还留着 主题.json：' + OLD_FILES['主题.json'] + '。' : '')); continue; }
    let j;
    try { j = readJ(p); } catch (e) { err('文1', fl, '这个文件读不成 JSON：' + e.message); continue; }
    if (!isObj(j)) { err('文1', fl, '这个文件的顶层不是一个对象。顶层该是 { ' + keys.join(', ') + ' }。'); continue; }
    for (const k of Object.keys(j)) {
      const home = HOME(k);
      if (!home) { warn('文5', fl, '顶层有一个不认识的键「' + k + '」。这个文件顶层只认 ' + keys.join('、') + '。'); continue; }
      if (home !== fname) err('文4', fl, '顶层的「' + k + '」该放在 ' + (home === '领域核心' ? '答案/领域核心/（一个成员一个文件，领域服务放 领域服务.json）' : label(home)) + ' 里，不该在这个文件里。');
      if (k in doc) { err('文4', fl, '顶层的「' + k + '」在 ' + at[k] + ' 里也有，只能在一个文件里。'); continue; }
      if (home === '领域核心') continue;
      doc[k] = j[k]; at[k] = fl;
    }
    for (const k of keys) {
      if (k in j) continue;
      if (fname === layout.MODULE_FILE) { if (k === 'title') err('文3', fl, '没有写 title（模块的名字，和文件夹的名字一样）。'); else if (k !== 'note') warn('文6', fl, '没有写 ' + k + (k === 'summary' ? '（一两句话说这个模块管什么）' : '（每个人来这里做什么、模块的职责：{ roles, duty }）') + '。'); }
      else if (!OPTIONAL_TOP.includes(k)) err('文3', fl, '顶层缺「' + k + '」。没有东西的也要留着，写成空的。');
    }
  }
  if (fs.existsSync(M.q)) for (const name of fs.readdirSync(M.q)) if (!layout.QUESTION_FILES.includes(name) && name !== '留言.json') warn('文2', mq(name), name in OLD_FILES ? '这是旧形状的文件：' + OLD_FILES[name] + '。检查工具不读它。' : '文件夹里多出这一样。问题/ 里只有 ' + layout.QUESTION_FILES.join('、') + '（另外可以有人在页面上留的 留言.json），没有子文件夹，检查工具不读它。');
  for (const name of fs.readdirSync(dir)) if (![layout.Q, layout.A].includes(name)) warn('文2', relOf(layout.MODULE_DIR, MOD, name), '模块的文件夹里多出这一样。一个模块的文件夹里只有 问题/、答案/ 两个文件夹，模块下面不再分模块，检查工具不读它。');
  if (fs.existsSync(M.a)) for (const name of fs.readdirSync(M.a)) if (name !== '应用层.json' && name !== '领域核心' && name !== layout.PERM_FILE) warn('文2', relOf(layout.MODULE_DIR, MOD, layout.A, name), '答案/ 里多出这一样。答案/ 里只有 应用层.json、' + layout.PERM_FILE + '（各一个模块一份）和 领域核心/，检查工具不读它。');

  // ---------- 读：这个模块的领域核心（一个根成员一个文件，领域服务在 领域服务.json，行为一做就有的事件在 事件.json） ----------
  doc.members = []; doc.services = []; at.members = fCore; at.services = fSvc;
  const coreEvents = [];
  if (fs.existsSync(M.core)) for (const name of fs.readdirSync(M.core).sort()) {
    const p = path.join(M.core, name), fl = fCore + name;
    if (!name.endsWith('.json') || fs.statSync(p).isDirectory()) { warn('文2', fl, '答案/领域核心/ 里只放成员的文件（一个根成员一个 .json）和 领域服务.json、事件.json，这一样检查工具不读。'); continue; }
    let j;
    try { j = readJ(p); } catch (e) { err('文1', fl, '这个文件读不成 JSON：' + e.message); continue; }
    if (name === layout.SERVICE_FILE) {
      if (!isObj(j)) { err('文1', fl, '这个文件的顶层该是 { services: [ … ] }。'); continue; }
      for (const k of Object.keys(j)) if (k !== 'services') warn('文5', fl, '顶层有一个不认识的键「' + k + '」。领域服务.json 顶层只有 services。');
      if ('services' in j && !Array.isArray(j.services)) { err('文3', fl, '「services」该是一个数组，现在不是。'); continue; }
      arr(j.services).forEach((x, i) => { if (isObj(x)) doc.services.push(x); else err('文3', fl, '「services」里第 ' + (i + 1) + ' 项不是一个对象。'); });
      continue;
    }
    if (name === layout.EVENT_FILE) {
      if (!isObj(j)) { err('文1', fl, '这个文件的顶层该是 { events: [ … ] }。'); continue; }
      for (const k of Object.keys(j)) if (k !== 'events') warn('文5', fl, '顶层有一个不认识的键「' + k + '」。事件.json 顶层只有 events。');
      if ('events' in j && !Array.isArray(j.events)) { err('文3', fl, '「events」该是一个数组，现在不是。'); continue; }
      arr(j.events).forEach((x, i) => { if (isObj(x)) coreEvents.push(x); else err('文3', fl, '「events」里第 ' + (i + 1) + ' 项不是一个对象。'); });
      continue;
    }
    if (!isObj(j)) { err('文1', fl, '这个文件的顶层不是一个对象。一个成员文件里是一个根成员：{ name, note, attrs, children?, behaviors }。'); continue; }
    if (str(j.name) && layout.fileNameOf(j.name) + '.json' !== name) warn('文2', fl, '这个文件里的成员叫「' + j.name + '」，文件名该是 ' + layout.fileNameOf(j.name) + '.json。');
    doc.members.push(j);
  }
  const F = k => at[k] || HOME(k); // 报错时说是哪个文件
  for (const k of ARRAYS) {
    if (CORE_KEYS.includes(k)) continue;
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
  if (at.title && !str(doc.title)) err('文3', F('title'), 'title 是空的，要写模块的名字。');
  else if (str(doc.title) && doc.title !== MOD) err('文7', F('title'), 'title 写的是「' + doc.title + '」，这个模块文件夹的名字是「' + MOD + '」。title、文件夹的名字、全局图上这个模块的 id 是同一个名字，一字不差。');
  if (isObj(doc.intro)) for (const k of Object.keys(doc.intro)) if (['scene', 'line'].includes(k)) err('文7', F('intro'), 'intro 里还写着 ' + k + '。intro 里只有 roles、duty 两个键：这块业务的问题从哪来、整条线怎么走，讲在路线文件（业务/路线/）的 scene、goal 里，一条线讲一遍，这里把它拿掉。'); else if (!KEYS.intro.includes(k)) warn('文5', F('intro'), 'intro 里有一个不认识的键「' + k + '」。intro 里只认 ' + KEYS.intro.join('、') + '。');

  // 另有一条专门报的键，这里不再当不认识的键提醒一遍
  const TOLD = { goal: ['tours'], commands: ['who', 'exposed-to'], queries: ['who', 'exposed-to'], event: ['exposed-to'], coreEvent: ['exposed-to', 'by'] };
  const unk = (o, kind, file, what) => { for (const k of Object.keys(o)) if (k !== 'doubt' && !(TOLD[kind] || []).includes(k) && !KEYS[kind].includes(k)) warn('文5', file, what + '上有一个不认识的键「' + k + '」。这一种记录只认 ' + KEYS[kind].join('、') + '。'); };

  // ---------- 把东西排成表 ----------
  const fG = F('goals'), fA = F('commands'), fM = fCore, fS = fSvc, fP = F('mapping');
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

  // 业务方案（work）：线、单角色操作流、单角色操作动作
  const actions = new Map();
  {
    const askIds = new Set(arr(doc.asks).filter(isObj).map(a => a.id)), asked = new Set(arr(doc.asks).filter(a => isObj(a) && isObj(a.about) && str(a.about.action)).map(a => a.about.action));
    const idOk = (o, re, what, eg) => { if (!str(o.id)) { err('业1', fG, what + '没有号。号写成 ' + eg + ' 这样。'); return; } if (!re.test(o.id)) err('业1', fG, what + '的号写法不对，该是 ' + eg + ' 这样。'); claim(o.id, what, fG); };
    const sent = (o, k, what, say) => { if (!str(o[k])) err('业1', fG, what + '没有写 ' + k + '（' + say + '）。'); };
    for (const r of order) {
      const w = r.n.work; if (w === undefined) continue;
      if (r.parent) { err('业1', fG, r.say + '上写了 work。业务方案只写在最上面一层的目的（业务事项）上。'); continue; }
      if (!isObj(w) || !Array.isArray(w.lines)) { err('业1', fG, r.say + '的 work 该是 { lines: [线] }。'); continue; }
      unk(w, 'work', fG, r.say + '的 work');
      const lines = w.lines.filter((l, i) => isObj(l) || (err('业1', fG, r.say + '的业务方案里第 ' + (i + 1) + ' 条线不是一个对象。'), false));
      const mains = lines.filter(l => l.kind === '主线').length;
      if (mains !== 1) err('业1', fG, r.say + '的业务方案里有 ' + mains + ' 条主线。一个业务方案正好一条主线，带着这个业务事项的目的。');
      const mine = new Set(), refs = [];
      const started = l => arr(l.flows).some(f => isObj(f) && arr(f.actions).some(a => isObj(a) && 'to' in a)); // 这条线补过去向了没有：一个都没有的是还在等人认
      for (const l of lines) {
        const ls = '线 ' + (str(l.id) ? l.id : '（没有号）') + (str(l.case) ? '「' + brief(l.case, 16) + '」' : l.kind === '主线' ? '（主线）' : '');
        unk(l, 'workLine', fG, ls); idOk(l, /^ln-\d+$/, ls, 'ln-1');
        if (!LINE_KINDS.includes(l.kind)) err('业1', fG, ls + '的 kind 写的是 ' + JSON.stringify(l.kind) + '。线只有' + LINE_KINDS.join('、') + '三种。');
        else if (l.kind === '主线') {
          sent(l, 'from', ls, '外面的哪件事引起的'); sent(l, 'to', ls, '目的办成的样子');
          for (const k of ['case', 'at', 'back']) if (k in l) err('业1', fG, ls + '是主线，不写 ' + k + '。');
        } else {
          sent(l, 'case', ls, l.kind === '出错处理' ? '哪个动作没有办成' : '碰到了什么情况');
          if (('back' in l) === ('to' in l)) err('业1', fG, ls + (('back' in l) ? '同时写了 back 和 to' : '没有写 back，也没有写 to') + '。办完回到主线的写 back（回到的那个动作的号），自己有结果的写 to，两样写一样。');
          else if ('to' in l) sent(l, 'to', ls, '它自己的结果');
          if (l.kind === '出错处理' && !('at' in l)) err('业1', fG, ls + '没有写 at：出错处理写明是从哪个动作上岔出来的。');
          for (const k of ['at', 'back']) if (k in l) refs.push([l[k], ls + '的 ' + k]);
        }
        const roles = arr(l.roles);
        if (!Array.isArray(l.roles) || !roles.length || roles.some(x => !str(x)) || new Set(roles).size !== roles.length) err('业1', fG, ls + '的 roles 该是一列角色，不空、不重复。');
        if (!Array.isArray(l.flows) || !l.flows.length) { err('业1', fG, ls + '里没有单角色操作流（flows）。'); continue; }
        const whos = new Set();
        l.flows.forEach((f, i) => {
          if (!isObj(f)) { err('业1', fG, ls + '里第 ' + (i + 1) + ' 个单角色操作流不是一个对象。'); return; }
          const fs0 = '单角色操作流 ' + (str(f.id) ? f.id : ls + '里第 ' + (i + 1) + ' 个');
          unk(f, 'workFlow', fG, fs0); idOk(f, /^rf-\d+$/, fs0, 'rf-1');
          if (!str(f.who)) err('业1', fG, fs0 + '的 who 该是一个角色。一个单角色操作流只有一个角色，换了人另起一个。'); else whos.add(f.who);
          sent(f, 'trigger', fs0, '什么引起的'); sent(f, 'handoff', fs0, '办完交给谁、交的是什么');
          for (const k of ['when', 'wait']) if (k in f && !str(f[k])) err('业1', fG, fs0 + '的 ' + k + ' 该是一句话。');
          if (!Array.isArray(f.actions) || !f.actions.length) { err('业1', fG, fs0 + '里没有单角色操作动作（actions）。'); return; }
          f.actions.forEach((a, k) => {
            if (!isObj(a)) { err('业1', fG, fs0 + '里第 ' + (k + 1) + ' 个动作不是一个对象。'); return; }
            const as = '动作 ' + (str(a.id) ? a.id : fs0 + '里第 ' + (k + 1) + ' 个') + '「' + brief(a.does, 16) + '」';
            unk(a, 'workAction', fG, as); idOk(a, /^ra-\d+$/, as, 'ra-1');
            if (str(a.id)) { actions.set(a.id, { a, say: as, goal: r }); mine.add(a.id); }
            if (!ACTION_KINDS.includes(a.kind)) err('业1', fG, as + '的 kind 写的是 ' + JSON.stringify(a.kind) + '。动作只有' + ACTION_KINDS.join('、') + '五种。');
            sent(a, 'does', as, '他手上是什么、对它做了什么'); sent(a, 'why', as, '少了这一下谁会出什么事');
            if (a.kind === '判' && !str(a.rule)) err('业1', fG, as + '是判，没有写 rule（照什么规矩判）。');
            if (a.kind !== '判' && 'rule' in a) err('业1', fG, as + '不是判，不写 rule。');
            if ('pending' in a && !askIds.has(a.pending)) err('业2', fG, as + '的 pending 指着 ' + JSON.stringify(a.pending) + '，待定里没有这一条。');
            if ('to' in a) {
              const t = a.to, ks = isObj(t) ? Object.keys(t) : [];
              const TO_SAY = '的去向（to）只写一种：{ goal: 号 }、{ constraint: 号 }、{ system: 一句话 }、{ drop: 缘故 }、{ outside: 缘故 }，人在别的模块里办的写 { module: 模块, goal: 那个模块里的号 }。';
              if (isObj(t) && 'module' in t) {
                const far = str(t.module) ? CX.byName.get(t.module.trim()) : null;
                if (ks.length !== 2 || !str(t.module) || !str(t.goal)) err('业2', fG, as + TO_SAY);
                else if (t.module.trim() === MOD) err('业2', fG, as + '的去向写了 module，指的却是自己这个模块。在自己模块里办的只写 { goal: 号 }。');
                else if (!far) err('业2', fG, as + '的去向指着的模块「' + t.module + '」这个上下文里没有。');
                else {
                  let hit = null; (function w(l) { for (const x of arr(l)) if (isObj(x)) { if (x.id === t.goal) hit = x; w(x['sub-goals']); } })(isObj(far.tree) ? far.tree.goals : []);
                  if (!hit) err('业2', fG, as + '的去向指着「' + t.module + '」里的目的 ' + JSON.stringify(t.goal) + '，那个模块的树上没有。那一步还没有写的，这个动作先不写 to，写一条待定。');
                  else if (!(arr(hit['sub-goals']).length ? hit.addressed === 'feature' : (str(hit.who) || Array.isArray(hit.who)))) err('业2', fG, as + '的去向指着「' + t.module + '」里的 ' + t.goal + '，它不是步骤，也不是有人去查的查询。去向对着步骤那一层（写 feature 的那一句）。');
                }
              } else
              if (ks.length !== 1 || !KEYS.workTo.includes(ks[0])) err('业2', fG, as + TO_SAY);
              else if (ks[0] === 'goal') {
                const g = nodes.get(t.goal);
                if (!g) err('业2', fG, as + '的去向指着的目的 ' + JSON.stringify(t.goal) + ' 树上没有。');
                else if (!(g.kids.length ? g.n.addressed === 'feature' : (str(g.n.who) || Array.isArray(g.n.who)))) err('业2', fG, as + '的去向指着 ' + g.say + '，它不是步骤，也不是有人去查的查询。去向对着步骤那一层（写 feature 的那一句），不对着步骤下面最小的那几句，也不对着步骤上面的一层。');
              } else if (ks[0] === 'constraint') { if (!cons.has(t.constraint)) err('业2', fG, as + '的去向指着的约束 ' + JSON.stringify(t.constraint) + ' 树上没有。'); }
              else if (!str(t[ks[0]])) err('业2', fG, as + '的去向 ' + ks[0] + ' 该是一句话。');
            } else if (started(l) && !('pending' in a) && !(str(a.id) && asked.has(a.id))) warn('业3', fG, as + '还没有去向，这条线上别的动作已经写了。每一个动作写上 to；该进系统、树上却没有对着它的一步的，写一条待定用 about: { action } 指着它问人，并在这个动作上写 pending 指着那条待定。');
          });
        });
        for (const x of roles) if (str(x) && !whos.has(x)) err('业1', fG, ls + '的 roles 里有「' + x + '」，这条线里却没有他的单角色操作流。');
        for (const x of whos) if (!roles.includes(x)) err('业1', fG, ls + '里有「' + x + '」的单角色操作流，roles 里没有他。');
      }
      for (const [id, what] of refs) if (!mine.has(id)) err('业2', fG, what + ' 指着 ' + JSON.stringify(id) + '，这个业务方案里没有这个动作。');
      // 业4：主线补过去向了，才拿树上的步骤回头对业务方案
      if (lines.some(l => l.kind === '主线' && started(l))) {
        const hit = new Set();
        for (const l of lines) for (const f of arr(l.flows)) for (const a of arr(isObj(f) ? f.actions : [])) {
          const t = isObj(a) && isObj(a.to) ? a.to : {};
          if (str(t.goal)) hit.add(t.goal); else if (str(t.constraint)) hit.add(t.constraint.split('/')[0]);
        }
        const under = (id, top) => id === top || id.startsWith(top + '.');
        for (const s of order) if (s.parent && under(s.n.id || '', r.n.id) && s.kids.length && s.n.addressed === 'feature' && ![...hit].some(h => under(h, s.n.id)))
          warn('业4', fG, s.say + '这一步，业务方案里没有哪个动作的去向对着它。当办这件事的人走一遍：他手上有这一下的，补一个动作、去向对着它；这一步是有了系统才有的，不用补。');
      }
    }
  }
  const adOf = r => (r.kids.length ? r.n.addressed : undefined); // 没有子目的的不看 addressed
  // 只列了的业务事项：开局业务建模只列了名字、一句话和场景，还没有往下写。树1、树2、答1 不查它，只提醒一句
  const isListed = r => !r.parent && ['addressed', 'plan', 'sub-goals', 'stop'].every(k => r.n[k] === undefined);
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
  // 权限表里这个模块的那几行（同一条有两行的认头一行，另报权3）。一条命令、查询许哪几个角色，只照权限表里它那一行；没有那一行的回 null
  const permRow = new Map();
  for (const x of CX.perm.rows) if (x.module === MOD && str(x.id) && !permRow.has(x.id)) permRow.set(x.id, x);
  const permOf = o => { const row = str(o.id) ? permRow.get(o.id) : null; return row ? arr(row.roles).filter(str) : null; };
  const PERM_SAY = '这个模块的权限表（' + relOf(layout.A, layout.PERM_FILE) + '）';
  group('角色表', () => {
    if (!CX.roles || !CX.roles.exists || CX.roles.error || !CX.roles.names.size) return;
    const used = new Map(); const add = (name, where) => { const k = String(name || '').trim(); if (k && !CX.roles.names.has(k)) (used.get(k) || used.set(k, new Set()).get(k)).add(where); };
    const me = CX.byName.get(MOD); if (me && isObj(me.perm.json)) for (const it of arr(me.perm.json.items)) if (isObj(it)) for (const r of arr(it.roles)) add(r, '权限表');
    for (const r of order) { for (const w of (Array.isArray(r.n.who) ? r.n.who : [r.n.who])) if (typeof w === 'string') add(w, '树上的 who');
      if (isObj(r.n.work)) for (const l of arr(r.n.work.lines)) if (isObj(l)) { for (const x of arr(l.roles)) if (typeof x === 'string') add(x, '业务方案'); for (const f of arr(l.flows)) if (isObj(f) && typeof f.who === 'string') add(f.who, '业务方案'); } }
    if (used.size) warn('角2', fG, '这个模块写到的角色里，有 ' + used.size + ' 个不在这个上下文的角色表（业务/角色.json）里：' + [...used].map(([k, w]) => '「' + k + '」（' + [...w].join('、') + '）').join('、') + '。是同一个角色名字写得不一样的，改成一字不差；是新的角色，交回时告诉指挥角色表要添一项。');
  });
  group('权限表', () => {
    const me = CX.byName.get(MOD), P = me && me.perm, fP = relOf(layout.MODULE_DIR, MOD, layout.A, layout.PERM_FILE);
    if (!P || !P.exists) return;
    if (P.error) { err('权1', fP, '这个文件读不成 JSON：' + P.error); return; }
    const j = P.json, SHAPE = '权限表的样子是 { note?, items: [{ id: 命令或者查询的号, roles: [角色], note? }] }，这个模块的一条命令或者查询一行。';
    if (!isObj(j)) { err('权1', fP, '顶层不是一个对象。' + SHAPE); return; }
    for (const k of Object.keys(j)) if (!['note', 'items'].includes(k)) warn('文5', fP, '顶层有一个不认识的键「' + k + '」。权限表顶层只认 note、items。');
    if (!Array.isArray(j.items)) { err('权1', fP, '「items」' + ('items' in j ? '该是一个数组' : '没有写') + '。' + SHAPE); return; }
    const seen = new Map();
    j.items.forEach((x, i) => {
      const say = '第 ' + (i + 1) + ' 行' + (isObj(x) && str(x.id) ? '（' + x.id + '）' : '');
      if (!isObj(x)) { err('权1', fP, say + '不是一个对象。' + SHAPE); return; }
      for (const k of ['module', 'topic']) if (k in x) err('权1', fP, say + '还写着 ' + k + '：权限表现在一个模块一份，放在这个模块的文件夹里，这一份里的行都是这个模块的，一行只写 id、roles、note，把 ' + k + ' 拿掉。');
      for (const k of Object.keys(x)) if (!['id', 'roles', 'note', 'module', 'topic'].includes(k)) warn('文5', fP, say + '有一个不认识的键「' + k + '」。一行只认 id、roles、note。');
      if (!str(x.id)) err('权1', fP, say + '没有写 id（命令或者查询的号）。' + SHAPE);
      if (!Array.isArray(x.roles)) err('权1', fP, say + '的 roles ' + ('roles' in x ? '写的是 ' + JSON.stringify(x.roles) : '没有写') + '。roles 是一列角色的名字，比如 ["照护伙伴", "财务"]。');
      else if (x.roles.some(v => !str(v))) err('权1', fP, say + '的 roles 写的是 ' + JSON.stringify(x.roles) + '，一列里的每一项都要是一个角色的名字。');
      else if (new Set(x.roles).size !== x.roles.length) err('权1', fP, say + '的 roles 写的是 ' + JSON.stringify(x.roles) + '，同一个角色写了不止一次。');
      else if (!x.roles.length) warn('权5', fP, say + '的 roles 是空的，哪个角色都不许做它。只给别的模块调用、只给别的动作当一步用、没有人直接做的，不用写进权限表，把这一行拿掉；还没定谁能做的，攒着一起问人。');
      if (!str(x.id)) return;
      if (!['commands', 'queries'].some(k => arr(me.app[k]).some(o => isObj(o) && o.id === x.id))) err('权2', fP, say + '：这个模块的应用层里没有 ' + x.id + ' 这条命令或者查询。权限表只写命令和查询，响应、定时任务是系统自己办的，不进权限表。');
      if (seen.has(x.id)) err('权3', fP, say + '和第 ' + seen.get(x.id) + ' 行都是 ' + x.id + '。一条命令、查询只有一行，许的几个角色都写在这一行的 roles 里。');
      else seen.set(x.id, i + 1);
    });
  });
  // 事件
  const events = new Map();
  doc.events.forEach((e, i) => {
    const say = '事件 ' + (str(e.id) ? e.id : '第 ' + (i + 1) + ' 个') + '「' + brief(e.name, 22) + '」';
    unk(e, 'event', fA, say); e.__say = say;
    if (!str(e.id)) err('号1', fA, say + '没有号。');
    else { if (!/^e-\d+$/.test(e.id)) err('号1', fA, say + '的号写法不对。事件的号是 e-1 这样的。'); if (claim(e.id, say, fA)) events.set(e.id, e); }
  });
  // 领域核心的事件（这个模块一份）：和应用层的事件放进同一张表里查，号是 de-N，不和 e-N 撞；__core 标出它是领域核心的
  coreEvents.forEach((e, i) => {
    const say = '领域核心的事件 ' + (str(e.id) ? e.id : '第 ' + (i + 1) + ' 个') + '「' + brief(e.name, 22) + '」';
    unk(e, 'coreEvent', fE, say); e.__say = say; e.__core = true;
    if (!str(e.id)) err('号1', fE, say + '没有号。领域核心的事件的号是 de-1 这样的，在一个模块里排。');
    else { if (!/^de-\d+$/.test(e.id)) err('号1', fE, say + '的号写法不对。领域核心的事件的号是 de-1 这样的（应用层里的事件才写 e-1）。'); if (claim(e.id, say, fE)) events.set(e.id, e); }
  });
  const EV = id => (events.has(id) ? events.get(id).__say : '事件 ' + id + '（这个模块应用层的事件表和 答案/领域核心/事件.json 里都没有）');
  // 成员、属性、行为：这个模块的领域核心
  const members = new Map(); const behaviors = new Map(); const behList = []; const attrNames = new Set();
  doc.members.forEach((m, i) => {
    const msay = '成员「' + (str(m.name) ? m.name : '第 ' + (i + 1) + ' 个') + '」';
    unk(m, 'member', fM, msay);
    if (!str(m.name)) err('成1', fM, msay + '没有名字。');
    else if (members.has(m.name)) err('号2', fM, msay + '在这个模块的领域核心里出现了两次。一个根成员一个文件，成员的名字不重复。');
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
      const r = { b, id: b.id, m, say: (b.kind === '查询的行为' ? '查询的行为 ' : '行为 ') + (str(b.id) ? b.id : '第 ' + (k + 1) + ' 个') + '「' + (m.name || '') + '-' + brief(b.name, 22) + '」' };
      behList.push(r); unk(b, 'behavior', fM, r.say);
      if (str(b.name)) { if (seenB.has(b.name)) err('号2', fM, msay + '里行为「' + b.name + '」出现了两次。'); seenB.add(b.name); }
      if (!str(b.id)) err('号1', fM, r.say + '没有号。行为有号，在一个模块里排：b-1、b-2。');
      else { if (!/^b-\d+$/.test(b.id)) err('号1', fM, r.say + '的号写法不对。行为的号是 b-1 这样的。'); if (claim(b.id, r.say, fM)) behaviors.set(b.id, r); }
    });
  });
  const BE = id => (behaviors.has(id) ? behaviors.get(id).say : '行为 ' + id + '（成员里没有这个行为）');
  // 领域服务：记录里用 b 这个名字装它，这样取步骤、取测试的小工具和行为共用；svc: true 标出它不是行为
  const services = new Map(); const svcList = [];
  doc.services.forEach((d, i) => {
    const r = { b: d, id: d.id, svc: true, say: '领域服务 ' + (str(d.id) ? d.id : '第 ' + (i + 1) + ' 项') + '「' + brief(d.name, 22) + '」' };
    svcList.push(r); unk(d, 'service', fS, r.say);
    if (!str(d.id)) err('号1', fS, r.say + '没有号。领域服务的号是 ds-1 这样的，在一个模块里排。');
    else { if (!/^ds-\d+$/.test(d.id)) err('号1', fS, r.say + '的号写法不对。领域服务的号是 ds-1 这样的。'); if (claim(d.id, r.say, fS)) services.set(d.id, r); }
  });
  const DS = id => (services.has(id) ? services.get(id).say : '领域服务 ' + id + '（答案/领域核心/领域服务.json 里没有）');
  const fileOf = r => (r.o ? fA : r.svc ? fS : fM); // 一样东西写在哪个文件：命令这几样在应用层，行为在成员的文件，领域服务在 领域服务.json
  // 步骤、测试
  const typed = r => arr((r.o || r.b).steps).map((s, i) => ({ s, n: i + 1 })).filter(x => isObj(x.s));
  const stepSay = (r, n) => r.say + '第 ' + n + ' 步';
  const emitted = r => typed(r).filter(x => x.s.kind === '发出事件').map(x => x.s.ref);
  // 一样东西（命令、响应、定时任务、领域服务、行为）调用到的行为：直接调用的，经领域服务调用的，被调用的行为自己再调用的
  const behsCalledBy = r => { const out = new Set(), seen = new Set(); (function go(x) { for (const y of typed(x)) if (y.s.kind === '调用行为' && str(y.s.ref) && !seen.has(y.s.ref)) { seen.add(y.s.ref); if (services.has(y.s.ref)) go(services.get(y.s.ref)); else if (behaviors.has(y.s.ref)) { out.add(y.s.ref); go(behaviors.get(y.s.ref)); } } })(r); return out; };
  // 它调用到的行为产生的领域核心的事件
  const producedFor = r => new Set([...behsCalledBy(r)].flatMap(id => arr((behaviors.get(id).b.effects || {}).events)));
  const tests = new Map(); const testList = [];
  for (const r of [...featList, ...behList, ...svcList]) {
    const o = r.o || r.b; const file = fileOf(r);
    if ('tests' in o && !Array.isArray(o.tests)) err('文3', file, r.say + '的 tests 该是一个数组。');
    arr(o.tests).forEach((t, i) => {
      if (!isObj(t)) { err('文3', file, r.say + '的第 ' + (i + 1) + ' 条测试不是一个对象。'); return; }
      const tr = { t, id: t.id, owner: r, file, say: '测试 ' + (str(t.id) ? t.id : r.say + '的第 ' + (i + 1) + ' 条') + '「' + brief(t.given, 16) + '」' };
      testList.push(tr); unk(t, 'test', file, tr.say);
      if (!str(t.id)) err('号1', file, tr.say + '没有号。测试的号接在它所在的命令、行为或者领域服务的号后面，比如 ' + (r.id || 'c-1') + '/t' + (i + 1) + '。');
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
  const isQuery = r => !!r && !r.o && !r.svc && isObj(r.b) && r.b.kind === '查询的行为';
  const changedAttrs = r => (isObj(r.b.effects) ? arr(r.b.effects.attrs) : []).map(a => r.m.name + '-' + a); // 一个行为改的栏，写成「成员-栏」
  const factAttrs = r => (isQuery(r) ? arr(r.b.reads).map(a => r.m.name + '-' + a) : changedAttrs(r));  // mapping 的 fact 该写的栏：修改的行为是它改的，查询的行为是它读的
  const helperBehaviors = new Set(behList.flatMap(r => typed(r).filter(x => x.s.kind === '调用行为').map(x => x.s.ref)));
  // 这个模块里有一步「调用行为」调用到的号：应用层的每个动作、每个行为、每项领域服务（自己调用自己的不算）
  const calledHere = new Set();
  for (const r of featList) for (const x of typed(r)) if (x.s.kind === '调用行为' && str(x.s.ref)) calledHere.add(x.s.ref);
  for (const r of [...behList, ...svcList]) for (const x of typed(r)) if (x.s.kind === '调用行为' && x.s.ref !== r.id) calledHere.add(x.s.ref);
  // 指着别处的一样东西 { module, title }：module 是这个上下文里一个写了文件夹的模块的，回那个模块读出来的那一份；只留了框的模块、别的上下文里的模块、外面的系统回 null，不查
  // 指着的不是这个上下文里写了文件夹的模块，而这个上下文的全局图已经列了外面的系统：它（带括号的取括号里的上下文）不在那一列里、也不是图上只留了框的模块的，回那个名字；全局图没有写 externals 的不查，回空
  const notOnMap = ref => {
    if (!isObj(CX.map.json) || !Array.isArray(CX.map.json.externals) || !isObj(ref) || !str(ref.module)) return '';
    const name = ref.module.trim(), inner = (name.match(/[（(]([^（）()]+)[）)]$/) || [])[1], target = inner ? inner.trim() : name;
    if (name === MOD || CX.byName.get(name)) return '';
    if (!inner && arr(CX.map.json.modules).some(x => isObj(x) && x.id === name)) return '';
    return CX.map.json.externals.some(x => isObj(x) && x.id === target) ? '' : target;
  };
  const otherModule = ref => (isObj(ref) && str(ref.module) && ref.module !== MOD ? CX.byName.get(ref.module) || null : null);
  const namedIn = (list, title) => arr(list).find(o => isObj(o) && str(o.name) && o.name.trim() === String(title).trim());
  const svcOfNode = r => { const m = mg.get(r.id) || {}; return r.kids.length && r.n.addressed === 'service' ? services.get(m.service) : undefined; }; // 一句领域服务回答的目的对着的那项领域服务
  const svcUses = (d, kind, ref) => typed(d).some(x => x.s.kind === kind && x.s.ref === ref);

  // ---------- 树 ----------
  group('树的形状', () => {
    for (const r of order) {
      const n = r.n;
      if ('tours' in n) warn('树12', fG, r.say + '还写着 tours（速览）。速览不用写了，把这一样删掉：路线和谁来办在树上，举的例子讲在业务事项的场景里。');
      if (!r.parent && !str(n.name)) warn('树6', fG, r.say + '在树的最上面一层，是一个业务事项，没有写名字（name）。name 用这块业务里正规的叫法说这件事是什么，比如「费用报销的提交与支付」。');
      if ('made' in n && !MADE.includes(n.made)) err('树9', fG, r.say + '的 made 写的是 ' + JSON.stringify(n.made) + '。目的上的 made 只写「推出来的」（照常理补的事实）或者「设计的」（替人做的业务取舍）；有人讲过的不写 made，写 source。');
      if (isObj(n.plan) && 'made' in n.plan && !MADE.includes(n.plan.made)) err('树9', fG, r.say + '的 plan 里 made 写的是 ' + JSON.stringify(n.plan.made) + '。方案上的 made 只写「推出来的」或者「设计的」。');
      for (const cr of r.cons) if ('made' in cr.c && !MADE.includes(cr.c.made)) err('树9', fG, '约束 ' + cr.say + '的 made 写的是 ' + JSON.stringify(cr.c.made) + '。约束上的 made 只写「推出来的」。');
      if (!str(n.desc)) err('树4', fG, r.say + '没有写 desc。树上每一句都是一个业务目的，要有一句话。');
      if (isListed(r)) {
        warn('树11', fG, '业务事项「' + (str(n.name) ? n.name : brief(n.desc)) + '」只列了，还没有往下写。');
        if (!str(n.scene)) warn('树11', fG, r.say + '只列了，也没有写 scene：先讲这一块做什么、痛点，最后写「因此要求：」');
        continue;
      }
      if (r.kids.length) {
        if (!ADDRESSED.includes(n.addressed)) err('树1', fG, r.say + '有子目的，addressed ' + (n.addressed === undefined ? '没有写' : '写的是「' + n.addressed + '」') + '。有子目的的目的要写明是 none（几种情形各办各的，或者一条线带着几句一直要成立的）、flow（几个步骤接着办，一条路线回答它）、feature（一条命令、一个响应或者一项定时任务回答它）还是 service（领域服务回答的目的，被一项领域服务回答）。');
        const ad = n.addressed, plan = n.plan;
        if ('plan' in n && !isObj(plan)) err('树1', fG, r.say + '的 plan 该是一个对象：{ end, route }。');
        if (isObj(plan)) unk(plan, 'plan', fG, r.say + '的 plan ');
        if (ad === 'feature') {
          if (!str(n.scene)) err('树1', fG, r.say + '是功能那一层（feature），没有写 scene。写它被人用到的那一刻：谁手上是什么情况，要判什么。');
          if ('plan' in n) err('树1', fG, r.say + '是功能那一层（feature），却写了 plan。它的方案就是那条命令、响应或者定时任务，在答案那一边，这里不写。');
        } else if (ad === 'service') {
          if (!isObj(plan) || !str(plan.route)) err('树1', fG, r.say + '是领域服务回答的目的（service），没有写 plan.route。写它照什么定、定出来以后落到哪。');
          if ('scene' in n || (isObj(plan) && 'end' in plan)) err('树1', fG, r.say + '是领域服务回答的目的（service），只写 plan.route，不写 ' + ['scene' in n ? 'scene' : '', isObj(plan) && 'end' in plan ? 'plan.end' : ''].filter(Boolean).join('、') + '。');
        } else if (ad === 'none' || ad === 'flow') {
          if (!str(n.scene)) err('树1', fG, r.say + '有子目的，没有写 scene（这一层的场景：外面真实发生的一件事，讲到谁疼在哪为止）。');
          const lack = ['end', 'route'].filter(k => !isObj(plan) || !str(plan[k]));
          if (lack.length) err('树1', fG, r.say + '有子目的，plan 里没有写 ' + lack.join('、') + '。end 写办完以后哪样业务概念被创建了、走到了哪个状态；route 写路线' + (ad === 'flow' ? '：先后，和为什么是这个先后' : '：外面的哪件事让它分成这几份') + '。');
        }
        if (n.stop !== undefined) err('树1', fG, r.say + '有子目的，又写了 stop。stop 是没有子目的的目的才写的。');
        const seen = new Set();
        for (const k of r.kids) { if (str(k.desc) && seen.has(k.desc)) err('树4', fG, r.say + '下面有两句一样的：「' + brief(k.desc, 30) + '」。并列的两句一样，说明目的拆得不好，或者没有说出是哪条路。'); seen.add(k.desc); }
        if (n.addressed === 'service') for (const k of r.kids) {
          if (k.kids.length ? k.n.addressed !== 'service' : stopKey(k) !== 'b') warn('服7', fG, k.say + '挂在领域服务回答的目的 ' + r.id + ' 下面，' + (k.kids.length ? '自己又有子目的，却不是另一句领域服务回答的目的。' : '可它停在「' + String(k.n.stop || '').split('：')[0] + '」。') + '领域服务回答的目的下面，是领域服务里调用的行为（修改的、查询的）各对着的一句。');
        }
        if (n.addressed === 'feature') for (const k of r.kids) {
          if (!k.kids.length) { if (!['b', 'x'].includes(stopKey(k))) warn('树5', fG, k.say + '挂在步骤 ' + r.id + ' 下面，可它停在「' + String(k.n.stop || '').split('：')[0] + '」。步骤下面一般只是最下面的目的（行为办得成的）和停在外部调用的目的；只落在值上的目的挂在写 none 的目的下面。'); }
          else if (k.n.addressed === 'service') { /* 领域服务回答的目的，对着这一步调用的领域服务，下面另查 */ }
          else if (k.n.addressed !== 'feature' || (feats.get((mg.get(k.id) || {}).feature) || {}).type !== 'handlers') warn('树5', fG, k.say + '挂在步骤 ' + r.id + ' 下面，自己又有子目的。步骤下面有子目的的只能是：这一步做完以后系统接着办的事（对着一个响应），或者一句领域服务回答的目的（对着这一步调用的领域服务）。');
        }
      } else {
        if (!str(n.stop)) err('树2', fG, r.say + '没有子目的，没有写 stop。没有子目的的目的要写它为什么不再往下拆。');
        else if (!stopKey(r)) err('树2', fG, r.say + '的 stop 开头不是定好的几种。开头要是这四句里的一句：' + Object.values(STOP).join('／') + '。' + (String(n.stop).startsWith('一项领域服务办得成') ? '领域服务对着的那一句不是最下面的目的：它是一句领域服务回答的目的，addressed 写 service，下面还有子目的，由领域服务里调用的行为各对着一句。' : String(n.stop).startsWith(OLD_FORMULA.stop) ? '「' + OLD_FORMULA.stop + '」不用了：公式并进了查询的行为，开头改成「' + STOP.b + '」，冒号后面的话不动；mapping 里这一句的 action.kind 跟着改成「查询的行为」。' : String(n.stop).startsWith(OLD_STOP_X) ? '「' + OLD_STOP_X + '」是去掉主题以前的写法：开头改成「' + STOP.x + '」，冒号后面的话不动。交给别的模块、别的上下文、外面的系统办的，都用这一句。' : ''));
        else { const rest = n.stop.slice(STOP[stopKey(r)].length).replace(/^[：:\s]+/, ''); if (!rest) warn('树3', fG, r.say + '的 stop 只写了开头，后面没有接一句为什么到这里就够了。'); }
        for (const k of ['addressed', 'plan']) if (n[k] !== undefined) warn('树3', fG, r.say + '没有子目的，却写了 ' + k + '。没有子目的的目的只写 stop；它是哪一种由 stop 的开头认。');
      }
    }
  });

  // ---------- mapping：每个目的的回答 ----------
  group('每个目的的回答', () => {
    for (const r of order) {
      if (!str(r.id) || !nodes.has(r.id) || nodes.get(r.id) !== r) continue;
      const n = r.n; const m = mg.get(r.id); const par = r.parent; const ad = adOf(r);
      if (isListed(r) && !m) continue; // 只列了的业务事项还没有往下写，mapping 里没有它的条目
      if (ad === 'none' || ad === 'flow') { if (m) err('答1', fP, G(r.id) + '写的是 ' + ad + '，它由下面的子目的合起来回答，mapping 里不该有它的条目。'); continue; }
      if (!m) {
        const waiting = arr(doc.asks).filter(isObj).find(a => isObj(a.about) && a.about.goal === r.id && !str(a.answer));
        if (waiting) warn('答13', fP, G(r.id) + '在 mapping 的 goals 表里没有条目，有一条待定（' + (str(waiting.id) ? waiting.id : '没有号') + '）指着它在问。人答了以后，给它找到回答，写进 mapping，或者把这一句拿掉。');
        else err('答1', fP, G(r.id) + '在 mapping 的 goals 表里没有条目。除了写 none、flow 的目的，每个目的正好一条。还找不到回答的，在 待定.json 里写一条待定，about 指着这一句，问人。');
        continue;
      }
      const kinds = ['feature', 'service', 'action', 'external'].filter(k => m[k] !== undefined);
      if (kinds.length > 1) err('答12', fP, G(r.id) + '的条目同时写了 ' + kinds.join('、') + '。一条只写一种回答。');
      if ('fact' in m && !Array.isArray(m.fact)) err('文3', fP, G(r.id) + '的 fact 该是一个数组。');
      if (ad === 'service') {
        const d = services.get(m.service);
        if (!d) err('服3', fP, G(r.id) + '是领域服务回答的目的，条目里' + (m.service === undefined ? '没有写 service' : '写的 ' + m.service + ' 不是一项有的领域服务') + '。该写 service：领域服务的号（ds-1 这样的）。');
        else {
          const pf = par && adOf(par) === 'feature' && feats.get((mg.get(par.id) || {}).feature); const pd = par && svcOfNode(par);
          if (!pf && !pd) err('服5', fP, G(r.id) + '对着 ' + d.say + '，上面一层' + (par ? '（' + par.id + '）' : '') + '却不是调用它的那一步。领域服务回答的目的挂在调用这项领域服务的那一步下面。');
          else if (!svcUses(pf || pd, '调用行为', d.id)) err('服5', fP, G(r.id) + '对着 ' + d.say + '，可上面那一层的 ' + (pf || pd).say + ' 里没有调用它。');
        }
      } else if (m.service !== undefined) err('服3', fP, G(r.id) + '的条目写了 service，可它在树上不是领域服务回答的目的（addressed 不是 service，或者没有子目的）。领域服务对着的那一句有子目的，addressed 写 service。');
      if (ad === 'feature') {
        const f = feats.get(m.feature);
        if (!f) err('答2', fP, G(r.id) + '是步骤，条目里' + (m.feature === undefined ? '没有写 feature' : '写的 ' + m.feature + ' 不存在') + '。步骤要指着一条命令、一个响应或者一项定时任务。');
        else if (f.type === 'queries') err('答2', fP, G(r.id) + '有子目的，却指着一条查询（' + f.say + '）。只是查看的查询对着的目的在这一层停，不往下拆。');
      }
      if (!r.kids.length && str(n.stop)) {
        const k = stopKey(r);
        if (k === 'b') {
          const b = isObj(m.action) && behaviors.get(m.action.ref);
          if (!b) err('答3', fP, G(r.id) + '停在「' + STOP[k] + '」，条目里' + (isObj(m.action) ? '指着的 ' + m.action.ref + ' 不是一个有的行为' : '没有写 action') + '。该写 action：{ kind, ref }，ref 是行为的号。');
          else {
            if (m.action.kind === OLD_FORMULA.kind) err('答3', fP, G(r.id) + '的 action 里 kind 还写着「' + OLD_FORMULA.kind + '」。公式并进了查询的行为，改成「查询的行为」。');
            else if (m.action.kind !== undefined && !BKINDS.includes(m.action.kind)) err('答3', fP, G(r.id) + '的 action 里 kind 写的是「' + m.action.kind + '」。kind 只写修改的行为、查询的行为两种，和 ' + b.say + ' 的 kind 一样。');
            else if (m.action.kind !== undefined && BKINDS.includes(b.b.kind) && m.action.kind !== b.b.kind) err('答3', fP, G(r.id) + '的 action 里 kind 写的是「' + m.action.kind + '」，可 ' + b.say + ' 的 kind 是「' + b.b.kind + '」。');
            if (par && adOf(par) === 'service') {
              const d = svcOfNode(par);
              if (d && !svcUses(d, '调用行为', b.id)) err('答4', fP, G(r.id) + '对着 ' + b.say + '，挂在领域服务回答的目的 ' + par.id + ' 下面，可那一句对着的 ' + d.say + ' 里没有调用它。');
            } else if (par && adOf(par) === 'none') {
              if (!helperBehaviors.has(b.id)) err('答4', fP, G(r.id) + '对着 ' + b.say + '，挂在写 none 的目的 ' + par.id + ' 下面，可没有哪个行为调用它。只有只被这个成员自己的行为调用的行为才这样挂；被命令调用的行为，它的那一句挂在那一步下面，被领域服务调用的挂在那句 service 的目的下面。');
              const direct = featList.find(f => typed(f).some(x => x.s.kind === '调用行为' && x.s.ref === b.id));
              if (direct) err('答4', fP, G(r.id) + '对着的 ' + b.say + ' 有命令直接调用（' + direct.say + '），这一句该挂在对着那条命令的那一步下面。');
            } else {
              const pf = par && adOf(par) === 'feature' && feats.get((mg.get(par.id) || {}).feature);
              if (!pf) err('答4', fP, G(r.id) + '对着行为 ' + b.say + '，上面一层' + (par ? '（' + par.id + '）' : '') + '却不是一个步骤。对着行为的那一句挂在调用它的那一步下面。');
              else if (!typed(pf).some(x => x.s.kind === '调用行为' && x.s.ref === b.id)) err('答4', fP, G(r.id) + '对着 ' + b.say + '，可上面那一步的 ' + pf.say + ' 里没有调用它。');
            }
            const want = new Set([...factAttrs(b), ...(isQuery(b) ? [] : arr((b.b.effects || {}).events))]); const got = new Set(arr(m.fact));
            const miss = [...want].filter(x => !got.has(x)); const extra = [...got].filter(x => !want.has(x));
            if (miss.length || extra.length) warn('答11', fP, G(r.id) + '的 fact 和 ' + b.say + (isQuery(b) ? ' 读的属性' : ' 的副作用') + '不一样：' + (miss.length ? 'fact 里少了 ' + miss.join('、') + '；' : '') + (extra.length ? 'fact 里多了 ' + extra.join('、') + '；' : '') + (isQuery(b) ? 'fact 写的就是这个查询的行为读的属性（reads），不写事件。' : 'fact 写的就是这个行为改的属性和产生的事件。'));
          }
        } else if (k === 'v') {
          if (m.action !== undefined || m.feature !== undefined || !arr(m.fact).length) err('答5', fP, G(r.id) + '只落在值上，条目里该只写 fact（记着它的那几个属性），不写 action、feature。');
          if (par && adOf(par) !== 'none') err('答5', fP, G(r.id) + '只落在值上，该挂在写 none 的目的下面，不在步骤下面。');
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
            if (!f || !['handlers', 'scheduled-sys-jobs'].includes(f.type)) err('答7', fP, G(r.id) + '说' + STOP.x + '，条目里要么写 external（哪个动作的第几步外部命令），要么写 feature 指着一个响应或者定时任务；现在' + (m.feature === undefined ? '两样都没有写' : '写的 ' + m.feature + ' 不是响应也不是定时任务') + '。');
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
        if (pf && (isObj(f.o.listen) || !emitted(pf).includes(f.o.listen))) err('答9', fP, G(r.id) + '挂在步骤 ' + par.id + ' 下面，它的 ' + f.say + ' 听的 ' + (isObj(f.o.listen) ? '是别的模块「' + f.o.listen.module + '」的事件「' + f.o.listen.title + '」，' : EV(f.o.listen) + ' ') + '却不是上面那一步的 ' + pf.say + ' 发出的。挂在一步下面的是这一步做完以后系统接着办的事；听别的模块的事件的响应排在路线上。');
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
    // 一项领域服务只对一句目的，每项都对着树上的一句
    const byD = new Map();
    for (const [g, m] of mg) if (str(m.service)) (byD.get(m.service) || byD.set(m.service, new Map()).get(m.service)).set(nodes.get(g).desc, g);
    for (const [d, set] of byD) if (set.size > 1) err('服3', fP, DS(d) + '对着的句子不止一种：' + [...set].map(([x, g]) => g + '「' + brief(x, 24) + '」').join(' ／ ') + '。一项领域服务只对着一句领域服务回答的目的；几处调用它的，那一句处处照抄。');
    for (const [b, set] of consByB) if (set.size > 1) err('答10', fP, BE(b) + '对着的几处目的（' + [...set.values()].join('、') + '），带的约束不一样。同一个行为的那一句照抄在几处的，这个行为守的约束挂在把这几处都盖在下面的那个上层目的上，只写一次，照抄的那几句不各带一条。');
  });

  // ---------- 步骤 ----------
  group('步骤', () => {
    const s11 = new Map(); // 命令里规则的检查：一样的话合在一起，一个模块只提醒一次
    const checkSteps = (r) => {
      const isFeat = !!r.o; const o = r.o || r.b; const file = isFeat ? fA : fM;
      // 外部命令排在自己的检查和改动之后，后面只有发出事件；一条里最多一步。这一块的做法是从简的，守不了的由人定，所以只提醒
      if (isFeat) { const ks = arr(o.steps).map((s) => (isObj(s) ? s.kind : null)); const first = ks.indexOf('外部命令');
        if (first >= 0) { const bad = ks.findIndex((k, i) => i > first && k !== '发出事件' && k !== '外部命令');
          if (bad >= 0) warn('步13', file, stepSay(r, first + 1) + '是一步外部命令，它后面的第 ' + (bad + 1) + ' 步还不是发出事件。叫别的模块办事的那一步排在这一条自己的检查和改动之后：排在中间，对方办成以后这一边再被拦下，对方记下的那一笔退不回来。排不到最后的，在这一步的 note 里写明这里可能出什么事，交回的时候提出来由人定。');
          if (ks.filter((k) => k === '外部命令').length > 1) warn('步14', file, r.say + '里有 ' + ks.filter((k) => k === '外部命令').length + ' 步外部命令。一个动作要叫别的模块办两件事的，前一件办成、后一件被拒绝，前一件退不回来；现在的做法管不住这种情形，在那几步的 note 里写明，交回的时候提出来由人定。'); } }
      arr(o.steps).forEach((s, i) => {
        const n = i + 1; const here = stepSay(r, n);
        if (typeof s === 'string') { if (isFeat && r.type !== 'queries') warn('步3', file, here + '只是一句话，没有写种类。' + TYPE_NAME[r.type] + '的每一步是六种里的一种：' + STEP_KINDS.join('、') + '。'); return; }
        if (!isObj(s)) { err('文3', file, here + '不是一句话，也不是一个对象。'); return; }
        unk(s, 'step', file, here);
        // 行为里写了它自己改哪几栏的一步：{ say, attrs }，没有种类。只在成员的行为里有
        if (s.kind === undefined && ('say' in s || 'attrs' in s)) {
          if (isFeat) { err('步1', file, here + '写成了 { say, attrs }。这种写法只在成员的行为里有，' + TYPE_NAME[r.type] + '的每一步要写种类。'); return; }
          if (isQuery(r)) { err('行8', file, here + '写成了 { say, attrs }。查询的行为一栏都不改，步骤只写一句话、规则的检查、调用行为；它要是改了栏，就是一个修改的行为。'); return; }
          if (!str(s.say)) err('行7', file, here + '写了 attrs，没有写 say（这一步做什么的那句话）。');
          if (!Array.isArray(s.attrs) || !s.attrs.length || !s.attrs.every(str)) err('行7', file, here + '的 attrs 该是一个不空的数组，列出这一步改的那几栏；这一步不改哪一栏的，写成一句话。');
          else { const all = new Set(arr((isObj(o.effects) ? o.effects : {}).attrs)); for (const a of s.attrs) if (!all.has(a)) err('行7', file, here + '的 attrs 里写的「' + a + '」，不在这个行为副作用的 attrs 里。整个行为改了哪几栏在副作用里列全，步骤上写的只是其中哪几栏是这一步改的。'); }
          return;
        }
        if ('say' in s || 'attrs' in s) err(isFeat ? '步1' : '行7', file, here + '带着种类，又写了 say 或者 attrs。say、attrs 只写在行为里不带种类的那一种步骤上。');
        if (s.kind === OLD_FORMULA.step) { err('行10', file, here + '的种类还写着「' + OLD_FORMULA.step + '」。公式并进了查询的行为，这一步改成「调用行为」，ref 照旧写它的号。'); return; }
        if (isFeat) {
          if (s.kind === '计算') err('服8', file, here + '是一步计算。命令里没有「计算」这一种步骤：要几样东西一起才算得出的值，由一项领域服务来算，命令调用那项领域服务。');
          else if (!STEP_KINDS.includes(s.kind)) err('步1', file, here + '的种类' + (s.kind === undefined ? '没有写' : '「' + s.kind + '」不是定好的') + '。步骤只有六种：' + STEP_KINDS.join('、') + '。');
          if (r.type === 'queries' && ['调用行为', '外部命令', '发出事件'].includes(s.kind)) warn('步3', file, here + '是「' + s.kind + '」。查询只是查看，里面一般不改东西、不叫别人办事。');
          if (['外部查询', '外部命令'].includes(s.kind) && isObj(s.ref) && str(s.ref.module)) {
            const what = s.kind === '外部查询' ? '查询' : '命令', om = otherModule(s.ref);
            if (s.ref.module.trim() === MOD) err('步10', file, here + '是一步' + s.kind + '，指着「' + s.ref.module + '」，那是这个模块自己。外部查询、外部命令只指别的模块、别的上下文里的模块和外面的系统；这个模块里，要改的直接「调用行为」调用成员的行为或者领域服务，要取的数用这个模块自己的一条查询（种类写「用查询」）。');
            else if (om && str(s.ref.title)) {
              // 指着这个上下文里一个写了文件夹的模块：那边要有这个名字的查询、命令，并且标了 exposed。那个模块可能还没有补上，只提醒
              const hit = namedIn(om.app[s.kind === '外部查询' ? 'queries' : 'commands'], s.ref.title);
              if (!hit) warn('步12', file, here + '是一步' + s.kind + '，指着模块「' + om.name + '」的「' + s.ref.title + '」，那个模块的应用层里没有这个名字的' + what + '。名字要和那边的一字不差；那边还没有写这一条的，交回时告诉指挥那个模块要补上。');
              else if (hit.exposed !== true) warn('步12', file, here + '是一步' + s.kind + '，指着模块「' + om.name + '」的' + what + ' ' + hit.id + '「' + s.ref.title + '」，那一条没有标 exposed: true。给别的模块用的' + what + '要标 exposed；交回时告诉指挥那个模块要补上。');
            
            } else {
              const miss = notOnMap(s.ref);
              if (miss) warn('图8', file, here + '是一步' + s.kind + '，指着「' + s.ref.module.trim() + '」。这个上下文的全局图已经列了外面的系统（externals），里面没有「' + miss + '」，图上也没有这个名字的模块。它是外面的系统或者别的上下文的，在全局图的 externals 里加上它，画一条线连到这个模块；只是名字写得不一样的，改成一字不差。');
            }
          }
          if (r.type === 'commands' && s.kind === '规则的检查') { const k = brief(s.short || s.rule); (s11.get(k) || s11.set(k, []).get(k)).push(r.id); }
        } else {
          if (s.kind === '外部命令') err('步1', file, here + '是一步外部命令。行为里不能有外部命令，叫别的模块办事是命令里的一步。');
          else if (s.kind === '发出事件') err('步2', file, here + '是「发出事件」。行为只产生事件，写在副作用的 events 里；把它发出去是命令里的一步。');
          else if (s.kind === '计算') err('服8', file, here + '是一步计算。行为里没有「计算」这一种步骤：照自己的几栏算的，立成这个成员的一个查询的行为，或者写成一句话；要几样东西一起才算得出的，由一项领域服务来算。');
          else if (['用查询', '外部查询'].includes(s.kind)) warn('步3', file, here + '是「' + s.kind + '」。行为里一般不向外取数，要用的数据由调用它的命令取来交给它。');
          else if (!['规则的检查', '调用行为'].includes(s.kind)) err('步1', file, here + '的种类' + (s.kind === undefined ? '没有写' : '「' + s.kind + '」不是定好的') + '。行为里带种类的步骤只有规则的检查、调用行为，别的写成一句话' + (isQuery(r) ? '' : '，或者写成 { say, attrs }') + '。');
        }
        if (s.kind === '调用行为' && (services.has(s.ref) || /^ds-/.test(String(s.ref)))) {
          const d = services.get(s.ref);
          if (!d) err('服5', file, here + '调用的领域服务 ' + s.ref + ' 不存在。领域服务写在 答案/领域核心/领域服务.json 的 services 里。');
          else if (!isFeat) err('服5', file, here + '调用了 ' + d.say + '。行为里不调用领域服务：领域服务在成员外面，由命令的一步调用。');
          else if (!(nodesOfFeat.get(r.id) || []).some(nd => nd.kids.some(k => (mg.get(k.id) || {}).service === s.ref))) err('服5', file, here + '调用了 ' + d.say + '，可树上对着' + r.say + '的那一步下面，没有对着这项领域服务的那一句领域服务回答的目的。');
        } else if (s.kind === '调用行为') {
          const b = behaviors.get(s.ref);
          if (!b) err('步4', file, here + '调用的行为 ' + s.ref + ' 不存在。');
          else if (isFeat) {
            const ok = (nodesOfFeat.get(r.id) || []).some(nd => nd.kids.some(k => ((mg.get(k.id) || {}).action || {}).ref === s.ref));
            if (!ok) err('步4', file, here + '调用了 ' + b.say + '，可树上对着' + r.say + '的那一步下面，没有对着这个行为的目的。命令调用的每个行为（修改的、查询的都算），在那一步下面有它的一句。');
          } else if (b.m !== r.m) err('步4', file, here + '调用了别的成员的行为（' + b.say + '）。行为里只能调用自己这个成员的行为。');
          else if (isQuery(r) && b.b.kind === '修改的行为') err('行8', file, here + '调用了 ' + b.say + '，那是一个修改的行为。查询的行为一栏都不改，只能调用自己这个成员的另一个查询的行为。');
        } else if (s.kind === '用查询') {
          if ((feats.get(s.ref) || {}).type !== 'queries') err('步5', file, here + '用的查询 ' + s.ref + ' 不存在，或者它不是查询。');
        } else if (s.kind === '发出事件' && isFeat) {
          const e = events.get(s.ref);
          if (!e) err('步5', file, here + '发出的事件 ' + s.ref + ' 事件表里没有。');
          else if (e.__core) { if (!producedFor(r).has(s.ref)) err('步5', file, here + '发出的 ' + EV(s.ref) + ' 是领域核心的事件，可这里没有哪一步调用产生它的行为（直接调用，或者经领域服务）。领域核心的事件是行为一做就有的，由调用了那个行为的命令发出去。'); }
          else if (!many(e.by).includes(r.id) && !typed(r).some(x => x.s.kind === '调用行为' && many(e.by).includes(x.s.ref))) err('步5', file, here + '发出的 ' + EV(s.ref) + ' 不是它自己的，也不是它调用的行为产生的（事件表里这个事件的 by 写的是 ' + JSON.stringify(e.by) + '）。');
        } else if (s.kind === '规则的检查') {
          if (!str(s.rule)) err('步6', file, here + '是规则的检查，没有写 rule（规则的整句）。');
          if (!str(s.short)) err('步6', file, here + '是规则的检查，没有写 short（十来个字的短话，写要成立的是什么，图上的框里用）。');
        }
        if (['外部查询', '外部命令'].includes(s.kind)) {
          if (isObj(s.ref) && 'topic' in s.ref) err('步7', file, here + '的 ref ' + OLD_TOPIC_REF);
          else if (!isObj(s.ref) || !str(s.ref.module) || !str(s.ref.title)) err('步7', file, here + '的 ref 没有写全。' + s.kind + '的 ref 写成 { module: 哪个模块（别的上下文里的模块在名字后面的括号里带上它的上下文）或者外面的哪个系统, title: 它那一样的名字 }。');
          else for (const k of Object.keys(s.ref)) if (!['module', 'title'].includes(k)) warn('文5', file, here + '的 ref 里有一个不认识的键「' + k + '」。' + s.kind + '的 ref 只认 module、title。');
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
      if (r.type === 'commands' || r.type === 'queries') {
        if ('who' in o) err('权4', fA, r.say + '上写着 who。程序许哪几个角色做不写在命令、查询上，写在' + PERM_SAY + '里，一条一行 { id, roles }；把这里的 who 挪过去、拿掉。');
        if ('exposed-to' in o) err('动5', fA, r.say + OLD_EXPOSED);
        if ('exposed' in o && o.exposed !== true) err('动5', fA, r.say + '的 exposed 写的是 ' + JSON.stringify(o.exposed) + '。对外提供的写 exposed: true；不对外提供的就不写这一栏。');
        if (o.exposed === true && str(o.name)) {
          const kind = r.type === 'commands' ? '外部命令' : '外部查询';
          const peers = CX.modules.filter((m) => m.name !== MOD && m.app);
          const used = peers.some((m) => FEAT_TYPES.some((t) => arr(m.app[t]).some((x) => isObj(x) && arr(x.steps).some((st) => isObj(st) && st.kind === kind && isObj(st.ref) && str(st.ref.module) && st.ref.module.trim() === MOD && String(st.ref.title || '').trim() === o.name.trim()))));
          if (peers.length && !used) warn('动7', fA, r.say + '标了 exposed，可这个上下文里别的模块没有哪一步' + kind + '叫它。用它的一方已经不用了的，把 exposed 和树上讲谁来问的那一句拿掉；是给别的上下文用的，或者用它的那个模块还没有写到，不用改。');
        }
      }
      if ('in' in o && !Array.isArray(o.in)) err('动3', fA, r.say + '的 in 该是一个数组，每一项是 { name, note }。');
      arr(o.in).forEach((x, i) => { if (isObj(x)) unk(x, 'input', fA, r.say + '的第 ' + (i + 1) + ' 个输入'); });
      checkSteps(r);
      if (r.type === 'handlers') {
        const l = o.listen;
        if (l === undefined) err('动1', fA, r.say + '没有写 listen（它听哪个事件）。');
        else if (isObj(l)) {
          const om = otherModule(l);
          if ('topic' in l) err('动1', fA, r.say + '的 listen ' + OLD_TOPIC_REF);
          else if (!str(l.module) || !str(l.title)) err('动1', fA, r.say + '的 listen 没有写全。听别的模块的事件写成 { module: 哪个模块（别的上下文里的模块在名字后面的括号里带上它的上下文）或者外面的哪个系统, title: 那个事件的名字 }。');
          else if (l.module.trim() === MOD) err('动1', fA, r.say + '的 listen 指着「' + l.module + '」，那是这个模块自己。听这个模块自己的事件，listen 直接写它的号：应用层的（e-1）、领域核心的（de-1）都可以。');
          else if (om) {
            // 听这个上下文里一个写了文件夹的模块的事件：那边要有这个名字的事件，并且标了 exposed。那个模块可能还没有补上，只提醒
            const hit = namedIn(om.app.events, l.title) || namedIn(om.coreEvents, l.title);
            if (!hit) warn('动6', fA, r.say + '听的是模块「' + om.name + '」的事件「' + l.title + '」，那个模块的应用层和领域核心的事件里都没有这个名字的事件。名字要和那边的一字不差；那边还没有写这个事件的，交回时告诉指挥那个模块要补上。');
            else if (hit.exposed !== true) warn('动6', fA, r.say + '听的是模块「' + om.name + '」的事件 ' + hit.id + '「' + l.title + '」，那个事件没有标 exposed: true。给别的模块听的事件要标 exposed；交回时告诉指挥那个模块要补上。');
          } else { const miss = notOnMap(l); if (miss) warn('图8', fA, r.say + '听的是「' + l.module.trim() + '」的事件。这个上下文的全局图已经列了外面的系统（externals），里面没有「' + miss + '」，图上也没有这个名字的模块。它是外面的系统或者别的上下文的，在全局图的 externals 里加上它，画一条线连到这个模块；只是名字写得不一样的，改成一字不差。'); }
        } else if (!events.has(l)) err('动1', fA, r.say + '听的事件 ' + JSON.stringify(l) + ' 这个模块应用层的事件表和 答案/领域核心/事件.json 里都没有。听这个模块自己的事件写它的号；听别的模块的事件，listen 写成 { module, title }。');
      }
      if (r.type === 'scheduled-sys-jobs' && !str(o.at)) err('动1', fA, r.say + '没有写 at（什么时候做）。');
      if (r.type === 'commands' && !permOf(o) && o.exposed !== true) warn('动4', fA, r.say + '在' + PERM_SAY + '里没有一行（哪几个角色许做它），也没有标 exposed（只给别的模块调用）。');
      // 只对外提供的查询（标了 exposed）树上不用为它单立一句；对外提供的命令在这个模块的树上照样要有对着它的一句
      if (str(r.id) && !nodesOfFeat.has(r.id) && !(r.type === 'queries' && (o.exposed === true || [...featList, ...svcList].some(g => typed(g).some(x => x.s.kind === '用查询' && x.s.ref === r.id))))) err('动2', fA, r.say + '不对着树上的哪一句' + (r.type === 'queries' ? '，也没有被别的动作用到，也没有标 exposed（只对外提供）' : '') + '。mapping 的 goals 表里要有一个目的的 feature 指着它。' + (r.type === 'commands' && o.exposed === true ? '对外提供的命令在这个模块的树上照样有对着它的一句。' : ''));
    }
    for (const r of behList) {
      const b = r.b; const msay = '成员「' + r.m.name + '」';
      if (!str(b.name)) err('行1', fM, r.say + '没有名字。');
      if (b.kind === OLD_FORMULA.kind) err('行10', fM, r.say + '的 kind 还写着「' + OLD_FORMULA.kind + '」。公式并进了查询的行为：kind 改成「查询的行为」，号不变；调用它的步骤从「用公式」改成「调用行为」，mapping 里对着它的 action.kind 跟着改，树上那一句的 stop 开头改成「' + STOP.b + '」。');
      else if (!BKINDS.includes(b.kind)) err('行1', fM, r.say + '的 kind ' + (b.kind === undefined ? '没有写' : '写的是「' + b.kind + '」') + '。行为只有两种，照它改不改自己来分：修改的行为、查询的行为。');
      if (!Array.isArray(b.steps)) err('行1', fM, r.say + '的 steps 该是一个数组。');
      if ('in' in b && !Array.isArray(b.in)) err('行1', fM, r.say + '的 in 该是一个数组。');
      checkSteps(r);
      const ef = b.effects;
      if (ef !== undefined && !isObj(ef)) { err('行1', fM, r.say + '的 effects 该是一个对象：{ note, attrs, state, events }。'); continue; }
      if (ef) unk(ef, 'effects', fM, r.say + '的副作用');
      for (const a of arr((ef || {}).attrs)) if (!attrNames.has(r.m.name + '-' + a)) err('行2', fM, r.say + '的副作用里写的属性「' + a + '」，' + msay + '上没有。装着的东西里的属性写成「装着的-属性」。');
      for (const a of arr(b.reads)) if (!attrNames.has(r.m.name + '-' + a)) err('行2', fM, r.say + '读的属性「' + a + '」，' + msay + '上没有。');
      // 行为产生的事件是这个模块领域核心的事件（答案/领域核心/事件.json，号 de-N）：哪条命令调用了这个行为，就在自己的步骤里把它发出去
      const made = [];
      for (const e of arr((ef || {}).events)) {
        const ce = events.get(e);
        if (ce && ce.__core) { made.push(e); continue; }
        err('行3', fM, r.say + '的副作用里写它产生 ' + (ce ? ce.__say : '事件 ' + JSON.stringify(e) + '（答案/领域核心/事件.json 里没有）') + '。行为产生的事件写在这个模块的 答案/领域核心/事件.json 里，号是 de-1 这样的。' + (typeof e === 'string' && /^e-\d+$/.test(e) ? '这个号是应用层事件表里的写法：把那一项挪进 事件.json、换成 de 的号、拿掉 by，命令里发出它的那一步和听它的响应跟着换号。' : ''));
      }
      // 调用它的命令、响应、定时任务，没有把它产生的事件发出去的，提醒一句
      if (made.length) for (const f of featList) if (f.type !== 'queries' && behsCalledBy(f).has(r.id)) for (const e of made) if (!emitted(f).includes(e)) warn('行11', fA, f.say + '调用了 ' + r.say + '，这个行为产生 ' + EV(e) + '，可这里没有一步「发出事件」把它发出去。行为产生事件，调用它的命令把事件发出去；漏了这一步，听这个事件的响应在这一条路上就不会办。');
      if (b.kind === '查询的行为') {
        if (ef) err('行4', fM, r.say + '是查询的行为，不该有副作用（effects）。查询的行为不改自己，算出来的结果不存；要把结果记到属性上的，是一个修改的行为。');
        if (!calledHere.has(r.id)) err('行4', fM, r.say + '没有哪条命令、哪个行为、哪项领域服务调用它。查询的行为由命令、这个成员自己的另一个行为或者领域服务的一步「调用行为」来调用。');
        if (!str(b.returns) && !typed(r).some(x => x.s.kind === '规则的检查')) err('行8', fM, r.say + '既不回一个结果（没有写 returns），也没有一步规则的检查，它什么都没做。查询的行为要么算出一个结果回出去，要么判这件事这一次办不办得成、办不成的由一步规则的检查拦下，也可以两样都做。');
      }
      if (b.kind === '修改的行为' && !ef) warn('行6', fM, r.say + '是修改的行为，没有写副作用（effects：改了哪几个属性、状态从哪走到哪、产生的事件）。');
      if (b.kind === '修改的行为' && isObj(ef) && !arr(ef.attrs).length && !arr(ef.events).length && ef.state === undefined && !arr(ef.states).length && arr(b.steps).length && arr(b.steps).every(x => isObj(x) && x.kind === '规则的检查')) warn('行9', fM, r.say + '是修改的行为，可副作用是空的（attrs、events 都空，没有 state），步骤又全是规则的检查：它一栏都不改，该写成查询的行为（kind 写「查询的行为」，拿掉 effects，写上 reads；mapping 里对着它的 action.kind 跟着改，fact 写它读的那几栏）。');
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
      // 装着的东西的状态变化：states 一项 { of, from?, to }
      const sts = (ef || {}).states;
      if (sts !== undefined) {
        if (!Array.isArray(sts)) err('行5', fM, r.say + '的副作用里 states 该写成一列，一项 { of, from, to }：of 是' + msay + '装着的一样东西的名字。');
        else for (const x of sts) {
          if (!isObj(x) || !str(x.of)) { err('行5', fM, r.say + '的副作用里 states 的一项没有写 of（是装着的哪一样东西的状态）。一项写成 { of, from, to }；新建的没有 from。'); continue; }
          const ch = arr(r.m.children).find(c => isObj(c) && c.name === x.of);
          if (!ch) { err('行5', fM, r.say + '的副作用里 states 写的「' + x.of + '」，不是' + msay + '装着的东西（' + (arr(r.m.children).map(c => c && c.name).filter(Boolean).join('、') || '它没有装着的东西') + '）。' + msay + '自己的状态写在 state 里。'); continue; }
          const cv = new Set(arr(ch.attrs).filter(a => isObj(a) && a.class === '状态').flatMap(a => arr(a.values)));
          if (!cv.size) { err('行5', fM, r.say + '的副作用里写了「' + x.of + '」的状态怎么走，可「' + x.of + '」没有分类是状态、写了取值的那一栏。'); continue; }
          if (!('to' in x)) err('行5', fM, r.say + '的副作用里「' + x.of + '」的状态没有写 to（走到哪个状态）。');
          for (const k of ['from', 'to']) for (const v of many(x[k])) if (!cv.has(v)) err('行5', fM, r.say + '的副作用里「' + x.of + '」的状态的 ' + k + ' 写的「' + v + '」，不是它状态那一栏的取值（' + [...cv].join('、') + '）。');
        }
      }
    }
    if (s11.size) { const n = [...s11.values()].reduce((a, b) => a + b.length, 0);
      warn('步11', fA, '这个模块的命令里有 ' + n + ' 步规则的检查，一样的合在一起是 ' + s11.size + ' 种：' + [...s11].sort((a, b) => b[1].length - a[1].length).map(([k, ids]) => '「' + k + '」（' + (ids.length > 3 ? ids.slice(0, 3).join('、') + ' 等 ' + ids.length + ' 条' : ids.join('、')) + '）').join('、') + '。守业务约束的检查该在行为或者领域服务里；命令里只留不带业务规矩的一般检查（交来的号指着的东西在不在、数据全不全）。是一般检查的不用改。'); }
  });

  // ---------- 领域服务 ----------
  group('领域服务', () => {
    for (const r of svcList) {
      const d = r.b;
      if (!str(d.name)) err('服1', fS, r.say + '没有名字。');
      if (!Array.isArray(d.steps)) err('服1', fS, r.say + '的 steps 该是一个数组。');
      if ('in' in d && !Array.isArray(d.in)) err('服1', fS, r.say + '的 in 该是一个数组，每一项是 { name, note }：交给它的是什么：已有的成员，或者新建要带来的数据。');
      arr(d.in).forEach((x, i) => { if (isObj(x)) unk(x, 'input', fS, r.say + '的第 ' + (i + 1) + ' 个输入'); });
      const node = [...mg].filter(([, m]) => m.service === r.id).map(([g]) => nodes.get(g))[0];
      arr(d.steps).forEach((s, i) => {
        const n = i + 1; const here = stepSay(r, n);
        if (typeof s === 'string') { warn('服9', fS, here + '只是一句话，没有写种类。领域服务里的每一步都是这四种里的一种：' + SERVICE_STEP_KINDS.join('、') + '；要算出一个值的，写成一步「计算」。'); return; }
        if (!isObj(s)) { err('文3', fS, here + '不是一句话，也不是一个对象。'); return; }
        unk(s, 'step', fS, here);
        if (['外部查询', '外部命令', '发出事件'].includes(s.kind)) { err('服2', fS, here + '是「' + s.kind + '」。领域服务只管一个实例办不完的业务规则和算法：它不叫别的模块、不发事件、不保存，这些留在调用它的命令里：要看别的模块的数据，由命令先向那个模块查好，写进领域服务的 in 交给它。'); return; }
        if (s.kind === OLD_FORMULA.step) { err('行10', fS, here + '的种类还写着「' + OLD_FORMULA.step + '」。公式并进了查询的行为，这一步改成「调用行为」，ref 照旧写它的号。'); return; }
        if (!SERVICE_STEP_KINDS.includes(s.kind)) { err('服2', fS, here + '的种类' + (s.kind === undefined ? '没有写' : '「' + s.kind + '」不是定好的') + '。领域服务里的步骤只有四种：' + SERVICE_STEP_KINDS.join('、') + '。'); return; }
        const kidHas = pick => !!node && node.kids.some(pick);
        if (s.kind === '调用行为') {
          if (services.has(s.ref)) { if (node && !kidHas(k => (mg.get(k.id) || {}).service === s.ref)) err('服4', fS, here + '调用了 ' + DS(s.ref) + '，可 ' + G(node.id) + ' 下面没有对着它的那一句。'); }
          else {
            const b = behaviors.get(s.ref);
            if (!b) err('服2', fS, here + '调用的行为 ' + s.ref + ' 不存在。');
            else if (node && !kidHas(k => ((mg.get(k.id) || {}).action || {}).ref === s.ref)) err('服4', fS, here + '调用了 ' + b.say + '，可这项领域服务对着的 ' + G(node.id) + ' 下面，没有对着这个行为的子目的。领域服务里调用的每个行为（修改的、查询的都算），在那一句下面有它的一句。');
          }
        } else if (s.kind === '用查询') {
          if ((feats.get(s.ref) || {}).type === 'queries' && arr(feats.get(s.ref).o.steps).some((q) => isObj(q) && q.kind === '外部查询')) warn('服10', fS, here + '用的查询 ' + s.ref + ' 里有一步外部查询：领域服务绕了一道去问别的模块。要看别的模块的数据，由调用它的命令先查好，写进领域服务的 in 交给它。');
          if ((feats.get(s.ref) || {}).type !== 'queries') err('服2', fS, here + '用的查询 ' + s.ref + ' 不存在，或者它不是查询。领域服务用的查询要在这个模块的应用层（' + fA + '）里。');
        } else if (s.kind === '规则的检查') {
          if (!str(s.rule)) err('步6', fS, here + '是规则的检查，没有写 rule（规则的整句）。');
          if (!str(s.short)) err('步6', fS, here + '是规则的检查，没有写 short（十来个字的短话，写要成立的是什么，图上的框里用）。');
        } else if (s.kind === '计算') {
          if (!str(s.short)) err('服8', fS, here + '是一步计算，没有写 short（十来个字的短话，写算出的是什么，比如「这张单的住宿费上限」，图上的框里用）。');
          if (!str(s.rule)) err('服8', fS, here + '是一步计算，没有写 rule（照什么、怎么算的整句，比如「出差城市的每晚住宿标准乘以住的晚数」）。');
          if ('ref' in s) err('服8', fS, here + '是一步计算，写了 ref。计算是这项领域服务自己算的，不指着别处；要用一个成员上立好的查询的行为，种类写「调用行为」。');
          if ('error' in s) err('服8', fS, here + '是一步计算，写了 error。计算只算出一个值，不拦下；拿算出来的值去判、去拦，另写一步规则的检查。');
        }
        if ('from' in s) {
          if (!Array.isArray(s.from)) err('步7', fS, here + '的 from 该是一个数组，里面是前面步骤的序号，比如 [1, 2]。');
          else for (const k of s.from) if (!Number.isInteger(k) || k < 1 || k >= n) err('步7', fS, here + '的 from 里写的 ' + JSON.stringify(k) + ' 不对。from 只能指着它前面的步骤。');
        }
      });
    }
  });

  // ---------- 事件 ----------
  group('事件', () => {
    const listenedHere = id => featList.some(f => f.type === 'handlers' && f.o.listen === id);
    const checkExposed = (e, file) => {
      if ('exposed-to' in e) err('动5', file, e.__say + OLD_EXPOSED);
      if ('exposed' in e && e.exposed !== true) err('动5', file, e.__say + '的 exposed 写的是 ' + JSON.stringify(e.exposed) + '。给别的模块、别的上下文听的写 exposed: true；不给外面听的就不写这一栏。');
    };
    for (const e of doc.events) {
      if (!str(e.id)) continue;
      const say = e.__say;
      checkExposed(e, fA);
      // 别的模块的事件不在这里列：听它的响应在 listen 里用名字指着它
      if (isObj(e.by)) { err('事1', fA, say + '的 by 写成了一个对象。应用层的事件表里只放这个模块自己的命令查过、判断过才有的事件，by 写发出它的那条命令的号；别的模块、别的上下文的事件不在这里列，听它的响应在 listen 里写 { module, title }，把这一项拿掉。'); continue; }
      const senderIds = featList.filter(f => emitted(f).includes(e.id)).map(f => f.id);
      if (!many(e.by).length) err('事1', fA, say + '没有写 by。by 写发出它的那条命令的号' + (senderIds.length ? '，现在发出它的是 ' + senderIds.join('、') + '。' : '；现在也没有哪条命令里有一步「发出事件」把它发出去。'));
      for (const by of many(e.by)) {
        if (behaviors.has(by)) { err('事1', fA, say + '的 by 写的是 ' + BE(by) + '。by 写发出它的命令，不写行为：行为一做就有的事件写在 答案/领域核心/事件.json 里，由行为的副作用（effects.events）指着' + (senderIds.length ? '；发出它的是 ' + senderIds.map(FE).join('、') + '，by 该写它的号。' : '；现在还没有哪条命令里有一步「发出事件」把它发出去。')); continue; }
        if (!feats.has(by)) { err('事1', fA, say + '的 by 写的 ' + JSON.stringify(by) + ' 不存在。by 写发出它的那条命令的号。'); continue; }
        if (!emitted(feats.get(by)).includes(e.id)) err('事1', fA, say + '的 by 写的是' + FE(by) + '，可那条命令里没有一步「发出事件」把它发出去。');
      }
      if (!listenedHere(e.id) && e.exposed !== true) warn('事2', fA, say + '发出了，这个模块里没有响应听它，也没有标 exposed（给别的模块、别的上下文听）。');
    }
    // 领域核心的事件
    for (const e of coreEvents) {
      if (!str(e.id) || events.get(e.id) !== e) continue;
      const say = e.__say;
      checkExposed(e, fE);
      if (!str(e.name)) err('事5', fE, say + '没有名字。name 写成一件已经发生的事，比如「报销单已通过」。');
      if ('by' in e) err('事5', fE, say + '写了 by。领域核心的事件不写 by：它由行为产生（写在行为的副作用 effects.events 里），调用了那个行为的命令把它发出去。');
      if (!behList.some(b => arr((b.b.effects || {}).events).includes(e.id))) err('事5', fE, say + '没有哪个行为产生它（哪个行为的副作用 effects.events 里都没有它的号）。领域核心里只放行为一做就有的事件；命令查过、判断过才有的事件写在这个模块应用层（' + fA + '）的事件表里。');
      if (!listenedHere(e.id) && e.exposed !== true) warn('事2', fE, say + '没有这个模块里的响应听它，也没有标 exposed（给别的模块、别的上下文听）。');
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
          for (const b of behList) if (b.b.effects && changedAttrs(b).includes(a) && !/^新建/.test(b.b.effects.note || '')) err('约5', fP, say + '说不提供会破坏它的行为，可 ' + b.say + ' 会改「' + a + '」。');
        }
        continue;
      }
      if ('covers' in m) err('约9', fP, say + '是' + (m.way || '') + '的，却写了 covers。covers 是「不提供行为」那一种才写的；一条约束只有一种回答，两种都要的分成两条约束。');
      const rules = many(m.rule);
      if (!rules.length) err('约3', fP, say + '没有写 rule（守它的是哪条命令、哪个行为或者哪项领域服务的第几步）。');
      for (const ru of rules) {
        if (!isObj(ru)) { err('约9', fP, say + '是' + (m.way || '') + '的，rule 却写的是 ' + JSON.stringify(ru) + '。该写 { in: 命令、行为或者领域服务的号, step: 第几步 }。'); continue; }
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
        if (!rules.some(ru => isObj(ru) && ru.in === t.owner.id)) err('约8', fP, say + '指着的 ' + t.say + ' 写在 ' + t.owner.say + ' 上，不在回答这条约束的那条命令、那个行为或者那项领域服务上。');
        if (!many(t.t.guards).includes(cr.id)) err('约10', t.file, t.say + '在 mapping 里被 ' + cr.id + ' 指着，可它自己的 guards 里没有写这条约束。两边要对得上。');
      }
    }
    // 测试守的约束：命令、行为、领域服务上的测试都照这个模块的树和 mapping 认
    for (const t of testList) for (const g of many(t.t.guards)) {
      if (!cons.has(g)) { err('测2', t.file, t.say + '的 guards 写的约束 ' + g + ' 树上没有。'); continue; }
      if (!arr((mc.get(g) || {}).tests).includes(t.id)) err('约10', fP, t.say + '的 guards 写着它守 ' + g + '，可 mapping 里这条约束的 tests 没有列它。两边要对得上。');
    }
    // 规则的检查：守约束的、不守约束的。命令、行为、领域服务里的都查
    for (const r of [...featList, ...behList, ...svcList]) for (const { s, n } of typed(r)) if (s.kind === '规则的检查') {
      const file = fileOf(r);
      if (!str(s.error)) warn('步9', file, stepSay(r, n) + '「' + brief(s.short || s.rule) + '」是规则的检查，没有写 error（拦下时发出的那个错误的名字，一个名词短语，比如「报销单不是已提交」）。');
      // 守约束的检查可以带说明（拿什么来比、数从哪来），它为了什么就是那条约束；不守约束的要在说明里写为了什么
      if (guardSteps.has(r.id + '#' + n)) continue;
      if (!str(s.note)) warn('约12', file, stepSay(r, n) + '「' + brief(s.short || s.rule) + '」不守哪条约束，说明（note）里没有写它为了什么。不守约束的检查是我们设计的状态怎么走、谁能做、定做法时的决定，为了什么写在这一步的说明里。');
    }
  });

  // ---------- 路线：先后、分路、可选的一步、谁来办，都写在树上 ----------
  // 排在路线上的：flow 下面不是可选的子目的（路线的一步），和路线上一句 none 的目的下面不是可选的子目的。
  // 分路：排在路线上的一句 none 的目的，下面不算可选的一步、不算停在值上的、不算对着查询的行为的那几句（挂在 none 下面的查询的行为只由这个成员自己的行为调用），剩下两句以上的；剩下的那几句是它的几条路。
  // 只剩一句的不是分路，是一条线带着几句一直要成立的，不写 when。用一个动作的一步：写 feature 的一句，或者停在「一条查询办得成」的一句。
  const onRoute = (r) => { const p = r.parent; if (!p || r.n.optional === true) return false; const pa = adOf(p); return pa === 'flow' || (pa === 'none' && onRoute(p)); };
  const asideOfRoute = k => !k.kids.length && (stopKey(k) === 'v' || (stopKey(k) === 'b' && isQuery(behaviors.get(((mg.get(k.id) || {}).action || {}).ref))));
  const waysOf = (r) => r.kids.filter(k => k.n.optional !== true && !asideOfRoute(k));
  const isFork = (r) => adOf(r) === 'none' && onRoute(r) && waysOf(r).length >= 2;
  const isStep = (r) => (r.kids.length ? r.n.addressed === 'feature' : stopKey(r) === 'q');
  group('路线', () => {
    const stageNames = new Map(); // 事项 → 它下面几段的名字 → 号
    for (const r of order) {
      const n = r.n;
      if ('optional' in n && n.optional !== true) err('路6', fG, r.say + '的 optional 写的是 ' + JSON.stringify(n.optional) + '。可选的一步写 optional: true；不是可选的就不写这一栏。');
      if ('between' in n) {
        const b = n.between;
        const sibs = r.parent ? r.parent.kids.filter(k => k !== r && onRoute(k)).map(k => k.id) : [];
        if (n.optional !== true) err('路5', fG, r.say + '写了 between，可它不是可选的一步（没有写 optional: true）。between 只写在可选的一步上，说它插在路线的哪两步之间。');
        else if (!Array.isArray(b) || b.length !== 2) err('路5', fG, r.say + '的 between 该是两项的一列：[前一步的号, 后一步的号]。在最后一步以后才进来的，后一步写 null；在第一步之前进来的，前一步写 null。');
        else if (b[0] === null && b[1] === null) err('路5', fG, r.say + '的 between 两项都是 null。这一层里随时都可能进来的不写 between。');
        else for (const x of b) if (x !== null && !sibs.includes(x)) err('路5', fG, r.say + '的 between 里写的 ' + JSON.stringify(x) + ' 不是同一层路线上的一步。' + (sibs.length ? '这一层路线上的步是 ' + sibs.join('、') + '。' : '它挂着的那一层下面没有排在路线上的步。'));
      }
      if ('stage' in n) {
        if (n.stage !== true) err('路7', fG, r.say + '的 stage 写的是 ' + JSON.stringify(n.stage) + '。是一段的写 stage: true；不是一段的就不写这一栏。');
        else if (!r.parent || (r.parent.parent && r.parent.n.stage !== true)) err('路7', fG, r.say + '写了 stage，可它' + (r.parent ? '挂在 ' + r.parent.id + ' 下面，那一句既不是事项，也不是一段' : '自己就是事项') + '。段挂在事项下面，照先后排；段下面还可以有段。');
        if (n.stage === true && r.parent) {
          // 段的名字：页面、派活、进度上都念它，原来写「段一」「段二」的地方改写它
          let root = r; while (root.parent) root = root.parent;
          if (!str(n.name)) warn('树10', fG, r.say + '是一段，没有写名字（name）。用两到六个字说这一段办成的那件事，比如「填单提交」「审核」「付款」。');
          else {
            if (n.name.trim().length > 8) warn('树10', fG, r.say + '这一段的名字「' + n.name + '」超过八个字。段的名字是两到六个字的短名字，整句写在 desc 里。');
            const seenNames = stageNames.get(root) || stageNames.set(root, new Map()).get(root);
            if (seenNames.has(n.name.trim())) warn('树10', fG, r.say + '和 ' + seenNames.get(n.name.trim()) + ' 都叫「' + n.name.trim() + '」。同一个事项下面几段的名字不重，页面上靠它分出是哪一段。');
            else seenNames.set(n.name.trim(), r.id);
          }
        }
      }
      if (r.parent && isFork(r.parent) && waysOf(r.parent).includes(r) && !str(n.when)) err('路4', fG, r.say + '是分路 ' + r.parent.id + ' 下面的一条路，没有写 when（走这条路的情形）。');
      if (!isStep(r)) continue;
      const f = feats.get((mg.get(r.id) || {}).feature); if (!f) continue;
      const route = onRoute(r), opt = n.optional === true, where = route ? '排在路线上' : opt ? '是可选的一步' : '';
      if (f.type === 'handlers' || f.type === 'scheduled-sys-jobs') {
        if (route && f.type === 'handlers' && !isObj(f.o.listen)) err('路3', fG, r.say + '排在路线上，用的 ' + f.say + ' 听的是这个模块自己的事件。路线只排有人办的步骤和听这个模块以外的事件的响应（listen 写成 { module, title }：别的模块的、别的上下文的、外面的系统的）；一步做完以后系统接着办的响应挂在那一步下面，不排进路线。');
        continue;
      }
      const row = permOf(f.o), who = row || [];
      if (!row && f.o.exposed === true) { if ('who' in n) err('路2', fG, r.say + '写了 who，可它用的 ' + f.say + ' 是只给别的模块调用的（标了 exposed，' + PERM_SAY + '里没有它那一行），不算这个模块里哪个角色的事，不写 who。'); continue; }
      const nw = whoList(n.who), HOW = 'who 写照规矩由谁来办：通常写一个角色；同一步有几个角色各办各的，写成一列。';
      if ('who' in n && !str(n.who) && !Array.isArray(n.who)) err('路1', fG, r.say + '的 who 写的是 ' + JSON.stringify(n.who) + '。' + HOW);
      else if (Array.isArray(n.who) && !n.who.length) err('路1', fG, r.say + '的 who 是空的一列。' + HOW + '写成一列的至少写一个角色。');
      else if (Array.isArray(n.who) && n.who.some(x => !str(x))) err('路1', fG, r.say + '的 who 写的是 ' + JSON.stringify(n.who) + '，一列里的每一项都要是一个角色的名字。');
      else if (Array.isArray(n.who) && new Set(n.who).size !== n.who.length) err('路1', fG, r.say + '的 who 写的是 ' + JSON.stringify(n.who) + '，同一个角色写了不止一次。');
      else if (nw.some(x => !who.includes(x))) { for (const x of nw) if (!who.includes(x)) err('路1', fG, r.say + '写的是「' + x + '」来办，可 ' + (row ? PERM_SAY + '里 ' + f.say + ' 那一行许的角色是 ' + (who.join('、') || '空的') : PERM_SAY + '里没有 ' + f.say + ' 这一行') + '。树上的 who 是照规矩通常由谁来办，写的每一个角色都要在权限表里许做这条' + TYPE_NAME[f.type] + '的角色里；要多许一个角色，改权限表那一行，不改树。'); }
      else if (where && !nw.length) err('路1', fG, r.say + where + '，用了 ' + f.say + '，没有写 who（照规矩由谁来办：通常写一个角色，同一步有几个角色各办各的写成一列）。');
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
        // 逐行对照的一张表：cols 是各列的名字，rows 一行一列，一行里的格数和 cols 一样多；第一列写是哪一种，不重复；这一栏有 values 时第一列写的要是 values 里的
        if ('table' in a) {
          const t = a.table, cols = isObj(t) ? t.cols : null, rows = isObj(t) ? t.rows : null;
          if (!isObj(t) || !Array.isArray(cols) || cols.length < 2 || !cols.every(str) || !Array.isArray(rows) || !rows.length) err('成11', fM, say + '的 table 写得不对。逐行对照的一张表写成 { cols: [各列的名字，至少两列], rows: [[一行的各格], …] }，第一列写是哪一种。');
          else {
            const seen = new Set();
            rows.forEach((r, i) => {
              if (!Array.isArray(r) || r.length !== cols.length || !r.every(x => typeof x === 'string')) { err('成11', fM, say + '的 table 第 ' + (i + 1) + ' 行不是 ' + cols.length + ' 格文字。一行的格数和 cols 一样多，没有的一格写空的 ""。'); return; }
              const k = r[0].trim();
              if (!k) err('成11', fM, say + '的 table 第 ' + (i + 1) + ' 行第一格是空的。第一列写这一行是哪一种。');
              else if (seen.has(k)) err('成11', fM, say + '的 table 里「' + k + '」有两行。一种只写一行。');
              else if (Array.isArray(a.values) && a.values.length && !a.values.includes(k)) err('成11', fM, say + '的 table 第 ' + (i + 1) + ' 行写的「' + k + '」不在这一栏的 values 里。');
              seen.add(k);
            });
            for (const v of arr(a.values)) if (str(v) && !seen.has(v.trim())) warn('成13', fM, say + '的 values 里的「' + v + '」在 table 里没有一行。');
          }
        }
        if (a.class === '外部成员索引' && 'many' in a && a.many !== true) err('成9', fM, say + '的 many 写的是 ' + JSON.stringify(a.many) + '。这一栏记着几个别处的东西的写 many: true，只记一个的就不写。');
        if ('kernel' in a) {
          if (!str(a.kernel)) err('成12', fM, say + '的 kernel 写的是 ' + JSON.stringify(a.kernel) + '。kernel 写共享内核里一个概念的名字，比如「金额」；这一栏的值不是共享内核里的概念就不写。');
          else if (!CX.kernel.concepts.some(c => c.name === a.kernel)) err('成12', fM, say + '的 kernel 写的是「' + a.kernel + '」，共享内核的概念文件（业务/' + fK + '）' + (CX.kernel.exists ? '的 concepts 里没有这个概念' : '还没有') + '。概念的名字要和那边的一字不差；它是一个有状态、有人管着的成员的，不写 kernel，这一栏的分类写外部成员索引、用 to 指着它。');
        }
        if (a.class === '外部成员索引' && !('to' in a)) warn('成5', fM, say + '是外部成员索引，没有写 to（它指着谁）。这个模块里另一个根成员写 { member }，别的模块、别的上下文、外面的系统的写 { module, title }。');
        if (a.class !== '外部成员索引' && 'to' in a && CLASSES.includes(a.class)) warn('成5', fM, say + '的分类是「' + a.class + '」，却写了 to。指着别的根成员或者别的模块的数据的，分类是外部成员索引。');
        if ('to' in a) {
          const to = a.to;
          if (!isObj(to)) { err('成4', fM, say + '的 to 该是一个对象：这个模块里的另一个根成员写 { member }，别的模块、别的上下文、外面的系统的写 { module, title }。'); return; }
          for (const k of Object.keys(to)) if (!['module', 'title', 'member', 'inner', 'topic'].includes(k)) warn('文5', fM, say + '的 to 里有一个不认识的键「' + k + '」。');
          if ('topic' in to) err('成4', fM, say + '的 to ' + OLD_TOPIC_REF);
          else if (to.module !== undefined || to.title !== undefined) {
            const om = otherModule(to);
            if (!str(to.module) || !str(to.title)) err('成4', fM, say + '的 to 指着别的模块、别的上下文、外面的系统的东西，要把 module（哪个模块，别的上下文里的模块在名字后面的括号里带上它的上下文，外面的系统写那个系统的名字）和 title（那个成员或者那样东西的名字）都写上。');
            else if (to.member !== undefined) err('成4', fM, say + '的 to 又写了 module 又写了 member。指着别的模块、别的上下文、外面的系统的写 { module, title }，指着这个模块里的根成员写 { member }，只写一种。');
            else if (to.module.trim() === MOD) err('成4', fM, say + '的 to 指着「' + to.module + '」，那是这个模块自己。这个模块里的另一个根成员写 { member: 「' + to.title + '」 }。');
            else if (om && !om.members.some(x => str(x.name) && x.name.trim() === to.title.trim())) err('成4', fM, say + '的 to 指着模块「' + om.name + '」的成员「' + to.title + '」，那个模块的领域核心里没有这个成员（那边有：' + (om.members.map(x => x.name).filter(str).join('、') || '一个也没有') + '）。名字要和那边的一字不差。');
            else { const miss = notOnMap(to); if (miss) warn('图8', fM, say + '的 to 指着「' + to.module.trim() + '」。这个上下文的全局图已经列了外面的系统（externals），里面没有「' + miss + '」，图上也没有这个名字的模块。它是外面的系统或者别的上下文的，在全局图的 externals 里加上它，画一条线连到这个模块；只是名字写得不一样的，改成一字不差。'); }
          } else if (!str(to.member)) err('成4', fM, say + '的 to 没有写指着谁。');
          else {
            const tm = members.get(to.member), home = (memberHomes.get(to.member) || []).find(x => x !== MOD);
            if (!tm) err('成4', fM, say + '的 to 指着的成员「' + to.member + '」这个模块里没有。{ member } 只指这个模块里的另一个根成员' + (home ? '；「' + to.member + '」是模块「' + home + '」的成员，写成 { module: 「' + home + '」, title: 「' + to.member + '」 }。' : '，聚合外面只指根成员；别的模块、别的上下文、外面的系统的写 { module, title }。'));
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
    const one = '一条待定只指一样：指一句目的写 { goal }，指一条约束写 { constraint }，指一个属性写 { attr: "成员-属性" }，指一步写 { in, step }，指一整样动作写 { in }，指一个成员写 { member }，指业务方案里的一个动作写 { action }。';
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
      aboutOf(a, say);
    });
    doc.later.forEach((a, i) => {
      const say = '以后再想的 ' + (str(a.id) ? a.id : '第 ' + (i + 1) + ' 条') + '「' + brief(a.say, 20) + '」';
      unk(a, 'later', fQ, say);
      if (!str(a.id)) err('待8', fQ, say + '没有号。以后再想的号是 later-1 这样的。');
      else { if (!/^later-\d+$/.test(a.id)) err('待8', fQ, say + '的号写法不对。以后再想的号是 later-1 这样的。'); claim(a.id, say, fQ); }
      if (!LATER_LAYERS.includes(a.layer)) err('待8', fQ, say + '的 layer 写的是 ' + JSON.stringify(a.layer) + '。以后再想的只写' + LATER_LAYERS.join('、') + '里的一个：主线和它的出错处理当轮就做，不记在这里。');
      if (!str(a.say)) err('待8', fQ, say + '没有写是什么事（say）。写一句完整的话，让没看过别处的人读得懂。');
      if ('source' in a && !str(a.source)) err('待8', fQ, say + '的 source 不是一句话。原料里明写着的才写这一栏，写它的出处。');
      aboutOf(a, say);
    });
    function aboutOf(a, say) {
      if (!('about' in a)) return;
      const b = a.about;
      if (!isObj(b)) { err('待2', fQ, say + '的 about 不是一个对象。' + one); return; }
      for (const k of Object.keys(b)) if (!KEYS.about.includes(k)) warn('文5', fQ, say + '的 about 里有一个不认识的键「' + k + '」。about 里只认 ' + KEYS.about.join('、') + '。');
      const kinds = ['goal', 'constraint', 'attr', 'in', 'member', 'action'].filter(k => k in b);
      if (kinds.length !== 1) { err('待2', fQ, say + '的 about ' + (kinds.length ? '同时写了 ' + kinds.join('、') : '里什么都没有指') + '。' + one + '不问具体哪一样的，不写 about。'); return; }
      if ('step' in b && !('in' in b)) err('待2', fQ, say + '的 about 写了 step，却没有写 in。指一步要写它在哪个命令、查询、响应、定时任务、行为或者领域服务里。');
      if ('goal' in b && !nodes.has(b.goal)) err('待2', fQ, say + '指着的目的 ' + b.goal + ' 树上没有。');
      if ('constraint' in b && !cons.has(b.constraint)) err('待2', fQ, say + '指着的约束 ' + b.constraint + ' 树上没有。');
      if ('attr' in b && !attrNames.has(b.attr)) err('待2', fQ, say + '指着的属性「' + b.attr + '」成员上没有。属性写成「成员-属性」，装着的东西里的写成「成员-装着的-属性」。');
      if ('member' in b && !members.has(b.member)) err('待2', fQ, say + '指着的成员「' + b.member + '」没有。');
      if ('action' in b && !actions.has(b.action)) err('待2', fQ, say + '指着的动作 ' + b.action + ' 业务方案里没有。');
      if ('in' in b) {
        const r = feats.get(b.in) || behaviors.get(b.in) || services.get(b.in);
        if (!r) err('待2', fQ, say + '指着的 ' + b.in + ' 没有。in 写命令、查询、响应、定时任务、行为或者领域服务的号。');
        else if ('step' in b) {
          const n = arr((r.o || r.b).steps).length;
          if (!Number.isInteger(b.step) || b.step < 1 || b.step > n) err('待2', fQ, say + '指着 ' + r.say + '的第 ' + JSON.stringify(b.step) + ' 步，它一共只有 ' + n + ' 步。');
        }
      }
    }
    // 哪里都不再写 doubt
    const scan = (x, file, where, unit) => {
      if (Array.isArray(x)) x.forEach((y, i) => scan(y, file, isObj(y) && (y.id || y.name || y.title) ? '「' + (y.id || y.name || y.title) + (y.id && (y.name || y.desc) ? ' ' + brief(y.name || y.desc, 16) : '') + '」' : where + '第 ' + (i + 1) + ' ' + (unit || '项')));
      else if (isObj(x)) for (const k of Object.keys(x)) { if (k === '__say') continue; if (k === 'doubt') err('待3', file, where.trim() + '上写了 doubt。疑点不再写在这里：挪到 待定.json 里写成一条，写成问句，用 about 指着它问的这一样。'); else scan(x[k], file, where, k === 'steps' ? '步' : undefined); }
    };
    for (const k of Object.keys(doc)) if (k !== 'asks' && k !== 'later') scan(doc[k], F(k), k + ' ');
    scan(coreEvents, fE, 'events ');
  });

  // ---------- 出处只在问题那一边 ----------
  group('出处', () => {
    const scan = (x, file, where) => {
      if (Array.isArray(x)) x.forEach((y, i) => scan(y, file, where + (isObj(y) && (y.id || y.name || y.title) ? '「' + (y.id || y.name || y.title) + '」' : '第 ' + (i + 1) + ' 项')));
      else if (isObj(x)) for (const k of Object.keys(x)) { if (k === '__say') continue; if (k === 'source') err('出1', file, where.trim() + '上写了 source。出处只写在问题那一边（目的和约束上）；答案靠 mapping 找到问题，找到来由。'); else scan(x[k], file, where + (Array.isArray(x[k]) ? ' 的 ' + k + ' ' : '')); }
    };
    for (const k of Object.keys(doc)) if (k !== 'goals' && k !== 'later') { if (k === 'source') err('出1', F(k), '顶层写了 source。'); scan(doc[k], F(k), k + ' '); }
    scan(coreEvents, fE, 'events ');
  });

  // ---------- 留言：人在页面上指着一处留的话，这个模块的 问题/留言.json，可以没有 ----------
  group('留言', () => {
    const fC = mq('留言.json'), p = path.join(M.q, '留言.json');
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
      if (b.module === true) return; // 指的是整个模块
      if ('topic' in b) { warn('留2', fC, say + '的 about 还写着 topic，那是去掉主题以前的写法：指整个模块的写 { module: true }。'); return; }
      let gone = '';
      if ('goal' in b && !nodes.has(b.goal)) gone = '目的 ' + b.goal;
      else if ('constraint' in b && !cons.has(b.constraint)) gone = '约束 ' + b.constraint;
      else if ('attr' in b && !attrNames.has(b.attr)) gone = '属性「' + b.attr + '」';
      else if ('member' in b && !members.has(b.member)) gone = '成员「' + b.member + '」';
      else if ('in' in b) { const r = feats.get(b.in) || behaviors.get(b.in) || services.get(b.in); if (!r) gone = b.in; else if ('step' in b && !(Number.isInteger(b.step) && b.step >= 1 && b.step <= arr((r.o || r.b).steps).length)) gone = r.say + '的第 ' + JSON.stringify(b.step) + ' 步'; }
      else if (!['goal', 'constraint', 'attr', 'member', 'in'].some(k => k in b)) gone = '（about 里没有写指着哪一样；指整个模块的写 { module: true }）';
      if (gone) warn('留2', fC, say + '指着的' + gone + '现在找不到了。留言留着；它说的事办了没有，看它的 done。');
    });
  });

  // ---------- 模块.json 的 intro：每个人来这里做什么、模块的职责 ----------
  {
    const intro = doc.intro;
    if ('intro' in doc && !isObj(intro)) warn('文6', fT, 'intro 该是一个对象：{ roles, duty }。');
    if (isObj(intro)) {
      for (const k of ['roles', 'duty']) if (!(k in intro)) warn('文6', fT, 'intro 里没有写 ' + k + (k === 'duty' ? '（管什么、不管什么，一条一句；不管的那一句后面带上它归哪个模块）' : '（每个人来这里做什么，一个角色一项 { who, says }）') + '。');
      if ('duty' in intro && (!Array.isArray(intro.duty) || intro.duty.some(x => !str(x)))) warn('文6', fT, 'intro 的 duty 该是一列话，一条一句：管什么、不管什么。');
      if ('roles' in intro) {
        if (!Array.isArray(intro.roles)) warn('文6', fT, 'intro 的 roles 该是一个数组，一个角色一项 { who, says }。');
        else {
          const whos = new Set(order.flatMap(r => whoList(r.n.who)));
          intro.roles.forEach((x, i) => {
            const say = 'intro 的 roles 第 ' + (i + 1) + ' 项';
            if (!isObj(x) || !str(x.who) || !str(x.says)) warn('文6', fT, say + '要写 who（哪个角色）和 says（对他说他来这里做什么）。');
            else if (!whos.has(x.who)) warn('文6', fT, say + '写的是「' + x.who + '」，树上没有哪一句写这个角色来办。');
          });
        }
      }
    }
  }

  // ---------- 全局图上的这个模块：文件夹的名字是图上的一个 id ----------
  group('全局图上的这个模块', () => {
    if (!isObj(CX.map.json) || !Array.isArray(CX.map.json.modules)) return; // 全局图没有、读不出、形状不对的，由系统这一级报
    const me = CX.map.modules.find(x => x.id === MOD);
    if (!me) { err('图3', fMap, '模块文件夹「' + MOD + '」不是全局图 modules 里的一个 id（图上有：' + (CX.map.modules.map(x => x.id).filter(str).join('、') || '一个也没有') + '）。模块文件夹的名字就是模块的名字，要和全局图上它的 id 一字不差：在全局图上加上这个模块，或者把文件夹改成图上的名字。'); return; }
  });

  // ---------- 每个行为、每项领域服务：这个模块的树上有没有对着它的一句，有没有哪一步调用它 ----------
  group('每个行为、每项领域服务', () => {
    const answeredB = new Set(), answeredS = new Set();
    for (const m of doc.mapping.goals) { if (isObj(m.action) && str(m.action.ref)) answeredB.add(m.action.ref); if (str(m.service)) answeredS.add(m.service); }
    for (const r of behList) if (str(r.id) && !answeredB.has(r.id)) err('答10', fM, r.say + '不对着这个模块树上的任何一句。每个行为（修改的、查询的）在 mapping 里都要有目的指着它；用 node tools/answers.js 看它现在回答着哪些句子。');
    for (const r of svcList) {
      if (!str(r.id)) continue;
      if (!answeredS.has(r.id)) err('服3', fS, r.say + '不对着这个模块树上的任何一句。每项领域服务对着一句领域服务回答的目的（addressed 写 service），mapping 里那一句写 service 指着它。');
      if (!calledHere.has(r.id)) warn('服6', fS, r.say + '没有这个模块的哪条命令（或者别的领域服务）的一步调用它。领域核心的动作不外露，由应用层的一个动作包着去调用。');
    }
  });

  // ---------- 数 ----------
  const sentences = new Set(consList.map(c => c.c.desc));
  const counts = {
    目的: order.length, 约束的句子: sentences.size, 约束的处数: consList.length,
    命令: doc.commands.length, 查询: doc.queries.length, 响应: doc.handlers.length, 定时任务: doc['scheduled-sys-jobs'].length,
    成员: doc.members.length, 领域服务: svcList.length, 行为: behList.filter(r => r.b.kind !== '查询的行为').length, 查询的行为: behList.filter(r => r.b.kind === '查询的行为').length,
    事件: doc.events.length, 测试: testList.length, 待定: doc.asks.length, 答了的待定: doc.asks.filter(a => str(a.answer)).length,
  };
  if (mode === 'all') systemChecks();
  return { counts, errs, warns };
}

function report(dir) {
  const { counts, errs, warns } = check(dir);
  const out = [];
  out.push('核对的文件夹：' + dir);
  if (counts) out.push('数：目的 ' + counts.目的 + '；约束 ' + counts.约束的句子 + ' 句 ' + counts.约束的处数 + ' 处；命令 ' + counts.命令 + '；查询 ' + counts.查询 + '；响应 ' + counts.响应 + '；定时任务 ' + counts.定时任务 + '；成员 ' + counts.成员 + '；领域服务 ' + counts.领域服务 + '；修改的行为 ' + counts.行为 + '；查询的行为 ' + counts.查询的行为 + '；事件 ' + counts.事件 + '；测试 ' + counts.测试 + '；待定 ' + counts.待定 + ' 条' + (counts.答了的待定 ? '（答了 ' + counts.答了的待定 + ' 条）' : ''));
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
  if (!arg) { console.error('用法：node tools/check-module.js <上下文/<名>/业务/模块/<模块> 的文件夹>'); process.exit(2); }
  const r = report(path.resolve(arg));
  console.log(r.text);
  process.exit(r.errs.length ? 1 : 0);
}
