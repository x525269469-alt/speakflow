// Run from the project root with Node + Playwright and Chrome. Only a synthetic microphone is used.
const {
  chromium
} = require('playwright');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const assert = require('node:assert/strict'),
  {
    spawn
  } = require('node:child_process');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'speakflow-audio-'));
const server = spawn(process.env.PYTHON || 'python', ['-I', '-S', '-B', '-X', 'utf8', '-c', "import sys;sys.path.append('.');import app;app.main()", '--no-browser', '--data', folder], {
  windowsHide: true
});
server.stderr.pipe(process.stderr);

async function run() {
  const host = await new Promise((resolve, reject) => {
    server.stdout.once('data', b => resolve(b.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0]));
    server.on('error', reject);
    server.on('exit', () => reject(Error('local server exited')));
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    headless: true,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--disable-component-update', '--disable-domain-reliability', '--disable-breakpad', '--no-first-run', '--disable-sync', '--disable-default-apps', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
  });
  try {
    const p = await browser.newPage({
      viewport: {
        width: 1100,
        height: 850
      }
    });
    const errors = [],
      unexpected = [],
      sent = [];
    p.on('pageerror', e => {
      errors.push(e.message);
      console.log('pageerror', e.stack);
    });
    p.setDefaultTimeout(8000);
    let mock = false;
    await p.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.protocol === 'blob:') return route.continue();
      if (url.origin !== host || url.pathname === '/model') {
        unexpected.push(url.href);
        return route.abort();
      }
      if (url.pathname === '/listen') {
        const data = route.request().postDataJSON();
        const wave = Buffer.from(data.wav, 'base64');
        assert.equal(wave.toString('ascii', 0, 4), 'RIFF');
        assert.equal(wave.readUInt32LE(24), 16000);
        assert.equal(wave.length - 44, wave.readUInt32LE(40));
        assert(wave.length > 6400);
        assert.equal(wave.readUInt16LE(22), 1);
        assert.equal(wave.readUInt16LE(34), 16);
        sent.push(data.lang);
        if (mock) return route.fulfill({
          json: {
            text: 'coffee please',
            engine: 'windows'
          }
        });
      }
      return route.continue();
    });
    const click = a => p.locator('[data-do="' + a + '"]:visible').last().click();
    const val = exp => p.evaluate(exp);
    await p.goto(host);
    await p.waitForSelector('.brand');
    await click('settings');
    await click('micCheck');
    assert.equal(await val('rec===null'), true);
    await val("window.gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('blocked','NotAllowedError')}");
    await click('micStart');
    await p.waitForFunction(() => document.querySelector('#micMsg').textContent.includes('权限被拒绝'));
    await val("navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('missing','NotFoundError')}");
    await click('micStart');
    await p.waitForFunction(() => document.querySelector('#micMsg').textContent.includes('没有找到'));
    await val("navigator.mediaDevices.getUserMedia=async opts=>{let stream=await gum(opts);window.testTrack=stream.getAudioTracks()[0];return stream}");
    await click('micStart');
    await p.waitForFunction(() => rec?.started);
    await p.waitForSelector('#micAudio:visible');
    assert.equal(await val("testTrack.readyState"), 'ended');
    assert.equal(await val('testWav.byteLength>135000'), true);
    assert.equal(sent.length, 0);
    await p.waitForFunction(() => document.querySelector('#micAudio').duration > 4);
    await val("document.querySelector('#micAudio').play()");
    await p.waitForFunction(() => document.querySelector('#micAudio').currentTime > 0);
    await val("document.querySelector('#micAudio').pause()");
    await click('micWords');
    await p.waitForFunction(() => !testRequest, undefined, {
      timeout: 25000
    });
    console.log('Real backend with non-speech input:', await p.locator('#micResult').textContent());
    assert.equal(sent.length, 1);
    mock = true;
    await click('micWords');
    await p.waitForFunction(() => document.querySelector('#micResult').textContent.includes('coffee please'));
    // Exercise recovery from a failed local request and distinguish a stale server.
    assert((await p.locator('#micHost').textContent()).includes(fs.readFileSync('VERSION', 'utf8').trim()));
    let retry = 0;
    const cutOnce = async route => {
      if (!retry++) return route.abort('failed');
      return route.fallback();
    };
    await p.route('**/listen', cutOnce);
    await click('micWords');
    await p.waitForFunction(() => !testRequest);
    assert.equal(retry, 2);
    assert.match(await p.locator('#micResult').textContent(), /coffee please/);
    await p.unroute('**/listen', cutOnce);
    const down = route => route.abort('connectionrefused');
    await p.route('**/ping', down);
    await p.route('**/listen', down);
    await click('micWords');
    await p.waitForFunction(() => !testRequest);
    assert.match(await p.locator('#micResult').textContent(), /本机服务未连接/);
    await p.unroute('**/ping', down);
    await p.unroute('**/listen', down);
    // Do not download anything. Supply only the language service; use real Web Audio on the captured WAV.
    console.log('Chrome local API present:', await val('!!localSpeechType()'));
    await p.evaluate(() => {
      window.SpeechRecognition = class {
        static async available(opts) {
          if (opts.processLocally !== true || opts.langs[0] !== 'en-US') throw Error('online disallowed');
          return window.installed ? 'available' : 'downloadable';
        }
        static async install(opts) {
          window.installed = opts.processLocally === true;
          return window.installed;
        }
        set processLocally(v) {
          this._local = v;
        }
        get processLocally() {
          return this._local;
        }
        start(track) {
          if (!this.processLocally || !(track instanceof MediaStreamTrack) || track.kind !== 'audio' || track.readyState !== 'live') throw Error('not an offline track');
          window.localTrack = track;
          this.onstart();
        }
        abort() {}
        stop() {
          this.onresult({
            results: [{
              0: {
                transcript: 'card'
              },
              isFinal: true
            }]
          });
          this.onend();
        }
      };
    });
    const before = sent.length;
    await click('switchPack');
    await p.waitForFunction(() => chromeEnglish && !packBusy);
    await click('micWords');
    await p.waitForFunction(() => !testRequest, undefined, {
      timeout: 12500
    });
    assert.equal(await val('window.localTrack.readyState'), 'ended');
    assert.match(await p.locator('#micResult').textContent(), /card/);
    assert.equal(sent.length, before);
    await click('switchPack');
    assert.equal(await val('chromeEnglish'), false);
    console.log('PASS: same-session retry, disconnected service, browser local-only adapter with live WAV track and mocked recognition');
    await p.screenshot({
      path: path.join(folder, 'mic.png')
    });
    console.log('test folder', folder);
    await click('micStart');
    await p.waitForFunction(() => rec?.started);
    await p.waitForTimeout(650);
    await click('micStart');
    assert.equal(await val("testTrack.readyState"), 'ended');
    await click('close');
    assert.equal(await val('!testURL&&!rec&&!testWav'), true);
    await click('demo');
    await val("window.normalMic=navigator.mediaDevices.getUserMedia;navigator.mediaDevices.getUserMedia=async a=>{await new Promise(done=>setTimeout(done,350));return normalMic(a)}");
    await p.locator('#hold').click();
    await p.waitForFunction(() => !rec && document.querySelector('#status').textContent.includes('已授权'));
    assert.equal(sent.length, before);
    assert.equal(await val('testTrack.readyState'), 'ended');
    await val("navigator.mediaDevices.getUserMedia=normalMic");
    let b = await p.locator('#hold').boundingBox();
    await p.mouse.move(b.x + 50, b.y + 14);
    await p.mouse.down();
    await p.waitForFunction(() => rec?.started);
    await p.waitForTimeout(700);
    await p.mouse.up();
    await p.waitForFunction(() => !busy && !rec && recBuffer?.length > 6400);
    assert.equal(sent.length, before + 1);
    assert.deepEqual(unexpected, []);
    assert.deepEqual(errors, []);
    console.log('PASS: denial, no input, 5s auto-stop, 16 kHz WAV, playback, local transcription errors, mock success, manual stop, permission delay, track cleanup, practice, no external requests');
  } finally {
    await browser.close();
  }
}
run().catch(e => {
  console.error(e);
  process.exitCode = 1;
}).finally(() => server.kill());
