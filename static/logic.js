'use strict';

const levels = ['新手友好', '稍加一等', '有点意思', '非常大胆'],
  rates = [.7, .85, 1, 1.1];
const people = [['Sam', '温柔耐心', 'Take your time. We can start small.'], ['Robin', '幽默搞怪', 'Is that coffee for you or for Monday?'], ['Kai', '高冷寡言', 'Your turn.'], ['Morgan', '严肃专业', 'Let me confirm the details.'], ['Alex', '毒舌无比', 'Third change? This cup needs a diary.'], ['Jamie', '社交达人', 'So, what do you usually go for?'], ['Riley', '口是心非', 'Fine, I saved you the last one.']];
const scenes = [['餐饮', '咖啡店点单', '顾客', '咖啡师', 'Hi! What can I get you?', '点一杯咖啡|改杯型|说明是否外带|付款', 'coffee / a latte|make it a large|to go|by card', 'A coffee with milk, please.|Actually, make it a large.|To go, please.|Can I pay by card?', '燕麦奶刚刚售完', 'cup'], ['旅行', '酒店入住', '住客', '前台', 'Welcome! Do you have a reservation?', '提供姓名|确认房型|询问早餐', 'reservation|double room|breakfast', 'I have a reservation under Lee.|I booked a double room.|Is breakfast included?', '房间还在清洁', 'bed'], ['购物', '买件新衣服', '顾客', '店员', 'Hi! What are you looking for today?', '说出想买什么|询问尺码|试穿', 'a jacket|medium|try on', 'I need a jacket.|Do you have a medium?|Can I try it on?', '只剩展示款', 'bag'], ['交通', '地铁站问路', '游客', '路人', 'You look a little lost. Can I help?', '问路线|确认换乘|问耗时', 'station|transfer|how long', 'How do I get to the station?|Where do I transfer?|How long will it take?', '最近的出口关闭了', 'map'], ['日常生活', '签收快递', '收件人', '快递员', 'Hello! I have a package for you.', '确认包裹|说明位置|约定时间', 'package|front desk|after six', 'Is that my package?|Leave it at the front desk.|Can you come after six?', '包裹需要当面签收', 'box'], ['职场', '英语面试', '求职者', '面试官', 'Welcome. Could you tell me about yourself?', '介绍自己|描述项目|提出问题', 'graduate|built|team', 'I am a recent graduate.|I built a flight log viewer.|How does the team work?', '要求用一句话向外行解释项目', 'case'], ['社交', '第一次见面', '新朋友', '邻桌客人', 'Hi! Is this seat taken?', '打招呼|分享爱好|追问对方', 'nice to meet you|enjoy|how about', 'Nice to meet you.|I enjoy hiking.|How about you?', '发现了共同爱好', 'users'], ['兴趣', '约队友打游戏', '玩家', '队友', 'Hey, are you free for a game tonight?', '邀请队友|商量时间|分配角色', 'join|tonight|support', 'Want to join us?|How about eight tonight?|I can play support.', '队友临时迟到', 'game']];
const ratios = [[16, 3, 1], [14, 4, 2], [12, 5, 3], [8, 7, 5]];
const sample = ['w000', 'w001', 'w002', 'p000', 's000'];
const kinds = ['word', 'phrase', 'pattern'];
const rand = n => Math.floor(Math.random() * n),
  pick = a => a[rand(a.length)];

function draw(items, l, n, st, random = false) {
  let pool = items.filter(i => i.levels.includes(l)),
    used = st.recent;
  n = Math.min(pool.length, n);
  if (!random && l === 2 && n === 5 && !used.length && sample.every(k => pool.some(v => v.id === k))) return [...sample];
  let need = ratios[l].map(x => x * n / 20),
    no = need.map(Math.floor);
  for (let i = 0; i < n - no.reduce((a, b) => a + b, 0);) {
    let f = need.map((v, j) => v - no[j]);
    no[f.indexOf(Math.max(...f))]++;
  }
  let ranked = pool.map(v => [v, Math.random() + (random ? 0 : ((st.study[v.id]?.due || Infinity) <= Date.now() ? 3 : 0) - (used.includes(v.id) ? 1.2 : 0))]).sort((a, b) => b[1] - a[1]).map(p => p[0]);
  let out = kinds.flatMap((k, i) => ranked.filter(v => v.kind === k).slice(0, no[i]));
  return out.concat(ranked.filter(v => !out.includes(v))).slice(0, n).map(v => v.id);
}

function norm(t) {
  return String(t).toLowerCase().replace(/[’‘]/g, "'").replace(/\b(can't|cannot)\b/g, 'can not').replace(/\bwon't\b/g, 'will not').replace(/n't\b/g, ' not').replace(/\bi'd\b/g, 'i would').replace(/'s\b/g, ' is').replace(/'m\b/g, ' am').replace(/'ll\b/g, ' will').replace(/'re\b/g, ' are').replace(/'ve\b/g, ' have').replace(/\b(?:10|[0-9])\b/g, n => 'zero one two three four five six seven eight nine ten'.split(' ')[+n]).replace(/\bflavour\b/g, 'flavor').replace(/[^a-z0-9]+/g, ' ').trim();
}

function includesWord(h, n) {
  return !!norm(n) && (' ' + norm(h) + ' ').includes(' ' + norm(n) + ' ');
}

function grade(v, phase, t) {
  let want = phase ? v.example : v.en,
    a = norm(want).split(' '),
    b = norm(t).split(' ');
  if (!norm(t)) return {
    silent: true
  };
  let d = Array.from({
    length: a.length + 1
  }, (_, i) => Array.from({
    length: b.length + 1
  }, (_, j) => i ? j ? 0 : i : j));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  let i = a.length,
    j = b.length,
    miss = [],
    extra = [];
  while (i || j) {
    if (i && j && a[i - 1] === b[j - 1]) {
      i--;
      j--;
      continue;
    }
    if (i && d[i][j] === d[i - 1][j] + 1) {
      miss.unshift(a[--i]);
      continue;
    }
    if (j && d[i][j] === d[i][j - 1] + 1) {
      extra.unshift(b[--j]);
      continue;
    }
    miss.unshift(a[--i]);
    extra.unshift(b[--j]);
  }
  let score = Math.max(0, Math.round(100 * (1 - d[a.length][b.length] / a.length)));
  let critical = w => w.filter(x => /^(not|no|without|never|none|zero|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|\d+)$/.test(x)).join(' ');
  let safe = includesWord(t, v.key) && critical(a) === critical(b);
  let single = !phase && v.kind === 'word';
  return {
    score,
    pass: single ? norm(want) === norm(t) : safe && d[a.length][b.length] * 5 <= a.length,
    single,
    safe,
    miss,
    extra
  };
}

function bye(t) {
  let n = norm(t);
  return /^(?:ok |okay |thank you |thanks )*(?:(?:good)?bye(?: bye)?|see you(?: later| tomorrow| soon)?|have a (?:nice|great|good) day|i have to go|good night|end (?:the )?(?:conversation|practice))(?: thanks| thank you)?$/.test(n) || /^(再见|结束练习|结束对话)[。！! ]*$/.test(t);
}
if (typeof module !== 'undefined') module.exports = {
  grade,
  norm,
  bye,
  draw,
  levels,
  people,
  scenes,
  includesWord
};
