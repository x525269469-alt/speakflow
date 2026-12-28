'use strict';

const glyph = {
  logo: 'M2 10v4M7 6v12M12 2v20M17 7v10M22 10v4',
  home: 'M3 10 12 3l9 7v10H3zM9 20v-7h6v7',
  layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  users: 'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M8 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8M16 4a4 4 0 0 1 0 7m2 4q4 1 4 6',
  book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  chart: 'M4 20v-8m8 8V4m8 16V8',
  settings: 'M10 2h4l.6 2.6 2 .9 2.4-1.1 2.5 3.5-1.8 2v3.8l1.8 2-2.5 3.6-2.4-1-2 .9L14 22h-4l-.6-2.8-2-.9-2.4 1-2.5-3.6 1.8-2V10l-1.8-2L5 4.4l2.4 1.1 2-.9zM12 8.4a3.6 3.6 0 1 0 .01 0',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  back: 'M20 12H4m6-6-6 6 6 6',
  right: 'm9 5 7 7-7 7',
  x: 'm6 6 12 12M6 18 18 6',
  cup: 'M4 9h13v6a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6zM17 10h2a3 3 0 0 1 0 6h-2M7 3v2m4-3v3m4-2v2',
  mic: 'M9 6a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3',
  sound: 'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 6q6 6 0 12',
  message: 'M21 11a9 8 0 0 1-9 8l-8 2 1-5A9 8 0 1 1 21 11zM8 10h8m-8 4h4',
  star: 'm12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  check: 'm4 12 5 5 11-11',
  repeat: 'M4 10a8 8 0 1 1 2 8M4 4v6h6',
  stop: 'M5 5h14v14H5z',
  clock: 'M12 3a9 9 0 1 0 .01 0M12 7v5l4 2',
  bed: 'M2 5v15M22 20v-8q0-4-4-4h-6v8m-10 0h20M7 8a3 3 0 1 0 .1 0',
  bag: 'M4 7h16l1 14H3zM8 9V6a4 4 0 0 1 8 0v3',
  box: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M8 5l8 5',
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15',
  case: 'M3 7h18v13H3zM8 7V4h8v3M3 12q9 4 18 0M12 12v4',
  game: 'M6 5h12q3 0 4 13-1 4-6-2H8q-5 6-6 2Q3 5 6 5M6 10h5M8.5 8v4m7-1h.5M18 9h.5',
  spark: 'm10 3 2.5 7.5L20 13l-7.5 2.5L10 23l-2.5-7.5L1 13l6.5-2.5zM19 1v6m-3-3h6',
  keyboard: 'M2 5h20v14H2zM6 9h1m4 0h1m4 0h1M8 15h8',
  shuffle: 'M3 6h3c6 0 6 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3M14 8q1-2 4-2h3m-3-3 3 3-3 3'
};

function ic(n, size = 19) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${n === 'logo' ? 3.4 : 1.75}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyph[n]}"/></svg>`;
}

function ill(d) {
  let c = d ? '#92fff3' : '#e4dfff',
    b = d ? '#15978f' : '#6950ce',
    a = d ? '#084657' : '#392a81',
    f = d ? '#ddfffb' : '#fdfbff',
    id = d ? 'l' : 't';
  let g = `url(#${id})`;
  return `<svg aria-hidden="true" class="ill" viewBox="0 0 220 180"><defs><linearGradient id="${id}" x1="0" x2=".9" y1="0" y2="1"><stop stop-color="${c}"/><stop offset=".56" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient></defs>
 <g stroke="${c}" fill="${g}" stroke-width="1.3">
 ${d ? `<g transform="rotate(19 132 90)" opacity=".48"><rect x="94" y="32" width="88" height="111" rx="17"/><path d="M139 44v21l9-5 9 5V44" fill="${c}"/></g>
 <g transform="rotate(5 115 93)" opacity=".8"><rect x="71" y="29" width="88" height="112" rx="17"/></g>
 <g transform="rotate(-14 92 92)"><rect x="46" y="35" width="92" height="118" rx="17" fill="${a}"/><rect x="46" y="31" width="92" height="117" rx="17"/><text x="91" y="98" fill="${f}" font-size="41" font-family="Segoe UI" font-weight="600" text-anchor="middle" stroke="none">Aa</text><path stroke-width="3" stroke-linecap="round" d="M70 115h43m-43 8h24"/></g>` : `<g transform="rotate(10 135 101)" opacity=".78"><path d="M103 77h46q34 0 34 31 0 17-14 26l3 18-23-12h-33q-35 0-35-31z"/><path d="M112 113h40m-24 9h24" stroke-width="3" stroke-linecap="round"/></g>
 <g transform="rotate(-9 100 74)"><path d="M79 30h32a44 44 0 1 1 0 88H87l-27 14 4-17a44 44 0 0 1 15-85z"/><path d="M64 69v11m11-19v27m12-36v44m12-36v29m12-33v36m12-25v13" fill="none" stroke="${f}" stroke-width="6" stroke-linecap="round"/></g>`}
 <path d="M174 22q0 12 12 12-12 0-12 12 0-12-12-12 12 0 12-12M31 100q0 7 7 7-7 0-7 7 0-7-7-7 7 0 7-7" fill="${f}"/><circle cx="51" cy="25" r="2"/><circle cx="191" cy="67" r="3"/></g></svg>`;
}
let ani,
  amp = 0;

function wave() {
  cancelAnimationFrame(ani);
  const c = document.querySelector('#wave');
  if (!c) return;
  const ctx = c.getContext('2d'),
    reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = 0,
    energy = 0;
  function frame(now) {
    if (!c.isConnected) return;
    if (!reduce) ani = requestAnimationFrame(frame);
    if (now - last < 42 && last) return;
    last = now;
    let w = c.clientWidth,
      h = c.clientHeight,
      d = Math.min(2, devicePixelRatio);
    if (!w) return;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
      c.width = w * d;
      c.height = h * d;
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, w, h);
    let t = now / 1800;
    energy += (amp - energy) * .35;
    let m = ctx.createLinearGradient(0, 0, w, 0);
    [[0, '#11bfb000'], [.18, '#17ceca'], [.37, '#53ffdf'], [.5, '#a2f6ff'], [.66, '#80b5ff'], [.82, '#9880ff'], [1, '#9163ff00']].forEach(([s, col]) => m.addColorStop(s, col));
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let j = 0; j < 62; j++) {
      let k = j / 61,
        u = k * 2 - 1;
      ctx.beginPath();
      for (let i = 0; i <= 280; i++) {
        let r = i / 280,
          x = 2 * r - 1;
        let env = Math.pow(Math.cos(x * 1.57), 2.1);
        let y = env * ((.51 + .13 * Math.sin(t + x * 6)) * Math.sin(x * 8 + t + u * 2.2) + .34 * Math.cos(11 * x - t * .81 - u * 2.6) + .2 * Math.sin(x * 16 + t + u * 4.7));
        let yy = h * (.51 + (.34 + energy * .135) * y);
        if (!i) ctx.moveTo(0, yy);else ctx.lineTo(r * w, yy);
      }
      ctx.globalAlpha = j % 10 === 0 ? .44 : .094;
      ctx.strokeStyle = m;
      ctx.lineWidth = j % 10 === 0 ? 1.2 : .75;
      ctx.stroke();
    }
    ctx.fillStyle = m;
    for (let j = 0; j < 290; j++) {
      let r = j * .618 % 1,
        x = r * 2 - 1;
      ctx.globalAlpha = .45 * Math.abs(Math.cos(j * .7));
      ctx.fillRect(w * r, h * (.48 + .42 * Math.cos(21.89 * j + .35 * t) * (1 - x * x)), j % 5 ? 1 : 2, 1.5);
    }
  }
  frame(performance.now());
}
