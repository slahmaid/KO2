// Cart, search and account. Shares its data with the other pages of the site:
// - assets/search-index.js: products, prices, sizes and stock;
// - localStorage "kobg-cart-v1": the cart that the "commande" page reads (same format as script.js);
// - "kobg-account-v1": the customer session created by the "compte" page (only read here).
(() => {
  const products = Array.isArray(window.KOBG_SEARCH) ? window.KOBG_SEARCH : [];
  const byId = new Map(products.map((p) => [p.id, p]));
  const bySlug = new Map(products.map((p) => [p.url, p]));
  const CART_KEY = 'kobg-cart-v1';
  const ACCOUNT_KEY = 'kobg-account-v1';
  const MAX = 99;

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const dh = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}\u00a0DH`;
  const articles = (n) => `${n} article${n > 1 ? 's' : ''}`;
  const thumb = (src) => String(src || '').replace(/\.jpg$/, '-xs.jpg');
  const sizeSlug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const forSale = (p, size) => Boolean(p && p.price && p.inStock !== false && !(size && (p.soldOut || []).includes(size)));

  // Sold out: left out of the search and the cart suggestion. When they are back in stock, remove the RPM/RNFL test
  // (and put the menu and footer links back in index.html). One already in a customer's cart stays there.
  const hidden = (p) => /^(RPM|RNFL)/.test(p.short)
    || p.url === 'protecteur-corporel-rouge-blanc-bleu'; // same vest as the "Blanc" one, listed twice

  // Product pages also load script.min.js (the site's order form): it already reports contacts and stores the ad source
  const orderForm = document.querySelector('[data-product]');

  // ---------- Meta Pixel and ad source: same events and same stored data as script.js ----------
  const track = (event, params) => { try { if (typeof fbq === 'function') fbq('track', event, params); } catch { /* pixel blocked */ } };
  if (!orderForm) document.addEventListener('click', (e) => {
    const href = e.target.closest('a[href]')?.getAttribute('href') || '';
    const name = /(?:^|\/)wa\.me\//i.test(href) ? 'WhatsApp' : /^mailto:/i.test(href) ? 'E-mail' : /^tel:/i.test(href) ? 'Téléphone' : '';
    if (name) track('Contact', { content_name: name });
  });
  // Remembers for 7 days which ad or site brought the visitor; the order form sends it with the order ("Source (pub)")
  if (!orderForm) try {
    const AD_KEY = 'kobg-adsrc-v1';
    const query = new URLSearchParams(location.search);
    const v = (k) => (query.get(k) || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    const utm = { s: v('utm_source'), m: v('utm_medium'), c: v('utm_campaign'), a: v('utm_content'), t: v('utm_term') };
    const fb = query.has('fbclid');
    const from = document.referrer ? new URL(document.referrer) : null;
    const ref = from && /^https?:$/.test(from.protocol) && from.hostname !== location.hostname ? from.hostname.toLowerCase().slice(0, 80) : '';
    const tagged = fb || Object.values(utm).some(Boolean);
    const last = JSON.parse(localStorage.getItem(AD_KEY) || 'null');
    const recentAd = last && Date.now() - last.at <= 7 * 864e5 && (last.s || last.m || last.c || last.a || last.t || last.fb);
    // the last ad wins, but a plain link never replaces a recent ad
    if (tagged || (ref && !recentAd)) localStorage.setItem(AD_KEY, JSON.stringify({ ...(tagged ? utm : {}), fb, ref, at: Date.now() }));
  } catch { /* storage blocked or unreadable */ }

  // Dialogs close with their X, Escape, or a click outside
  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
    });
  });

  // ---------- Cart ----------
  // Today's name, price and stock always win over what was saved
  const refresh = (item) => {
    const [id, slug = ''] = String(item.id).split('--');
    const p = byId.get(id);
    if (!p) return null;
    const sizes = p.sizes || [];
    const size = sizes.find((s) => sizeSlug(s) === slug) || '';
    if (sizes.length ? !size : slug) return null;
    if (!forSale(p, size)) return null;
    return { ...item, name: p.name, variant: [p.colour, size].filter(Boolean).join(' · '), price: p.price, img: p.img || item.img };
  };
  const load = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      if (!Array.isArray(saved)) return [];
      return saved.filter((it) => it && it.id && +it.qty > 0)
        .map((it) => refresh({ ...it, qty: Math.min(MAX, Math.floor(+it.qty)) }))
        .filter(Boolean);
    } catch { return []; }
  };
  const save = () => { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* private mode */ } };

  let cart = products.length ? load() : [];
  const drawer = $('cart');
  const list = $('bagList');
  const upsell = $('cartUpsell');
  const cartButtons = document.querySelectorAll('[data-cart-open]');

  // with gloves in the cart and no pads, suggest the cheapest pads in stock
  const suggestion = () => {
    const inCart = cart.map((it) => byId.get(it.id.split('--')[0]));
    if (!inCart.some((p) => /^Gants de /.test(p.coll)) || inCart.some((p) => p.coll === 'Pattes d’ours')) return null;
    return products.filter((p) => p.coll === 'Pattes d’ours' && !hidden(p) && forSale(p) && !(p.sizes || []).length)
      .sort((a, b) => a.price - b.price)[0] || null;
  };

  const render = () => {
    const qty = cart.reduce((n, it) => n + it.qty, 0);
    const total = cart.reduce((n, it) => n + it.qty * it.price, 0);
    cartButtons.forEach((b) => {
      b.classList.toggle('has-items', qty > 0);
      b.setAttribute('aria-label', `Panier, ${articles(qty)}`);
      b.querySelector('.count').textContent = qty;
    });
    $('bagCount').textContent = articles(qty);
    $('bagTotal').textContent = dh(total);
    $('bagEmpty').hidden = qty > 0;
    $('bagFoot').hidden = qty === 0;
    list.innerHTML = cart.map((it) => {
      const p = byId.get(it.id.split('--')[0]);
      const label = esc(`${it.name} ${it.variant}`);
      return `<li data-id="${esc(it.id)}">
        <img src="${esc(thumb(it.img))}" alt="" width="72" height="90">
        <div>
          <a href="${esc(p.url)}">${esc(p.short)}</a>
          <p>${esc(it.variant)}</p>
          <div class="qty" role="group" aria-label="Quantité, ${label}">
            <button type="button" data-act="dec" aria-label="Retirer un ${label}"${it.qty <= 1 ? ' disabled' : ''}>−</button>
            <span aria-live="polite">${it.qty}</span>
            <button type="button" data-act="inc" aria-label="Ajouter un ${label}"${it.qty >= MAX ? ' disabled' : ''}>+</button>
          </div>
        </div>
        <div class="cart__side">
          <button type="button" data-act="remove" aria-label="Supprimer ${label} du panier"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
          <strong>${dh(it.qty * it.price)}</strong>
        </div>
      </li>`;
    }).join('');
    const pads = suggestion();
    upsell.hidden = !pads;
    if (pads) {
      upsell.innerHTML = `<img src="${esc(thumb(pads.img))}" alt="" width="48" height="60">
        <p>Pour l’entraînement<br><a href="${esc(pads.url)}">${esc(pads.short)} ${esc(pads.colour)}</a> · ${dh(pads.price)}</p>
        <button type="button" data-add="${esc(pads.url)}">Ajouter</button>`;
    }
  };

  const openCart = () => { if (!drawer.open) drawer.showModal(); };
  const add = (p, size = '', qty = 1) => {
    if (!forSale(p, size)) return;
    const id = size ? `${p.id}--${sizeSlug(size)}` : p.id;
    const line = cart.find((it) => it.id === id);
    if (line) line.qty = Math.min(MAX, line.qty + qty);
    else cart.push({ id, name: p.name, variant: [p.colour, size].filter(Boolean).join(' · '), price: p.price, img: p.img || '', qty });
    save();
    render();
    track('AddToCart', { content_ids: [id], content_name: p.name, content_type: 'product',
      contents: [{ id, quantity: qty, item_price: p.price }], num_items: qty, value: p.price * qty, currency: 'MAD' });
    openCart();
  };

  cartButtons.forEach((b) => b.addEventListener('click', openCart));
  list.addEventListener('click', (e) => {
    const button = e.target.closest('[data-act]');
    if (!button) return;
    const { id } = button.closest('li').dataset;
    const index = cart.findIndex((it) => it.id === id);
    if (index < 0) return;
    const { act } = button.dataset;
    if (act === 'inc') cart[index].qty = Math.min(MAX, cart[index].qty + 1);
    if (act === 'dec') cart[index].qty = Math.max(1, cart[index].qty - 1);
    if (act === 'remove') cart.splice(index, 1);
    save();
    render();
    // the list was redrawn: put the keyboard focus back
    const row = [...list.children].find((li) => li.dataset.id === id);
    const again = row && (row.querySelector(`[data-act="${act}"]:not(:disabled)`) || row.querySelector('.qty button:not(:disabled)'));
    (again || drawer.querySelector('[data-close]')).focus();
  });

  // ---------- Add to cart: straight in, or after choosing a size ----------
  const sizes = $('sizes');
  let picking = null;
  document.addEventListener('click', (e) => {
    const button = e.target.closest('[data-add]');
    if (!button) return;
    const p = bySlug.get(button.dataset.add);
    if (!p) return;
    const box = button.closest('#ppBuy'); // product page: the size and quantity are chosen beside the button
    if (box) {
      const size = box.querySelector('.pp-size-input:checked')?.value || '';
      if ((p.sizes || []).length && !size) { box.dispatchEvent(new CustomEvent('pp:needsize')); return; }
      add(p, size, Math.max(1, Math.min(MAX, parseInt(box.querySelector('.pp-qty-input')?.value, 10) || 1)));
      return;
    }
    if (!(p.sizes || []).length) { add(p); return; }
    picking = p;
    $('sizesName').textContent = `${p.short} ${p.colour}`;
    $('sizesPrice').textContent = dh(p.price);
    $('sizesPage').href = p.url;
    $('sizesList').innerHTML = p.sizes.map((s) => (forSale(p, s)
      ? `<button type="button" value="${esc(s)}">${esc(s)}</button>`
      : `<button type="button" disabled aria-label="${esc(s)}, épuisé">${esc(s)}<small>Épuisé</small></button>`)).join('');
    sizes.showModal();
    $('sizesList').querySelector('button:not(:disabled)')?.focus();
  });
  $('sizesList').addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button || button.disabled) return;
    sizes.close();
    add(picking, button.value);
  });
  $('sizesGuide').addEventListener('click', () => sizes.close());

  // Accessory cards: current price, and an add button or "Épuisé"
  document.querySelectorAll('.gear__grid li').forEach((li) => {
    const link = li.querySelector('a');
    const p = bySlug.get(link.getAttribute('href'));
    if (!p) return;
    const price = li.querySelector('.gear__price');
    price.textContent = dh(p.price);
    if (!forSale(p)) {
      price.insertAdjacentHTML('beforeend', ' · <b>Épuisé</b>');
      li.classList.add('is-out');
      return;
    }
    li.insertAdjacentHTML('beforeend', `<button class="gear__add" type="button" data-add="${esc(p.url)}" aria-label="Ajouter ${esc(p.name)} ${esc(p.colour)} au panier"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`);
  });

  // ---------- Search: same matching rules as the "recherche" page ----------
  const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, ' ').trim();
  const words = (s) => fold(s).split(' ').filter(Boolean);
  const STOP = new Set(['de', 'des', 'du', 'le', 'la', 'les', 'l', 'd', 'un', 'une', 'et', 'en', 'pour', 'a', 'au', 'aux', 'avec']);
  const KEYWORDS = {
    'Gants de sac': 'gant gants boxe sac frappe entrainement',
    'Gants de sparring': 'gant gants boxe sparring combat',
    'Protecteur corporel': 'protecteur protection plastron body shield corps corporel ventre',
    'Pattes d’ours': 'patte pattes ours pao mitaine mitaines focus pads coach entraineur',
    Coquilles: 'coquille protection aine groin',
  };
  const index = products.filter((p) => !hidden(p)).map((p, order) => ({
    p,
    order,
    fields: [
      [3, words(`${p.short} ${p.name}`)],
      [2.5, words(p.colour)],
      [2, words(p.coll)],
      [1, words(`${KEYWORDS[p.coll] || ''} ${(p.tags || []).join(' ')} ${p.best && p.inStock !== false ? 'best seller bestseller' : ''} rival ${(p.sizes || []).join(' ')}`)],
    ],
    compact: fold(`${p.short} ${p.colour} ${p.name}`).replace(/ /g, ''),
  }));
  // number of typos between two words (insert, delete, replace, swap)
  const typos = (a, b) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  };
  const termScore = (t, fieldWords) => {
    let best = 0;
    for (const w of fieldWords) {
      if (w === t) return 1;
      if (w.startsWith(t)) best = Math.max(best, t.length > 1 ? 0.85 : 0.4);
      else if (t.length >= 3 && w.includes(t)) best = Math.max(best, 0.6);
      else if (t.length >= 5 && best < 0.45 && !/\d/.test(t)) {
        const max = t.length >= 8 ? 2 : 1;
        if (typos(t, w) <= max || (w.length > t.length && typos(t, w.slice(0, t.length)) <= max)) best = 0.45;
      }
    }
    return best;
  };
  const find = (query) => {
    let terms = words(query);
    const useful = terms.filter((t) => !STOP.has(t));
    if (useful.length) terms = useful;
    if (!terms.length) return [];
    const whole = terms.join('');
    const found = [];
    index.forEach(({ p, order, fields, compact }) => {
      let score = 0;
      for (const t of terms) {
        let s = Math.max(...fields.map(([weight, fieldWords]) => weight * termScore(t, fieldWords)));
        if (t.length >= 3 && compact.includes(t)) s = Math.max(s, 1.5);
        if (!s) return; // every word must match something
        score += s;
      }
      if (terms.length > 1 && whole.length >= 4 && compact.includes(whole)) score += 1;
      if (p.best && p.inStock !== false) score += 0.2;
      found.push({ p, score, order });
    });
    const out = (p) => (p.inStock === false ? 1 : 0);
    return found.sort((a, b) => out(a.p) - out(b.p) || b.score - a.score || a.order - b.order).map((r) => r.p);
  };

  const search = $('search');
  const input = $('searchInput');
  const results = $('searchResults');
  const status = $('searchStatus');
  const suggest = () => {
    const q = input.value.trim();
    const found = find(q);
    status.textContent = !q || !products.length ? '' : found.length ? `${found.length} résultat${found.length > 1 ? 's' : ''}` : `Aucun produit trouvé pour « ${q} »`;
    results.innerHTML = found.slice(0, 6).map((p) => `<li><a href="${esc(p.url)}">
        <img src="${esc(thumb(p.img))}" alt="" width="48" height="60">
        <span>${esc(p.short)}<small>${esc(p.colour)} · ${esc(p.coll)}</small></span>
        <strong>${p.inStock === false ? 'Épuisé' : dh(p.price)}</strong>
      </a></li>`).join('') + (found.length > 6 ? `<li><a class="search__all" href="recherche?q=${encodeURIComponent(q)}">Voir les ${found.length} résultats</a></li>` : '');
  };
  $('searchOpen').addEventListener('click', () => { search.showModal(); input.select(); });
  input.addEventListener('input', suggest);
  search.addEventListener('close', () => { input.value = ''; suggest(); }); // closing also clears the search
  search.querySelector('form').addEventListener('submit', (e) => { if (!input.value.trim()) e.preventDefault(); });

  // The "recherche" page: every product card is in the page; keep the ones that match, best match first
  const cards = $('searchCards');
  if (cards && products.length) {
    const field = $('searchField');
    const cardBySlug = new Map([...cards.children].map((li) => [li.querySelector('a').getAttribute('href'), li]));
    const everything = [...cardBySlug.keys()];
    let reported = '';
    let typing;
    const show = () => {
      const q = field.value.trim();
      const found = (q ? find(q).map((p) => p.url) : everything).filter((slug) => cardBySlug.has(slug));
      cardBySlug.forEach((li) => { li.hidden = true; });
      found.forEach((slug) => {
        const li = cardBySlug.get(slug);
        li.hidden = false;
        cards.append(li);
      });
      const n = found.length;
      $('searchTitle').textContent = q ? `« ${q} »` : 'Tous les produits';
      $('searchCount').textContent = !q ? `${n} produits` : n ? `${n} résultat${n > 1 ? 's' : ''}` : 'Aucun produit trouvé';
      $('searchFound').hidden = !n;
      $('searchNone').hidden = n > 0;
      document.title = `${q ? `${q} — ` : ''}Recherche — Knockout Boxing Gear`;
      history.replaceState(history.state, '', q ? `recherche?q=${encodeURIComponent(q)}` : 'recherche');
      if (q && q !== reported) track('Search', { search_string: q.slice(0, 200), content_type: 'product' });
      reported = q;
    };
    field.value = new URLSearchParams(location.search).get('q') || '';
    if (field.value) show();
    field.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(show, 250); });
    field.form.addEventListener('submit', (e) => {
      e.preventDefault();
      clearTimeout(typing);
      show();
      field.blur(); // puts the phone keyboard away
    });
  }

  // Page not found: its <base> would send the "Aller au contenu" link to the home page
  if (document.querySelector('base')) document.querySelector('.skip').addEventListener('click', (e) => {
    e.preventDefault();
    $('main').focus();
  });

  // ---------- Account: a dot and the first name when signed in ----------
  const account = $('account');
  const paintAccount = () => {
    let session = null;
    for (const name of ['localStorage', 'sessionStorage']) {
      try {
        const s = JSON.parse(window[name].getItem(ACCOUNT_KEY) || 'null');
        if (s && /^k1\.[A-Za-z0-9_-]{43}$/.test(s.token) && s.exp > Date.now() && s.profile) { session = s; break; }
      } catch { /* storage blocked or unreadable */ }
    }
    const first = session ? String(session.profile.nom || '').trim().split(/\s+/)[0] : '';
    account.classList.toggle('is-in', Boolean(session));
    account.setAttribute('aria-label', session ? `Mon compte (${first ? `${first}, ` : ''}connecté)` : 'Mon compte : se connecter ou créer un compte');
  };

  // Another tab, or the browser's Back button, may have changed things
  const sync = () => { cart = products.length ? load() : []; render(); paintAccount(); };
  addEventListener('storage', (e) => { if ([CART_KEY, ACCOUNT_KEY, null].includes(e.key)) sync(); });
  addEventListener('pageshow', (e) => { if (e.persisted) sync(); });
  render();
  paintAccount();
  // signed in or out on the account page itself
  const dash = $('acctDash');
  if (dash) new MutationObserver(paintAccount).observe(dash, { attributes: true, attributeFilter: ['hidden'] });
})();
