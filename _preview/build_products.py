"""Writes the product pages (rs100-professional-blanc.html...) in the new design.

Usage: python -I _preview/build_products.py [path to the KOBG-main zip]
Text, photos, prices, sizes and the order form come from the current site's pages; the menu, footer, cart and FAQ
come from index.html. Edit this file, index.html or css/product.css and run it again: never edit the pages it writes.
"""
import base64
import hashlib
import html as H
import json
import pathlib
import re
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
ZIP = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / 'KOBG-main (19).zip'
site = zipfile.ZipFile(ZIP)
names = {n.split('/', 1)[1]: n for n in site.namelist() if '/' in n and not n.endswith('/')}
old = lambda name: site.read(names[name]).decode('utf-8').replace('\r\n', '\n')

index_js = old('assets/search-index.js')
products = json.loads(index_js[index_js.index('['):index_js.rindex(']') + 1])
home = re.sub(r'("(?:css|js)/[\w.-]+)\?v=\w+', r'\1', (ROOT / 'index.html').read_text(encoding='utf-8'))  # without the version stamps

HIDDEN = re.compile(r'^(rpm|rnfl)')                       # sold out: never suggested
WHITE = re.compile(r'^(rb1-|rb11-|rs1-|rpm|rnfl)')           # photos on a white background, not grey
DUPLICATE = 'protecteur-corporel-rouge-blanc-bleu'        # same vest as the "Blanc" one


def one(pattern, text, group=0):
    found = re.search(pattern, text, re.S)
    assert found, pattern
    return found.group(group)


def drop(pattern, text):
    return re.sub(pattern, '', text, flags=re.S)


def dh(n):
    return f'{n:,}'.replace(',', '&nbsp;') + '&nbsp;DH'


away = lambda t: re.sub(r'href="#(?!")', 'href="./#', t)  # home page anchors, from another page
nav = one(r'<div class="nav">.*?(?=\n    <!-- Slides)', home)
footer = one(r'<footer class="footer">.*?</footer>', home)
dialogs = one(r'<!-- Recherche -->.*?(?=\n  <script)', home)
csp = one(r'<meta http-equiv="Content-Security-Policy"[^>]*>', home)
onload = one(r'<script>document\.documentElement.*?</script>', home)
faq_item = {k: one(rf'<div class="faq__item[^"]*" id="faq-{k}">.*?</div></div>\s*</div>', home)
            for k in ('livraison', 'delais', 'paiement', 'retours', 'tailles', 'sac-ou-sparring', 'authenticite')}

nav = nav.replace('class="nav"', 'class="nav is-stuck"').replace('href="#accueil"', 'href="./"')
nav = nav.replace(' class="is-active"', '').replace(' aria-current="page"', '')
footer = away(footer).replace('class="footer"', 'class="footer site-footer"')
sellable = [p for p in products if p['price'] and p.get('inStock') is not False
            and not HIDDEN.match(p['url']) and p['url'] != DUPLICATE]
# every list: sparring gloves first, starting with the RS100, then bag gloves, then protectors (same order in js/shop.js)
RANK = ('rs100-', 'rs11v-', 'rs1-', 'rb')
sellable.sort(key=lambda p: next((n for n, start in enumerate(RANK) if p['url'].startswith(start)), len(RANK)))


def related(p):
    """Four products in stock: one per other model of the collection, then other models, then other colours."""
    others = [q for q in sellable if q['url'] != p['url']]
    ranked = ([q for q in others if q['coll'] == p['coll'] and q['short'] != p['short']]
              + [q for q in others if q['coll'] != p['coll']] + [q for q in others if q['short'] == p['short']])
    if p['coll'] == 'Protecteur corporel':
        ranked = [q for q in others if q['coll'] == p['coll']][:2] + ranked
    picks, models = [], set()
    for q in ranked:
        key = q['url'] if q['coll'] == 'Protecteur corporel' and p['coll'] == q['coll'] else q['short']
        if key not in models:
            models.add(key)
            picks.append(q)
    return picks[:4]


def in_stock(q):
    return [x for x in q.get('sizes') or [] if x not in (q.get('soldOut') or [])]


def card(q, listed=False):
    free = in_stock(q)
    data = f' data-price="{q["price"]}" data-sizes="{"|".join(free)}"' if listed else ''
    stock = f'''
            <span class="rel__meta">{"Tailles" if len(free) > 1 else "Taille"} {", ".join(free)}</span>''' if listed and free else ''
    slug = q['url']                                              # the cut-out photos of the home page
    img = next(f for f in (f'assets/gants/{slug}.webp', f"assets/accessoires/{slug.replace('-corporel', '')}.webp",
                           'assets/hero/rs100-blanc.webp') if (ROOT / f).exists())
    assert 'hero' not in img or slug == 'rs100-professional-blanc', slug
    return f'''<li{data}>
          <a class="rel__card" href="{q['url']}">
            <h3>{H.escape(q['short'])}</h3>
            <span class="rel__meta">{H.escape(q['colour'])}</span>
            <span class="rel__price">{dh(q['price'])}</span>{stock}
            <img src="{img}" width="600" height="600" loading="lazy" decoding="async" alt="{H.escape(q['name'] + ' ' + q['colour'])}">
          </a>
          <button class="gear__add" type="button" data-add="{q['url']}" aria-label="Ajouter {H.escape(q['short'] + ' ' + q['colour'])} au panier"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
        </li>'''


def page(p):
    src = old(f"{p['url']}.html")
    main = one(r'<main.*?</main>', src)
    main = drop(r'\s*<p class="promo-tag">.*?</p>', main)          # small labels above every title
    glove = p['coll'].startswith('Gants')

    seo = one(r'<title>.*?(?=\s*<!-- seo:end)', src)
    seo = re.sub(r'(name="theme-color" content=")[^"]*', r'\1#ffffff', seo)
    seo = drop(r'\s*<!-- seo:start -->', seo)
    data = '\n  '.join(re.findall(r'<script type="application/ld\+json">.*?</script>', src, re.S))
    preload = one(r'<link rel="preload" as="image"[^>]*>', src)

    gallery = drop(r'\s*<div class="product-tags">.*?</div>', one(r'<section class="pp-gallery".*?</section>', main))
    own = f"assets/galerie/{p['url']}-1"                          # recropped first photo: the original cuts the glove
    if (ROOT / f'{own}.jpg').exists():
        for size in ('-t', ''):
            gallery, n = re.subn(r'<source[^>]*-1' + size + r'\.avif"[^>]*>(<img src=")[^"]+-1' + size + r'\.jpg"', rf'\g<1>{own}{size}.jpg"', gallery)
            assert n == 1, (p['url'], size, n)
        preload = f'<link rel="preload" as="image" href="{own}.jpg" fetchpriority="high">'
    crumbs = one(r'<nav class="crumbs".*?</nav>', main).replace('href="/"', 'href="./"')
    title = one(r'<h1.*?</h1>', main)
    price = one(r'<p class="pp-price">.*?</p>', main)
    form = one(r'<div class="pp-form">.*?(?=<aside class="kt)', main)
    form = drop(rf'\s*<li><a class="pp-sw" href="{DUPLICATE}".*?</li>', form) if p['url'] != DUPLICATE else form
    form = drop(r'\s*<li><a class="pp-sw is-oos".*?</li>', form)     # colours that are sold out
    add = one(r'<button type="button" class="pp-add".*?</button>', form)
    attrs = one(r'<button type="button" class="pp-add"([^>]*)>', add, 1)
    label = 'Épuisé' if 'data-oos' in attrs or ' disabled' in attrs else 'Ajouter au panier'
    form = form.replace(add, f'<button type="button" class="pdp__add"{attrs} data-add="{p["url"]}">{label}</button>')
    order = one(r'<form class="cod.*?</form>', main)
    buy_attrs = one(r'<section class="pp-buy"([^>]*)>', main, 1)
    info = one(r'(<div class="pp-info".*?)(?=<article class="pp-card pp-sizes"|<section class="faq)', main, 1)
    model = p['short'].split()[0] if p['coll'] != 'Protecteur corporel' else 'Shield'
    info = info.replace('pp-specs"', f'pp-specs" data-model="{H.escape(model)}"')
    size = re.search(r'<article class="pp-card pp-sizes".*?</article>', main, re.S)
    table = size.group(0) if size else ''
    table = re.sub(r'les tailles disponibles pour ce modèle', 'les tailles de ce modèle', table)
    bar = one(r'<div class="pp-bar" id="ppBar".*?</div>\s*<button.*?</button>\s*</div>', src)

    keys = ['livraison', 'delais', 'paiement', 'retours'] + (['sac-ou-sparring'] if glove else []) + ['authenticite']
    faq = '\n        '.join(faq_item[k] for k in keys)
    photo = ' photo-narrow' if p['coll'] == 'Protecteur corporel' else ' photo-white' if WHITE.match(p['url']) else ''
    menu = nav
    here = 'href="gants">Gants' if glove else 'href="protecteur-corporel"' if p['coll'] == 'Protecteur corporel' else ''
    if here:
        assert here in menu
        menu = menu.replace(f'<a {here}', f'<a class="is-active" {here}', 1)
    boxes = away(dialogs).replace('href="./#faq-tailles" id="sizesGuide"', 'href="./#faq-tailles" id="sizesGuide"')

    return f'''<!DOCTYPE html>
<html lang="fr">
<!-- written by _preview/build_products.py: do not edit -->
<head>
  <meta charset="utf-8">
  {csp}
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  {seo}
  {data}
  <link rel="icon" href="favicon.ico" sizes="any">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&display=swap">
  {preload}
  <link rel="stylesheet" href="css/style.css">
  <link rel="stylesheet" href="css/product.css">
  {onload}
</head>
<body class="pdp-page{photo}">
  <noscript><img alt="Meta Pixel" height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=1671515294502023&amp;ev=PageView&amp;noscript=1"></noscript>
  <a class="skip" href="#ppBuy">Aller au produit</a>

  <header>
    {menu}
  </header>

  <main class="pdp" id="main" data-product>
    <div class="pp-top">
      {gallery}
      <section class="pp-buy"{buy_attrs}>
        {crumbs}
        {title}
        {price}
        {form}
        <ul class="pdp__trust">
          <li><strong>Livraison gratuite</strong> partout au Maroc</li>
          <li><strong>Paiement en espèces</strong> à la réception</li>
          <li><strong>Retour sous 14&nbsp;jours</strong>, produit non utilisé</li>
          <li><strong>100&nbsp;% original</strong>, distributeur officiel Rival</li>
        </ul>
        {order}
      </section>
    </div>

    {info}
    {table}

    <section class="rel" aria-labelledby="relTitle">
      <h2 class="title" id="relTitle" data-reveal><span class="title__line"><span>Vous aimerez <em>aussi</em></span></span></h2>
      <ul class="rel__grid">
        {(chr(10) + '        ').join(card(q) for q in related(p))}
      </ul>
    </section>

    <section class="faq pp-faq" id="faq" aria-labelledby="faqTitle">
      <h2 class="title" id="faqTitle" data-reveal><span class="title__line"><span>Livraison <em>et retours</em></span></span></h2>
      <div class="faq__list" data-reveal>
        {faq}
      </div>
      <p class="faq__help">Une question sur ce produit&nbsp;? <a href="https://wa.me/212691940422" target="_blank" rel="noopener">Écrivez-nous sur WhatsApp</a></p>
    </section>
  </main>

  {bar}

  {footer}

  {boxes}
  <script src="js/preview-only.js"></script>
  <script src="/assets/meta-pixel.js?v=9a37a29a55"></script>
  <script src="assets/search-index.js?v=1501fa8e8e"></script>
  <script src="js/common.js"></script>
  <script src="js/shop.js"></script>
  <script src="script.min.js?v=599f883f38"></script>
  <script src="assets/refund.js?v=111f93a719"></script>
  <link rel="stylesheet" href="/assets/onesignal-push.css?v=6e826e65f3">
  <script src="/assets/onesignal-push.js?v=17ed28a279" defer></script>
</body>
</html>
'''


def list_page(name, kind, content, faq_keys):
    src = old(f'{name}.html')
    seo = one(r'<title>.*?(?=\s*<!-- seo:end)', src)
    seo = drop(r'\s*<!-- seo:start -->', re.sub(r'(name="theme-color" content=")[^"]*', r'\1#ffffff', seo))
    data = '\n  '.join(re.findall(r'<script type="application/ld\+json">.*?</script>', src, re.S))
    if name == 'gants':                                       # sparring first here too
        for was, now in (('Sac et sparring', 'Sparring et sac'),
                         ('gants de sac RB10, RB11 et gants de sparring RS100, RS11V, RS1 Pro', 'gants de sparring RS100, RS11V, RS1 Pro et gants de sac RB10, RB11')):
            assert was in seo, was
            seo, data = seo.replace(was, now), data.replace(was, now)
    menu = nav.replace(f'<a href="{name}"', f'<a class="is-active" aria-current="page" href="{name}"', 1)
    assert menu != nav
    crumbs = one(r'<nav class="crumbs".*?</nav>', src).replace('href="/"', 'href="./"')
    faq = '\n        '.join(faq_item[k] for k in faq_keys)
    filters = '\n  <script src="js/list.js"></script>' if kind == 'gloves' else ''
    return f'''<!DOCTYPE html>
<html lang="fr">
<!-- written by _preview/build_products.py: do not edit -->
<head>
  <meta charset="utf-8">
  {csp}
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  {seo}
  {data}
  <link rel="icon" href="favicon.ico" sizes="any">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&display=swap">
  <link rel="stylesheet" href="css/style.css">
  <link rel="stylesheet" href="css/product.css">
  <link rel="stylesheet" href="css/list.css">
  {onload}
</head>
<body class="pdp-page">
  <noscript><img alt="Meta Pixel" height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=1671515294502023&amp;ev=PageView&amp;noscript=1"></noscript>
  <a class="skip" href="#produits">Aller aux produits</a>

  <header>
    {menu}
  </header>

  <main class="pdp list list--{kind}" id="main">
    <div class="list__crumbs">{crumbs}</div>
    {content}

    <section class="faq pp-faq" id="faq" aria-labelledby="faqTitle">
      <h2 class="title" id="faqTitle" data-reveal><span class="title__line"><span>Avant de <em>choisir</em></span></span></h2>
      <div class="faq__list" data-reveal>
        {faq}
      </div>
      <p class="faq__help">Besoin d’un conseil&nbsp;? <a href="https://wa.me/212691940422" target="_blank" rel="noopener">Écrivez-nous sur WhatsApp</a></p>
    </section>
  </main>

  {footer}

  {away(dialogs)}
  <script src="js/preview-only.js"></script>
  <script src="/assets/meta-pixel.js?v=9a37a29a55"></script>
  <script src="assets/search-index.js?v=1501fa8e8e"></script>
  <script src="js/common.js"></script>
  <script src="js/shop.js"></script>{filters}
  <link rel="stylesheet" href="/assets/onesignal-push.css?v=6e826e65f3">
  <script src="/assets/onesignal-push.js?v=17ed28a279" defer></script>
</body>
</html>
'''


def cards(items):
    return '<ul class="rel__grid">\n        ' + '\n        '.join(card(q, True) for q in items) + '\n      </ul>'


def options(items):
    order = ['S', 'M', 'L', 'XL', '12 oz', '14 oz', '16 oz-s', '16 oz', '18 oz']
    sizes = {x for q in items for x in in_stock(q)}
    assert sizes <= set(order), sizes
    return ''.join(f'<option>{x}</option>' for x in order if x in sizes)


bag = [p for p in sellable if p['coll'] == 'Gants de sac']
sparring = [p for p in sellable if p['coll'] == 'Gants de sparring']
vests = [p for p in sellable if p['coll'] == 'Protecteur corporel']
assert len({p['price'] for p in vests}) == 1
lists = {
    'gants': list_page('gants', 'gloves', f'''<section class="list__hero">
      <h1>Gants de boxe</h1>
      <p>Sparring ou sac&nbsp;: choisissez selon votre entraînement.</p>
      <img src="assets/hero/rs100-blanc.webp" alt="" fetchpriority="high" decoding="async">
    </section>

    <div class="list__bar" id="produits">
      <div class="list__types" role="group" aria-label="Filtrer par usage">
        <button type="button" class="list__type" data-type="" aria-pressed="true">Tous</button>
        <button type="button" class="list__type" data-type="gants-de-sparring" aria-pressed="false">Sparring</button>
        <button type="button" class="list__type" data-type="gants-de-sac" aria-pressed="false">Sac</button>
      </div>
      <div class="list__picks">
        <label class="list__pick"><span>Taille en stock</span>
          <select id="listSize"><option value="">Toutes</option><optgroup label="Sparring" data-for="gants-de-sparring">{options(sparring)}</optgroup><optgroup label="Sac" data-for="gants-de-sac">{options(bag)}</optgroup></select></label>
        <label class="list__pick"><span>Trier</span>
          <select id="listSort"><option value="">Notre sélection</option><option value="asc">Prix croissant</option><option value="desc">Prix décroissant</option></select></label>
      </div>
      <p class="sr-only" id="listCount" role="status"></p>
    </div>

    <section class="rel list__group" id="gants-de-sparring" aria-labelledby="sparringTitle">
      <div class="list__head"><h2 id="sparringTitle">Gants de sparring</h2><p>Pour boxer avec un partenaire. Le sac lourd use leur rembourrage.</p></div>
      {cards(sparring)}
    </section>

    <section class="rel list__group" id="gants-de-sac" aria-labelledby="sacTitle">
      <div class="list__head"><h2 id="sacTitle">Gants de sac</h2><p>Pour le sac et les pattes d’ours, jamais contre un partenaire.</p></div>
      {cards(bag)}
    </section>''', ['sac-ou-sparring', 'tailles', 'authenticite', 'livraison', 'retours']),
    'protecteur-corporel': list_page('protecteur-corporel', 'vests', f'''<section class="list__hero">
      <h1>Protecteur corporel</h1>
      <p>Le Body Shield Rival, pour les entraîneurs qui encaissent les coups.</p>
      <img src="assets/hero/body-shield-bleu.webp" alt="" fetchpriority="high" decoding="async">
    </section>

    <section class="rel list__group" id="produits" aria-labelledby="vestsTitle">
      <div class="list__head"><h2 id="vestsTitle">Choisissez votre couleur</h2><p>{len(vests)} coloris en stock, même modèle, même prix.</p></div>
      {cards(vests)}
    </section>

    <ul class="list__facts">
      <li><strong>Plaque de renfort 2,5&nbsp;mm</strong> sous un rembourrage multicouche</li>
      <li><strong>Sangles réglables</strong> pour l’ajuster au torse</li>
      <li><strong>Microfibre</strong> pour l’entraînement au quotidien</li>
    </ul>''', ['authenticite', 'livraison', 'paiement', 'retours']),
}
for name, body in lists.items():
    (ROOT / f'{name}.html').write_text(body, encoding='utf-8', newline='\n')
print(f'gants: {len(bag)} + {len(sparring)}, protecteur-corporel: {len(vests)}')


def checkout_page():
    """The order page. Its summary is the only cart here (no drawer, no js/shop.js): two copies of the cart on one page
    could send an order that differs from what the customer sees."""
    src = old('commande.html')
    seo = one(r'<title>.*?(?=\s*<!-- seo:end)', src)
    seo = drop(r'\s*<!-- seo:start -->', re.sub(r'(name="theme-color" content=")[^"]*', r'\1#ffffff', seo))
    assert 'noindex' in seo
    main = drop(r'\s*<p class="promo-tag"><span class="promo-dot" aria-hidden="true"></span>[^<]+</p>', one(r'<main.*?</main>', src))
    main = main.replace('href="/"', 'href="./"')
    summary = one(r'<aside class="co-sum".*?</aside>', main)
    summary = re.sub(r'<p class="promo-tag">.*?(<span id="coCount">.*?</span>)</p>\s*(<h2.*?</h2>)', r'\2<p>\1</p>', summary, flags=re.S)
    assert '<p><span id="coCount">' in summary
    summary, n = re.subn(r'<p class="cart-note">.*?</p>', '<p class="cart-note">Livraison gratuite partout au Maroc. Vous payez à la réception.</p>', summary, flags=re.S)
    assert n == 1
    form = one(r'<form class="cod.*?</form>', main)
    guard = one(r'<script>.*?</script>', main)                    # shows the empty cart at once
    digest = base64.b64encode(hashlib.sha256(one(r'<script>(.*?)</script>', guard, 1).encode()).digest()).decode()
    policy = csp.replace("script-src 'self'", f"script-src 'self' 'sha256-{digest}'", 1)
    assert digest in policy
    logo = one(r'<a class="nav__logo".*?</a>', nav)
    return f'''<!DOCTYPE html>
<html lang="fr">
<!-- written by _preview/build_products.py: do not edit -->
<head>
  <meta charset="utf-8">
  {policy}
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  {seo}
  <link rel="icon" href="favicon.ico" sizes="any">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&display=swap">
  <link rel="stylesheet" href="css/style.css">
  <link rel="stylesheet" href="css/product.css">
  <link rel="stylesheet" href="css/checkout.css">
</head>
<body class="pdp-page co-page">
  <noscript><img alt="Meta Pixel" height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=1671515294502023&amp;ev=PageView&amp;noscript=1"></noscript>
  <a class="skip" href="#main">Aller au contenu</a>

  <header>
    <div class="nav is-stuck co-nav">
      {logo}
      <div class="co-nav__links"><a href="gants">Continuer mes achats</a><a href="https://wa.me/212691940422" target="_blank" rel="noopener">WhatsApp</a></div>
    </div>
  </header>

  <main class="pdp" id="main" tabindex="-1" data-checkout>
    <div class="co-grid" id="coGrid">
      {summary}
      <div class="co-main">
        {form}
      </div>
    </div>
    <section class="co-empty" id="coEmpty" aria-labelledby="coEmptyH" hidden>
      <h1 id="coEmptyH" tabindex="-1">Votre panier est vide</h1>
      <p>Ajoutez un article, puis revenez ici pour commander. Vous payez à la livraison, partout au Maroc.</p>
      <div class="co-empty-links"><a class="btn btn--orange" href="gants">Gants</a><a class="btn btn--orange" href="protecteur-corporel">Protecteurs</a></div>
    </section>
    {guard}
    <ul class="co-trust" aria-label="Nos engagements">
      <li><h2>Paiement à la livraison</h2>Vous réglez en espèces, directement au livreur. Merci de préparer le montant exact.</li>
      <li><h2>Partout au Maroc</h2>Livraison gratuite, sans minimum. Préparée sous 24 à 48&nbsp;h, livrée sous 24 à 72&nbsp;h selon votre ville.</li>
      <li><h2>Retours sous 14&nbsp;jours</h2>7&nbsp;jours pour les articles à prix barré. Produit non utilisé, dans son emballage d’origine. <a href="cgv#remboursement" class="js-refund" aria-haspopup="dialog">Conditions de retour</a></li>
    </ul>
  </main>

  <footer class="co-foot">
    <p>© Knockout Boxing Gear</p>
    <ul>
      <li><a href="mentions-legales">Mentions légales</a></li>
      <li><a href="cgv">CGV</a></li>
      <li><a href="confidentialite">Confidentialité</a></li>
    </ul>
  </footer>

  <script src="js/preview-only.js"></script>
  <script src="/assets/meta-pixel.js?v=9a37a29a55"></script>
  <script src="assets/search-index.js?v=1501fa8e8e"></script>
  <script src="script.min.js?v=599f883f38"></script>
  <script src="assets/refund.js?v=111f93a719"></script>
  <link rel="stylesheet" href="/assets/onesignal-push.css?v=6e826e65f3">
  <script src="/assets/onesignal-push.js?v=17ed28a279" defer></script>
</body>
</html>
'''


THANKS = '''<main class="pdp" id="main" tabindex="-1" data-merci>
    <p class="merci-test" id="merciTest" role="status" hidden><strong>Mode test.</strong> Aucune commande n’a été envoyée.</p>
    <div class="merci-grid">
      <div class="merci-main">
        <span id="merciTag" hidden></span>
        <h1 id="merciTitle" tabindex="-1">Merci pour votre commande</h1>
        <p class="merci-lead" id="merciLead">Nous vous appelons pour confirmer votre commande avant l’expédition. Vous payez le livreur à la réception.</p>
        <p class="merci-num" id="merciNumWrap" hidden>Numéro de commande <strong id="merciId"></strong></p>
        <section class="merci-next" aria-labelledby="merciNextH">
          <h2 id="merciNextH">Les prochaines étapes</h2>
          <ol class="merci-steps">
            <li><strong>Nous vous appelons</strong> Pour confirmer votre commande et votre adresse, du lundi au vendredi, de 9&nbsp;h à 19&nbsp;h.</li>
            <li><strong>Nous expédions votre colis</strong> Sous 24 à 48&nbsp;h après confirmation. Livraison sous 24 à 72&nbsp;h selon votre ville.</li>
            <li><strong>Vous payez à la livraison</strong> En espèces, directement au livreur. Merci de préparer le montant exact.</li>
          </ol>
        </section>
      </div>
      <section class="merci-recap" id="merciRecap" aria-labelledby="merciRecapH" hidden>
        <h2 id="merciRecapH">Votre commande</h2>
        <ul class="merci-items" id="merciItems"></ul>
        <div class="merci-totals" id="merciTotals"></div>
        <dl class="merci-cust" id="merciCust"></dl>
      </section>
      <div class="merci-links">
        <a class="btn btn--orange" href="./">Retour à la boutique</a>
        <a id="merciChat" href="https://wa.me/212691940422" target="_blank" rel="noopener">Une question&nbsp;? Écrivez-nous sur WhatsApp</a>
      </div>
    </div>
  </main>'''


def thanks_page():
    """The page shown after an order: the checkout page's frame around THANKS. script.min.js fills it (ids, data-merci)
    and sends the order again if needed. The current page's prize draw block is left out."""
    seo = one(r'<title>.*?(?=\s*<!-- seo:end)', old('merci.html'))
    seo = drop(r'\s*<!-- seo:start -->', re.sub(r'(name="theme-color" content=")[^"]*', r'\1#ffffff', seo))
    assert 'noindex' in seo
    text = checkout_page()
    for pattern, new in (
        (r'<title>.*?(?=\s*<link rel="icon")', seo),
        (r"script-src 'self' 'sha256-[^']+'", "script-src 'self'"),       # no empty-cart script here
        (r'(?<=<link rel="stylesheet" href="css/checkout.css">)', '\n  <link rel="stylesheet" href="css/merci.css">'),
        (r'\s*<noscript><img alt="Meta Pixel".*?</noscript>', ''),        # this page only reports the purchase
        (r'(?<=meta-pixel\.js\?v=9a37a29a55")', ' data-pageview="off"'),
        (r'<a href="gants">Continuer mes achats</a>', '<a href="./">Retour à la boutique</a>'),
        (r'<main.*?</main>', THANKS),
        (r'<script src="assets/refund\.js[^>]*></script>', '<script src="js/merci.js"></script>'),
    ):
        text, n = re.subn(pattern, lambda m: new, text, flags=re.S)
        assert n == 1, pattern
    return text


# wording that differs from the current site: (current text, new text)
FORM_TEXT = (
    ('06 ou 07 — nous vous appelons avant l’envoi.',
     '06 ou 07 — nous vous appelons avant l’envoi. Si vous ne terminez pas votre commande, nous pouvons vous rappeler à ce numéro.'),
    ('Vos coordonnées servent uniquement à confirmer et livrer votre commande (',
     'Vos coordonnées servent à confirmer et livrer votre commande, ou à vous rappeler si vous ne la terminez pas ('),
)
PRIVACY_TEXT = (
    ('Dernière mise à jour&nbsp;: 1er décembre 2026', 'Dernière mise à jour&nbsp;: 31 décembre 2026'),
    ('<strong>Si vous rejoignez le club KOBG</strong> (formulaire «&nbsp;Rejoins le club KOBG&nbsp;» en bas des pages, facultatif)&nbsp;:',
     '<strong>Si vous êtes déjà inscrit(e) au club KOBG</strong> (l’inscription n’est plus proposée sur le site)&nbsp;:'),
    ('Les polices de caractères sont hébergées sur le site lui-même.',
     'La police des textes est hébergée sur le site lui-même&nbsp;; celle des titres est chargée depuis Google Fonts, qui reçoit alors votre adresse IP et des informations sur votre navigateur.'),
    ('et le seul script tiers exécuté par le site est le Meta Pixel.',
     'et les seuls scripts tiers exécutés par le site sont le Meta Pixel et, uniquement si vous acceptez les notifications du site, celui de OneSignal.'),
)


def reword(text, pairs):
    for current, new in pairs:
        assert text.count(current) == 1, (text.count(current), current)
        text = text.replace(current, new)
    return text


(ROOT / 'commande.html').write_text(reword(checkout_page(), FORM_TEXT), encoding='utf-8', newline='\n')
(ROOT / 'merci.html').write_text(thanks_page(), encoding='utf-8', newline='\n')


def swap(text, *pairs):
    """Regex replacements that must each match exactly once."""
    for pattern, new in pairs:
        text, n = re.subn(pattern, lambda m: new, text, flags=re.S)
        assert n == 1, (n, pattern)
    return text


def account_page():
    """Sign-in and customer area: the current page's forms, unchanged for assets/account.js, inside the new site's frame.
    account.js still fills a loyalty points card; it is kept hidden because the script stops without it."""
    src = old('compte.html')
    form = lambda name: one(rf'<form class="cod cod--panel acct-form" id="{name}".*?</form>', src)
    login = swap(form('loginForm'), (r'Créez-en un en 30&nbsp;secondes', 'Créez-en un'))
    forgot = swap(form('forgotForm'), (r'← Retour', 'Retour'))
    profile = swap(form('profileForm'),
                   (r'\s*<p class="promo-tag">.*?</p>', ''),
                   (r'(?<=Mes coordonnées</h2>)', '\n            <p class="acct-since" id="profileSince">Profil</p>'))
    out = r'\s*<div class="acct-out">.*?</div>'
    password = swap(form('passForm'), (out, ''), (r'Sécurité</h2>', 'Mot de passe</h2>'))
    off = swap(one(r'<p class="merci-test" id="acctOff".*?</p>', src), (r'class="merci-test"', 'class="acct-off"'))
    seo = one(r'<title>.*?(?=\s*<!-- seo:end)', src)
    seo = drop(r'\s*<!-- seo:start -->', re.sub(r'(name="theme-color" content=")[^"]*', r'\1#ffffff', seo))
    assert 'noindex' in seo
    main = f'''<main class="pdp acct" id="main" tabindex="-1" data-account>
    <div class="acct-top">
      <nav class="crumbs" aria-label="Fil d’Ariane"><ol><li><a href="./">Accueil</a></li><li><span aria-current="page">Mon compte</span></li></ol></nav>
      <span id="acctTag" hidden></span>
      <h1 id="acctTitle" tabindex="-1">Mon compte</h1>
      <p class="acct-top__lead" id="acctLead">Connectez-vous pour suivre vos commandes et retrouver vos coordonnées. Le compte est facultatif&nbsp;: vous pouvez toujours commander sans.</p>
    </div>
    {off}
    <noscript><p class="acct-off">L’espace client nécessite JavaScript. Vous pouvez nous écrire sur WhatsApp pour commander.</p></noscript>
    <p class="sr-only" id="acctLive" role="status" aria-live="polite"></p>

    <div class="acct-grid" id="acctGuest">
      <div class="acct-forms">
        {one(r'<div class="acct-tabs".*?</div>', src)}
        <div class="acct-panel" role="tabpanel" id="loginPanel" aria-labelledby="tabLogin">
        {login}
        </div>
        <div class="acct-panel" role="tabpanel" id="signupPanel" aria-labelledby="tabSignup" hidden>
        {form('signupForm')}
        </div>
        {forgot}
        {form('resetForm')}
      </div>
      <aside class="acct-why" aria-labelledby="acctWhyH">
        <h2 id="acctWhyH">Pourquoi un compte&nbsp;?</h2>
        <ul>
          <li><strong>Commander plus vite</strong> Votre nom, votre téléphone et votre ville sont pré-remplis.</li>
          <li><strong>Suivre vos commandes</strong> Confirmée, expédiée, livrée&nbsp;: vous voyez où elles en sont.</li>
          <li><strong>Garder votre adresse</strong> Elle est transmise à notre équipe avec chaque commande.</li>
        </ul>
        <a class="btn btn--white" href="commande">Commander sans compte</a>
      </aside>
    </div>

    <div class="acct-dash" id="acctDash" hidden>
      <section class="acct-orders" aria-labelledby="ordersH">
        <div class="acct-orders__head"><h2 id="ordersH">Mes commandes</h2><span id="ordersCount">Commandes</span></div>
        <p class="acct-muted" id="ordersMsg">Chargement de vos commandes…</p>
        <ol class="acct-olist" id="ordersList" aria-labelledby="ordersH"></ol>
        <p class="acct-muted acct-small">Seules les commandes passées en étant connecté apparaissent ici. Une question&nbsp;? <a href="https://wa.me/212691940422" target="_blank" rel="noopener">Écrivez-nous sur WhatsApp</a> avec le numéro de la commande.</p>
      </section>
      <div class="acct-side">
        {profile}
        {password}
        <div class="acct-out">
          <button type="button" class="btn btn--orange" id="logoutBtn">Se déconnecter</button>
          <button type="button" class="acct-link" id="logoutAllBtn">Se déconnecter de tous les appareils</button>
        </div>
      </div>
      <div hidden><span id="pointsBal"></span><progress id="pointsProg"></progress><span id="pointsNext"></span><span id="pointsMsg"></span><ol id="pointsList"></ol></div>
    </div>
  </main>'''
    page = swap(lists['gants'],
                (r'<title>.*?(?=\s*<link rel="icon")', seo),
                (r'css/list\.css', 'css/compte.css'),
                (r'\s*<noscript><img alt="Meta Pixel".*?</noscript>', ''),
                (r'href="#produits">Aller aux produits', 'href="#main">Aller au contenu'),
                (r'<a class="is-active" aria-current="page" href="gants"', '<a href="gants"'),
                (r'<a id="account" href="compte"', '<a id="account" href="compte" aria-current="page"'),
                (r'<main.*?</main>', main),
                (r'(?<=meta-pixel\.js\?v=9a37a29a55")', ' data-pageview="off"'),
                (r'<script src="js/list\.js"></script>', '<script src="script.min.js?v=599f883f38"></script>\n  <script src="assets/account.js?v=3403fedba5"></script>'))
    ids = re.findall(r'\sid="([^"]+)"', page)
    assert len(ids) == len(set(ids)), {i for i in ids if ids.count(i) > 1}
    needed = set(re.findall(r"\$\('(\w+)'\)", old('assets/account.js')))
    assert needed <= set(ids), needed - set(ids)
    return page


(ROOT / 'compte.html').write_text(account_page(), encoding='utf-8', newline='\n')

LEGAL = {'cgv': ('CGV', 'Conditions générales de vente'),
         'confidentialite': ('Confidentialité', 'Confidentialité'),
         'mentions-legales': ('Mentions légales', 'Mentions légales')}


def legal_page(name):
    """Terms, privacy, legal notice: the current page's text, word for word, in the new site's frame.
    Only the link to the prize draw's rules is left out."""
    src = old(f'{name}.html')
    seo = one(r'<title>.*?(?=\s*<!-- seo:end)', src)
    seo = drop(r'\s*<!-- seo:start -->', re.sub(r'(name="theme-color" content=")[^"]*', r'\1#ffffff', seo))
    data = ''.join('\n  ' + d for d in re.findall(r'<script type="application/ld\+json">.*?</script>', src, re.S))
    text = one(r'<div class="legal-text">(.*?)\s*</div>\s*</div>\s*</main>', src, 1).strip()
    if name == 'confidentialite':
        text = reword(text, PRIVACY_TEXT)
    if name == 'cgv':                                         # pads and cups are sold out and off the site
        text = reword(text, [('gants de sparring, protecteurs corporels, pattes d’ours et coquilles.', 'gants de sparring et protecteurs corporels.'),
                             ('Dernière mise à jour&nbsp;: 2 novembre 2026', 'Dernière mise à jour&nbsp;: 31 décembre 2026')])
        # the owner ended the loyalty points on the site (31/12/2026); the server still stores them, so the privacy page keeps them
        text = swap(text, (r'<section id="fidelite">.*?</section>\s*', ''))
    toc = one(r'<nav class="legal-toc" aria-label="Sommaire">(<ol>.*?</ol>)</nav>', src, 1)
    if name == 'cgv':
        toc = swap(toc, (r'<li><a href="#fidelite">.*?</li>', ''))
        assert not re.search(r'fidélité|\bpoints?\b', text + toc)
    assert 'tirage' not in (text + toc).lower() and '<div' not in text
    assert {t for t in re.findall(r'href="#([^"]+)"', toc)} <= set(re.findall(r'id="([^"]+)"', text))
    lead = one(r'<p class="legal-sub">(.*?)</p>', src, 1).replace('Conditions générales de vente&nbsp;: c', 'C')
    links = ''.join(f'<li><a href="{k}"{" aria-current=" + chr(34) + "page" + chr(34) if k == name else ""}>{v[0]}</a></li>'
                    for k, v in LEGAL.items())
    main = f'''<main class="pdp legal" id="main" tabindex="-1">
    <div class="legal__top">
      <nav class="crumbs" aria-label="Fil d’Ariane"><ol><li><a href="./">Accueil</a></li><li><span aria-current="page">{LEGAL[name][0]}</span></li></ol></nav>
      <h1>{LEGAL[name][1]}</h1>
      <p class="legal__lead">{lead}</p>
      <nav aria-label="Pages légales"><ul class="legal__pages">{links}</ul></nav>
    </div>
    <div class="legal__body">
      <nav class="legal__toc" aria-label="Sommaire"><p>Sommaire</p>{toc}</nav>
      <details class="legal__toc legal__toc--small"><summary>Sommaire</summary>{toc}</details>
      <div class="legal__text">
{text}
      </div>
    </div>
  </main>'''
    return swap(lists['gants'],
                (r'<title>.*?(?=\s*<link rel="icon")', seo + data),
                (r'css/list\.css', 'css/legal.css'),
                (r'href="#produits">Aller aux produits', 'href="#main">Aller au contenu'),
                (r'<a class="is-active" aria-current="page" href="gants"', '<a href="gants"'),
                (r'<main.*?</main>', main),
                (r'\s*<script src="js/list\.js"></script>', ''))


def contact_page():
    """Contact: script.min.js opens the visitor's own mail app with the form's text (contactForm, contactStatus)."""
    src = old('contact.html')
    seo = one(r'<title>.*?(?=\s*<!-- seo:end)', src)
    seo = drop(r'\s*<!-- seo:start -->', re.sub(r'(name="theme-color" content=")[^"]*', r'\1#ffffff', seo))
    data = ''.join('\n  ' + d for d in re.findall(r'<script type="application/ld\+json">.*?</script>', src, re.S))
    mail = one(r'href="mailto:([^"]+)"', src, 1)
    phone = one(r'<a href="tel:[^"]+">[^<]+</a>', old('mentions-legales.html'))
    number, shown = one(r'tel:([^"]+)"', phone, 1), one(r'>([^<]+)<', phone, 1)
    social = ''.join(f'<li><a href="{url}" target="_blank" rel="noopener">{label}</a></li>' for url, label in (
        (one(r'href="(https://www\.instagram\.com/[^"]+)"', src, 1), 'Instagram'),
        (one(r'href="(https://www\.tiktok\.com/[^"]+)"', src, 1), 'TikTok'),
        (one(r'href="(https://www\.facebook\.com/[^"]+)"', src, 1), 'Facebook')))
    faq = '\n        '.join(faq_item[k] for k in ('livraison', 'retours', 'tailles', 'authenticite'))
    main = f'''<main class="pdp contact" id="main" tabindex="-1">
    <div class="contact__top">
      <nav class="crumbs" aria-label="Fil d’Ariane"><ol><li><a href="./">Accueil</a></li><li><span aria-current="page">Contact</span></li></ol></nav>
      <h1>Parlez à notre équipe</h1>
      <p class="contact__lead">Une question sur une taille, un produit ou une commande&nbsp;? Nous répondons du lundi au vendredi, de 9&nbsp;h à 19&nbsp;h.</p>
    </div>
    <div class="contact__grid">
      <div>
        <section class="contact__call" aria-labelledby="callTitle">
          <h2 id="callTitle">WhatsApp et téléphone</h2>
          <p class="contact__number"><a href="tel:{number}">{shown.replace(' ', '&nbsp;').replace('-', '&#8209;')}</a></p>
          <div class="contact__buttons">
            <a class="btn btn--white" href="https://wa.me/212691940422" target="_blank" rel="noopener">Écrire sur WhatsApp</a>
            <a class="btn btn--glass" href="tel:{number}">Appeler</a>
          </div>
        </section>
        <dl class="contact__facts">
          <div><dt>E-mail</dt><dd><a href="mailto:{mail}">{mail}</a><span>Réponse sous 24&nbsp;h en jours ouvrés</span></dd></div>
          <div><dt>Horaires</dt><dd>Lundi au vendredi, 9&nbsp;h à 19&nbsp;h</dd></div>
          <div><dt>Réseaux</dt><dd><ul>{social}</ul></dd></div>
        </dl>
      </div>
      <form class="contact__form" id="contactForm" aria-labelledby="formTitle">
        <h2 id="formTitle">Écrivez-nous un e&#8209;mail</h2>
        <p>Le bouton ouvre votre application e-mail avec votre message déjà écrit&nbsp;: il ne reste qu’à l’envoyer.</p>
        <div class="cod-field"><label for="ctNom">Nom</label><input type="text" id="ctNom" name="nom" autocomplete="name" required maxlength="80"></div>
        <div class="cod-field"><label for="ctEmail">E-mail</label><input type="email" id="ctEmail" name="email" autocomplete="email" inputmode="email" required maxlength="120"></div>
        <div class="cod-field"><label for="ctMessage">Message</label><textarea id="ctMessage" name="message" rows="6" required maxlength="1500" aria-describedby="ctHint"></textarea><p class="cod-hint" id="ctHint">Pour une commande, indiquez son numéro.</p></div>
        <button type="submit" class="cod-submit">Ouvrir mon e-mail</button>
        <p class="contact__status" id="contactStatus" role="status" hidden></p>
      </form>
    </div>

    <section class="faq pp-faq" id="faq" aria-labelledby="faqTitle">
      <h2 class="title" id="faqTitle" data-reveal><span class="title__line"><span>Questions <em>fréquentes</em></span></span></h2>
      <div class="faq__list" data-reveal>
        {faq}
      </div>
    </section>
  </main>'''
    return swap(lists['gants'],
                (r'<title>.*?(?=\s*<link rel="icon")', seo + data),
                (r'css/list\.css', 'css/contact.css'),
                (r'href="#produits">Aller aux produits', 'href="#main">Aller au contenu'),
                (r'<a class="is-active" aria-current="page" href="gants"', '<a href="gants"'),
                (r'<main.*?</main>', main),
                (r'<script src="js/list\.js"></script>', '<script src="script.min.js?v=599f883f38"></script>'))


(ROOT / 'contact.html').write_text(contact_page(), encoding='utf-8', newline='\n')


def about_page():
    """Qui sommes-nous: the current page's story. Its "Nos champions" list is left out: it names world champions as if
    they were the shop's own."""
    src = old('a-propos.html')
    seo = one(r'<title>.*?(?=\s*<!-- seo:end)', src)
    seo = drop(r'\s*<!-- seo:start -->', re.sub(r'(name="theme-color" content=")[^"]*', r'\1#ffffff', seo))
    data = ''.join('\n  ' + d for d in re.findall(r'<script type="application/ld\+json">.*?</script>', src, re.S))
    main = '''<main class="pdp about" id="main" tabindex="-1">
    <section class="about__hero" aria-labelledby="aboutTitle">
      <div>
        <nav class="crumbs" aria-label="Fil d’Ariane"><ol><li><a href="./">Accueil</a></li><li><span aria-current="page">Qui sommes-nous</span></li></ol></nav>
        <h1 id="aboutTitle">Tout a commencé avec M.&nbsp;Jamal, boxeur amateur</h1>
        <p class="about__lead">Face à un équipement de qualité trop souvent inaccessible, il a fondé Knockout Boxing Gear pour apporter Rival au Maroc.</p>
      </div>
      <figure class="about__photo">
        <img src="assets/boxeur-rs100.webp" width="760" height="760" fetchpriority="high" decoding="async" alt="Boxeur en garde dans une salle, avec casque et gants Rival">
        <figcaption>Gants Rival RS100 Professional, noir et or</figcaption>
      </figure>
    </section>

    <div class="about__story">
      <section>
        <h2>Une conviction, le ring</h2>
        <p>M.&nbsp;Jamal connaissait le ring de l’intérieur. Sa mission est claire&nbsp;: apporter l’innovation Rival au Maroc, sans compromis sur la performance.</p>
      </section>
      <section>
        <h2>La communauté qui grandit</h2>
        <p>La réputation de Knockout s’est bâtie un athlète à la fois. Nous sommes proches du terrain, pas seulement des commandes, avec la même exigence partout au Maroc.</p>
      </section>
      <section>
        <h2>Notre engagement</h2>
        <p>Protection, durabilité, performance. Chaque produit Rival est choisi pour tenir la distance, round après round.</p>
      </section>
    </div>

    <section class="about__people" aria-labelledby="aboutPeople">
      <h2 id="aboutPeople">Des gens de boxe, pas des hommes d’affaires</h2>
      <p>Nous comprenons ce que vous cherchez, parce que nous l’avons cherché nous-mêmes.</p>
      <div class="about__links"><a class="btn btn--white" href="gants">Voir les gants</a><a class="btn btn--glass" href="contact">Nous contacter</a></div>
      <img src="assets/hero/rs100-blanc.webp" alt="" loading="lazy" decoding="async">
    </section>
  </main>'''
    return swap(lists['gants'],
                (r'<title>.*?(?=\s*<link rel="icon")', seo + data),
                (r'css/list\.css', 'css/about.css'),
                (r'href="#produits">Aller aux produits', 'href="#main">Aller au contenu'),
                (r'<a class="is-active" aria-current="page" href="gants"', '<a href="gants"'),
                (r'<main.*?</main>', main),
                (r'\s*<script src="js/list\.js"></script>', ''))


(ROOT / 'a-propos.html').write_text(about_page(), encoding='utf-8', newline='\n')


def search_form(field):
    return f'''<form class="find" role="search" aria-label="Rechercher un produit" action="recherche">
        <input type="search" name="q" id="{field}" placeholder="RS100, protecteur, noir…" aria-label="Rechercher un produit" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
        <button type="submit">Rechercher</button>
      </form>'''


def search_page():
    """Every product is in the page; js/shop.js keeps and sorts the ones that match (searchCards...)."""
    src = old('recherche.html')
    seo = one(r'<title>.*?(?=\s*<!-- seo:end)', src)
    seo = drop(r'\s*<!-- seo:start -->', re.sub(r'(name="theme-color" content=")[^"]*', r'\1#ffffff', seo))
    items = '\n        '.join(card(p, True) for p in sellable)
    main = f'''<main class="pdp list results" id="main" tabindex="-1">
    <div class="list__crumbs"><nav class="crumbs" aria-label="Fil d’Ariane"><ol><li><a href="./">Accueil</a></li><li><span aria-current="page">Recherche</span></li></ol></nav></div>
    <div class="results__top">
      <h1 id="searchTitle">Tous les produits</h1>
      {search_form('searchField')}
      <p class="results__count" id="searchCount" role="status">{len(sellable)} produits</p>
    </div>
    <section class="rel list__group" id="searchFound" aria-label="Résultats de recherche">
      <ul class="rel__grid" id="searchCards">
        {items}
      </ul>
    </section>
    <section class="results__none" id="searchNone" hidden>
      <p>Vérifiez l’orthographe, essayez un mot plus court, ou parcourez nos collections.</p>
      <div><a class="btn btn--orange" href="gants">Gants</a><a class="btn btn--orange" href="protecteur-corporel">Protecteurs</a></div>
      <p>Besoin d’un conseil&nbsp;? <a href="https://wa.me/212691940422" target="_blank" rel="noopener">Écrivez-nous sur WhatsApp</a></p>
    </section>
  </main>'''
    return swap(lists['gants'],
                (r'<title>.*?(?=\s*<link rel="icon")', seo),
                (r'<link rel="stylesheet" href="css/list\.css">',
                 '<link rel="stylesheet" href="css/list.css">\n  <link rel="stylesheet" href="css/search.css">'),
                (r'href="#produits">Aller aux produits', 'href="#main">Aller au contenu'),
                (r'<a class="is-active" aria-current="page" href="gants"', '<a href="gants"'),
                (r'<main.*?</main>', main),
                (r'\s*<script src="js/list\.js"></script>', ''))


def missing_page():
    """404: shown at any address (/x/y/z too), so its links start from <base>. build.py turns /KO2/ into / for the shop."""
    src = old('404.html')
    seo = one(r'<title>.*?(?=\s*<!-- seo:end)', src)
    seo = drop(r'\s*<!-- seo:start -->', re.sub(r'(name="theme-color" content=")[^"]*', r'\1#ffffff', seo))
    main = f'''<main class="pdp list lost" id="main" tabindex="-1">
    <section class="list__hero" aria-labelledby="lostTitle">
      <h1 id="lostTitle">Page introuvable</h1>
      <p>Coup dans le vide&nbsp;: cette page n’existe pas ou a été déplacée. Cherchez un produit, ou reprenez depuis une collection.</p>
      {search_form('lostField')}
      <div class="lost__links"><a class="btn btn--white" href="gants">Gants</a><a class="btn btn--white" href="protecteur-corporel">Protecteurs</a><a class="btn btn--glass" href="./">Accueil</a></div>
      <img src="assets/hero/rs100-blanc.webp" alt="" decoding="async">
    </section>
    <p class="lost__help">Vous cherchez une commande&nbsp;? Retrouvez-la dans <a href="compte">votre compte</a> ou <a href="contact">écrivez-nous</a>.</p>
  </main>'''
    return swap(lists['gants'],
                (r'(?=<meta name="viewport")', '<base href="/KO2/">\n  '),
                (r'<title>.*?(?=\s*<link rel="icon")', seo),
                (r'<link rel="stylesheet" href="css/list\.css">',
                 '<link rel="stylesheet" href="css/list.css">\n  <link rel="stylesheet" href="css/search.css">'),
                (r'href="#produits">Aller aux produits', 'href="#main">Aller au contenu'),
                (r'<a class="is-active" aria-current="page" href="gants"', '<a href="gants"'),
                (r'<main.*?</main>', main),
                (r'\s*<script src="js/list\.js"></script>', ''))


(ROOT / 'recherche.html').write_text(search_page(), encoding='utf-8', newline='\n')
(ROOT / '404.html').write_text(missing_page(), encoding='utf-8', newline='\n')


def info(name, title, text, photo):
    """Title, description and link preview of a page whose old ones no longer fit."""
    url = f'https://knockoutboxinggear.com/{name}'
    return f'''<title>{title}</title>
  <meta name="description" content="{text}">
  <link rel="canonical" href="{url}">
  <meta name="theme-color" content="#ffffff">
  <link rel="apple-touch-icon" href="assets/apple-touch-icon.png">
  <link rel="manifest" href="manifest.webmanifest">
  <meta property="og:site_name" content="Knockout Boxing Gear">
  <meta property="og:locale" content="fr_FR">
  <meta property="og:type" content="website">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{text}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="https://knockoutboxinggear.com/assets/{photo}">
  <meta name="twitter:card" content="summary_large_image">'''


def shop_page(seo, crumb, content):
    """A list page in the frame of "gants", without its filters."""
    main = f'''<main class="pdp list" id="main" tabindex="-1">
    <div class="list__crumbs"><nav class="crumbs" aria-label="Fil d’Ariane"><ol><li><a href="./">Accueil</a></li><li><span aria-current="page">{crumb}</span></li></ol></nav></div>
    {content}
  </main>'''
    return swap(lists['gants'],
                (r'<title>.*?(?=\s*<link rel="icon")', seo),
                (r'<a class="is-active" aria-current="page" href="gants"', '<a href="gants"'),
                (r'<main.*?</main>', main),
                (r'\s*<script src="js/list\.js"></script>', ''))


def group(anchor, title, text, items, kind=''):
    return f'''<section class="rel list__group{kind}" id="{anchor}" aria-labelledby="{anchor}-h">
      <div class="list__head"><h2 id="{anchor}-h">{title}</h2><p>{text}</p></div>
      {cards(items)}
    </section>'''


SERVICE = '''<ul class="list__facts">
      <li><strong>Livraison gratuite</strong> partout au Maroc</li>
      <li><strong>Paiement en espèces</strong> à la réception</li>
      <li><strong>Retour sous 14&nbsp;jours</strong>, produit non utilisé</li>
    </ul>'''
VESTS = ' list--vests'

(ROOT / 'catalog.html').write_text(shop_page(
    info('catalog', 'Catalogue Rival en stock | Knockout Boxing Gear',
         'Gants de sparring, gants de sac et protecteurs corporels Rival en stock au Maroc. Livraison gratuite, paiement à la livraison.', 'banner-gants.jpg'),
    'Catalogue', f'''<section class="list__hero">
      <h1>Catalogue</h1>
      <p>Tout ce qui est en stock, sur une seule page.</p>
      <img src="assets/hero/rs100-blanc.webp" alt="" fetchpriority="high" decoding="async">
    </section>

    <nav class="list__bar" id="produits" aria-label="Catégories">
      <div class="list__types"><a class="list__type" href="catalog#sparring">Sparring <small>{len(sparring)}</small></a><a class="list__type" href="catalog#sac">Sac <small>{len(bag)}</small></a><a class="list__type" href="catalog#protecteurs">Protecteurs <small>{len(vests)}</small></a></div>
    </nav>

    {group('sparring', 'Gants de sparring', 'Pour boxer avec un partenaire. Le sac lourd use leur rembourrage.', sparring)}

    {group('sac', 'Gants de sac', 'Pour le sac et les pattes d’ours, jamais contre un partenaire.', bag)}

    {group('protecteurs', 'Protecteurs corporels', 'Pour les entraîneurs qui encaissent les coups.', vests, VESTS)}

    {SERVICE}'''), encoding='utf-8', newline='\n')

partner = [next(p for p in sparring if p['short'].startswith(m)) for m in ('RS100', 'RS11V', 'RS1 ')]
(ROOT / 'accessoires.html').write_text(shop_page(
    info('accessoires', 'Accessoires de boxe Rival au Maroc | Knockout Boxing Gear',
         'Protecteurs corporels Rival pour entraîneurs et partenaires de boxe, en stock au Maroc. Livraison gratuite, paiement à la livraison.', 'banner-gants.jpg'),
    'Accessoires', f'''<section class="list__hero">
      <h1>Accessoires</h1>
      <p>De quoi tenir les rounds face à un partenaire qui frappe fort.</p>
      <img src="assets/accessoires/protecteur-noir.webp" alt="" fetchpriority="high" decoding="async">
    </section>

    {group('produits', 'Protecteurs corporels', f'{len(vests)} coloris en stock, même modèle, même prix.', vests, VESTS)}

    {group('avec', 'Pour votre partenaire', 'Des gants faits pour le travail à deux.', partner)}

    {SERVICE}'''), encoding='utf-8', newline='\n')

for name in LEGAL:
    (ROOT / f'{name}.html').write_text(legal_page(name), encoding='utf-8', newline='\n')

used = {'script.min.js', 'assets/account.js', 'assets/reviews.js', 'assets/vendor/lenis.min.js'} | {p['img'][:-4] + '-xs.jpg' for p in products}
for p in sellable:
    body = reword(page(p), FORM_TEXT)
    (ROOT / f"{p['url']}.html").write_text(body, encoding='utf-8', newline='\n')
    used |= {u for u in re.findall(r'(?<![\w/])((?:assets/)[\w./-]+\.\w+)', body)}
# the preview needs these files of the current site; build.py leaves them out of A-PUBLIER
copied = 0
for name in sorted(used):
    if name in names and not (ROOT / name).exists():
        (ROOT / name).parent.mkdir(parents=True, exist_ok=True)
        (ROOT / name).write_bytes(site.read(names[name]))
        copied += 1
missing = [n for n in used if not (ROOT / n).exists()]
print(f'{len(sellable)} product pages, {copied} files copied from the current site; missing: {missing}')


def admin_page():
    """Private orders admin: the current page without the loyalty points, with css/admin.css on top.
    Its script is js/admin.js, our own version of the current assets/admin.js (edit it by hand).
    Its Content-Security-Policy only gains the title font."""
    src = old('admin.html')
    mark = one(r'<svg viewBox="0 0 640 640".*?</svg>', nav + footer)
    mark = re.sub(r'<svg [^>]*>', '<svg viewBox="0 0 640 640" role="img" aria-label="Knockout Boxing Gear">', mark)
    src, n = re.subn(r'<img src="assets/kobg-mark-light\.svg[^>]*>', lambda m: mark, src)
    assert n == 2, n
    fonts = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&display=swap">'
    return swap(src,
                (r'<html lang="fr">', '<html lang="fr">\n<!-- written by _preview/build_products.py: do not edit -->'),
                (r"style-src 'self'; font-src 'self'", "style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com"),
                (r'<link rel="icon"[^>]*>', '<link rel="icon" href="favicon.ico" sizes="any">'),
                (r'<link rel="stylesheet" href="assets/admin\.css">', '<link rel="stylesheet" href="assets/admin.css">\n  ' + fonts + '\n  <link rel="stylesheet" href="css/admin.css">'),
                (r'href="/" title="Voir le site"', 'href="./" title="Voir le site"'),
                (r'<script src="assets/admin\.js[^"]*">', '<script src="js/preview-only.js"></script>\n  <script src="js/admin.js">'),
                (r'\(customer accounts \+ loyalty points\)', '(customer accounts)'),
                (r'<option value="bal">[^<]*</option>\s*', ''),
                (r'\s*<option value="last">[^<]*</option>', ''),
                (r'(?=<option value="name">[^<]*</option>\s*<option value="signup">)', '<option value="last">Dernière commande</option>\n              '),
                (r'<th scope="col" class="num">Solde points</th>', ''),
                (r'<th scope="col">Prochain palier</th>\s*', ''))


(ROOT / 'admin.html').write_text(admin_page(), encoding='utf-8', newline='\n')
(ROOT / 'assets/admin.css').write_bytes(site.read(names['assets/admin.css']))  # for the preview; build.py leaves it out

# ---------- Nothing sold out, no draw and no link to an old page, anywhere ----------
gone = {p['url'] for p in products if p not in sellable}
for slug in gone:
    (ROOT / f'{slug}.html').unlink(missing_ok=True)


def prune(node):
    """Structured data for Google: leaves out the products that are not on the site."""
    if isinstance(node, dict):
        node = {k: prune(v) for k, v in node.items()}
        items = node.get('itemListElement')
        if node.get('@type') == 'ItemList' and items:
            place = {p['url']: n for n, p in enumerate(sellable)}
            items.sort(key=lambda x: place.get(str(x.get('url')).split('/')[-1], 999))
            for n, item in enumerate(items, 1):
                item['position'] = n
            node['numberOfItems'] = len(items)
        return node
    if isinstance(node, list):
        return [prune(x) for x in node if not (isinstance(x, dict) and str(x.get('url') or x.get('@id', '')).split('/')[-1].split('#')[0] in gone)]
    return node


pages = {p.name: p for p in ROOT.glob('*.html')}
for name, path in pages.items():
    html = path.read_text(encoding='utf-8')
    if name != 'index.html':
        html = re.sub(r'(<script type="application/ld\+json">)(.*?)(</script>)',
                      lambda m: m[1] + json.dumps(prune(json.loads(m[2])), ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/') + m[3], html, flags=re.S)
        html = html.replace('7 coloris, 4\u00a0190', f'{len(vests)} coloris, 4\u00a0190').replace('7 coloris, 4 190', f'{len(vests)} coloris, 4 190')
        path.write_text(html, encoding='utf-8', newline='\n')
    left = [s for s in gone if re.search(rf'(?<![\w-]){re.escape(s)}(?![\w-])', html)]
    assert not left, (name, left)
    assert not re.search(r'tirage|cadeau|roulette|giveaway|concours|http-equiv="refresh"', html, re.I), name
    for href in re.findall(r'<a\b[^>]*?\shref="([^"]*)"', html):
        page_name = re.split(r'[?#]', href)[0]
        if re.match(r'(https?:|mailto:|tel:)', href):
            assert not re.match(r'https?://(www\.)?knockoutboxinggear\.com', href), (name, href)
        elif page_name not in ('', './'):
            assert f'{page_name}.html' in pages, (name, href)

# the pages search engines should know; the old list had sold-out products and the draw's rules
public = ['', 'gants', 'protecteur-corporel', 'accessoires', 'catalog'] + [p['url'] for p in sellable] + ['a-propos', 'contact', *LEGAL]
(ROOT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + ''.join(f'  <url><loc>https://knockoutboxinggear.com/{u}</loc></url>\n' for u in public) + '</urlset>\n', encoding='utf-8', newline='\n')
print(f'{len(gone)} products off the site; {len(pages)} pages checked')

# a new address for each version of our CSS and JS, so phones never mix a new page with old styles
for path in ROOT.glob('*.html'):
    raw = path.read_bytes()
    new = re.sub(rb'"((?:css|js)/[\w.-]+)(?:\?v=\w+)?"',
                 lambda m: b'"%s?v=%s"' % (m[1], hashlib.sha256((ROOT / m[1].decode()).read_bytes()).hexdigest()[:10].encode()), raw)
    if new != raw:
        path.write_bytes(new)
