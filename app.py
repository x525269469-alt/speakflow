"""Single-user loopback server. Run: python app.py"""
import argparse, os, json, base64, webbrowser, secrets, sys, re, threading, time, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from engine import ROOT, VERSION, Model, Problem, speech_status, listen
from storage import Store, check, dump
from alex import CARD
ASSETS = {'/': ('index.html', 'text/html; charset=utf-8'), '/app.css': ('app.css', 'text/css'), '/app.js': ('app.js', 'text/javascript'), '/logic.js': ('logic.js', 'text/javascript'), '/art.js': ('art.js', 'text/javascript')}


def data_path():
    return Path(os.environ['LOCALAPPDATA'] if os.name == 'nt' else Path.home() / '.local/share') / 'SpeakFlowLocal'


class Server(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self):
        # Base HTTPServer reverse-resolves host names; this local UI does not need DNS.
        from socketserver import TCPServer
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]
    daemon_threads = True

    def __init__(self, folder):
        super().__init__(('127.0.0.1', 0), Handler)
        self.origin = 'http://127.0.0.1:' + str(self.server_port)
        self.csrf = secrets.token_hex(32)
        self.repo = Store(folder)
        self.model = Model()
        self.speech = threading.BoundedSemaphore(2)

    def handle_error(self, *args):
        pass

    def server_close(self):
        self.model.clear()
        with self.repo.lock:
            self.repo.close()
        super().server_close()


class Handler(BaseHTTPRequestHandler):
    server_version = 'SpeakFlow'

    def log_message(self, *args):
        pass

    def safe(self):
        return self.headers.get('Host') == self.server.origin[7:] and self.client_address[0] == '127.0.0.1'

    def send(self, data, kind='application/json', status=200):
        self.send_response(status)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Content-Security-Policy', "default-src 'none'; connect-src 'self'; img-src 'self' data:; media-src blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Permissions-Policy', 'microphone=(self),camera=(),geolocation=()')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if not self.safe() or self.path not in ASSETS:
            return self.send(b'', status=404)
        path, kind = ASSETS[self.path]
        buf = (ROOT / 'static' / path).read_bytes()
        if path == 'index.html':
            buf = buf.replace(b'__SESSION__', self.server.csrf.encode()).replace(b'__VERSION__', VERSION.encode('ascii'))
        self.send(buf, kind)

    def do_POST(self):
        if not (self.safe() and self.headers.get('Origin') == self.server.origin and (self.headers.get('X-Session') == self.server.csrf) and (self.headers.get_content_type() == 'application/json')):
            return self.send(b'{}', status=403)
        try:
            n = int(self.headers.get('Content-Length', '0'))
            check(0 < n <= 18000000, '请求过大或为空')
            self.connection.settimeout(20)
            x = json.loads(self.rfile.read(n))
            result = self.action(self.path, x)
            self.send(dump(result))
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Problem as e:
            self.send(dump({'error': str(e)}), status=400)
        except Exception:
            self.send(dump({'error': '操作未完成，请检查输入和本地文件。'}), status=400)

    def action(self, op, x):
        s = self.server
        db = s.repo
        if op == '/ping':
            return {'version': VERSION}
        if op == '/disconnect':
            s.model.clear()
            return {}
        if op == '/exit':
            s.model.clear()
            threading.Thread(target=s.shutdown, daemon=True).start()
            return {}
        if op == '/model':
            tag = '测试' if x.get('test') else '求助' if x.get('help') else '对话'
            if not x.get('test') and (not s.model.session):
                raise Problem('请点击右上角设置，先测试连接')
            try:
                r = s.model.ask(x)
            except Problem:
                db.count(tag + '未完成', None)
                raise
            db.count(tag, r['tokens'])
            return r
        if op == '/listen':
            check(s.speech.acquire(False), '正在处理上一段录音，请稍等')
            try:
                with db.lock:
                    bank = [i['en'] for i in db.course()['items'] if i['kind'] != 'pattern'] if x.get('word') else []
                return listen(base64.b64decode(x['wav'], validate=True), x.get('lang', 'en'), x.get('mode', 'auto'), bank)
            finally:
                s.speech.release()
        with db.lock:
            if op == '/init':
                state, rev = db.read()
                return dict(state=state, rev=rev, alex={k: CARD[k] for k in ('id', 'version', 'name', 'nameZh', 'profile', 'controls', 'examples', 'scenes', 'simpleOpen', 'moderateOpen')}, course=db.course(), speech=speech_status(), connected=bool(s.model.session), usage=db.usage(), folder=str(db.path), engine=str(ROOT / 'voice'))
            if op == '/save':
                if s.model.session and len(s.model.session[1]) > 7:
                    check(s.model.session[1].encode() not in dump(x), '请勿将密钥放入练习记录')
                return db.save(x['st'], x['rev'])
            if op == '/usage':
                return {'usage': db.usage()}
            if op == '/backup':
                return dict(blob=base64.b64encode(db.backup()).decode())
            if op == '/preview':
                return db.preview(x['type'], base64.b64decode(x['blob'], validate=True))
            if op == '/apply':
                return db.apply(x['code'])
        raise Problem('未知操作')


def main():
    from engine import lock_network
    lock_network()
    parser = argparse.ArgumentParser()
    parser.add_argument('--no-browser', action='store_true')
    parser.add_argument('--data', type=Path)
    args = parser.parse_args()
    folder = args.data or data_path()
    folder.mkdir(parents=True, exist_ok=True)
    if os.name == 'nt':
        import msvcrt
        guard = open(folder / 'instance.lock', 'a+b')
        try:
            msvcrt.locking(guard.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            guard.seek(1)
            url = guard.read().decode('ascii', 'ignore')
            if re.fullmatch('http://127.0.0.1:[0-9]+', url) and (not args.no_browser):
                webbrowser.open(url)
            print('已有程序在运行。若要切换版本，请先从原窗口的设置退出，再启动新版。', flush=True)
            return
    with Server(folder) as srv:
        if os.name == 'nt':
            guard.seek(0)
            guard.truncate()
            guard.write((' ' + srv.origin).encode())
            guard.flush()
        print(f'SpeakFlow {VERSION}  |  本机地址  ' + srv.origin, flush=True)
        print('练习时请保留此窗口，可以最小化。关掉后网页将无法连接本机服务。', flush=True)
        if not args.no_browser:
            webbrowser.open(srv.origin)
        try:
            srv.serve_forever(poll_interval=0.25)
        except KeyboardInterrupt:
            pass
if __name__ == '__main__':
    main()
