import sqlite3, os, json, hashlib, re, time, zipfile, base64, io, threading, secrets
from pathlib import Path
from engine import ROOT, Problem


def dump(x):
    return json.dumps(x, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()


def check(ok, msg='内容损坏或版本不兼容，未替换现有数据'):
    if not ok:
        raise Problem(msg)


def archive(obj, name):
    data = dump(obj)
    f = io.BytesIO()
    with zipfile.ZipFile(f, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr(name + '.json', data)
        z.writestr('sha256.txt', hashlib.sha256(data).hexdigest())
    return f.getvalue()


def unpack(blob, name):
    try:
        with zipfile.ZipFile(io.BytesIO(blob)) as z:
            check(sorted(z.namelist()) == sorted([name + '.json', 'sha256.txt']))
            check(all((i.file_size <= 12 * 1024 * 1024 for i in z.infolist())))
            data = z.read(name + '.json')
            check(hashlib.sha256(data).hexdigest().encode() == z.read('sha256.txt'))
            x = json.loads(data)
            check(type(x) == dict and x.get('schema') == 1)
            return x
    except Exception:
        raise Problem('包格式、版本或校验值不正确，原数据不变') from None


def validate_course(c):
    check(c['id'] == 'coffee' and re.fullmatch('\\d+\\.\\d+\\.\\d+', c['version']))
    words = c['items']
    check(10 <= len(words) <= 2000)
    seen = set()
    for v in words:
        check(set(v) == {'id', 'kind', 'en', 'zh', 'ipa', 'gb', 'example', 'trans', 'key', 'levels', 'hint', 'pos'})
        check(all((type(t) == str and 0 < len(t) < 360 for k, t in v.items() if k != 'levels')))
        check(re.fullmatch('[a-z0-9_-]{2,48}', v['id']) and v['id'] not in seen)
        check(v['kind'] in ('word', 'phrase', 'pattern') and v['levels'] and all((type(i) == int and 0 <= i <= 3 for i in v['levels'])))
        check(v['key'].lower() in v['example'].lower())
        seen.add(v['id'])
    check(all((any((i in v['levels'] for v in words)) for i in range(4))))
    return c


def empty():
    return {'prefs': {}, 'study': {}, 'lesson': None, 'chat': None, 'reports': [], 'recent': [], 'mem': {}}


def validate_state(st):
    check(isinstance(st, dict) and set(st) == set(empty()))
    for field in ['prefs', 'study', 'mem']:
        check(type(st[field]) == dict)
    for field in ['reports', 'recent']:
        check(type(st[field]) == list)
    prefs = st['prefs']
    check(set(prefs) <= {'persona', 'spice', 'accent', 'engine', 'volume', 'rate', 'voice', 'remind'})
    check(prefs.get('persona', 4) in range(7) and prefs.get('spice', 3) in range(5) and (prefs.get('accent', 0) in (0, 1)))
    check(prefs.get('engine', 'auto') in ('auto', 'windows', 'base', 'tiny') and type(prefs.get('volume', 90)) in (float, int) and (0 <= prefs.get('volume', 90) <= 100))
    check(all((isinstance(v, dict) and re.fullmatch('[a-z0-9_-]{1,48}', k) and (k not in ('__proto__', 'prototype', 'constructor')) for k, v in st['study'].items())))
    check(all((isinstance(v, dict) and type(v.get('date')) == int and (type(v.get('lines')) == list) and (type(v.get('rows')) == list) for v in st['reports'])))
    if st['lesson'] is not None:
        q = st['lesson']
        check(isinstance(q, dict) and type(q.get('level')) == int and (0 <= q['level'] <= 3) and (type(q.get('tries')) == int) and all((isinstance(q.get(k), list) for k in ['quick', 'results', 'skips'])))
        check(isinstance(q, dict) and type(q['ids']) == list and (0 <= q['i'] <= len(q['ids'])) and all((type(k) == str for k in q['ids'])))
    if st['chat'] is not None:
        q = st['chat']
        check(isinstance(q, dict) and all((type(q[k]) == list for k in ['lines', 'targets', 'tasks', 'done', 'helped'])))
        check(type(q['persona']) == int and type(q['level']) == int and (0 <= q['persona'] < 7) and (0 <= q['level'] <= 3))
        check(all((type(q.get(k)) == int for k in ['n', 'start', 'scene', 'mode', 'spoken', 'updated'])))
        check(type(q.get('seconds')) in (int, float) and all((type(m) == dict and m.get('role') in ['me', 'npc'] and (type(m.get('text')) == str) for m in q['lines'])))

    def inspect(x):
        if isinstance(x, dict):
            for k, v in x.items():
                check(k.lower() not in ('__proto__', 'prototype', 'constructor', 'authorization', 'apikey', 'key', 'api_key', 'password', 'audio', 'recording', 'token', 'secret'))
                inspect(v)
        elif type(x) == list:
            for v in x:
                inspect(v)
        elif isinstance(x, str):
            check(not re.search('(?i)(?:\\bsk-[a-z0-9_-]{16,}|bearer +[^\\s]{12,}|data:audio/)', x), '检测到疑似凭据或音频，未保存')
    inspect(st)
    check(len(dump(st)) <= 11000000, '本地档案过大，请先导出后精简历史')
    return st


def prune(st):
    cutoff = int((time.time() - 90 * 86400) * 1000)
    for r in st['reports']:
        if r['date'] < cutoff:
            r['lines'] = []
            r['tips'] = []
            r['expired'] = True
    if st['chat'] and st['chat'].get('updated', 0) < cutoff:
        st['chat'] = None
    st['mem'] = {k: v for k, v in st['mem'].items() if type(v) == dict and v.get('date', 0) >= cutoff}
    return st


class Store:

    def __init__(self, path):
        self.path = Path(path)
        self.path.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.pending = None
        self.study = sqlite3.connect(self.path / 'study.db', check_same_thread=False)
        self.study.executescript("""PRAGMA secure_delete=ON;
          CREATE TABLE IF NOT EXISTS profile(id INTEGER PRIMARY KEY, data BLOB, rev INTEGER);
          CREATE TABLE IF NOT EXISTS usageLog(day TEXT,tag TEXT,n INTEGER,tokens INTEGER,unknown INTEGER, PRIMARY KEY(day,tag));""")
        self.study.execute('insert or ignore into profile values(1,?,0)', (dump(empty()),))
        self.study.commit()
        self.content = sqlite3.connect(self.path / 'courses.db', check_same_thread=False)
        self.content.executescript("""CREATE TABLE IF NOT EXISTS versions(version TEXT PRIMARY KEY, payload BLOB);
            CREATE TABLE IF NOT EXISTS active(id INTEGER PRIMARY KEY,version TEXT);
            CREATE TABLE IF NOT EXISTS terms(id TEXT PRIMARY KEY,en TEXT,zh TEXT,entry BLOB);""")
        if not self.content.execute('select 1 from active').fetchone():
            self.install(validate_course(unpack((ROOT / 'courses/coffee.zip').read_bytes(), 'course')))
        self.read()

    def course(self):
        return json.loads(self.content.execute('select payload from versions join active using(version)').fetchone()[0])

    def install(self, c):
        with self.content as db:
            old = db.execute('select payload from versions where version=?', (c['version'],)).fetchone()
            check(not old or json.loads(old[0]) == c, '相同版本内容不同，请提高课程版本号')
            db.execute('insert or ignore into versions values(?,?)', (c['version'], dump(c)))
            db.execute('insert or replace into active values(1,?)', (c['version'],))
            db.execute('delete from terms')
            db.executemany('insert into terms values(?,?,?,?)', [(v['id'], v['en'], v['zh'], dump(v)) for v in c['items']])

    def read(self):
        raw, rev = self.study.execute('select data, rev from profile where id=1').fetchone()
        st = prune(json.loads(raw))
        if dump(st) != raw:
            self.study.execute('update profile set data=? where id=1', (dump(st),))
            self.study.commit()
        return (st, rev)

    def save(self, st, rev):
        with self.study as db:
            res = db.execute('update profile set data=?,rev=rev+1 where id=1 and rev=?', (dump(prune(validate_state(st))), rev))
            check(res.rowcount == 1, '另一个窗口已修改记录，请刷新后继续')
        return {'rev': rev + 1}

    def usage(self):
        return self.study.execute('select tag, sum(n), sum(tokens), sum(unknown) from usageLog group by tag').fetchall()

    def count(self, tag, tokens):
        with self.lock, self.study as db:
            db.execute("insert into usageLog values(date('now','localtime'),?,1,?,?) on conflict(day,tag) do update set n=n+1,tokens=tokens+excluded.tokens,unknown=unknown+excluded.unknown", (tag, tokens or 0, int(tokens is None)))

    def backup(self):
        st, _ = self.read()
        return archive(dict(schema=1, version=self.course()['version'], date=int(time.time() * 1000), state=st), 'study')

    def preview(self, kind, blob):
        check(kind in ('course', 'study'))
        x = unpack(blob, kind)
        if kind == 'study':
            st = validate_state(x['state'])
            check(type(x['date']) == int and type(x['version']) == str)
            info = dict(words=len(st['study']), stars=sum((bool(v.get('fav')) for v in st['study'].values())), reports=len(st['reports']), date=x['date'])
        else:
            validate_course(x)
            old = {v['id']: v['en'] for v in self.course()['items']}
            check(all((old.get(v['id'], v['en']) == v['en'] for v in x['items'])), '已有词条编号不能变更含义')
            info = dict(words=len(x['items']))
        token = secrets.token_hex(12)
        self.pending = (token, kind, x, time.monotonic(), self.read()[1])
        return dict(code=token, version=x['version'], current=self.course()['version'], **info)

    def apply(self, code):
        check(self.pending and self.pending[0] == code, '请重新选择并预览')
        _, kind, x, t, rev = self.pending
        self.pending = None
        check(time.monotonic() - t < 300 and self.read()[1] == rev, '预览过期或进度已变化，请重新选择')
        if kind == 'course':
            self.install(x)
            return dict(ok=True)
        name = 'before-restore-' + str(time.time_ns()) + '.zip'
        (self.path / name).write_bytes(self.backup())
        self.save(x['state'], rev)
        return dict(ok=True, name=name)

    def close(self):
        self.study.close()
        self.content.close()
