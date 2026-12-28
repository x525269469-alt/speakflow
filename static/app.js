'use strict';

const $ = s => document.querySelector(s),
  view = $('#view'),
  modal = $('#modal'),
  csrf = $('meta[name=session]').content;
const esc = v => String(v ?? '').replace(/[&<>"']/g, s => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[s]);
const button = (a, label, c = 'btn', tip = '') => `<button type="button" class="${c}" data-do="${esc(a)}" ${tip ? 'title="' + esc(tip) + '" aria-label="' + esc(tip) + '"' : ''}>${label}</button>`;
const icon = (a, k, title, c = 'circle') => button(a, ic(k), c, title),
  act = (a, t) => button(a, t, 'btn primary');
const choices = (name, list, n) => `<div class="tags">${list.map((t, i) => button(name + ':' + i, esc(t), 'choice ' + (i === n ? 'active' : ''))).join('')}</div>`;
const opts = (list, n) => list.map((t, i) => `<option value="${i}" ${+n === i ? 'selected' : ''}>${esc(t)}</option>`).join('');
const heads = (t, sub = '', back = 'home', right = '') => `<div class="head row"><div class="flex">${icon(back, 'back', '返回')}<div><h1>${esc(t)}</h1>${sub ? ' <p>' + esc(sub) + '</p>' : ''}</div></div>${right}</div>`;
const row = (a, b = '') => `<div class="row">${a}${b}</div>`,
  stack = s => `<div class="stack">${s}</div>`;
const tag = (s, g = false) => `<span class="tag ${g ? 'gray' : ''}">${esc(s)}</span>`;
const field = (t, s) => `<label class="field">${esc(t)}${s}</label>`;
const sayDate = t => new Date(t).toLocaleDateString('zh-CN'),
  day = 86400000,
  wait = ms => new Promise(r => setTimeout(r, ms));
let timings = [];
let S,
  meta,
  rev,
  items,
  index,
  P,
  connected = false,
  screen = 'home',
  queue = Promise.resolve(),
  saveError = '',
  toastTimer,
  dirty = 0,
  modalType = '',
  request,
  op = 0,
  busy = false,
  manual = '',
  hint = 0,
  historyOpen = true,
  overlay = '',
  lastActivity = Date.now();
let form = {},
  serviceChoice = null,
  recordedPlayer = null,
  bookTab = 0,
  search = '',
  preview = null,
  returnTo = 'home',
  evalMsg = null,
  recBuffer = null,
  autoTimer = null,
  playing = false,
  helpLang = false;

async function post(path, x = {}, signal) {
  let r;
  try {
    r = await fetch('/' + path, {
      method: 'POST',
      body: JSON.stringify(x),
      signal,
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-Session': csrf
      }
    });
  } catch (e) {
    if (e.name === 'TypeError' && path !== 'listen' && path !== 'ping') throw Error(offlineHint);
    throw e;
  }
  if (r.status === 403) throw Error('页面已过期，请刷新重新打开');
  let v = await r.json();
  if (!r.ok) throw Error(v.error || '操作未完成');
  return v;
}

function notify(t) {
  let el = modal.open ? $('#note') : $('#toast');
  if (!el) el = $('#toast');
  clearTimeout(toastTimer);
  el.textContent = t;
  toastTimer = setTimeout(() => el.textContent = '', 4300);
}

function persist() {
  const st = structuredClone(S);
  dirty++;
  queue = queue.then(async () => {
    try {
      rev = (await post('save', {
        st,
        rev
      })).rev;
      saveError = '';
    } catch (e) {
      saveError = e.message;
      notify('未保存 · ' + saveError);
    } finally {
      dirty--;
    }
  });
  return queue;
}

function popup(t, body, kind = '') {
  modalType = kind;
  modal.innerHTML = stack(row('<h2>' + esc(t) + '</h2>', icon('close', 'x', '关闭', 'circle bare')) + body + '<div id="note" role="status" class="warn small"></div>');
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}

function close() {
  if (modalType === 'mic') {
    cancelRec();
    clearTestAudio();
  }
  if (rec?.zh) cancelRec();
  if (modalType === 'help' && busy) cancelPending();
  modal.close();
  modal.innerHTML = '';
  modalType = '';
  lastActivity = Date.now();
}
modal.addEventListener('cancel', e => {
  e.preventDefault();
  close();
});

function confirmAct(t, body, a) {
  popup(t, `<p>${esc(body)}</p>${row(button('close', '取消'), act(a, '确认'))}`);
}

function nav() {
  let list = [['home', 'home', '首页'], ['scenes', 'layers', '场景库'], ['people', 'users', 'AI 人物'], ['book', 'book', '单词本'], ['history', 'chart', '学习记录']];
  $('#bar').innerHTML = `<div class="nav">${button('home', ic('logo', 30) + 'SpeakFlow', 'brand')}<nav>${list.map(([a, i, t]) => button(a, ic(i, 17) + t, screen === a ? 'active' : '')).join('')}</nav><div class="flex">${button('settings', `<i class="dot ${connected ? 'online' : ''}"></i><span>${connected ? 'AI 已连接' : '本地模式'}</span>`, 'status', '大模型连接状态')}${icon('settings', 'settings', '设置', 'circle bare')}</div></div>`;
}

function render() {
  nav();
  view.innerHTML = {
    home,
    scenes: scenePage,
    people: peoplePage,
    book: bookPage,
    history: reports,
    daily: dailyPage,
    direct: directPage,
    lesson: lessonPage,
    chat: chatPage,
    report: reportPage
  }[screen]();
  wave();
  if ($('.history')) $('.history').scrollTop = $('.history').scrollHeight;
}

function clearOps() {
  stopSpeak();
  cancelRec();
  cancelPending();
  clearTimeout(autoTimer);
  recBuffer = null;
  manual = '';
  hint = 0;
  evalMsg = null;
  overlay = '';
  helpLang = false;
}

function go(s) {
  close();
  clearOps();
  screen = s;
  lastActivity = Date.now();
  render();
  window.scrollTo(0, 0);
  if (s === 'lesson') autoRead();
}

function dueIds() {
  return Object.keys(S.study).filter(k => index[k] && S.study[k].due && S.study[k].due <= Date.now());
}

function quick(a, i, t, b, cta, c = '') {
  return `<div class="line"><div class="ico ${c}">${ic(i, 26)}</div><div class="grow"><h3>${esc(t)}</h3><small>${esc(b)}</small></div>${button(a, cta + ic('right', 16), 'link')}</div>`;
}

function home() {
  let l = S.lesson,
    ch = S.chat,
    due = dueIds().length;
  let prompt = ['慢慢来，今天也从一句话开始。', '咖啡可以续杯，勇气也可以。', '一句就好。开始吧。', '选一个场景，练一次真实表达。', '今天不背台词，试试自己开口。', '准备好分享今天的新鲜事了吗？', '就陪你练一会儿，别太得意。'][P.persona];
  return `<section class="hero"><canvas id="wave"></canvas><h1>今天想怎么练？</h1><p>${prompt}</p></section>
 <div class="grid">${button('daily', ill(true) + '<span class="over aqua">Daily practice</span><h2>日常练习</h2><p>先跟读词句，再进入场景实战</p><span class="cta aqua">开始练习 ' + ic('arrow') + '</span>', 'card') + button('direct', ill(false) + '<span class="over lilac">Live conversation</span><h2>直接对话</h2><p>选个角色，和 AI 自由开聊</p><span class="cta lilac">进入对话 ' + ic('arrow') + '</span>', 'card violet')}</div>
 ${row('<h3 class="padtop">' + (l || ch ? '继续练习' : '今日推荐') + '</h3>', button('scenes', '全部场景 ' + ic('right', 15), 'muted small padtop'))}
 ${stack((l ? quick('resumeL', 'book', l.review ? '到期复习' : '咖啡店点单 · ' + levels[l.level], l.i + ' / ' + l.ids.length + ' 项已完成', '继续') : '') + (ch ? quick('resumeC', 'message', ch.title, people[ch.persona][0] + ' · ' + ch.n + ' 次发言', '继续') : '') + (!l && !ch ? quick('demo', 'cup', '咖啡店点单', '有点意思 · 5 个核心表达 · 约 3 分钟', '去练习', 'coffee') : '') + (due ? quick('review', 'repeat', due + ' 项待复习', '巩固需要再练的词句', '复习') : ''))}
 `;
}

function scenePage() {
  return heads('场景库', '八个场景均可直接对话，咖啡店已安装跟读课程。') + `<div class="grid four">${scenes.map((r, i) => `<div class="tile">${row('<div class="ico">' + ic(r[9], 25) + '</div>', tag(r[0], true))}<h3>${r[1]}</h3><p>${r[2]} · ${r[3]}</p><div class="tags">${button('scene:' + i, '对话 ' + ic('arrow', 15), 'link') + (i ? '<small>未装词包</small>' : button('daily', '跟读', 'link'))}</div></div>`).join('')}</div>`;
}

function peoplePage() {
  return heads('AI 人物', '选择你的日常陪练。进入场景后可单独调整性格。') + `<div class="grid four">${people.map(([n, t, s], i) => `<div class="tile ${P.persona === i ? 'active' : ''}">${row('<div class="avatar">' + n[0] + '</div>', icon('voice:' + i, 'sound', '试听'))}<h3>${n} · ${t}</h3><p class="grow">${i === 4 && meta.alex ? esc(meta.alex.examples[0].lines[P.spice][0]) : s}</p>${i === 4 && meta.alex ? button('alexPreview', ic('sound', 16) + '试试毒舌程度', 'choice') : ''}${button('person:' + i, P.persona === i ? '当前陪练 ' + ic('check') : '设为陪练', 'link')}</div>`).join('')}${button('randomPerson', ic('shuffle', 32) + '<h3>随机人格</h3><p>抽取一位新陪练</p>', 'tile')}</div>`;
}

function setup(tc, i = 0) {
  form = {
    level: 2,
    persona: P.persona,
    scene: i,
    mode: 0,
    count: 20,
    custom: false,
    random: false,
    swap: false,
    who: '',
    their: '',
    title: '',
    goal: '',
    topic: ''
  };
  go(tc);
}

function dailyPage() {
  let n = items.filter(v => v.levels.includes(form.level)).length;
  return `<div class="narrow">${heads('日常练习', '每一组先学表达，再跟读一个例句。')}<div class="box stack">
 <h3>选择难度</h3>${choices('level', levels, form.level)}
 ${row('<h3>练习场景</h3>', tag('本地课程 · ' + n + ' 项'))}<div class="line"><div class="ico coffee">${ic('cup', 26)}</div><div><h3>咖啡店点单</h3><p>点饮品、修改杯型、说明外带、付款</p></div></div>
 ${choices('random', ['智能推荐', '随机抽词'], +form.random)}<small>目前只安装了咖啡店课程，更多场景可在直接对话里练习。</small>
 <h3>学习数量</h3>${choices('n', ['5 项', '10 项', '15 项', '20 项', '自定义'], form.custom ? 4 : [5, 10, 15, 20].indexOf(form.count))}
 ${form.custom ? '<input id="count" type="number" min="1" max="' + n + '" value="' + form.count + '">' : ''}
 ${row(button('accent', ic('sound') + accentName(), 'choice'), act('startL', '开始跟读 ' + ic('arrow')))}</div></div>`;
}

function directPage() {
  let r = scenes[form.scene],
    m = form.mode;
  return `<div class="narrow">${heads('直接对话', '身份决定你们在做什么，性格决定对方怎样回应。', 'home', button('settings', connected ? 'AI 已连接' : '连接 AI', 'choice'))}
 <div class="box stack">${choices('mode', ['场景对话', '自由聊天', '随机挑战', '自定义场景'], m)}
 ${m === 0 ? field('选择场景', '<select id="scene">' + opts(scenes.map(x => x[0] + ' · ' + x[1]), form.scene) + '</select>') + row('<div><strong>我 · ' + r[form.swap ? 3 : 2] + '　 AI · ' + r[form.swap ? 2 : 3] + '</strong><small>' + r[5].split('|').join(' / ') + '</small></div>', button('swap', ic('repeat') + '互换身份', 'choice')) : m === 1 ? field('聊天话题 · 留空让对方开场', input('topic', form.topic, '比如，最近在做的项目')) : m === 2 ? '<div class="line">' + ic('shuffle', 28) + '<p>保留难度，随机抽取场景、身份、人格与突发事件。只有挑战会出现意外。</p></div>' : field('场景名称', input('title', form.title, '例：外企二面')) + '<div class="grid">' + field('我的身份', input('who', form.who, '求职者')) + field('AI 身份', input('their', form.their, '技术面试官')) + '</div>' + field('任务目标 · 用逗号分隔', input('goal', form.goal, '介绍项目，讨论难题'))}
 <h3>难度</h3>${choices('level', levels, form.level)}
 ${m === 2 ? '' : field('NPC 人格', '<select id="persona">' + opts([...people.map(t => t[0] + ' · ' + t[1]), '随机抽取'], form.persona) + '</select>')}
 ${row(button('accent', ic('sound') + accentName(), 'choice'), act('startC', '预览并开始 ' + ic('arrow')))}</div></div>`;
}

function input(id, v = '', ph = '') {
  return `<input id="${id}" maxlength="120" autocomplete="off" value="${esc(v)}" placeholder="${esc(ph)}">`;
}

function readInputs() {
  for (let k of ['who', 'their', 'title', 'goal', 'topic']) if ($('#' + k)) form[k] = $('#' + k).value.trim();
}

function newLesson(ids, l, review = false) {
  ids = ids.filter(k => index[k]);
  if (!ids.length) return notify('暂无可练项目，请检查课程包');
  if (S.lesson && modalType !== 'overwrite') {
    preview = {
      ids,
      l,
      review
    };
    popup('替换当前课程？', '<p>已完成的词句记录会保留，未完成的课程断点将被替换。</p>' + row(button('close', '取消'), act('replaceL', '开始新课程')), 'overwrite');
    return;
  }
  S.lesson = {
    ids,
    level: l,
    review,
    i: 0,
    phase: 0,
    tries: 0,
    skips: [],
    quick: [],
    results: [],
    start: Date.now()
  };
  S.recent = ids.slice();
  persist();
  go('lesson');
}

function startL() {
  let n = +($('#count')?.value ?? form.count);
  if (!Number.isInteger(n) || n < 1 || n > items.filter(v => v.levels.includes(form.level)).length) return notify('请输入范围内的整数数量');
  newLesson(draw(items, form.level, n, S, form.random), form.level);
}

function study(id) {
  return S.study[id] ??= {
    fav: false,
    step: 0,
    dates: [],
    independent: false,
    skip: 0
  };
}

function updateItem(id, ok, independent = false) {
  let x = study(id);
  x.last = Date.now();
  if (!ok) {
    x.step = 0;
    x.skip++;
    x.due = x.last + day;
    x.dates = [];
    x.independent = false;
    return;
  }
  x.independent ||= independent;
  if (!x.dates.includes(sayDate(x.last))) {
    x.dates.push(sayDate(x.last));
    x.step = Math.min(4, x.step + 1);
  }
  x.due = x.last + [1, 3, 7, 14][Math.max(0, x.step - 1)] * day;
}

function current() {
  return index[S.lesson?.ids[S.lesson.i]];
}

function lessonText() {
  return S.lesson.phase ? current()?.example : current()?.en;
}

function voiceControl() {
  return `<div class="flex controls">${icon('read', 'sound', '重播')}<button class="mic" id="hold" aria-label="按住说话">${ic('mic', 22)} 按住说话</button>${icon('slow', 'clock', '慢速播放')}</div><div class="sub muted small center" id="status">${esc(engineLabel())} · 按住空格也可以录音</div><div class="flex center wrap" id="alt">${recBuffer ? button('playMine', '听我的录音', 'link') : ''}${button('type', ic('keyboard', 17) + (screen === 'chat' ? '文字输入' : '文字试练'), 'muted small')}${button('micCheck', '麦克风测试', 'muted small')}${button('abort', '取消处理', 'muted small hidden')}</div>`;
}

function lessonPage() {
  let l = S.lesson,
    v = current(),
    q = l.phase;
  if (l.i >= l.ids.length) {
    let count = l.results.filter(x => x.ok).length;
    return `<div class="narrow">${heads('练习小结', '本次课程已保存')}<div class="box stack center"><h1>${count} / ${l.ids.length} 项通过</h1><p>跳过 ${l.skips.length} 项 · 快速验证 ${l.quick.length} 项（例句未练）</p>
 <div class="tags center">${l.results.map(x => tag(index[x.id]?.en || x.id, !x.ok)).join('')}</div>
 ${field('选择咖啡师人格', '<select id="lesson-p">' + opts([...people.map(x => x[1]), '随机'], P.persona) + '</select>')}
 ${act('fromLesson', '进入咖啡店对话 ' + ic('arrow'))}${l.skips.length ? button('retrySkips', '重练跳过项') : ''}${button('finishL', '完成并回首页', 'link')}</div></div>`;
  }
  if (!v) return heads('词条已变更') + quick('skip', 'book', '此词条当前未安装', '可重装原课程包或跳过', '跳过');
  let show = evalMsg,
    done = show?.pass && !show?.typed;
  let t = esc(lessonText()),
    k = esc(v.key),
    pos = t.toLowerCase().indexOf(k.toLowerCase());
  if (q && pos >= 0) t = t.slice(0, pos) + '<mark>' + t.slice(pos, pos + k.length) + '</mark>' + t.slice(pos + k.length);
  return `<div class="narrow">${heads(l.review ? '复习词句' : '咖啡店点单', levels[l.level] + ' · ' + (l.i + 1) + ' / ' + l.ids.length, 'home', button('home', '保存并离开', 'choice'))}
 <div class="stack"><div class="progress"><i style="width:${100 * (l.i + .5 * q) / l.ids.length}%"></i></div>
 <div class="box col wordbox">${row(tag(q ? '02 · 例句跟读' : '01 · ' + v.pos), button('accent', accentName(), 'choice') + icon('favorite:' + v.id, 'star', '收藏', S.study[v.id]?.fav ? 'circle aqua' : 'circle bare'))}
 <div class="word ${q ? 'sentence' : ''}">${t}</div>
 <div class="center">${q ? '<p>' + esc(v.trans) + '</p>' : '<p>/' + esc(P.accent ? v.gb : v.ipa) + '/</p><h3>' + esc(v.zh) + '</h3>'}</div>
 <small class="center">${esc(v.hint)}</small>
 ${show ? `<div class="focus center wraptext">${tag((show.typed ? '文字试练 · ' : '') + (show.single ? '' : show.score + '% · ') + (show.pass ? '匹配' : '再读一次'), !show.pass)}<p>听到 · ${esc(show.text)}</p>${show.typed ? '<small>文字不计入口语通过，按住麦克风跟读。</small>' : ''}${show.pass ? '' : `<small>${!show.safe ? '检查目标词、否定和数量。' : ''} ${esc((show.miss.length ? '缺少 ' + show.miss.join(' ') : '') + (show.extra.length ? '　多读 ' + show.extra.join(' ') : ''))}</small>`}</div>` : ''}
 ${done && recBuffer ? button('playMine', '听我的录音', 'link') : ''}${done ? act('next', q || l.fast ? '下一项 →' : '跟读例句 →') + button('again', '再读一遍', 'link') : voiceControl()}
 ${show && !show.pass && !show.typed ? button('wrong', '识别有误，不计这次', 'link') : ''}${l.tries >= 2 ? row(button('localWord', '局部示范', 'choice'), button('parts', '分段带读', 'choice')) : ''}</div>
 ${row(!q ? button('fast', l.fast ? '取消快速验证' : '快速验证 · 仅练词条', 'muted small') : '<small>匹配率 ≥ 80% 且关键内容正确</small>', button('skip', l.tries >= 5 ? '跳过并加入复习' : '暂时跳过', 'link'))}</div></div>`;
}

function assess(text, typed = false) {
  let l = S.lesson,
    g = grade(current(), l.phase, text);
  if (g.silent) return notify('未听清，不计次数');
  evalMsg = {
    ...g,
    typed,
    text
  };
  if (!typed && !g.pass) {
    l.tries++;
    persist();
  }
  render();
  if (!g.pass && !typed && l.tries >= 2) read(l.tries >= 3 ? current().en : lessonText(), true);
}

function advance(skip = false) {
  let l = S.lesson,
    id = l.ids[l.i];
  if (!skip && (!evalMsg?.pass || evalMsg.typed)) return;
  if (!l.phase && !skip && !l.fast) l.phase = 1;else {
    if (l.fast && !skip) l.quick.push(id);
    if (skip) l.skips.push(id);
    if (index[id]) updateItem(id, !skip);
    l.results.push({
      id,
      ok: !skip
    });
    l.i++;
    l.phase = 0;
    if (l.i === l.ids.length) S.reports.unshift({
      date: Date.now(),
      title: l.review ? '词句复习' : '咖啡店跟读',
      lines: [],
      rows: l.results.map(x => [index[x.id]?.en || x.id, !x.ok ? '待复习' : l.quick.includes(x.id) ? '例句未练' : '通过']),
      summary: '跟读 ' + l.ids.length + ' 项 · 跳过 ' + l.skips.length + ' 项',
      tips: []
    });
  }
  l.tries = 0;
  l.fast = false;
  persist();
  go('lesson');
}
let draft,
  reportIndex = 0,
  closer = 0;

function previewChat(ids = null) {
  readInputs();
  let challenge = form.mode === 2,
    n = challenge ? rand(8) : form.scene,
    r = scenes[n],
    sw = challenge ? !!rand(2) : form.swap;
  let persona = challenge || form.persona === 7 ? rand(7) : form.persona;
  let c = {
    scene: n,
    mode: form.mode,
    level: form.level,
    persona,
    me: r[sw ? 3 : 2],
    npc: r[sw ? 2 : 3],
    title: r[1],
    tasks: r[5].split('|'),
    done: [],
    facts: '',
    lines: [],
    helped: [],
    n: 0,
    start: Date.now(),
    updated: Date.now(),
    seconds: 0,
    spoken: 0,
    open: r[4],
    sw,
    hints: r[6].split('|'),
    examples: r[7].split('|'),
    targets: ids || [],
    incident: challenge ? r[8] : '',
    when: 2 + rand(3),
    mood: challenge ? pick(['friendly', 'in a hurry', 'curious']) : '',
    voice: challenge ? pick(localVoices())?.name || '' : ''
  };
  if (sw) {
    c.open = '';
    c.tasks = ['先问候并确认需求', '帮助对方解决问题', '确认结果'];
    c.hints = ['help', 'suggest', 'confirm'];
    c.examples = ['How can I help you?', 'I suggest this option.', 'Does that work for you?'];
  }
  if (form.mode === 1) Object.assign(c, {
    title: form.topic || '自由聊天',
    me: '聊天伙伴',
    npc: '英语朋友',
    tasks: ['分享一件事', '回应一次追问'],
    open: form.topic ? 'What would you like to share about it?' : 'Hey! What made you smile today?',
    hints: ['recently', 'because'],
    examples: ['I tried something new recently.', 'I liked it because it was fun.']
  });
  if (form.mode === 3) {
    if (!form.title || !form.who || !form.their || !form.goal) return notify('请填完整场景、身份和目标');
    let tasks = form.goal.split(/[,，、]/).map(x => x.trim()).filter(Boolean).slice(0, 5);
    if (!tasks.length) return notify('请写下至少一个目标');
    Object.assign(c, {
      title: form.title,
      me: form.who,
      npc: form.their,
      tasks,
      open: '',
      hints: tasks,
      examples: tasks.map(x => 'I would like to discuss this with you.')
    });
  }
  c.open = alexIntro(c);
  c.quiet = false;
  c.supportNext = false;
  draft = c;
  popup('对话预览', `<div class="box stack">${row('<h3>' + esc(c.title) + '</h3>', tag(levels[c.level]))}<p>你是${esc(c.me)}，对方是${esc(c.npc)}。<br>${people[persona][0]} · ${people[persona][1]} · ${c.open ? '对方先开口' : '你先开口'}</p><div class="tags">${c.tasks.map(t => tag(t, true)).join('')}</div>${c.incident ? '<small>本场会有一个意外情况。</small>' : ''}</div>${S.chat ? '<p class="warn">开始后会结束上一场未完成的对话并保存报告。</p>' : ''}${!connected ? '<p>尚未连接大模型。可先进入查看任务和听开场白，真实回复需要连接。</p>' : ''}${row(button('close', '返回修改'), act('begin', '进入对话'))}`);
}

function begin() {
  if (S.chat) finish(true);
  let c = S.chat = draft;
  if (c.open) c.lines.push({
    role: 'npc',
    text: c.open
  });
  if (c.targets.length && S.lesson?.i === S.lesson?.ids.length) S.lesson = null;
  persist();
  go('chat');
  if (c.open) read(c.open);
}

function lastNpc() {
  return S.chat?.lines.findLast(x => x.role === 'npc')?.text || '';
}

function historyHTML(lines) {
  return `<div class="history">${lines.map(m => `<div class="${m.role === 'me' ? 'me' : ''}"><small>${m.role === 'me' ? m.typed ? '我 · 文字' : '我' : 'NPC'}</small>${esc(m.text)}</div>`).join('') || '<p>你先开口，试着打个招呼。</p>'}</div>`;
}

function chatPage() {
  let c = S.chat,
    r = people[c.persona];
  let subtitle = c.level === 3 ? !!c.sub : !c.sub;
  return `<div class="head row"><div class="flex">${icon('home', 'back', '保存并离开')}<div><h2>${esc(c.title)}</h2><small>我 · ${esc(c.me)}　/　${levels[c.level]}　·　任务 ${c.done.length} / ${c.tasks.length}</small></div></div><div class="tags">${button('home', '暂停', 'choice')}${button('end', '结束对话', 'choice danger')}</div></div>
 <div class="split"><div class="box col chat">
 <div class="flex center"><span class="dot ${connected ? 'online' : ''}"></span>${r[0]} · ${esc(c.npc)} ${c.persona === 4 ? button('alexQuiet', c.quiet ? '恢复调侃' : P.spice ? '本场不吐槽' : '调侃已关', 'tag') : tag(r[1], true)}</div>
 <canvas id="wave"></canvas>
 <div class="center">${subtitle ? `<div class="say">${esc(lastNpc() || '轮到你先开口了')}</div>` : button('sub', '显示英文字幕', 'choice')}
 ${c.level === 0 && c.lines.length === 1 && c.scene === 0 && c.mode === 0 ? '<p>你好！想点些什么？</p>' : ''}
 ${c.lines.at(-1)?.role === 'me' ? '<p>你 · ' + esc(c.lines.at(-1).text) + '</p>' : ''}</div>
 ${c.ending ? `<div class="col"><p id="closing">即将结束，你仍有 8 秒继续对话</p>${row(act('undoEnd', '继续对话'), button('end', '查看报告'))}</div>` : `<div class="col">${!connected ? button('settings', '连接 AI 后开始真实对话 ' + ic('arrow'), 'link') : ''}${voiceControl()}<div class="tags center">${button('hint', '给我提示', 'choice')}${button('help', '中文求助', 'choice')}${button('redo', '撤回重说', 'choice')}${button('historyToggle', historyOpen ? '隐藏记录' : '显示记录', 'choice') + (subtitle ? button('sub', '隐藏字幕', 'choice') : '')}</div>
 ${c.pending ? button('retry', '重试上一句 · 可能计费', 'link') : ''}<small id="idle"></small></div>`}
 </div>
 <aside class="stack"><div class="box stack"><h3>本场任务</h3>${c.tasks.map((t, i) => `<div class="flex ${c.done.includes(i) ? 'aqua' : 'muted'}">${c.done.includes(i) ? ic('check') : '○'} ${esc(t)}</div>`).join('')}
 ${c.targets.length ? '<div class="tags">' + c.targets.map(k => tag(index[k]?.en || k, true)).join('') + '</div>' : ''}</div>
 ${historyOpen && subtitle ? '<div class="box stack">' + row('<h3>对话记录</h3>', button('translate', '翻译末句', 'link')) + historyHTML(c.lines) + '</div>' : ''}</aside></div>`;
}

function helpBox(full = false) {
  if (S.chat?.persona === 4) S.chat.supportNext = true;
  stopSpeak();
  let c = S.chat,
    i = c.tasks.findIndex((x, j) => !c.done.includes(j));
  if (i < 0) i = c.tasks.length - 1;
  let ex = c.examples[i] || '',
    k = c.hints[i],
    step = full ? 3 : Math.min(3, ++hint);
  if (step === 3) {
    for (let id of c.targets) if (index[id] && includesWord(ex, index[id].en) && !c.helped.includes(id)) c.helped.push(id);
    persist();
  }
  popup('给我提示', `<p>${esc(c.tasks[i])}</p><h2 class="aqua">${esc(step === 1 ? k : step === 2 ? ex.split(' ').slice(0, 2).join(' ') + ' …' : ex)}</h2>${step < 3 ? act('hint', step === 1 ? '看句首' : '看完整示例') : button('example:' + i, '听示范')}${step === 1 && c.level === 0 ? button('hintAll', '直接看完整示例') : ''}${button('close', '继续对话', 'link')}`, 'hint');
}

function helper(t = '') {
  if (S.chat?.persona === 4) S.chat.supportNext = true;
  stopSpeak();
  popup('暂停对话 · 中文求助', `<p>输入卡住的中文或英文。先查本机，点「询问 AI」才会发送这段文字。</p><textarea id="query" placeholder="比如：外带怎么说？" maxlength="420">${esc(t)}</textarea><div class="tags">${button('localHelp', '查本机') + button('ask', '询问 AI · 计费')}<button class="choice" id="zhhold">按住说中文</button></div><div class="focus wraptext" id="answer">对话任务已暂停</div>${button('close', '返回对话', 'link')}`, 'help');
  if (t) lookup();
}

function showHelp(t) {
  if (!$('#answer')) return;
  $('#answer').textContent = t;
  let c = S.chat;
  if (c) for (let id of c.targets) if (index[id] && includesWord(t, index[id].en) && !c.helped.includes(id)) c.helped.push(id);
  persist();
}

function lookup() {
  let s = $('#query').value.trim().replace(/(怎么说|英文|用英语|怎么读|[？?！!。，])/g, '').trim();
  if (!s) return notify('请先输入要查询的内容');
  let exact = items.find(x => norm(s) && norm(x.example) === norm(s));
  if (exact) return showHelp(exact.example + '　' + exact.trans);
  let v = items.find(x => norm(s) && norm(x.en) === norm(s) || x.zh === s) || items.find(x => s.includes(x.zh) || includesWord(s, x.en) || x.zh.includes(s));
  if (!v) return showHelp('本机未找到相关表达。需要完整翻译时可点「询问 AI」。');
  showHelp(v.en + ' · ' + v.zh + '　' + v.example + ' ' + v.trans);
}

function status(t) {
  if ($('#status')) $('#status').textContent = t;
}

function cancelPending() {
  op++;
  request?.abort();
  request = null;
  busy = false;
  $('#alt [data-do=abort]')?.classList.add('hidden');
}

async function model(data, cb) {
  if (busy) return;
  busy = true;
  let mark = ++op;
  request = new AbortController();
  let timeout = setTimeout(() => {
    if (mark === op) request.abort();
  }, 20000);
  let t1 = setTimeout(() => {
    if (mark === op) status('AI 正在组织回答…');
  }, 2000);
  let t2 = setTimeout(() => {
    if (mark === op) status('已等待 10 秒，可取消处理');
  }, 10000);
  $('#alt [data-do=abort]')?.classList.remove('hidden');
  try {
    let r = await post('model', data, request.signal);
    if (mark === op) cb(r);
  } catch (e) {
    if (mark !== op) return;
    let message = e.name === 'AbortError' ? '等待超时，已保留进度，请手动重试。' : e.message;
    if (screen === 'chat' && !modal.open) render();
    status(message);
    notify(message);
  } finally {
    clearTimeout(t1);
    clearTimeout(t2);
    clearTimeout(timeout);
    if (mark === op) {
      busy = false;
      request = null;
      $('#alt [data-do=abort]')?.classList.add('hidden');
    }
  }
}

function redo() {
  let c = S.chat;
  if (!c) return;
  clearOps();
  let i = c.lines.findLastIndex(m => m.role === 'me');
  if (i < 0) return render();
  const m = c.lines[i];
  c.lines.splice(i);
  c.pending = false;
  c.ending = 0;
  c.n--;
  c.supportNext = !!m.supported;
  if (!m.typed) c.spoken--;
  c.seconds -= m.duration || 0;
  c.facts = m.beforeFacts;
  c.done = m.beforeDone;
  persist();
  render();
}

async function chatSend(text, typed = false, duration = 0, retry = false, released = 0) {
  let c = S.chat;
  if (!c || c.ending || busy) return;
  if (!connected) {
    settings();
    return;
  }
  if (!retry) {
    if (c.pending) {
      notify('上一句未收到回复，先重试或撤回。');
      return;
    }
    if (c.persona === 4 && requestQuiet(text)) c.quiet = true;
    if (/^(暂停练习|这句怎么说|中文求助)/.test(text)) {
      helper(text);
      return;
    }
    c.lines.push({
      role: 'me',
      text,
      typed,
      duration,
      supported: !!c.supportNext,
      beforeDone: [...c.done],
      beforeFacts: c.facts,
      helped: [...c.helped]
    });
    c.supportNext = false;
    c.n++;
    if (!typed) c.spoken++;
    c.seconds += duration;
    c.pending = true;
  } else if (!c.pending) return;
  c.updated = Date.now();
  persist();
  render();
  status('等待 AI 回答…');
  let m = c.lines.at(-1);
  let target = c.targets.map(k => index[k]?.en).filter(Boolean);
  let mem = S.mem[c.persona];
  await model({
    history: c.lines.slice(-12).map(({
      role,
      text
    }) => ({
      role,
      text
    })),
    title: c.title,
    me: c.me,
    npc: c.npc,
    persona: c.persona,
    level: c.level,
    spice: P.spice,
    targets: target,
    scene: c.scene,
    mode: c.mode,
    swapped: c.sw,
    round: c.n,
    quiet: !!c.quiet,
    supported: !!m.supported,
    event: c.n === c.when ? c.incident : c.mood || '',
    memory: mem?.text || '',
    tasks: c.tasks,
    done: c.done,
    facts: c.facts
  }, res => {
    if (S.chat !== c) return;
    let end = bye(m.text) || res.end && !(/\b(?:how|what|when|mean|translate)\b/i.test(m.text) || /that['’]s all/i.test(m.text) && c.scene === 0 && c.mode === 0 && !c.done.includes(3));
    c.lines.push({
      role: 'npc',
      text: res.reply,
      tip: res.tip
    });
    c.done = [...new Set([...c.done, ...res.done])];
    c.pending = false;
    c.facts = res.facts || c.facts;
    c.updated = Date.now();
    if (end) c.ending = Date.now() + 8000;
    hint = 0;
    persist();
    render();
    read(res.reply, false, false, released);
  });
}

function finish(silent = false) {
  let c = S.chat;
  if (!c) return;
  clearOps();
  let rows = c.targets.map(id => {
    let v = index[id];
    if (!v) return [id, '课程未装'];
    let good = c.lines.filter(m => m.role === 'me' && !m.typed && includesWord(m.text, v.en));
    let ind = good.some(m => !m.helped.includes(id));
    let result = ind ? '独立表达' : good.length ? '提示后表达' : c.lines.some(m => m.role === 'npc' && includesWord(m.text, v.en)) ? '仅 NPC 提及' : '未使用';
    if (ind) updateItem(id, true, true);else if (!good.length) study(id).due = Date.now() + day;
    return [v.en, result];
  });
  let tips = c.lines.filter(m => m.tip).slice(-3).map(m => m.tip);
  S.reports.unshift({
    date: Date.now(),
    title: c.title,
    lines: c.lines.map(({
      role,
      text,
      typed
    }) => ({
      role,
      text,
      typed: !!typed
    })),
    tips,
    rows,
    summary: '任务 ' + c.done.length + ' / ' + c.tasks.length + ' · 语音 ' + c.spoken + ' 次 · 开口 ' + Math.round(c.seconds) + ' 秒 · 文字 ' + (c.n - c.spoken) + ' 次',
    tasks: c.tasks.map((t, i) => [t, c.done.includes(i) ? '已完成' : '待练习'])
  });
  if (c.n) S.mem[c.persona] = {
    date: Date.now(),
    text: 'Previous practice only: ' + c.title + ' / ' + c.facts
  };
  S.chat = null;
  reportIndex = 0;
  persist();
  if (!silent) go('report');
}

function bookRows() {
  let q = search.toLowerCase().trim();
  let vs = items.filter(v => (bookTab === 0 || bookTab === 1 && S.study[v.id]?.fav || bookTab === 2 && dueIds().includes(v.id) || bookTab === 3 && S.study[v.id]?.last) && (!q || (v.en + ' ' + v.zh + ' ' + v.example).toLowerCase().includes(q)));
  return vs.map(v => {
    let x = S.study[v.id] || {};
    return `<div class="line">${icon('listen:' + v.id, 'sound', '朗读')}<div class="grow"><h3>${esc(v.en)}　<span class="small muted">${esc(v.zh)}</span></h3><small>${esc(v.example)}　${esc(v.trans)}</small>${x.due ? '<small>复习 ' + sayDate(x.due) + (x.dates?.length >= 3 && x.independent ? ' · 已熟练' : '') + '</small>' : ''}</div>${button('practice:' + v.id, '重练', 'link')}${icon('favorite:' + v.id, 'star', x.fav ? '取消收藏' : '收藏', x.fav ? 'circle aqua' : 'circle bare')}</div>`;
  }).join('') || '<p class="box center">这里暂时没有词条。</p>';
}

function bookPage() {
  return heads('单词本', '咖啡店 · ' + items.length + ' 个本地表达 · ' + dueIds().length + ' 项到期', 'home', button('review', '复习到期项', 'choice')) + stack(row(choices('bookTab', ['全部', '已收藏', '待复习', '学过的'], bookTab), button('settings', '课程管理', 'link')) + input('search', search, '搜索英文、中文或例句') + '<div class="stack" id="results">' + bookRows() + '</div>');
}

function reports() {
  let week = S.reports.filter(r => Date.now() - r.date < 7 * day);
  return heads('学习记录', '本机保存，原始对话保留 90 天。', 'home', button('settings', '备份与恢复', 'choice')) + stack(`<div class="grid three">${[['近七天练习天数', new Set(week.map(r => sayDate(r.date))).size], ['独立表达次数', week.flatMap(r => r.rows).filter(x => x[1] === '独立表达').length], ['待复习', dueIds().length]].map(([label, n]) => '<div class="box"><p>' + label + '</p><div class="score">' + n + '</div></div>').join('')}</div>` + (S.reports.map((r, i) => quick('report:' + i, 'chart', r.title, sayDate(r.date) + ' · ' + r.summary, '查看')).join('') || '<div class="blank box"><h2>还没有完成的练习</h2><p>结束跟读或对话，就能在这里看到报告。</p>' + act('demo', '试练 5 项') + '</div>'));
}

function reportPage() {
  let r = S.reports[reportIndex];
  return '<div class="narrow">' + heads(r.title, r.summary, 'history', button('removeReport', '删除本次记录', 'choice danger')) + stack((r.tasks?.length ? '<div class="tags">' + r.tasks.map(([t, v]) => tag(t + ' · ' + v, v !== '已完成')).join('') + '</div>' : '') + (r.rows.length ? '<div class="box stack"><h3>表达记录</h3>' + r.rows.map(([e, v]) => row('<strong>' + esc(e) + '</strong>', tag(v, !['独立表达', '通过'].includes(v)))).join('') + '</div>' : '') + (r.tips?.length ? '<div class="box stack"><h3>改进建议</h3>' + r.tips.map(t => '<p>' + esc(t) + '</p>').join('') + '</div>' : '') + (r.lines.length ? '<div class="box stack"><h3>本次对话</h3>' + historyHTML(r.lines) + '</div>' : '') + row(button('book', '去单词本'), act('home', '返回首页'))) + '</div>';
}

function engineLabel() {
  if (chromeEnglish) return 'Chrome 离线英文';
  let s = meta.speech,
    m = P.engine === 'auto' ? s.models[0] || 'windows' : P.engine;
  return m === 'windows' ? s.windows.includes('en') ? 'Windows 本地识别' : '未检测到语音引擎' : 'Whisper · ' + m;
}

function accentName() {
  return P.accent ? '英音' : '美音';
}

function localVoices() {
  return (window.speechSynthesis?.getVoices() || []).filter(v => v.localService && v.lang.replace('_', '-').toLowerCase() === (P.accent ? 'en-gb' : 'en-us'));
}

function stopSpeak() {
  if (recordedPlayer) {
    recordedPlayer.pause();
    URL.revokeObjectURL(recordedPlayer.src);
    recordedPlayer = null;
  }
  clearTimeout(autoTimer);
  if (window.speechSynthesis) speechSynthesis.cancel();
  playing = false;
  amp = 0;
}

function read(t, slow = false, sequence = false, started = 0) {
  if (!t) return;
  if (!sequence) stopSpeak();
  let vs = localVoices(),
    v = vs.find(x => x.name === (screen === 'chat' && S.chat?.voice || P.voice)) || vs[0];
  if (!v) {
    let msg = '本机缺少' + accentName() + '声线，请在设置里检查或换另一种口音。';
    status(msg);
    notify(msg);
    return;
  }
  let u = new SpeechSynthesisUtterance(t);
  u.lang = v.lang;
  u.voice = v;
  u.rate = slow ? .62 : P.rate || rates[(screen === 'chat' ? S.chat?.level : S.lesson?.level) ?? 2];
  u.volume = P.volume / 100;
  u.onstart = () => {
    if (started > 0) {
      timings.push(Math.max(.01, (performance.now() - started) / 1000));
      if (timings.length > 30) timings.shift();
    }
    playing = true;
    amp = .46;
    status('朗读中 · 按住即可打断');
  };
  u.onend = () => {
    playing = false;
    amp = 0;
    lastActivity = Date.now();
    status(engineLabel() + ' · 按住空格也可以录音');
  };
  u.onerror = e => {
    playing = false;
    amp = 0;
    if (!['interrupted', 'canceled'].includes(e.error)) status('本机朗读失败，请检查声音设置');
    if (modal.open) notify('未能播放本机声音，请检查 Windows 英语语音包。');
  };
  speechSynthesis.speak(u);
}

function autoRead() {
  if (current()) autoTimer = setTimeout(() => read(lessonText()), 450);
}
let rec = null,
  ctx = null;

function audio64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 16384) s += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(s);
}

function toWav(samples, rate) {
  let n = Math.floor(samples.length * 16000 / rate),
    a = new Uint8Array(44 + n * 2),
    v = new DataView(a.buffer);
  for (let [p, s] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) a.set(new TextEncoder().encode(s), p);
  for (let [p, x] of [[4, 36 + n * 2], [16, 16], [24, 16000], [28, 32000], [40, n * 2]]) v.setUint32(p, x, true);
  for (let [p, x] of [[20, 1], [22, 1], [32, 2], [34, 16]]) v.setUint16(p, x, true);
  let j = 0;
  for (let i = 0; i < n; i++) {
    let k = Math.round((i + 1) * rate / 16000),
      s = 0,
      c = 0;
    while (j < k) {
      s += samples[j++] || 0;
      c++;
    }
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s / Math.max(c, 1))) * 32767, true);
  }
  return a;
}
let inputChoice = '',
  testWav = null,
  testURL = '',
  testRequest = null;

function micError(e) {
  const msg = {
    NotAllowedError: '麦克风权限被拒绝。请在地址栏左侧的站点设置里允许麦克风，并在 Windows 设置中允许桌面应用使用麦克风。',
    SecurityError: '麦克风被浏览器安全设置禁用，请用 Chrome 或 Edge 打开启动窗口中的本机地址。',
    NotFoundError: '没有找到麦克风。请确认麦克风已连接，并在 Windows 声音设置中检查输入设备。',
    NotReadableError: '无法读取麦克风。请关闭占用麦克风的通话或录音程序，检查设备后重试。',
    AbortError: '设备启动中断。请重新选择输入设备再试。',
    OverconstrainedError: '所选输入设备已断开。已切回系统默认，请重新录音。',
    NoBrowserMic: '请通过启动练习.cmd 在 Chrome 或 Edge 打开本机地址。当前页面不能使用麦克风。',
    NoSamples: '麦克风没有返回音频。请检查系统输入设备，或在麦克风测试中换一个设备。'
  };
  return msg[e.name] || '录音未启动（' + (e.name || '未知错误') + '）。请使用最新版 Chrome 或 Edge 重试。';
}

function micMsg(s) {
  if ($('#micMsg')) $('#micMsg').textContent = s;else if (modal.open) notify(s);else status(s);
}

function clearTestAudio() {
  testRequest?.abort();
  testRequest = null;
  const audio = $('#micAudio');
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.hidden = true;
  }
  if (testURL) URL.revokeObjectURL(testURL);
  testURL = '';
  testWav = null;
  if ($('#micResult')) $('#micResult').textContent = '';
  if ($('#micWords')) $('#micWords').disabled = true;
}

async function inputs() {
  const el = $('#micSource');
  if (!el || !navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default');
    if (!el.isConnected) return;
    el.replaceChildren(new Option('系统默认输入设备', ''));
    devs.forEach((d, i) => el.add(new Option(d.label || '麦克风 ' + (i + 1), d.deviceId)));
    if (devs.some(d => d.deviceId === inputChoice)) el.value = inputChoice;else if (devs.length) inputChoice = '';
  } catch {}
}
// Keep the browser recognizer local. Do not use a network recognizer or reopen the microphone.
let chromeEnglish = false,
  packBusy = false;
const englishPack = () => ({
  langs: ['en-US'],
  processLocally: true
});

function localSpeechType() {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  // Chromium versions with on-device processing and the audio-track overload.
  const major = Number(navigator.userAgent.match(/Chrome\/(\d+)/)?.[1]);
  return major >= 139 && R && 'processLocally' in R.prototype && typeof R.available === 'function' ? R : null;
}

function updatePack(message = '') {
  const button = $('#packButton'),
    label = $('#micEngine');
  if (!button) return;
  if (label) label.textContent = engineLabel();
  button.disabled = packBusy;
  button.textContent = packBusy ? '准备中…' : chromeEnglish ? '切回原引擎' : '启用 Chrome 离线英文';
  $('#packInfo').textContent = message || (chromeEnglish ? '本页的英文测试、跟读和对话均使用本机英文包。中文仍用原引擎。' : '首次启用可能需要联网下载英文包。录音在本机处理，切换后可用同一段录音再测。');
}

async function switchPack() {
  if (packBusy || testRequest || rec) return notify('请先结束录音或等待转写完成。');
  if (chromeEnglish) {
    chromeEnglish = false;
    updatePack();
    return;
  }
  const R = localSpeechType();
  if (!R) return updatePack('当前浏览器不支持此功能。请用新版 Chrome 打开启动窗口中的本机地址。');
  packBusy = true;
  updatePack('正在检查本机英文包…');
  let message = '';
  try {
    const state = await R.available(englishPack());
    if (state === 'unavailable') throw Error('此设备暂不支持浏览器离线英文。请保留 Windows 识别。');
    if (state === 'downloading') throw Error('浏览器正在下载英文包，完成后再点一次启用。');
    if (state !== 'available') {
      if (state !== 'downloadable' || typeof R.install !== 'function') throw Error('浏览器无法安装英文包，请保留 Windows 识别。');
      updatePack('请按浏览器提示下载英文包。完成前仍可使用 Windows 识别。');
      if (!(await R.install(englishPack())) || (await R.available(englishPack())) !== 'available') throw Error('英文包尚未就绪。请检查网络，稍后再点启用。');
    }
    chromeEnglish = true;
    message = '本页已启用 Chrome 离线英文。' + (testWav ? '请再点“测试英文转文字”，无需重录。' : '可以开始录音。');
  } catch (e) {
    message = e.name === 'Error' ? e.message : '英文包启用失败（' + e.name + '）。请检查 Chrome 的语言下载权限和网络后重试。';
  } finally {
    packBusy = false;
    updatePack(message);
  }
}

async function localTrackText(wav, signal) {
  const R = localSpeechType();
  if (!R || (await R.available(englishPack())) !== 'available') throw Error('Chrome 离线英文包不可用，请在麦克风测试中重新启用或切回原引擎。');
  if (wav.length < 6444) throw Error('录音太短，请等计时开始后再说话。');
  const sr = new R();
  sr.processLocally = true;
  if (sr.processLocally !== true) throw Error('无法保证本机识别，已停止。');
  sr.lang = 'en-US';
  sr.continuous = true;
  sr.interimResults = false;
  if (!ctx || ctx.state === 'closed') ctx = new AudioContext();
  await ctx.resume();
  const audio = await ctx.decodeAudioData(wav.slice().buffer);
  if (signal.aborted) throw new DOMException('取消', 'AbortError');
  const source = ctx.createBufferSource(),
    dest = ctx.createMediaStreamDestination();
  const track = dest.stream.getAudioTracks()[0];
  source.buffer = audio;
  source.connect(dest);
  // Play into the isolated track only. It cannot be heard through the speakers.
  return new Promise((resolve, reject) => {
    let done = false,
      tail,
      text = '';
    const abort = () => finish(new DOMException('取消', 'AbortError'));
    function finish(error) {
      if (done) return;
      done = true;
      clearTimeout(tail);
      signal.removeEventListener('abort', abort);
      source.onended = sr.onstart = sr.onresult = sr.onend = sr.onerror = null;
      if (error) try {
        sr.abort();
      } catch {}
      try {
        source.stop();
      } catch {}
      source.disconnect();
      track.stop();
      dest.disconnect();
      if (error) reject(error);else if (!text.trim()) reject(Error('Chrome 没听清这段录音，请回听后再试。'));else resolve({
        text: text.trim().slice(0, 600),
        engine: 'Chrome 离线英文'
      });
    }
    signal.addEventListener('abort', abort, {
      once: true
    });
    sr.onstart = () => source.start(ctx.currentTime + .15);
    sr.onresult = e => {
      text = Array.from(e.results).filter(x => x.isFinal).map(x => x[0].transcript).join(' ');
    };
    sr.onerror = e => finish(Error(e.error === 'no-speech' ? 'Chrome 没听清，请回听后再试。' : 'Chrome 离线英文识别失败（' + e.error + '）。可在麦克风测试中切回原引擎。'));
    sr.onend = () => finish();
    source.onended = () => {
      tail = setTimeout(() => {
        if (!done) try {
          sr.stop();
        } catch (e) {
          finish(e);
        }
      }, 800);
    };
    try {
      sr.start(track);
    } catch (e) {
      finish(e);
    }
  });
}
const offlineHint = '本机服务未连接。请保留启动练习的黑色窗口，重新双击“启动练习.cmd”，使用新打开的页面。';

async function pingSpeech() {
  const c = new AbortController(),
    t = setTimeout(() => c.abort(), 2500);
  let note = '',
    ok = false;
  try {
    const reply = await post('ping', {}, c.signal);
    const version = $('meta[name=version]').content;
    ok = reply.version === version;
    note = ok ? '本机服务已连接 · v' + version : '当前标签页与服务版本不一致，请打开本次启动时显示的地址。';
  } catch (e) {
    note = e.name === 'TypeError' || e.name === 'AbortError' ? offlineHint : e.message;
  } finally {
    clearTimeout(t);
  }
  const label = $('#micHost');
  if (label) {
    label.textContent = note;
    label.classList.toggle('warn', !ok);
  }
  return {
    ok,
    note
  };
}

async function transcribe(wav, lang, word, signal) {
  if (chromeEnglish && lang === 'en') return localTrackText(wav, signal);
  const data = {
    wav: audio64(wav),
    word,
    mode: P.engine,
    lang
  };
  // Retry only an interrupted local WAV request, after checking the same app session.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await post('listen', data, signal);
    } catch (e) {
      if (e.name !== 'TypeError' || signal.aborted) throw e;
      const check = await pingSpeech();
      if (!check.ok) throw Error(check.note);
      if (attempt) throw Error('本机服务仍在运行，但录音传输中断。请重新测试或切换到 Chrome 离线英文。');
      await wait(200);
    }
  }
}

function showMic() {
  if (busy || rec) return notify('请先结束当前录音或请求');
  stopSpeak();
  popup('麦克风测试', '<small class="wraptext" id="micHost" role="status">正在检查本机服务…</small>' + '<p>点一下开始录音，允许浏览器使用麦克风。出现计时后说一句英文，例如 <b>Can I have a coffee, please?</b></p>' + field('输入设备 · 本页练习也会使用此选择', '<select id="micSource"><option value="">系统默认输入设备</option></select>') + '<div class="stack"><progress id="micMeter" max="100" value="0" aria-label="输入音量"></progress>' + '<div class="small wraptext" id="micMsg" role="status">首次授权后可选择具体设备。5 秒后自动停止。</div>' + '<button class="btn primary" id="micStart" data-do="micStart">开始录音 · 5 秒</button>' + '<audio id="micAudio" aria-label="回放测试录音" controls hidden></audio></div>' + row('<strong id="micEngine">' + esc(engineLabel()) + '</strong>', '<button id="micWords" class="btn" data-do="micWords" disabled>测试英文转文字</button>') + '<div id="micResult" class="wraptext" role="status"></div>' + '<div class="stack" id="packRow"><button id="packButton" class="choice" data-do="switchPack">启用 Chrome 离线英文</button><small id="packInfo" class="wraptext" role="status"></small></div>' + '<small>测试不计入练习，不调用大模型。关闭窗口后丢弃测试录音。</small>' + row(button('micBack', '返回设置', 'choice'), button('close', '完成')), 'mic');
  inputs();
  updatePack();
  pingSpeech();
}

async function testText() {
  if (!testWav || testRequest || rec) return;
  const req = testRequest = new AbortController(),
    out = $('#micResult');
  $('#micWords').disabled = true;
  out.textContent = '本机正在识别…';
  const timer = setTimeout(() => req.abort(), 23000);
  try {
    $('#micAudio')?.pause();
    const result = await transcribe(testWav, 'en', false, req.signal);
    if (testRequest === req) out.textContent = '识别结果 · ' + result.text;
  } catch (e) {
    if (testRequest === req) out.textContent = e.name === 'AbortError' ? '本机识别超时，请用短句再试。' : e.message;
  } finally {
    clearTimeout(timer);
    if (testRequest === req) {
      testRequest = null;
      $('#micWords').disabled = false;
    }
  }
}

function cancelRec() {
  const r = rec;
  rec = null;
  if (!r) return;
  clearInterval(r.clock);
  clearTimeout(r.guard);
  r.str?.getTracks().forEach(t => t.stop());
  r.src?.disconnect();
  r.node?.disconnect();
  if (r.node) r.node.onaudioprocess = null;
  r.btn.classList.remove('record');
  amp = 0;
  if (r.test) {
    r.btn.textContent = '开始录音 · 5 秒';
    if ($('#micSource')) $('#micSource').disabled = false;
    if ($('#micMeter')) $('#micMeter').value = 0;
  } else r.btn.innerHTML = r.zh ? '按住说中文' : ic('mic', 22) + ' 按住说话';
}

function interruptMic(message) {
  if (!rec) return;
  cancelRec();
  micMsg(message);
}

async function beginRec(btn, trigger) {
  if (rec || !btn || busy) return;
  const zh = btn.id === 'zhhold',
    test = btn.id === 'micStart';
  if (!test && screen === 'chat' && S.chat?.ending) return;
  if (screen === 'chat' && !zh && !test && !connected) {
    settings();
    return;
  }
  if (screen === 'chat' && !zh && !test && S.chat?.pending) return notify('请先撤回或重试上一句');
  stopSpeak();
  if (test) {
    clearTestAudio();
    $('#micSource').disabled = true;
  }
  const r = rec = {
    btn,
    zh,
    test,
    trigger,
    parts: [],
    peak: 0,
    started: false
  };
  btn.classList.add('record');
  btn.textContent = test ? '取消打开麦克风' : '打开麦克风…';
  micMsg('正在打开麦克风，请先允许浏览器访问。看到计时再说话。');
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) throw {
      name: 'NoBrowserMic'
    };
    if (!ctx || ctx.state === 'closed') ctx = new AudioContext();
    r.guard = setTimeout(() => {
      if (rec === r) interruptMic('等待麦克风超时。请确认浏览器已允许录音，再试一次。');
    }, 30000);
    await ctx.resume();
    if (rec !== r) return;
    const audio = {
      echoCancellation: true,
      channelCount: 1,
      noiseSuppression: true,
      autoGainControl: true
    };
    if (inputChoice) audio.deviceId = {
      exact: inputChoice
    };
    const str = await navigator.mediaDevices.getUserMedia({
      audio
    });
    if (rec !== r) {
      str.getTracks().forEach(t => t.stop());
      return;
    }
    r.str = str;
    if (r.released || document.hidden) {
      cancelRec();
      micMsg('麦克风已授权。请再次按住说话，看到计时再开口。');
      return;
    }
    if (test) inputs();
    const track = str.getAudioTracks()[0];
    if (!track || track.readyState === 'ended') throw {
      name: 'NotFoundError'
    };
    track.onended = () => {
      if (rec === r) interruptMic('麦克风连接已中断。请重新选择输入设备。');
    };
    r.src = ctx.createMediaStreamSource(str);
    r.node = ctx.createScriptProcessor(2048, 1, 1);
    r.node.onaudioprocess = e => {
      if (rec !== r) return;
      const data = e.inputBuffer.getChannelData(0).slice();
      if (!r.started) {
        r.start = performance.now();
        r.started = true;
        clearTimeout(r.guard);
      }
      r.parts.push(data);
      amp = Math.min(1, Math.sqrt(data.reduce((s, x) => s + x * x, 0) / data.length) * 10);
      r.peak = Math.max(r.peak, amp);
    };
    r.src.connect(r.node);
    r.node.connect(ctx.destination);
    clearTimeout(r.guard);
    r.guard = setTimeout(() => {
      if (rec === r && !r.started) interruptMic(micError({
        name: 'NoSamples'
      }));
    }, 3500);
    r.clock = setInterval(() => {
      if (!r.started) return;
      const s = (performance.now() - r.start) / 1000;
      btn.textContent = (test ? '停止录音 ' : '松开发送 ') + s.toFixed(1) + ' s';
      if (test) $('#micMeter').value = Math.round(amp * 100);
      micMsg((test ? '请说英语 · ' : '') + '音量 ' + Math.round(amp * 100) + '% · Esc 取消');
      if (s >= (test ? 5 : 44)) endRec();
    }, 90);
  } catch (e) {
    if (rec !== r) return;
    if (e.name === 'OverconstrainedError') {
      inputChoice = '';
      if (test) inputs();
    }
    interruptMic(micError(e));
  }
}

async function endRec() {
  const r = rec;
  if (!r) return;
  if (!r.test && !r.str) {
    r.released = true;
    r.btn.textContent = '等待授权…';
    micMsg('请允许访问麦克风。授权完成后再次按住说话。');
    return;
  }
  cancelRec();
  lastActivity = Date.now();
  if (!r.parts.length) {
    micMsg(r.test ? '已取消。' : '未录到声音，请按住到出现计时再说话。');
    return;
  }
  const data = new Float32Array(r.parts.reduce((n, t) => n + t.length, 0));
  let pos = 0;
  for (const chunk of r.parts) {
    data.set(chunk, pos);
    pos += chunk.length;
  }
  const wav = toWav(data, ctx.sampleRate);
  if (r.test) {
    testWav = wav;
    testURL = URL.createObjectURL(new Blob([wav], {
      type: 'audio/wav'
    }));
    const audio = $('#micAudio');
    audio.src = testURL;
    audio.hidden = false;
    $('#micWords').disabled = false;
    const secs = data.length / ctx.sampleRate;
    micMsg('已录 ' + secs.toFixed(1) + ' 秒。' + (secs < .2 ? '录音太短，请重录。' : r.peak < .015 ? '音量很低，请检查静音开关或换一个输入设备。' : '请点播放回听，再点“测试英文转文字”。'));
    return;
  }
  if (!r.zh) recBuffer = wav;
  let released = performance.now(),
    pending = ++op;
  busy = true;
  request = new AbortController();
  status('本机正在转写…');
  $('#alt [data-do=abort]')?.classList.remove('hidden');
  let timeout = setTimeout(() => {
    if (op === pending) request.abort();
  }, 23000 + (chromeEnglish && !r.zh ? 1000 * data.length / ctx.sampleRate : 0));
  try {
    let res = await transcribe(wav, r.zh ? 'zh' : 'en', screen === 'lesson' && !S.lesson.phase, request.signal);
    if (pending !== op) return;
    busy = false;
    if (r.zh) {
      if ($('#query')) {
        $('#query').value = res.text;
        lookup();
      }
    } else if (screen === 'lesson') assess(res.text);else await chatSend(res.text, false, data.length / ctx.sampleRate, false, released);
  } catch (e) {
    if (pending !== op) return;
    let msg = e.name === 'AbortError' ? '识别超时，请换用较小模型。' : e.message;
    if (!r.zh) render();
    status(msg);
    notify(msg);
  } finally {
    clearTimeout(timeout);
    if (pending === op) {
      busy = false;
      $('#alt [data-do=abort]')?.classList.add('hidden');
    }
  }
}
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('#hold,#zhhold');
  if (!b || e.button !== 0 || rec) return;
  e.preventDefault();
  b.setPointerCapture(e.pointerId);
  beginRec(b, e.pointerId);
});
document.addEventListener('pointerup', e => {
  if (rec && rec.trigger === e.pointerId) endRec();
});
document.addEventListener('pointercancel', e => {
  if (rec && rec.trigger === e.pointerId) interruptMic('录音已取消');
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && rec) {
    e.preventDefault();
    interruptMic('录音已取消');
    return;
  }
  if (e.code === 'Space' && !modal.open && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && $('#hold')) {
    e.preventDefault();
    if (!e.repeat) beginRec($('#hold'), 'key');
  }
  if (e.key === 'Enter' && e.target.id === 'typed' && !e.isComposing && !e.shiftKey) {
    e.preventDefault();
    action('sendText');
  }
});
document.addEventListener('keyup', e => {
  if (e.code === 'Space' && rec?.trigger === 'key') endRec();
});
window.addEventListener('blur', () => {
  if (!rec) return;
  if (!rec.str) {
    if (!rec.test) rec.released = true;
    return;
  }
  interruptMic('窗口已切换，录音已停止。请回到页面重新录音。');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) interruptMic('页面已隐藏，录音已停止。');
});
window.addEventListener('pagehide', () => {
  cancelRec();
  clearTestAudio();
  stopSpeak();
});
window.addEventListener('beforeunload', e => {
  if (dirty || saveError) {
    e.preventDefault();
    e.returnValue = '';
  }
});
const preset = ['deepseek', 'qwen', 'custom'],
  domains = ['https://api.deepseek.com', 'https://dashscope.aliyuncs.com/compatible-mode/v1', ''],
  models = ['deepseek-flash', 'qwen-flash', ''];

function voiceMenu() {
  let vs = localVoices();
  return `<div class="stack">${row(choices('acc', ['美音', '英音'], P.accent), button('audition', ic('sound') + '试听', 'choice'))}
 ${vs.length ? field('只列出本机声线', '<select id="voice">' + opts(vs.map(v => v.name), Math.max(0, vs.findIndex(v => v.name === P.voice))) + '</select>') : '<small class="warn">未检测到此口音的本地声音。请在 Windows 设置 → 时间和语言 → 语音 → 管理声音中安装英语（美国或英国），再重开浏览器。不会调用云朗读。</small>'}
 ${field('朗读速度', '<select id="rate">' + opts(['随难度变化', '0.70 倍', '0.85 倍', '1.00 倍', '1.10 倍'], [0, ...rates].indexOf(P.rate)) + '</select>')}
 ${field('音量', '<input id="volume" type="range" min="0" max="100" value="' + Number(P.volume) + '">')}</div>`;
}

function timingReport() {
  const a = timings.slice().sort((x, y) => x - y),
    n = a.length;
  if (!n) return '尚无真实语音往返样本。按住发言并成功播放回答后统计。';
  const median = (a[Math.floor((n - 1) / 2)] + a[Math.floor(n / 2)]) / 2;
  return '本页最近 ' + n + ' / 30 轮 · 松开到开始播放，中位数 ' + median.toFixed(2) + ' 秒，P90 ' + a[Math.ceil(n * .9) - 1].toFixed(2) + ' 秒。';
}

function settings() {
  stopSpeak();
  let sp = meta.speech;
  popup('本机设置', `${row(button('micCheck', ic('mic', 18) + ' 麦克风测试', 'btn primary'), '<small>录音、回放和转文字 · 无需密钥</small>')}<div class="row"><h3>大模型连接</h3><span id="conn">${tag(connected ? '已连接' : '未连接', !connected)}</span></div>
 <small>${connected ? '当前连接只在本次运行有效。重新测试将替换当前连接。' : '本机练习无需密钥。真实对话发送必要文字，测试可能产生少量费用。'}</small>
 ${field('服务商', '<select id="kind">' + opts(['DeepSeek 官方', '阿里云百炼 · 千问', '自定义兼容接口'], 0) + '</select>')}
 <div id="rg" hidden>${field('密钥地域', '<select id="region">' + opts(['北京', '新加坡'], 0) + '</select>')}</div>
 <details id="adv"><summary>高级设置 · 地址与模型</summary>${stack(field('HTTPS 基础地址', input('url', domains[0])) + field('模型名', input('model', models[0])) + '<small>千问可填写匹配地域的业务空间地址。自定义需兼容 Chat Completions。</small>')}</details>
 <small class="wraptext" id="dest"></small>
 ${field('API Key · 仅本次进程有效', '<input type="password" id="secret" maxlength="1024" autocomplete="new-password" spellcheck="false" placeholder="粘贴密钥，提交后清空">')}
 ${row(act('test', '测试连接'), button('disconnect', '断开并清除密钥', 'choice'))}
 <div id="testMsg" role="status" class="small aqua"></div>
 <details><summary>语音、难度与陪练偏好</summary>${stack('<div id="voices">' + voiceMenu() + '</div>' + field('本机识别', '<select id="engine">' + ['auto', 'windows', 'base', 'tiny'].map((x, i) => '<option value="' + x + '" ' + (P.engine === x ? 'selected' : '') + '>' + ['自动选择', 'Windows 本机识别', 'Whisper · base', 'Whisper · tiny'][i] + '</option>').join('') + '</select>') + '<small class="wraptext">检测到 Windows 识别注册项：' + esc(sp.windows.join(' / ') || '无') + '。Whisper：' + esc(sp.models.join(', ') || '未安装') + '。注册项不代表可用，请实际跟读测试。将 whisper-cli.exe、同版依赖和 ggml-base.bin 或 ggml-tiny.bin 放在 ' + esc(meta.engine) + ' 后重新打开页面。</small>' + field('毒舌强度', '<select id="spice">' + opts(['关闭调侃', '1 · 温和', '2 · 轻松', '3 · 犀利', '4 · 吐槽'], P.spice) + '</select>') + '<label><input type="checkbox" id="remind" ' + (P.remind ? 'checked' : '') + '> 显示沉默提醒</label>')}</details>
 <details id="manage"><summary>课程、备份与恢复</summary>${stack('<small class="wraptext">个人数据 · ' + esc(meta.folder) + '<br>当前课程 · 咖啡店 v' + esc(meta.course.version) + '，原文保留 90 天。备份含私人文字，妥善保管。</small>' + row(button('backup', '导出个人备份'), button('restore', '恢复备份')) + row(button('pack', '安装课程包'), button('forget', '清除人物记忆', 'choice')) + '<input type="file" accept=".zip" id="upload" hidden>')}</details>
 <details><summary>本机 API 用量与响应时间</summary><p class="small">${timingReport()}</p><div class="small" id="usage"></div></details>
 ${row(button('exit', '退出程序并清除密钥', 'choice danger'), button('close', '完成'))}`, 'settings');
  if (serviceChoice) {
    let x = serviceChoice;
    $('#kind').value = x.k;
    $('#rg').hidden = x.k !== 1;
    $('#region').value = x.r;
    $('#model').value = x.model;
    $('#url').value = x.url;
    $('#adv').open = x.k !== 0;
  }
  dest();
  post('usage').then(d => {
    if ($('#usage')) $('#usage').innerHTML = d.usage.map(([a, n, t, u]) => esc(a) + ' · ' + n + ' 次 · ' + t + ' Tokens（' + u + ' 次用量未知）').join('<br>') || '暂无调用。仅记录尝试次数和已知用量，以服务商账单为准。';
  }).catch(() => {});
}

function dest() {
  let el = $('#dest');
  if (!el) return;
  let k = +$('#kind').value;
  try {
    let u = new URL($('#url').value.trim());
    if (u.protocol !== 'https:' || u.search || u.hash || u.username || u.password) throw Error();
    el.textContent = '请求地址 · ' + u.href.replace(/\/+$/, '') + '/chat/completions';
  } catch {
    el.textContent = '请使用不含查询参数和凭据的 HTTPS 地址';
  }
}

async function testConnection() {
  if (busy) return notify('请先等待或取消当前请求');
  let key = $('#secret').value.trim();
  $('#secret').value = '';
  if (!key) {
    $('#testMsg').textContent = '请先填写 API Key，未发送请求。';
    return;
  }
  let kind = preset[$('#kind').value],
    url = $('#url').value,
    modelName = $('#model').value;
  connected = false;
  nav();
  $('#conn').innerHTML = tag('连接中', true);
  $('#testMsg').textContent = '正在发送一条简短请求…';
  let rgn = +$('#region').value;
  await model({
    test: true,
    key,
    kind,
    url,
    model: modelName,
    region: ['北京', '新加坡'][$('#region').value]
  }, r => {
    serviceChoice = {
      k: preset.indexOf(kind),
      url,
      model: modelName,
      r: rgn
    };
    connected = true;
    nav();
    if ($('#testMsg')) $('#testMsg').textContent = '连接成功，密钥输入框已清空。';
    if (screen === 'chat') render();
  });
  if ($('#conn')) {
    $('#conn').innerHTML = tag(connected ? '已连接' : '未连接', !connected);
    if (!connected) $('#testMsg').textContent = $('#note').textContent || '连接未完成';
  }
}

function saveFile(b, name) {
  let url = URL.createObjectURL(new Blob([Uint8Array.from(atob(b), x => x.charCodeAt(0))], {
    type: 'application/zip'
  }));
  let a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
let fileKind = '',
  fileCode = '';

async function previewFile(f) {
  if (!f) return;
  if (f.size > 13000000) return notify('文件过大');
  await queue;
  let data = await post('preview', {
    type: fileKind,
    blob: audio64(new Uint8Array(await f.arrayBuffer()))
  });
  fileCode = data.code;
  confirmAct(fileKind === 'study' ? '恢复个人档案' : '切换词库版本', (fileKind === 'study' ? '备份时间 ' + new Date(data.date).toLocaleString() + '，记录 ' + data.reports + ' 次，收藏 ' + data.stars + ' 项。会先在本机保留一份恢复前的档案。' : '课程含 ' + data.words + ' 个词句，旧版本仍保留。') + ' 当前版本 ' + data.current + '，文件版本 ' + data.version + '。' + (data.version !== data.current && fileKind === 'study' ? '课程不同，缺少的词条请另行补装。' : ''), 'apply');
}

function typeIn() {
  stopSpeak();
  popup(screen === 'chat' ? '文字输入' : '文字试练', `<textarea autofocus id="typed" maxlength="550" placeholder="输入英语，回车发送"></textarea><small>${screen === 'chat' ? '发送给当前模型，计作文字表达。' : '只用于核对答案，不计入口语通过。'}</small>${act('sendText', '发送')}`, 'type');
  $('#typed').focus();
}

async function action(key) {
  let [a, b] = key.split(':'),
    i = +b;
  lastActivity = Date.now();
  if (screen === 'direct') readInputs();
  if (['home', 'scenes', 'people', 'book', 'history'].includes(a)) {
    go(a);
    return;
  }
  if (['daily', 'direct'].includes(a)) {
    setup(a);
    return;
  }
  if (a === 'close') {
    close();
    return;
  }
  if (a === 'micCheck') {
    showMic();
    return;
  }
  if (a === 'micBack') {
    close();
    settings();
    return;
  }
  if (a === 'micStart') {
    if (rec?.test) await endRec();else await beginRec($('#micStart'), 'test');
    return;
  }
  if (a === 'switchPack') {
    await switchPack();
    return;
  }
  if (a === 'micWords') {
    await testText();
    return;
  }
  if (a === 'settings') {
    if (rec) interruptMic('已停止录音');
    if (busy) return notify('请等待当前请求完成或取消处理');
    settings();
    return;
  }
  if (a === 'test') {
    await testConnection();
    return;
  }
  if (a === 'disconnect') {
    cancelPending();
    await post('disconnect');
    connected = false;
    nav();
    settings();
    if (screen === 'chat') render();
    return;
  }
  if (a === 'exit') {
    confirmAct('退出本机程序', '将停止本机服务并清除内存中的密钥。下次双击启动器即可继续。', 'stopServer');
    return;
  }
  if (a === 'stopServer') {
    await queue;
    if (saveError) return notify(saveError);
    clearOps();
    await post('exit');
    close();
    $('#bar').innerHTML = '';
    view.innerHTML = '<div class="blank"><h1>已安全退出</h1><p>服务已停止，可以关闭这个标签页。</p></div>';
    return;
  }
  if (a === 'backup') {
    await queue;
    if (saveError) throw Error(saveError);
    saveFile((await post('backup')).blob, 'SpeakFlow-' + Date.now() + '.zip');
    return;
  }
  if (a === 'restore' || a === 'pack') {
    fileKind = a === 'restore' ? 'study' : 'course';
    $('#upload').value = '';
    $('#upload').click();
    return;
  }
  if (a === 'apply') {
    await post('apply', {
      code: fileCode
    });
    location.reload();
    return;
  }
  if (a === 'forget') {
    confirmAct('清除人物记忆', '只清除人物间的互动摘要，保留学习记录。', 'forgetYes');
    return;
  }
  if (a === 'forgetYes') {
    S.mem = {};
    persist();
    close();
    return;
  }
  if (a === 'accent') {
    stopSpeak();
    popup('示范发音', '<div id="voices">' + voiceMenu() + '</div>' + act('close', '完成'));
    return;
  }
  if (a === 'acc') {
    stopSpeak();
    P.accent = i;
    P.voice = '';
    persist();
    $('#voices').innerHTML = voiceMenu();
    render();
    return;
  }
  if (a === 'audition') {
    read('Could I have a coffee with milk, please?');
    return;
  }
  if (a === 'scene') {
    setup('direct', i);
    return;
  }
  if (a === 'voice') {
    read(i === 4 && meta.alex ? meta.alex.examples[0].lines[P.spice][0] : people[i][2]);
    return;
  }
  if (a === 'alexPreview') {
    showAlex(true);
    return;
  }
  if (a === 'alexHear') {
    read(meta.alex.examples[previewCase].lines[previewSpice][0]);
    return;
  }
  if (a === 'alexCase') {
    previewCase = i;
    showAlex();
    return;
  }
  if (a === 'alexHeat') {
    previewSpice = i;
    showAlex();
    return;
  }
  if (a === 'alexApply') {
    P.spice = previewSpice;
    persist();
    close();
    render();
    notify('已更新 Alex 的调侃强度');
    return;
  }
  if (a === 'alexQuiet') {
    if (!P.spice) {
      notify('已在设置中关闭调侃');
      return;
    }
    S.chat.quiet = !S.chat.quiet;
    persist();
    render();
    notify(S.chat.quiet ? '本场后续回复使用认真语气' : '本场恢复原强度');
    return;
  }
  if (a === 'person' || a === 'randomPerson') {
    P.persona = a === 'person' ? i : rand(7);
    persist();
    render();
    return;
  }
  if (a === 'level' || a === 'mode') {
    form[a] = i;
    render();
    return;
  }
  if (a === 'random') {
    form.random = !!i;
    render();
    return;
  }
  if (a === 'n') {
    form.custom = i === 4;
    form.count = [5, 10, 15, 20, 8][i];
    render();
    return;
  }
  if (a === 'swap') {
    form.swap = !form.swap;
    render();
    return;
  }
  if (a === 'startL') {
    startL();
    return;
  }
  if (a === 'demo') {
    newLesson(sample.every(k => index[k]) ? [...sample] : draw(items, 2, 5, S), 2);
    return;
  }
  if (a === 'resumeL') {
    go('lesson');
    return;
  }
  if (a === 'replaceL') {
    newLesson(preview.ids, preview.l, preview.review);
    close();
    return;
  }
  if (a === 'resumeC') {
    if (S.chat.ending && S.chat.ending < Date.now()) finish();else go('chat');
    return;
  }
  if (a === 'fromLesson') {
    form = {
      level: S.lesson.level,
      mode: 0,
      scene: 0,
      swap: false,
      persona: +$('#lesson-p').value
    };
    previewChat(S.lesson.ids);
    return;
  }
  if (a === 'finishL') {
    S.lesson = null;
    persist();
    go('home');
    return;
  }
  if (a === 'retrySkips') {
    let l = S.lesson;
    S.lesson = null;
    newLesson(l.skips, l.level, true);
    return;
  }
  if (a === 'startC') {
    previewChat();
    return;
  }
  if (a === 'begin') {
    begin();
    return;
  }
  if (a === 'sub') {
    S.chat.sub = !S.chat.sub;
    render();
    return;
  }
  if (a === 'historyToggle') {
    historyOpen = !historyOpen;
    render();
    return;
  }
  if (a === 'redo') {
    redo();
    return;
  }
  if (a === 'retry') {
    await chatSend('', false, 0, true);
    return;
  }
  if (a === 'end') {
    finish();
    return;
  }
  if (a === 'undoEnd') {
    S.chat.ending = 0;
    persist();
    render();
    return;
  }
  if (a === 'translate') {
    helper(lastNpc());
    return;
  }
  if (a === 'hint' || a === 'hintAll') {
    helpBox(a === 'hintAll');
    return;
  }
  if (a === 'example') {
    read(S.chat.examples[i]);
    return;
  }
  if (a === 'help') {
    if (busy) return notify('请等待当前请求完成或取消处理');
    helper();
    return;
  }
  if (a === 'localHelp') {
    lookup();
    return;
  }
  if (a === 'ask') {
    let val = $('#query').value.trim();
    if (!val || !connected) return notify('请先连接模型并输入要问的内容');
    await model({
      help: val
    }, r => showHelp(r.reply));
    return;
  }
  if (a === 'report') {
    reportIndex = i;
    go('report');
    return;
  }
  if (a === 'removeReport') {
    confirmAct('删除记录', '删除这次报告和对话原文，不改动复习进度。', 'removeYes');
    return;
  }
  if (a === 'removeYes') {
    S.reports.splice(reportIndex, 1);
    persist();
    go('history');
    return;
  }
  if (a === 'bookTab') {
    bookTab = i;
    render();
    return;
  }
  if (a === 'listen') {
    read(index[b].en);
    return;
  }
  if (a === 'favorite') {
    let x = study(b);
    x.fav = !x.fav;
    persist();
    render();
    return;
  }
  if (a === 'practice') {
    newLesson([b], index[b].levels[0], true);
    return;
  }
  if (a === 'review') {
    newLesson(dueIds(), 2, true);
    return;
  }
  if (a === 'fast') {
    S.lesson.fast = !S.lesson.fast;
    persist();
    render();
    return;
  }
  if (a === 'next' || a === 'skip') {
    advance(a === 'skip');
    return;
  }
  if (a === 'again') {
    evalMsg = null;
    render();
    return;
  }
  if (a === 'wrong') {
    if (evalMsg && !evalMsg.pass && !evalMsg.typed) {
      S.lesson.tries = Math.max(0, S.lesson.tries - 1);
      persist();
    }
    evalMsg = null;
    render();
    return;
  }
  if (a === 'localWord') {
    read(current().en, true);
    return;
  }
  if (a === 'parts') {
    let t = lessonText().split(' ');
    stopSpeak();
    if (t.length === 1) {
      read(t[0], true);
      return;
    }
    for (let j = 0; j < t.length; j += 3) read(t.slice(j, j + 3).join(' '), true, true);
    return;
  }
  if (a === 'read' || a === 'slow') {
    read(screen === 'chat' ? lastNpc() : lessonText(), a === 'slow');
    return;
  }
  if (a === 'abort') {
    cancelPending();
    render();
    return;
  }
  if (a === 'type') {
    if (S.chat?.pending && screen === 'chat') return notify('请先重试或撤回上句');
    if (busy) return notify('请等待处理或取消');
    if (screen === 'chat' && !connected) settings();else typeIn();
    return;
  }
  if (a === 'sendText') {
    let t = $('#typed')?.value.trim();
    if (!t) return;
    close();
    if (screen === 'chat') await chatSend(t, true);else assess(t, true);
    return;
  }
  if (a === 'playMine' && recBuffer) {
    stopSpeak();
    let u = URL.createObjectURL(new Blob([recBuffer], {
        type: 'audio/wav'
      })),
      au = new Audio(u);
    recordedPlayer = au;
    au.onended = () => {
      URL.revokeObjectURL(u);
      recordedPlayer = null;
    };
    await au.play();
  }
}
document.addEventListener('click', e => {
  let b = e.target.closest('[data-do]');
  if (b) action(b.dataset.do).catch(e => notify(e.message));
});
document.addEventListener('input', ({
  target: t
}) => {
  if (t.id === 'search') {
    search = t.value;
    $('#results').innerHTML = bookRows();
  }
  if (t.id === 'url' || t.id === 'model') {
    $('#secret').value = '';
    dest();
  }
});
document.addEventListener('change', ({
  target: t
}) => {
  let n = +t.value;
  if (t.id === 'micSource') {
    inputChoice = t.value;
    clearTestAudio();
    micMsg('已切换输入设备，请重新录音。');
    return;
  }
  if (t.id === 'scene' || t.id === 'persona') {
    form[t.id] = n;
    readInputs();
    render();
  }
  if (t.id === 'kind') {
    $('#rg').hidden = n !== 1;
    $('#region').value = 0;
    $('#adv').open = n !== 0;
    $('#model').value = models[n];
    $('#url').value = domains[n];
    $('#secret').value = '';
    dest();
  }
  if (t.id === 'region') {
    $('#url').value = n ? 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1' : domains[1];
    $('#secret').value = '';
    dest();
  }
  if (t.id === 'upload') previewFile(t.files[0]).catch(e => notify(e.message));
  if (t.id === 'engine') chromeEnglish = false;
  if (['volume', 'rate', 'spice', 'voice', 'remind', 'engine'].includes(t.id)) {
    P[t.id] = {
      volume: n,
      spice: n,
      rate: [0, ...rates][n],
      voice: localVoices()[n]?.name || '',
      remind: t.checked,
      engine: t.value
    }[t.id];
    persist();
  }
});
setInterval(() => {
  if (screen !== 'chat' || !S.chat || modal.open || busy || rec || playing || document.hidden) {
    lastActivity = Date.now();
    return;
  }
  let s = (Date.now() - lastActivity) / 1000;
  if (S.chat.ending) {
    let left = Math.ceil((S.chat.ending - Date.now()) / 1000);
    if (left <= 0) finish();else if ($('#closing')) $('#closing').textContent = left + ' 秒后生成报告 · 可选择继续';
  } else if (P.remind && $('#idle')) {
    if (s > 600) {
      go('home');
      return;
    }
    $('#idle').textContent = s >= 180 ? '已暂停，按住继续' : s >= 60 ? '点「给我提示」查看关键词' : s >= 30 ? '慢慢来，可以先说一句简单的。' : s >= 15 ? '需要一点提示吗？' : '';
  }
}, 500);

async function boot() {
  meta = await post('init');
  S = meta.state;
  rev = meta.rev;
  connected = meta.connected;
  items = meta.course.items;
  index = Object.fromEntries(items.map(v => [v.id, v]));
  P = S.prefs = {
    persona: 4,
    spice: 3,
    accent: 0,
    engine: 'auto',
    volume: 92,
    rate: 0,
    remind: true,
    ...S.prefs
  };
  window.speechSynthesis?.getVoices();
  if (S.chat?.ending && S.chat.ending < Date.now()) finish(true);
  render();
}
boot().catch(e => view.textContent = '启动失败，请重开本机程序。' + e.message);

// The local preview never sends a model request.
let previewSpice = 3,
  previewCase = 0;

function showAlex(reset = false) {
  if (reset) {
    previewSpice = P.spice;
    previewCase = 0;
  }
  stopSpeak();
  const card = meta.alex,
    example = card.examples[previewCase],
    line = example.lines[previewSpice];
  popup('Alex · 毒舌无比', `<p>${esc(card.profile)}</p>
 <div class="focus">${tag('离线示例')} <small>本地试听免费。真实回复由你连接的模型生成。</small></div>
 ${choices('alexCase', card.examples.map(e => e.title), previewCase)}
 <div class="box stack"><div><small>你</small><h3>${esc(example.user)}</h3><small>${esc(example.zh)}</small></div>
 <div class="barline">${row('<strong class="aqua">Alex</strong>', icon('alexHear', 'sound', '试听示例'))}
 <h3>${esc(line[0])}</h3><p>${esc(line[1])}</p></div></div>
 ${choices('alexHeat', card.controls.map((s, k) => k + ' · ' + s[0]), previewSpice)}
 <small>新手友好最高 1 档，稍加一等最高 2 档。遇到紧张、求助或明确表示不想被调侃时收敛。示例展示原档效果。</small>
 ${row(button('close', '返回'), act('alexApply', '应用到 Alex'))}`, 'alexPreview');
}

function alexIntro(c) {
  if (c.persona !== 4 || !meta.alex || !P.spice || !c.open || c.mode === 3 || c.sw || c.mode === 1 && form.topic) return c.open;
  const i = c.mode === 1 ? 8 : c.scene;
  if (c.level === 0) return meta.alex.simpleOpen[i];
  if (c.level === 1 || P.spice <= 2) return meta.alex.moderateOpen[i];
  return meta.alex.scenes[i][0];
}

function requestQuiet(t) {
  return /别(?:再)?(?:吐槽|开玩笑|调侃|挖苦)|认真点|不要开玩笑|别毒舌|\b(stop (teasing|roasting|joking)|no (more )?(jokes?|sarcasm)|be serious|don['’]t make fun of me)\b/i.test(t);
}
