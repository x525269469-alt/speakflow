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
    const ev = exp => p.evaluate(exp);
    await click('people');
    await click('alexPreview');
    assert((await p.innerText('dialog')).includes('medium cup'));
    await snap('Alex-preview');
    await click('alexHeat:4');
    assert((await p.innerText('dialog')).includes('employment'));
    await click('alexCase:2');
    assert((await p.innerText('dialog')).includes('Take your time'));
    await click('alexHeat:0');
    await click('alexApply');
    assert.equal(await ev('P.spice'), 0);
    await click('home');
    await click('direct');
    await click('startC');
    assert.equal(await ev('draft.open'), "Hi! What can I get you?");
    await click('close');
    await click('people');
    await click('alexPreview');
    await click('alexHeat:3');
    await click('alexApply');
    await click('home');
    await click('direct');
    await click('startC');
    assert.equal(await ev('draft.open'), "The coffee's ready for its big moment. What can I get you?");
    await click('begin');
    await click('alexQuiet');
    assert(await ev('S.chat.quiet'));
    await click('alexQuiet');
    assert.equal(modelCalls.length, 0);
    await click('settings');
    await p.fill('#secret', 'QA_TEMP_SAMPLE');
    await click('test');
    await p.waitForFunction(() => connected && !busy);
    await click('close');
    await click('hint');
    await click('close');
    await click('type');
    await p.fill('#typed', 'A coffee please.');
    await click('sendText');
    await p.waitForFunction(() => !busy);
    assert.equal(modelCalls.at(-1).supported, true);
    await click('type');
    await p.fill('#typed', 'Stop joking, please.');
    await click('sendText');
    await p.waitForFunction(() => !busy);
    assert.equal(modelCalls.at(-1).quiet, true);
    await click('home');
    await p.waitForFunction(() => !dirty);
    await p.reload();
    await click('resumeC');
    assert(await ev('S.chat.quiet'));
    await click('alexQuiet');
    await click('end');
    await click('home');
    await click('direct');
    await click('swap');
    await click('startC');
    assert.equal(await ev('draft.open'), '');
    await click('close');
    assert.equal(modelCalls.length, 3);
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
