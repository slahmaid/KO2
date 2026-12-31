"""Local preview: the new site's pages; missing pictures and scripts are read from the current site's zip.

Usage: python _preview/serve.py [path to the KOBG-main zip]
Orders, accounts and tracking are blocked here: nothing reaches the real shop.
Do not upload this folder.
"""
import http.server
import mimetypes
import pathlib
import sys
import urllib.parse
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
ZIP = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / 'KOBG-main (19).zip'
site = zipfile.ZipFile(ZIP)
names = set(site.namelist())
FILES = {n.split('/', 1)[1]: site.read(n) for n in names if '/' in n and not n.endswith('/')}

STUBS = {
    '__preview.js': b"window.KOBG_ORDER_ENDPOINT = '';",  # script.js then simulates orders
    'assets/onesignal-push.js': b'',
    'assets/meta-pixel.js': b'',
}


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        # second lock: the browser itself refuses any request to another server
        self.send_header('Content-Security-Policy', "connect-src 'self'; form-action 'self'")
        super().end_headers()

    def do_GET(self):
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path).lstrip('/')
        if path in STUBS:
            return self.reply(STUBS[path], 'text/javascript')
        if not path or (ROOT / path).is_file():
            return super().do_GET()
        if (ROOT / f'{path}.html').is_file():
            return self.reply((ROOT / f'{path}.html').read_bytes(), 'text/html; charset=utf-8')
        for name in (path,):  # pictures and scripts only: the old pages are never shown
            if name in FILES and not name.endswith('.html'):
                body = FILES[name]
                kind = mimetypes.guess_type(name)[0] or 'application/octet-stream'
                if name.endswith('.html'):
                    body = body.replace(b'<head>', b'<head><script src="/__preview.js"></script>', 1)
                    kind = 'text/html; charset=utf-8'
                return self.reply(body, kind)
        body = (ROOT / '404.html').read_bytes().replace(b'<base href="/KO2/">', b'<base href="/">')
        self.reply(body, 'text/html; charset=utf-8', 404)

    def reply(self, body, kind, status=200):
        self.send_response(status)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


http.server.ThreadingHTTPServer(('127.0.0.1', 5173), Handler).serve_forever()
