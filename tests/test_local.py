"""Offline acceptance suite. No model credentials, browser or live speech device."""
import io, os, sys, unittest, tempfile, time, json, wave, threading, urllib.parse, base64, http.client
from unittest.mock import patch
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import storage as st, engine as eng, app


def only_local(event, args):
    if event in ('socket.connect', 'socket.bind'):
        if args[1][0] != '127.0.0.1':
            raise RuntimeError('non-local socket disabled for tests')
    if event == 'socket.getaddrinfo' and args[0] != '127.0.0.1':
        raise RuntimeError('no external DNS')
    if event == 'subprocess.Popen':
        raise RuntimeError('subprocess disabled in tests')
sys.addaudithook(only_local)


class Local(unittest.TestCase):

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = st.Store(self.tmp.name)

    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def test_bundled_course_matches_source(self):
        data = json.loads((eng.ROOT / 'courses' / 'coffee.json').read_text(encoding='utf-8'))
        self.assertEqual(self.db.course(), data)
        self.assertTrue((eng.ROOT / '启动练习.cmd').is_file())

    def test_net_policy(self):
        with self.assertRaises(PermissionError):
            eng._audit('socket.connect', (None, ('127.0.0.1', 1234)))
        with self.assertRaises(PermissionError):
            eng._audit('socket.getaddrinfo', ('example.invalid', 443))

    def test_course(self):
        c = self.db.course()
        self.assertEqual([sum((i in v['levels'] for v in c['items'])) for i in range(4)], [50] * 4)
        self.assertEqual(len(self.db.content.execute("select id from terms where en like 'coffee'").fetchall()), 1)

    def test_resume_restore(self):
        d, r = self.db.read()
        d['study'] = {'w000': dict(fav=True, due=4321)}
        d['lesson'] = dict(ids=['w000'], i=0, phase=1, level=2, quick=[], skips=[], tries=0, results=[])
        self.db.save(d, r)
        self.db.close()
        self.db = st.Store(self.tmp.name)
        self.assertEqual(self.db.read()[0], d)
        blob = self.db.backup()
        self.db.save(st.empty(), 1)
        pending = self.db.preview('study', blob)
        self.assertEqual(pending['stars'], 1)
        result = self.db.apply(pending['code'])
        self.assertEqual(st.unpack((self.db.path / result['name']).read_bytes(), 'study')['state'], st.empty())
        self.assertEqual(self.db.read()[0], d)
        with self.assertRaises(eng.Problem):
            self.db.apply(pending['code'])

    def test_update_rollback_corrupt(self):
        d, r = self.db.read()
        d['study'] = {'w000': dict(fav=True, due=8120)}
        self.db.save(d, r)
        c = self.db.course()
        c['version'] = '1.1.0'
        self.db.apply(self.db.preview('course', st.archive(c, 'course'))['code'])
        self.assertEqual(self.db.course()['version'], '1.1.0')
        with self.assertRaises(eng.Problem):
            self.db.preview('course', b'invalid')
        self.assertEqual(self.db.read()[0], d)
        c['version'] = '1.0.0'
        self.db.apply(self.db.preview('course', st.archive(c, 'course'))['code'])
        self.assertEqual(self.db.course()['version'], '1.0.0')
        self.assertEqual(self.db.read()[0], d)

    def test_bad_backup(self):
        b = self.db.backup()
        with self.assertRaises(eng.Problem):
            self.db.preview('study', b[:-30])
        d, r = self.db.read()
        d['prefs']['apiKey'] = 'qa'
        with self.assertRaises(eng.Problem):
            self.db.save(d, r)
        self.assertEqual(self.db.read()[0], st.empty())

    def test_expiry(self):
        d, r = self.db.read()
        d['reports'] = [dict(date=1, lines=['old'], tips=['raw'], rows=[])]
        self.db.save(d, r)
        self.assertEqual(self.db.read()[0]['reports'][0]['lines'], [])

    def test_stale(self):
        d, r = self.db.read()
        self.db.save(d, r)
        with self.assertRaises(eng.Problem):
            self.db.save(d, r)

    def test_silence(self):
        buf = io.BytesIO()
        with wave.open(buf, 'wb') as w:
            w.setparams((1, 2, 16000, 0, 'NONE', 'NONE'))
            w.writeframes(bytes(32000))
        with self.assertRaisesRegex(eng.Problem, '没有听清'):
            eng.listen(buf.getvalue(), 'en', 'auto', [])

    def test_model(self):
        m = eng.Model()
        with self.assertRaises(eng.Problem):
            m.ask({})
        cfg = dict(test=True, kind='deepseek', key='QA_TEMP_DUMMY', url=eng.PRESETS['deepseek'][0], model='deepseek-flash')
        with patch.object(eng, 'transport', return_value=('OK', 1)) as api:
            m.ask(cfg)
            self.assertNotIn('key', cfg)
            api.return_value = (json.dumps(dict(reply='A large.', facts='large', done=[0, 7], end=False)), 17)
            r = m.ask(dict(level=2, persona=4, history=[dict(role='me', text='human ' + str(i)) for i in range(15)], tasks=['order']))
            self.assertEqual(r['done'], [0])
            self.assertEqual(r['facts'], 'large')
            payload = api.call_args.args[2]
            self.assertEqual(len(payload['messages']), 13)
            self.assertNotIn('QA_TEMP_DUMMY', str(payload))
            self.assertEqual(api.call_count, 2)
            m.clear()
            self.assertIsNone(m.session)

    def test_endpoint(self):
        for url in ['http://api.deepseek.com', 'https://some.local', 'https://x:y@fake.test', 'https://api.deepseek.com/?a=x']:
            with self.assertRaises(eng.Problem):
                eng.endpoint(dict(kind='custom', url=url, model='a'))
        for region in ('北京', '新加坡'):
            cfg = dict(kind='qwen', url=eng.PRESETS['qwen'][0], model='qwen-flash', region=region)
            if region == '北京':
                self.assertEqual(eng.endpoint(cfg)[2], '/compatible-mode/v1/chat/completions')
            else:
                with self.assertRaises(eng.Problem):
                    eng.endpoint(cfg)

    def test_model_failures(self):
        cfg = dict(kind='deepseek', url=eng.PRESETS['deepseek'][0], model='deepseek-flash')
        with patch('engine.socket.getaddrinfo', return_value=[]), patch('engine.http.client.HTTPSConnection') as con:
            for code in (401, 402, 403, 404, 429, 503, 302):
                con.return_value.getresponse.return_value.status = code
                with self.assertRaisesRegex(eng.Problem, str(code)):
                    eng.transport(cfg, 'DUMMY', {})
            con.return_value.request.side_effect = TimeoutError()
            with self.assertRaisesRegex(eng.Problem, '超时'):
                eng.transport(cfg, 'DUMMY', {})
            self.assertEqual(con.return_value.request.call_count, 8)

    def test_http_local_only(self):
        with app.Server(self.db.path / 'isolated') as server:
            th = threading.Thread(target=server.serve_forever, daemon=True)
            th.start()
            try:
                self.assertEqual(server.server_address[0], '127.0.0.1')

                def req(path, obj=None, headers=None):
                    h = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=5)
                    h.request('POST' if obj is not None else 'GET', path, body=st.dump(obj) if obj is not None else None, headers=headers or {})
                    r = h.getresponse()
                    data = r.read()
                    h.close()
                    return (r.status, data)
                headers = {'Origin': server.origin, 'X-Session': server.csrf, 'Content-Type': 'application/json'}
                self.assertEqual(req('/init', {})[0], 403)
                self.assertEqual(req('/init', {}, {**headers, 'Origin': 'https://invalid.test'})[0], 403)
                self.assertEqual(req('/', headers={'Host': 'untrusted.test'})[0], 404)
                self.assertEqual(req('/../engine.py')[0], 404)
                self.assertIn(server.csrf.encode(), req('/')[1])
                self.assertEqual(json.loads(req('/ping', {}, headers)[1])['version'], eng.VERSION)
                self.assertIn(eng.VERSION.encode(), req('/')[1])
                self.assertNotIn(b'__VERSION__', req('/')[1])
                for k in app.ASSETS:
                    self.assertEqual(req(k)[0], 200)
                resp = json.loads(req('/init', {}, headers)[1])
                self.assertFalse(resp['connected'])
                self.assertEqual(req('/model', {}, headers)[0], 400)
                cfg = dict(test=True, kind='deepseek', key='QA_TEMP_DUMMY', url=eng.PRESETS['deepseek'][0], model='deepseek-flash')
                with patch.object(eng, 'transport', return_value=('OK', 1)):
                    self.assertEqual(req('/model', cfg, headers)[0], 200)
                for k in ('/init', '/usage', '/backup'):
                    self.assertNotIn(b'QA_TEMP_DUMMY', req(k, {}, headers)[1])
                self.assertNotIn(b'QA_TEMP_DUMMY', (server.repo.path / 'study.db').read_bytes())
                self.assertEqual(req('/disconnect', {}, headers)[0], 200)
                self.assertIsNone(server.model.session)
            finally:
                server.shutdown()
                th.join(3)
if __name__ == '__main__':
    unittest.main(verbosity=2)
