// 给 document 装个假的，把页面脚本跑一遍；按缩放、按一个「等你答」的按钮、展开收起进度、切到「所有项目」、把 now 清空再 render 几次；报错就说明页面会白板
// 前半用页面里写死的样例（照报销编）；后半换成工作台注入的数据重跑：照数据约定手写的一份，和 lib/project.js 照样板算出来的一份
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(`${__dirname}/小样.html`, 'utf8');
const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const els = {};
const el = (id) => (els[id] ??= { innerHTML: '', handlers: {}, dataset: {}, className: '', addEventListener(k, f) { this.handlers[k] = f } });
global.Shell = require('../../lib/shell.js').Shell;   // 框架：顶栏、左边栏
global.document = { getElementById: el, querySelector: el, addEventListener() {} };
global.window = { addEventListener() {} };
const T = eval(script + '\n;({ SCENE, PROGRESS })');   // 脚本里的 const 出不了 eval，末尾把现场数据、进度带出来给用例改
const main = () => els.main.innerHTML, navHtml = () => els.nav.innerHTML, top = () => els.topbar.innerHTML;
const count = (re) => (main().match(re) || []).length;
const click = (target) => els.main.handlers.click({ target });
// 点进度里的一行：页面找 tr[data-it]
const clickItem = (key) => click({ closest: (sel) => sel === 'tr[data-it]' ? { dataset: { it: key } } : null });
// 点左边栏最上面「所有项目」那一行：框架找 .cx.proj[data-act]
const clickTop = () => els.nav.handlers.click({ target: { closest: (sel) => sel === '.cx.proj[data-act]' ? { dataset: { act: 'projects' } } : null }, preventDefault() {} });
const clickCx = (cx) => els.nav.handlers.click({ target: { closest: (sel) => sel === '.cx[data-cx]' ? { dataset: { cx } } : null } });
const before = (a, b) => main().indexOf(a) >= 0 && main().indexOf(a) < main().indexOf(b);
const between = (a, b) => { const i = main().indexOf(a), j = main().indexOf(b, i + 1); return i >= 0 && j > i ? main().slice(i, j) : '' };
const cases = [
  ['角色已经照做了、人没有讲过的（did）：单排一组，写「定了」，只有「同意」「另说」两个按钮，不混在要答的里；点了同意就收掉', () => {
    T.SCENE.waiting.push({ id: 'q-9', role: '业务建模', context: '报销系统', did: true, q: '报销单退回以后，原来的附件留着，不用重新传', why: '原料没有说；重新传一遍申请人最容易抱怨。另一种是退回就清空。' }); render();
    const part = main().slice(main().indexOf('<div class="dids">'));
    Shell.show('报销系统'); render();
    const ok0 = main().includes('3 个，角色各写了偏向哪个，按一下就是答了；另有 1 条角色已经照做了、等你看一眼，排在下面') && navHtml().includes('2 等你答') && !navHtml().includes('3 等你答');
    const ok1 = ok0 && part.includes('角色已经照做了，等你看一眼（1 条）') && part.includes('<div class="ask did" data-q="q-9">') && part.includes(' 定了 ') && part.includes('data-ans="同意">同意</button><button class="act" data-ans="__other">另说</button>') && !part.includes('照偏向') && !main().slice(0, main().indexOf('<div class="dids">')).includes('原来的附件留着');
    click({ closest: (sel) => sel === 'button[data-ans]' ? { dataset: { ans: '同意' }, closest: () => ({ dataset: { q: 'q-9' } }) } : null });
    const ok2 = !main().includes('<div class="dids">');
    T.SCENE.waiting.pop(); render(); return ok1 && ok2 }],
  ['顶栏是四页：总览、业务、界面、架构与代码，没有项目管理', () => top().includes('<span class="on">总览</span><span>业务</span><span>界面</span><span>架构与代码</span>') && !top().includes('项目管理')],
  ['「等你答」里问题留在各页的：业务、界面各一行（单开链接是占位）', () => main().includes('<a class="onpage" href="#"><span class="pg">业务</span><span class="n">3</span><span class="t">条待答</span><span class="go">去答 ›</span></a><a class="onpage" href="#"><span class="pg">界面</span><span class="n">2</span><span class="t">条待答</span><span class="go">去答 ›</span></a>')],
  ['「现在」三张卡：为哪一件活写念出来的样子，键小字作佐证；没有起止、没有截止', () => count(/class="now"/g) === 3
    && main().includes('<i>为 </i><b>费用报销 › 费用报销的提交与支付 › 审核</b> <span class="ref">报销系统/r1/g-1.2</span>')
    && main().includes('<i>为 </i><b>部门预算</b> <span class="ref">报销系统/r2</span>')
    && main().includes('<i>为 </i><b>通知 › 审核结果通知申请人</b> <span class="ref">消息通知/n1/g-1</span>')
    && main().includes('照审核那一段出小样') && main().includes('60 分钟') && main().includes('25 分钟') && main().includes('上下文/报销系统/界面/r1/g-1.2.json')
    && !/还差 \d+ 天/.test(main()) && !main().includes('第一期') && !main().includes(' 到 ')],
  ['「现在」卡：读、写的文件和停在哪默认收着，点「派工书」那一行展开这一张，再点收起；别的卡不动', () => {
    const k = (main().match(/data-now="([^"]+)"/) || [])[1]
    const tog = () => click({ closest: (sel) => sel === '[data-now]' ? { dataset: { now: k } } : null })
    const shut = count(/class="more"/g) === 3 && count(/class="more open"/g) === 0 && count(/<i class="car">▸<\/i><b>派工书<\/b>/g) === 3
    tog(); const one = count(/class="more open"/g) === 1 && count(/class="more"/g) === 2 && main().includes('data-now="' + k + '" title="点了收起"><span><i class="car">▾</i>')
    tog(); return shut && one && count(/class="more open"/g) === 0 }],
  ['「现在」卡：段的活画它的四个阶段，在做的那一个标黄、写谁在干；界面的提示带小样定了几屏', () => {
    const card = between('照审核那一段出小样', '停在 ')
    return card.includes('class="sg done" title="业务：做完">业务 ✓</span>') && card.includes('class="sg doing" title="界面：在做，小样 0 / 2 屏定下，UI 设计在干">界面 ●</span>') && card.includes('class="sg todo" title="编码：没到">编码 ○</span>') && card.includes('<span class="role UI设计">UI 设计</span> 在干界面')
  }],
  ['「现在」卡：主题的活（架构起名）不画四个阶段；只列了的业务事项，业务建模在往下写，业务在做、别的没到', () => {
    const arch = between('部门预算」的目标代码结构起英文名', '停在 '), biz = between('往下写业务事项「审核结果通知申请人」</div>', '停在 ')
    return !arch.includes('到哪了') && biz.includes('class="sg doing" title="业务：在做，业务建模在干">业务 ●</span>') && biz.includes('class="sg todo" title="架构：没到">架构 ○</span>')
  }],
  ['「现在」按 since 先后排', () => { if (!before('照审核那一段出小样', '往下写业务事项「审核结果通知申请人」</div>')) return false; T.SCENE.now.reverse(); render(); const ok = before('照审核那一段出小样', '往下写业务事项「审核结果通知申请人」</div>') && T.SCENE.now[0].role === '业务建模'; T.SCENE.now.reverse(); render(); return ok }],
  ['左边栏最上面一行「所有项目」，带项目个数', () => navHtml().startsWith('<a class="cx proj" href="#%E6%89%80%E6%9C%89%E9%A1%B9%E7%9B%AE" data-act="projects">所有项目<small>2 个项目</small></a>')],
  ['左边栏按上下文：在干的一人一行写在做哪一步，几个等你答，定了做的段做完几个', () => { Shell.show('报销系统'); render(); return navHtml().includes('data-cx="报销系统"') && navHtml().includes('2 等你答') && navHtml().includes('▸</span>消息通知') && navHtml().includes('定了做的 <b>1</b> / 5 段做完') && navHtml().includes('在干</b> 照审核那一段出小样') && navHtml().includes('在干</b> 给模块「部门预算」') && !navHtml().includes('往下写业务事项') && (navHtml().match(/在干<\/b>/g) || []).length === 2 && !navHtml().includes('当期') }],
  ['左边栏展开消息通知：定了做的业务事项还只列了、没有段', () => { Shell.show('消息通知'); render(); return navHtml().includes('▾</span>消息通知') && navHtml().includes('在干</b> 往下写业务事项「审核结果通知申请人」') && navHtml().includes('<div class="tn none">还没有定了做的段</div>') && (navHtml().match(/在干<\/b>/g) || []).length === 3 && navHtml().includes('消息通知<small>1 等你答</small>') && navHtml().includes('<b>1 个</b>等你答') }],
  ['泳道：五个角色加「你」，没有项目管理；今天没出现别的角色名，不画「别的」', () => ['业务建模', '架构', 'UI 设计', '软件工程师', '指挥', '你'].every((r) => main().includes(`>${r}</text>`)) && !main().includes('>项目管理</text>') && !main().includes('>别的</text>')
    && before('>指挥</text>', '>你</text>')],
  ['泳道：派出到交回一段条，提示里念出那一件活；你按的定下、指挥记的做完各一个绿菱形', () => count(/class="trip"/g) === 7 && count(/class="trip mark"/g) === 2
    && main().includes('12:10 定下 费用报销 › 费用报销的提交与支付 › 填单提交：填单提交 › 填写报销单') && main().includes('15:00 做完 费用报销 › 费用报销的提交与支付 › 填单提交：填单提交那一段')
    && main().includes('15:20–还在跑（1 小时 0 分）费用报销 › 费用报销的提交与支付 › 审核：照审核那一段出小样') && main().includes('部门预算：给模块「部门预算」起英文名')
    && count(/<rect class="live"/g) === 6 && main().includes('UI 设计 已 1 小时 0 分　架构 已 40 分钟　业务建模 已 25 分钟') && main().includes('fill:var(--red)"><title>业务建模 问，已等 20 分钟') && main().includes('>10:00</text>') && main().includes('class="act sm on" data-z="0"')],
  ['老日志里角色还叫「业务」的：和「业务建模」排在同一道、同一种颜色，流水里写新名字', () => T.SCENE.today[3].role === '业务建模' && T.SCENE.today[4].role === '业务建模' && !main().includes('>业务</text>') && !main().includes('class="role 业务"') && main().includes('class="role 业务建模">业务建模</span>') && count(/style="fill:var\(--c1l\)"\/><\/g>/g) === 3],
  ['缩放 1 小时', () => { click({ closest: (sel) => sel === 'button[data-z]' ? { dataset: { z: '60' } } : null }); const ok = main().includes('class="act sm on" data-z="60"') && count(/class="trip"/g) === 3 && !main().includes('>10:00</text>') && main().includes('>15:30</text>'); click({ closest: (sel) => sel === 'button[data-z]' ? { dataset: { z: '0' } } : null }); return ok }],
  ['老日志里出现别的角色名（项目管理）：画在最下面一道「别的」里，提示里写是谁', () => {
    T.SCENE.today.unshift({ ts: '08:30', kind: '派出', role: '项目管理', context: null, text: '把一条需求拆成功能' }, { ts: '08:50', kind: '交回', role: '项目管理', context: null, text: '拆好了' }); render()
    const ok = main().includes('>别的</text>') && before('>你</text>', '>别的</text>') && main().includes('<title>项目管理 08:30–08:50（20 分钟）把一条需求拆成功能') && !main().includes('>项目管理</text>') && main().includes('class="role 项目管理">项目管理</span>')
    T.SCENE.today.splice(0, 2); render(); return ok && !main().includes('>别的</text>')
  }],
  ['进度：只列定了做的业务事项，照先后排；一行写名字、上下文和主题、做完几段 / 几段', () => before('<b>费用报销的提交与支付</b>', '<b>部门预算的设立与占用</b>') && before('<b>部门预算的设立与占用</b>', '<b>审核结果通知申请人</b>')
    && !main().includes('出差借款的冲销') && !main().includes('预算的年中调整') && main().includes('第 1</td>') && main().includes('第 3</td>')
    && main().includes('做完 <b>1</b> / 4 段<span class="pbar"><i style="width:25%"></i></span>') && main().includes('<span class="cxt">消息通知</span> <span class="x">通知</span>') && main().includes('<b>审核结果通知申请人</b> <span class="badge">只列了</span>') && between('data-it="消息通知/n1/g-1"', '</tr>').includes('<td class="n"><span class="x">还没有段</span></td>')
    && !main().includes('里程碑') && !main().includes('当期') && !main().includes('日程')],
  ['进度：上面一行「还有 2 个业务事项没定做不做」，链到业务页（单开是占位），后面有「在这里选」，没按以前不列表', () => main().includes('<p class="undecided"><a href="#">还有 2 个业务事项没定做不做，去业务页填 ›</a><button class="act sm" data-pick="1">在这里选 ▾</button></p>') && !main().includes('class="card pick"') && before('id="progress"', 'class="undecided"')],
  ['进度：列表上面有「收起列表」，按了整张列表收起、只留一行写定了做的几个做完几个，再按展开', () => { const tog = () => click({ closest: (sel) => sel === '[data-fold]' ? { dataset: { fold: 'progress' } } : null })
    const a0 = main().includes('<button class="act sm" data-fold="progress">收起列表 ▴</button><span class="x">定了做的 3 个，做完 0 个</span>') && count(/<tr class="it open/g) === 3
    tog(); const b0 = main().includes('data-fold="progress">展开列表 ▾</button>') && count(/<tr class="it/g) === 0 && main().includes('class="undecided"')
    tog(); return a0 && b0 && count(/<tr class="it open/g) === 3 }],
  ['进度：定了做的业务事项默认全部展开，一段一行四个阶段，键小字；绿的做完、黄的在做、灰的没到；点出谁在干哪个阶段、哪天记了做完', () => count(/<tr class="it open/g) === 3 && count(/<tr class="un">/g) === 6
    && main().includes('<td class="nm">审核<span class="ref">报销系统/r1/g-1.2</span></td>') && main().includes('<td class="nm">不在哪一段里的几步<span class="ref">报销系统/r1/g-1</span></td>')
    && between('<td class="nm">填单提交', '</tr>').includes('class="dn">12/8 记了做完</span>') && count(/class="sg done" title="编码：做完">/g) === 1
    && between('<td class="nm">部门预算的设立与占用<span', '</tr>').includes('class="sg doing" title="架构：在做，架构在干">架构 ●</span>') && between('<td class="nm">部门预算的设立与占用<span', '</tr>').includes('<span class="role 架构">架构</span> 在干架构')
    && main().includes('这个业务事项只列了，还没有往下写，还没有段：<span class="role 业务建模">业务建模</span> 在干') && main().includes('<title>UI 设计 在干</title>')],
  ['进度：点一行收起，再点展开', () => { clickItem('报销系统/r1/g-1'); const shut = count(/<tr class="un">/g) === 2 && main().includes('<tr class="it" data-it="报销系统/r1/g-1">') && main().includes('▸</span>第 1'); clickItem('报销系统/r1/g-1'); return shut && count(/<tr class="un">/g) === 6 && main().includes('▾</span>第 1') }],
  ['进度：没做完的和做完了的分两个页签，停在没做完；一个业务事项的段都记了做完，它在「做完了」那一签里，那一行写「做完了」', () => {
    const it = T.PROGRESS.items[1], keep = { ...it }; Object.assign(it, { done: true, unitsDone: 1 }); render()
    const tab = (t) => click({ closest: (sel) => sel === 'button[data-pgtab]' ? { dataset: { pgtab: t } } : null })
    const split = main().includes('data-pgtab="todo">没做完 2</button>') && main().includes('data-pgtab="done">做完了 1</button>') && !main().includes('data-it="报销系统/r2/g-1"') && count(/<tr class="it open/g) === 2
    tab('done')
    const ok = split && count(/<tr class="it open/g) === 1 && main().includes('<tr class="it open done" data-it="报销系统/r2/g-1">') && between('data-it="报销系统/r2/g-1"', '</tr>').includes('做完了<span class="pbar"><i style="width:100%"></i></span>')
    tab('todo'); Object.assign(it, keep); render(); return ok
  }],
  ['等你定：一段一行，念出来的样子，键小字，几屏没定（单开链接是占位）', () => main().includes('<h2>等你定 <small>1 段的小样还有屏没定，点一行去界面页那一屏按定下</small></h2>') && count(/class="dc"/g) === 1 && count(/class="grp"/g) === 1
    && main().includes('「界面」页</div>') && main().includes('<span>费用报销 › 费用报销的提交与支付 › 审核</span><span class="ref">报销系统/r1/g-1.2</span><span class="nt">2 / 2 屏没定</span>')],
  ['今天的流水：「做不做」那一种也列着；task 写念出来的样子，键在提示里', () => main().includes('<span class="ans">⇅ 做不做</span>') && main().includes('「部门预算的设立与占用」：做，排第 2')
    && main().includes('<span class="x" title="报销系统/r1/g-1.1">费用报销 › 费用报销的提交与支付 › 填单提交 · 编码</span>') && main().includes('<span class="x" title="报销系统/r1/g-1">费用报销 › 费用报销的提交与支付 · 业务</span>') && main().includes('<span class="back">✔ 做完</span>')],
  ['所有项目：点左边栏最上面那一行，主区换成一个项目一段；这个项目标出来；段里一个系统一小节，照先后列定了做的业务事项', () => { clickTop()
    return main().startsWith('<h1>所有项目') && navHtml().includes('<a class="cx proj on"') && !main().includes('<h2>现在</h2>') && count(/class="ov-proj"/g) === 2 && count(/class="ov-cx"/g) === 4
      && main().includes('<a href="#" data-home="1">报销</a> <small>expense-demo</small> <span class="badge">这个项目</span>') && main().includes('<a href="#">会议室预订</a> <small>room-booking</small></h2>')
      && main().includes('2 个系统<span class="sep">·</span><span class="role UI设计">UI 设计</span> 在干 照审核那一段出小样；') && main().includes('等你答 <b>3</b> 条，页上还有 2 条') && main().includes('定了做的业务事项做完 <b>0</b> / 3 个')
      && main().includes('<h3>报销系统 <small>定了做的 2 个，做完 0 个</small></h3>') && before('费用报销 › 费用报销的提交与支付', '部门预算 › 部门预算的设立与占用') && main().includes('<span class="idle">没人在干</span>')
      && main().includes('<tr class="it done"><td class="k">第 1</td><td>预订 › 会议室的预订与取消<span class="ref">预订/b1/g-1</span></td><td class="n">做完了') && main().includes('<h3>门禁 <small></small></h3><p class="none">还没有定了做的业务事项</p>') }],
  ['所有项目：点这个项目的名字或者左边栏的上下文，回这个项目的总览', () => { click({ closest: (sel) => sel === 'a[data-home]' ? {} : null }); const a = main().startsWith('<h1>总览') && !navHtml().includes('cx proj on')
    clickTop(); const b = main().startsWith('<h1>所有项目'); clickCx('报销系统'); return a && b && main().startsWith('<h1>总览') && main().includes('<h2>现在</h2>') }],
  ['按一个答案', () => { click({ closest: (sel) => sel === 'button[data-ans]' ? { dataset: { ans: 'reserve' }, closest: () => ({ dataset: { q: 'q-3' } }) } : null }); return count(/class="ask" /g) === 2 && main().includes('你答：reserve') && main().includes('2 个，角色各写了偏向') && main().includes('fill:var(--red)"><title>架构 问，等了 15 分钟') }],
  ['now 空着：没人在干', () => { T.SCENE.now = []; Shell.show('报销系统'); render(); return main().includes('没人在干。我照做不做和先后提一件，你说做就派。') && count(/class="now"/g) === 0 && (navHtml().match(/没人在干/g) || []).length === 2 && !navHtml().includes('在干</b>') }],
  ['旧现场里还留着 decide：不画等定下的卡', () => { T.SCENE.decide = { role: '业务', context: '报销系统', task: 'N-02.2', stage: '业务', page: '业务', hash: '报销系统/flow/04', text: '业务画完了 N-02.2 的流程' }; render(); return count(/class="now"/g) === 0 && !main().includes('按定下</div>') && main().includes('没人在干。') }],
  ['老现场里 task 写的是需求编号：照原样印，不画四个阶段', () => { T.SCENE.now = [
      { role: '架构', context: '报销系统', task: 'N-02.2', stage: '架构', step: '还在起名', since: '2026-12-08 15:40', reads: [], writes: [], stop: '停' },
      { role: '软件工程师', context: '报销系统', task: '报销系统/r1/g-1.2', stage: '编码', step: '照审核那一段写代码', since: '2026-12-08 16:00', reads: [], writes: [], stop: '测试跑过' } ]; render();
    return count(/class="now"/g) === 2 && before('还在起名', '照审核那一段写代码') && main().includes('<i>为 </i><b>N-02.2</b></span>') && !between('还在起名', '停在 ').includes('到哪了') && main().includes('20 分钟') && !main().includes('没人在干。') }],
  // 下面换成工作台注入的数据重跑一遍页面
  ['工作台：PAGE_ASKS 里界面有数就一行，链到 <base>/界面；0 条的页不出', () => {
    global.window.DATA = { WB: { base: '/sample-care', project: '养老', pages: ['总览', '业务', '界面', '架构与代码'] }, PAGE_ASKS: { '业务': 0, '界面': 5 } }
    eval(script)
    return main().includes('<a class="onpage" href="/sample-care/%E7%95%8C%E9%9D%A2"><span class="pg">界面</span><span class="n">5</span><span class="t">条待答</span><span class="go">去答 ›</span></a>') && !main().includes('<span class="pg">业务</span>') && (main().match(/class="onpage"/g) || []).length === 1
  }],
  ['工作台：DECIDES 空着不出「等你定」；链接是 <base>/<页>#<一段段编码的 hash>', () => {
    global.window.DATA = { WB: { base: '/sample-care', project: '养老', pages: ['总览', '界面'] }, DECIDES: [] }
    eval(script)
    const none = !main().includes('<h2>等你定')
    global.window.DATA = { WB: { base: '/sample-care', project: '养老', pages: ['总览', '界面'] }, DECIDES: [{ page: '界面', title: '开户 › 开户 › 填表', hash: '后台/g1/g-1.1/a', ref: '后台/g1/g-1.1', note: '2 / 2 屏没定' }] }
    eval(script)
    return none && main().includes('<a class="dc" href="/sample-care/%E7%95%8C%E9%9D%A2#%E5%90%8E%E5%8F%B0/g1/g-1.1/a"><span>开户 › 开户 › 填表</span><span class="ref">后台/g1/g-1.1</span>')
  }],
  // 写死的现场里 q-1 的 goto 是 { page: '界面', hash: … }，q-3 的是 { page: '架构与代码', hash: '报销系统/r2' }；这里给 q-2 补一个指着已经拿掉的「项目管理」页的
  ['工作台：「等你答」里 goto 写成 { page, hash } 的，链到 <base>/<页>#<一段段编码的 hash>；指着四页以外（项目管理）的当作没写', () => {
    global.window.DATA = { WB: { base: '/sample-care', project: '养老', pages: ['总览', '业务', '界面', '架构与代码'] } }
    eval(script)
    const pg = (p) => '/sample-care/' + encodeURIComponent(p)
    const a = main().includes(`去「架构与代码」页看着答 <a href="${pg('架构与代码')}#${encodeURIComponent('报销系统')}/r2">›</a>`)
    global.window.DATA = { WB: { base: '/sample-care', project: '养老', pages: ['总览', '业务', '界面', '架构与代码'] }, SCENE: { now: [], today: [], waiting: [
      { id: 'q-9', role: '项目管理', context: null, q: '这一条分到第二期吗？', options: ['分'], goto: { page: '项目管理', hash: '' } },
      { id: 'q-8', role: '架构', context: '后台', q: '起什么名？', options: ['甲'], goto: '架构与代码' } ] } }
    eval(script)
    return a && main().includes('这一条分到第二期吗？') && !main().includes('去「项目管理」页') && main().includes(`去「架构与代码」页看着答 <a href="${pg('架构与代码')}">›</a>`) && (main().match(/class="where"/g) || []).length === 1
  }],
  // 照数据约定手写的一份：上下文「后台」，主题 g1「开户」，事项 g-1「开户」分两段 g-1.1「填表」、g-1.2「存好」，另有一步 g-1.3 不在哪一段里；事项 g-2「销户」没有分段；事项 g-3「挂失」只列了
  ['工作台：照数据约定的 TASKS、PROGRESS、BY_CONTEXT、PROJECTS 画；事项的键同时是派活的单位时，软件工程师的活念派活的单位、业务建模的活念事项', () => {
    const p = (业务, 架构, 界面, 编码, by = {}, done = null) => ({ 业务, 架构, 界面, 编码, by, done })
    const U = { '后台/g1/g-1.1': { kind: '段', name: '填表', label: '开户 › 开户 › 填表', progress: p('done', 'done', 'doing', 'todo'), mockup: { total: 2, decided: 0 } },
      '后台/g1/g-1.2': { kind: '段', name: '存好', label: '开户 › 开户 › 存好', progress: p('done', 'todo', 'todo', 'todo'), mockup: null },
      '后台/g1/g-1': { kind: '事项', name: '不在哪一段里的几步', label: '开户 › 开户 › 不在哪一段里的几步', progress: p('done', 'todo', 'todo', 'doing'), mockup: null },
      '后台/g1/g-2': { kind: '事项', name: '销户', whole: true, label: '开户 › 销户', progress: p('done', 'done', 'done', 'done', {}, '2026-12-07'), mockup: { total: 1, decided: 1 } } }
    const base = { context: '后台', topic: 'g1', topicTitle: '开户' }
    const TASKS = { '后台/g1': { kind: '模块', ...base, label: '开户' },
      '后台/g1/g-1': { kind: '事项', ...base, label: '开户 › 开户', item: { goal: 'g-1', name: '开户', listed: false }, units: ['后台/g1/g-1.1', '后台/g1/g-1.2', '后台/g1/g-1'], unit: U['后台/g1/g-1'] },
      '后台/g1/g-1.1': { kind: '段', ...base, label: '开户 › 开户 › 填表', item: { goal: 'g-1', name: '开户', listed: false }, unit: U['后台/g1/g-1.1'] },
      '后台/g1/g-1.2': { kind: '段', ...base, label: '开户 › 开户 › 存好', item: { goal: 'g-1', name: '开户', listed: false }, unit: U['后台/g1/g-1.2'] },
      '后台/g1/g-2': { kind: '事项', ...base, label: '开户 › 销户', item: { goal: 'g-2', name: '销户', listed: false }, units: ['后台/g1/g-2'], unit: U['后台/g1/g-2'] },
      '后台/g1/g-3': { kind: '事项', ...base, label: '开户 › 挂失', item: { goal: 'g-3', name: '挂失', listed: true }, units: [] } }
    const unitsOf = (keys) => keys.map((k) => ({ key: k, goal: k.split('/')[2], kind: U[k].kind, name: U[k].name, ...(U[k].whole ? { whole: true } : {}), label: U[k].label, mockup: U[k].mockup, ...U[k].progress }))
    global.window.DATA = { WB: { base: '/sample-care', project: '养老', pages: ['总览', '业务', '界面', '架构与代码'] }, CONTEXTS: ['后台'], NOW_TS: '2026-12-08 10:20',
      SCENE: { now: [{ role: '软件工程师', context: '后台', task: '后台/g1/g-1', stage: '编码', step: '写撤回那一步', since: '2026-12-08 10:00', reads: [], writes: [], stop: '测试跑过' },
                     { role: '业务建模', context: '后台', task: '后台/g1/g-1', stage: '业务', step: '处理开户上的一条留言', since: '2026-12-08 10:05', reads: [], writes: [], stop: '改完交回' }], waiting: [],
               today: [{ ts: '09:00', kind: '做不做', role: '你', context: '后台', text: '「开户」：做，排第 1' }, { ts: '10:00', kind: '派出', role: '软件工程师', context: '后台', task: '后台/g1/g-1', stage: '编码', text: '写撤回那一步' }] },
      RECENT: [], PAGE_ASKS: { '业务': 0, '界面': 1 }, DECIDES: [], TASKS,
      PROGRESS: { undecided: 0, items: [
        { key: '后台/g1/g-1', ...base, goal: 'g-1', name: '开户', desc: '替客户把账户开好。', listed: false, order: 1, units: unitsOf(['后台/g1/g-1.1', '后台/g1/g-1.2', '后台/g1/g-1']), unitsDone: 0, unitsTotal: 3, done: false },
        { key: '后台/g1/g-2', ...base, goal: 'g-2', name: '销户', desc: '不用的账户能销掉。', listed: false, order: 2, units: unitsOf(['后台/g1/g-2']), unitsDone: 1, unitsTotal: 1, done: true } ] },
      BY_CONTEXT: { '后台': { units: { total: 4, done: 1 } } },
      PROJECTS: [
        { dir: 'sample-care', name: '养老', now: [{ role: '软件工程师', context: '后台', task: '后台/g1/g-1', step: '写撤回那一步', since: '2026-12-08 10:00' }], waiting: 0, pageAsks: 1, itemsTotal: 2, itemsDone: 1,
          contexts: [{ id: 'c1', name: '后台', items: [{ key: '后台/g1/g-1', topic: 'g1', topicTitle: '开户', goal: 'g-1', name: '开户', order: 1, unitsDone: 0, unitsTotal: 3, done: false }, { key: '后台/g1/g-2', topic: 'g1', topicTitle: '开户', goal: 'g-2', name: '销户', order: 2, unitsDone: 1, unitsTotal: 1, done: true }] }] },
        { dir: 'sample-chat', name: '聊天', now: [], waiting: 1, pageAsks: 0, itemsTotal: 0, itemsDone: 0, contexts: [{ id: 'm', name: '消息', items: [] }] } ] }
    eval(script); Shell.show('后台'); render()
    const sw = between('写撤回那一步</div>', '停在 '), bm = between('处理开户上的一条留言</div>', '停在 ')
    const home = sw.includes('<b>开户 › 开户 › 不在哪一段里的几步</b> <span class="ref">后台/g1/g-1</span> <a href="#progress">') && sw.includes('class="sg doing" title="编码：在做">编码 ●</span>') && sw.includes('class="sg todo" title="架构：没到">架构 ○</span>')
      && bm.includes('<b>开户 › 开户</b> <span class="ref">后台/g1/g-1</span>') && bm.includes('class="sg doing" title="架构：在做">架构 ●</span>') && bm.includes('class="sg doing" title="界面：在做，还没有小样">界面 ●</span>')
      && navHtml().includes('定了做的 <b>1</b> / 4 段做完') && !main().includes('class="undecided"') && main().includes('data-pgtab="done">做完了 1</button>') && !main().includes('data-it="后台/g1/g-2"') && main().includes('<tr class="it open" data-it="后台/g1/g-1">')
      && main().includes('<td class="nm">存好<span class="ref">后台/g1/g-1.2</span></td>') && main().includes('<span class="x" title="后台/g1/g-1">开户 › 开户 › 不在哪一段里的几步 · 编码</span>') && main().includes('<span class="ans">⇅ 做不做</span>')
    clickTop()
    const proj = main().includes('<a href="#" data-home="1">养老</a> <small>sample-care</small> <span class="badge">这个项目</span>') && main().includes('<a href="/sample-chat/%E6%80%BB%E8%A7%88">聊天</a> <small>sample-chat</small></h2>') && main().includes('定了做的业务事项做完 <b>1</b> / 2 个') && main().includes('等你答 <b>1</b> 条') && main().includes('还没有定了做的业务事项')
    return home && proj
  }],
  ['工作台：一个业务事项都没定做的项目，进度写一句去业务页填；还有没定的给一行链到 <base>/业务', () => {
    global.window.DATA = { WB: { base: '/x', project: '养老', pages: ['总览', '业务', '界面', '架构与代码'] }, PROGRESS: { items: [], undecided: 4 }, BY_CONTEXT: {} }
    eval(script)
    return main().includes('<p class="undecided"><a href="/x/%E4%B8%9A%E5%8A%A1">还有 4 个业务事项没定做不做，去业务页填 ›</a></p>') && main().includes('还没有定了做的业务事项。你在上面「在这里选」或者业务页「做不做和先后」那张表里把要做的标成「做」') && !main().includes('<table class="m">')
  }],
  // 最后拿 lib/project.js 照样板算出来的数据跑一遍：样板可能正在照新形状换，这里只查页面不白板、几块都在
  ['工作台：lib/project.js 照样板算的数据，页面画得出来，所有项目也画得出来', () => {
    const { pageData } = require('../../lib/project.js'), dir = path.join(__dirname, '../../sample')
    global.window.DATA = { ...pageData(dir, '总览', { now: '2026-11-09 16:20', dirs: [dir] }), WB: { base: '/sample', project: '样板', pages: ['总览', '业务', '界面', '架构与代码'] } }
    eval(script)
    const ok = main().includes('<h2>现在</h2>') && main().includes('今天的泳道') && main().includes('id="progress">进度') && main().includes('<h2>今天')
    clickTop()
    return ok && main().startsWith('<h1>所有项目') && main().includes('data-home="1"')
  }],
  ['进度：定了做的业务事项头一次画就全部展开，每一行行尾有「不做」「再看」', () => {
    global.window.DATA = undefined; eval(script)
    const n = count(/<tr class="it[ "]/g)
    return n === 3 && count(/<tr class="it open/g) === n && main().includes('<td class="dz"><button class="act sm" data-dz="不做" data-key="报销系统/r1/g-1">不做</button><button class="act sm" data-dz="再看" data-key="报销系统/r1/g-1">再看</button></td>')
  }],
  ['进度：一行里写做到哪一轮为止，三个按钮，没有写的标着主线；点「支线」就换过去', () => {
    const k = '报销系统/r1/g-1', on = (d) => main().includes('<button class="act sm on" data-upto="' + d + '" data-key="' + k + '">' + d + '</button>')
    const first = on('主线') && main().includes('<div class="x upto">做到 ')
    click({ closest: (sel) => sel === 'button[data-upto]' ? { dataset: { key: k, upto: '支线' } } : null })
    const second = on('支线') && !on('主线') && main().includes('data-it="' + k + '"')
    click({ closest: (sel) => sel === 'button[data-upto]' ? { dataset: { key: k, upto: '主线' } } : null })
    return first && second && on('主线') }],
  ['进度：按「在这里选」列出不在做里的业务事项，照系统分组、一组里照模块分小组；选「做」的排到最后一个，选「不做」的从进度里拿掉、回到它那个模块的小组里', () => {
    global.window.DATA = undefined; eval(script)
    const pick = () => click({ closest: (sel) => sel === 'button[data-pick]' ? { dataset: { pick: '1' } } : null })
    const dz = (key, d) => click({ closest: (sel) => sel === 'button[data-dz]' ? { dataset: { key, dz: d } } : null })
    pick()
    const open = main().includes('class="card pick"') && main().includes('<h4 data-fold="cx:报销系统"><i class="car">▾</i><span class="cxt">报销系统</span> <small>1 个没定</small></h4>') && /<h5 data-fold="tp:[^"]+"><i class="car">▾<\/i>[^<]+ <small>\d 个没定<\/small><\/h5>/.test(main()) && main().includes('收起 ▴')
    const key = (between('class="card pick"', '</table>').match(/data-dz="做" data-key="([^"]+)"/) || [])[1]
    dz(key, '做')
    const did = main().includes(`<tr class="it open" data-it="${key}">`) && between(`data-it="${key}"`, '</td>').includes('第 4') && main().includes('还有 1 个业务事项没定做不做') && main().includes('<h4 data-fold="cx:报销系统"><i class="car">▾</i><span class="cxt">报销系统</span> <small>都定了</small></h4>')
    dz('报销系统/r1/g-1', '不做')
    const dropped = !main().includes('data-it="报销系统/r1/g-1"') && main().includes('<button class="act sm on" data-dz="不做" data-key="报销系统/r1/g-1">不做</button>') && main().includes('<tr class="no">') && between(`data-it="${key}"`, '</td>').includes('第 3')
    pick()
    return open && !!key && did && dropped && !main().includes('class="card pick"') && main().includes('在这里选 ▾')
  }],
  ['进度：「在这里选」里点系统或模块的名字，这一组收起，再点展开；收起的组名还在、数还在', () => {
    global.window.DATA = undefined; eval(script)
    const pick = () => click({ closest: (sel) => sel === 'button[data-pick]' ? { dataset: { pick: '1' } } : null })
    const fold = (k) => click({ closest: (sel) => sel === '[data-fold]' ? { dataset: { fold: k } } : null })
    pick()
    const card = () => main().slice(main().indexOf('class="card pick"'))
    const tp = (card().match(/data-fold="(tp:[^"]+)"/) || [])[1], cx = (card().match(/data-fold="(cx:[^"]+)"/) || [])[1]
    const all = (card().match(/<table class="m">/g) || []).length
    fold(tp)
    const one = (card().match(/<table class="m">/g) || []).length === all - 1 && card().includes(`<h5 data-fold="${tp}"><i class="car">▸</i>`)
    fold(tp)
    const back = (card().match(/<table class="m">/g) || []).length === all
    fold(cx)
    const whole = card().includes(`<h4 data-fold="${cx}"><i class="car">▸</i>`) && (card().match(/<table class="m">/g) || []).length < all && /个没定|都定了/.test(card())
    fold(cx); pick()
    return !!tp && !!cx && all > 0 && one && back && whole
  }],
  ['工作台：按做不做的按钮，写回的是「做不做」这个动作，带上这个业务事项和这一版的记号', () => {
    const sent = []
    global.fetch = (url, o) => { sent.push([url, JSON.parse(o.body)]); return { then: () => ({ then: () => {} }) } }
    global.window.DATA = { WB: { base: '/x', project: '养老', pages: ['总览', '业务', '界面', '架构与代码'] }, BY_CONTEXT: {}, PROGRESS: { undecided: 1, sig: 'v7',
      items: [{ key: '后台/g1/g-1', context: '后台', topic: 'g1', topicTitle: '开户', goal: 'g-1', name: '开户', order: 1, units: [], unitsDone: 0, unitsTotal: 0, done: false }],
      pending: [{ key: '后台/g1/g-3', context: '后台', topic: 'g1', topicTitle: '开户', goal: 'g-3', name: '改名', desc: '', decision: null }] } }
    eval(script)
    click({ closest: (sel) => sel === 'button[data-dz]' ? { dataset: { key: '后台/g1/g-1', dz: '再看' } } : null })
    click({ closest: (sel) => sel === 'button[data-dz]' ? { dataset: { key: '后台/g1/g-3', dz: '做' } } : null })
    delete global.fetch
    return sent.length === 2 && sent[0][0] === 'api/做不做' && JSON.stringify(sent[0][1]) === JSON.stringify({ context: '后台', module: 'g1', goal: 'g-1', decision: '再看', sig: 'v7' })
      && JSON.stringify(sent[1][1]) === JSON.stringify({ context: '后台', module: 'g1', goal: 'g-3', decision: '做', sig: 'v7' })
  }],
  ['所有项目：还是旧摆法的项目（带 error）那一段只有项目名、目录名和那一句话，没有链接，也不列系统；别的项目照常', () => {
    global.window.DATA = { WB: { base: '/a', project: '甲', pages: ['总览', '业务', '界面', '架构与代码'] }, CONTEXTS: ['后台'], BY_CONTEXT: {}, PROJECTS: [
      { dir: 'a', name: '甲', now: [], waiting: 0, pageAsks: 0, itemsTotal: 0, itemsDone: 0, contexts: [{ id: 'c1', name: '后台', items: [] }] },
      { dir: 'old', name: '乙', now: [], waiting: 0, pageAsks: 0, itemsTotal: 0, itemsDone: 0, contexts: [], error: '这个工作区还是主题的摆法，要先搬成模块' }] }
    eval(script); clickTop()
    return main().includes('<section class="ov-proj"><h2>乙 <small>old</small></h2><p class="meta">这个工作区还是主题的摆法，要先搬成模块</p></section>') && main().includes('data-home="1">甲</a>') && main().includes('1 个系统') && (main().match(/class="ov-cx"/g) || []).length === 1
  }],
];
let bad = 0;
for (const [name, ok] of cases) {
  let pass = false;
  try { pass = ok() } catch (e) { console.log(name, 'ERROR', e.message); bad++; continue }
  console.log(name, pass ? 'ok' : 'FAIL');
  if (!pass) bad++;
}
console.log(`${cases.length} 条，${cases.length - bad} 条过`);
process.exit(bad ? 1 : 0);
