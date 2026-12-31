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

files['sitemap.xml'] = (ROOT / 'sitemap.xml').read_bytes()

# only for the preview: it blocks the orders
PREVIEW_ONLY = 'js/preview-only.js'
del files[PREVIEW_ONLY]

# a new address for each version of the CSS and JS, so browsers never keep an old copy
pages = {p.name: re.sub(r'("(?:css|js)/[\w.-]+)\?v=\w+', r'\1', p.read_text(encoding='utf-8')) for p in ROOT.glob('*.html')}
ours = [n for n in files if n.startswith(('css/', 'js/'))]
for page, html in pages.items():
    html = re.sub(rf'[ \t]*<script src="{PREVIEW_ONLY}"[^>]*></script>\r?\n?', '', html)
    html = html.replace('<base href="/KO2/">', '<base href="/">')  # page not found: the shop is at the root
    assert 'preview-only' not in html and 'KOBG_ORDER_ENDPOINT' not in html, page
    for name in ours:
        version = hashlib.sha256(files[name]).hexdigest()[:10]
        assert html.count(f'"{name}"') <= 1, (page, name)
        html = html.replace(f'"{name}"', f'"{name}?v={version}"')
    for code in re.findall(r'<script>(.*?)</script>', html, re.S):
        digest = base64.b64encode(hashlib.sha256(code.encode()).digest()).decode()
        assert digest in html, f'{page}: inline script changed, update its sha256 in the Content-Security-Policy'
    pages[page] = html
    files[page] = html.encode('utf-8')
for name in ours:
    assert any(f'"{name}?v=' in html for html in pages.values()), f'{name} is not used'

# leave out what the site already has; never replace one of its files by accident
for name in list(files):
    if name in current:
        same = site.read(current[name]) == files[name]
        assert same or name in pages or name == 'sitemap.xml', f'{name} would replace a different file of the current site'
        if same:
            del files[name]

# every local file the page and its styles use must exist
used = set()
for html in pages.values():
    used |= set(re.findall(r'(?:src|href)="/?((?:assets|css|js)/[^"?#]+)', html))
    for srcset in re.findall(r'srcset="([^"]+)"', html):
        used |= {u.split()[0].lstrip('/') for u in srcset.split(',')}
for name in ours:
    if name.endswith('.css'):
        used |= set(re.findall(r'url\("\.\./([^")]+)"\)', files[name].decode('utf-8')))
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
print('\n'.join(n for n in sorted(files) if n not in pages or n == 'index.html'), f'\nand {len(pages) - 1} product pages')

# old pages that the new site does not have: to delete from the repository when it goes live
old_pages = sorted(n for n in current if n.endswith('.html') and '/' not in n and n not in pages)
moved = [n for n in old_pages if b'http-equiv="refresh"' in site.read(current[n])]
removed = [n for n in old_pages if n not in moved]
(ROOT / 'PAGES-A-SUPPRIMER.md').write_text(
    '# Anciennes pages à supprimer du dépôt lors de la mise en ligne\n\n'
    'Liste écrite par `_preview/build.py`. Rien n\'est supprimé automatiquement.\n\n'
    '## Produits épuisés, doublon et règlement du tirage\n\n'
    'Garder `reglement-tirage-rb10.html` jusqu\'à la désignation des gagnants, puis le supprimer.\n\n'
    + ''.join(f'- `{n}`\n' for n in removed)
    + '\n## Anciennes adresses qui redirigent\n\n'
    'Les nouvelles pages n\'y font aucun lien. Les supprimer coupe les anciens liens partagés (Google, Instagram, publicités).\n\n'
    + ''.join(f'- `{n}`\n' for n in moved), encoding='utf-8', newline='\n')
print(f'{len(removed)} old pages and {len(moved)} old redirects listed in PAGES-A-SUPPRIMER.md')
