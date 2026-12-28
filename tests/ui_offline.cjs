const {
    chromium
  } = require('playwright'),
  fs = require('fs'),
  assert = require('assert');
const dir = require('node:path').join(require('node:os').tmpdir(), 'speakflow-ui-' + Date.now());
fs.mkdirSync(dir);
const host = 'http://127.0.0.1:23456';
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    headless: true,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-component-update', '--disable-domain-reliability', '--disable-breakpad', '--no-first-run', '--disable-sync', '--disable-default-apps', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
  });
  try {
    const p = await browser.newPage({
      viewport: {
        width: 1440,
        height: 920
      },
      acceptDownloads: true
    });
    const errors = [],
      outside = [];
    p.on('pageerror', e => {
      errors.push(e.message);
      console.log('Error:', e.message, e.stack);
    });
    p.on('console', m => {
      if (m.type() === 'error') console.log('console', m.text());
    });
    p.on('request', r => {
      if (!r.url().startsWith(host) && !r.url().startsWith('blob:')) outside.push(r.url());
    });
    p.setDefaultTimeout(8000);
    const click = async a => p.locator('[data-do="' + a + '"]:visible').last().click();
    const snap = async a => {
      await p.waitForTimeout(320);
      await p.screenshot({
        path: dir + '/' + a + '.png',
        fullPage: true
      });
    };
    let course = JSON.parse(fs.readFileSync('courses/coffee.json', 'utf8'));
    let state = JSON.parse(JSON.stringify({
        prefs: {},
        recent: [],
        reports: [],
        study: {},
        mem: {},
        lesson: null,
        chat: null
      })),
      rev = 0,
      connected = false;
    let modelCalls = [],
      routeModel = async () => ({
        reply: 'Got it. What size?',
        done: [0],
        tip: '',
        end: false,
        facts: 'coffee'
      }),
      result = 'coffee';
    await p.route('**/*', async route => {
      let req = route.request(),
        url = new URL(req.url());
      if (url.origin !== host) return route.abort();
      let file = url.pathname.slice(1) || 'index.html';
      if (req.method() === 'GET' && ['index.html', 'app.css', 'app.js', 'logic.js', 'art.js'].includes(file)) return route.fulfill({
        path: 'static/' + file
      });
      let d = req.postDataJSON(),
        r = {};
      if (file === 'init') r = {
        alex: JSON.parse(fs.readFileSync('characters/Alex.json', 'utf8')),
        course,
        rev,
        state,
        connected,
        speech: {
          windows: ['en'],
          models: []
        },
        folder: 'QA',
        engine: 'QA'
      };
      if (file === 'usage') r = {
        usage: []
      };
      if (file === 'save') {
        state = d.st;
        r = {
          rev: ++rev
        };
      }
      if (file === 'listen') r = {
        text: result
      };
      if (file === 'model') {
        modelCalls.push(d);
        if (d.test) {
          connected = true;
          r = {
            connected: true
          };
        } else r = await routeModel(d);
      }
      if (file === 'disconnect') connected = false;
      await route.fulfill({
        json: r
      });
    });
    await p.goto(host);
    await p.waitForSelector('.brand');
    const val = exp => p.evaluate(exp),
      type = async t => {
        await click('type');
        await p.fill('#typed', t);
        await click('sendText');
        await p.waitForFunction(() => !busy);
      };
    await snap('home');
    await click('settings');
    await click('test');
    assert.equal(modelCalls.length, 0);
    await snap('settings');
    await click('close');
    await click('demo');
    await snap('course');
    await type('coffee');
    assert.equal(await val('S.lesson.i'), 0);
    assert.equal(await p.locator('[data-do=next]').count(), 0);
    await click('favorite:w000');
    await p.waitForFunction(() => !dirty);
    await p.reload();
    await click('resumeL');
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 2; j++) {
        if (i === 0 && j === 0) {
          await p.evaluate('window.beforeAudio=!!navigator.mediaDevices');
          console.log('fake media available?', await val('window.beforeAudio'));
          if (await val('window.beforeAudio')) {
            let box = await p.locator('#hold').boundingBox();
            await p.mouse.move(box.x + 50, box.y + 14);
            await p.mouse.down();
            await p.waitForTimeout(1060);
            await p.mouse.up();
            await p.waitForTimeout(550);
            console.log('audio from browser/WAV', await val('recBuffer?.length'));
          }
        }
        if (!(await p.locator('[data-do=next]').count())) await val('assess(lessonText())');
        await click('next');
      }
    }
    assert.equal(modelCalls.length, 0);
    assert.equal(await val('S.reports.length'), 1);
    await click('fromLesson');
    await click('begin');
    await snap('chat');
    await p.waitForFunction(() => !dirty);
    fs.writeFileSync(dir + '/qa-state.json', JSON.stringify(state));
    await click('settings');
    await p.fill('#secret', 'QA_PLACEHOLDER_NOT_A_KEY');
    await click('test');
    await p.waitForFunction(() => connected && !busy);
    assert.equal(await p.inputValue('#secret'), '');
    await click('close');
    await type('A coffee with milk, please.');
    await type('Medium. Actually, make it a large.');
    assert.equal(modelCalls.length, 3);
    assert(modelCalls.at(-1).history.some(m => m.text.includes('milk')));
    await click('help');
    await p.fill('#query', '外带怎么说？');
    await click('localHelp');
    assert((await p.innerText('#answer')).includes('to go'));
    await click('close');
    await click('redo');
    assert.equal(await val('S.chat.n'), 1);
    await type('How do you say goodbye in French?');
    assert(!(await val('S.chat.ending')));
    await type('Thanks. Have a nice day!');
    await click('undoEnd');
    await click('home');
    await p.waitForFunction(() => !dirty);
    assert(!JSON.stringify(state).includes('QA_PLACEHOLDER'));
    await p.reload();
    await click('resumeC');
    await click('end');
    await snap('report');
    await click('book');
    await click('bookTab:1');
    assert((await p.innerText('main')).includes('coffee'));
    await click('scenes');
    assert.equal(await p.locator('.tile').count(), 8);
    await click('scene:3');
    await click('swap');
    await click('startC');
    await click('begin');
    assert.equal(await val('S.chat.npc'), '游客');
    await click('end');
    await click('people');
    await click('person:1');
    await click('home');
    await click('direct');
    await click('mode:3');
    for (const [id, s] of [['who', '学生'], ['their', '老师'], ['title', '课堂'], ['goal', '提问，复习']]) await p.fill('#' + id, s);
    await click('startC');
    await click('begin');
    assert.equal(await val('S.chat.tasks.length'), 2);
    await click('end');
    await click('home');
    await click('daily');
    await click('level:3');
    await click('startL');
    for (let k = 0; k < 40; k++) {
      await val('assess(lessonText())');
      await click('next');
    }
    assert.equal(await val('S.lesson.results.length'), 20);
    assert.equal(await val('saveError'), '');
    await click('finishL');
    await p.setViewportSize({
      width: 390,
      height: 844
    });
    await snap('mobile');
    assert.equal(modelCalls.length, 5);
    fs.writeFileSync(dir + '/qa-end.json', JSON.stringify(state));
    console.log('reports', await val('S.reports.length'), 'calls', modelCalls.length);
    assert.deepEqual(errors, []);
    assert.deepEqual(outside, []);
    console.log('browser checks passed');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exit(1);
});
