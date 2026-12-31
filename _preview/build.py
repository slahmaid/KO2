"""Builds A-PUBLIER/: only the files to add to the KOBG repository (nothing goes online).

Usage: python -I _preview/build.py [path to the KOBG-main zip]
"""
import base64
import hashlib
import pathlib
import re
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
ZIP = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / 'KOBG-main (19).zip'
OUT = ROOT / 'A-PUBLIER'

site = zipfile.ZipFile(ZIP)
current = {n.split('/', 1)[1]: n for n in site.namelist() if '/' in n and not n.endswith('/')}
files = {}
for folder in ('assets', 'css', 'js'):
    for path in (ROOT / folder).rglob('*'):
        if path.is_file():
            files[path.relative_to(ROOT).as_posix()] = path.read_bytes()

# a new address for each version of the CSS and JS, so browsers never keep an old copy
html = (ROOT / 'index.html').read_text(encoding='utf-8')
for name in [n for n in files if n.startswith(('css/', 'js/'))]:
    version = hashlib.sha256(files[name]).hexdigest()[:10]
    assert html.count(f'"{name}"') == 1, name
    html = html.replace(f'"{name}"', f'"{name}?v={version}"')
for code in re.findall(r'<script>(.*?)</script>', html, re.S):
    digest = base64.b64encode(hashlib.sha256(code.encode()).digest()).decode()
    assert digest in html, 'inline script changed: update its sha256 in the Content-Security-Policy'
files['index.html'] = html.encode('utf-8')

# leave out what the site already has; never replace one of its files by accident
for name in list(files):
    if name in current:
        same = site.read(current[name]) == files[name]
        assert same or name == 'index.html', f'{name} would replace a different file of the current site'
        if same:
            del files[name]

# every local file the page and its styles use must exist
used = set(re.findall(r'(?:src|href)="/?((?:assets|css|js)/[^"?#]+)', html))
css = files['css/style.css'].decode('utf-8')
used |= {u for u in re.findall(r'url\("\.\./([^")]+)"\)', css)}
used |= {f'assets/gants/{s}.webp' for s in re.findall(r"slug: '([^']+)'", files['js/products.js'].decode('utf-8'))}
missing = [u for u in used if u not in files and u not in current]
assert not missing, missing

old = {p for p in OUT.rglob('*') if p.is_file()} if OUT.exists() else set()
for name, body in files.items():
    path = OUT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(body)
    old.discard(path)
for path in old:
    path.unlink()  # left from an earlier build
print(f'{len(files)} files, {sum(map(len, files.values())) // 1024} KB')
print('\n'.join(sorted(files)))
