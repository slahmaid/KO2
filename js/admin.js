/* Knockout Boxing Gear — panneau admin des commandes (new site: orders and customer accounts only).
   Talks to the same Google Apps Script web app as the shop (action + key, text/plain POST).
   The admin key is checked by Google, server-side; it is never stored in the site files. */
(function () {
  'use strict';
  // opened as /admin.html: show the clean address /admin (GitHub Pages serves admin.html for /admin)
  if (/\.html$/i.test(location.pathname)) { try { history.replaceState(history.state, '', location.pathname.replace(/\.html$/i, '') + location.search + location.hash); } catch (err) { /* ignore */ } }

  // never usable inside a frame (clickjacking): GitHub Pages can't send X-Frame-Options / frame-ancestors
  if (window.top !== window.self) { document.body.textContent = ''; return; }

  // same URL as ORDER_ENDPOINT in script.js
  const ADMIN_ENDPOINT = 'https://script.google.com/macros/s/AKfycbzlxT2m1l9jRQZQYQeIqsGXkxUw0GgKvOhk05uxn-eQwuQ4SzFYbBzZDWkN1MLoBUY42w/exec';
  const endpoint = () => (typeof window.KOBG_ADMIN_ENDPOINT === 'string' ? window.KOBG_ADMIN_ENDPOINT : ADMIN_ENDPOINT);

  const STATUSES = ['Nouvelle', 'Confirmée', 'Expédiée', 'Livrée', 'Annulée', 'Retournée'];
  const NEXT = {                                   // one-click actions from the list
    'Nouvelle': [['Confirmer', 'Confirmée'], ['Annuler', 'Annulée', 'x']],
    'Confirmée': [['Expédier', 'Expédiée'], ['Annuler', 'Annulée', 'x']],
    'Expédiée': [['Livrée', 'Livrée'], ['Retour', 'Retournée', 'x']],
    'Livrée': [], 'Annulée': [['Rouvrir', 'Nouvelle', 'x']], 'Retournée': []
  };
  const TZ = 'Africa/Casablanca';
  const PAGE = 50;
  const REFRESH_MS = 60000;
  const LS_KEY = 'kobg-admin-key', LS_SEEN = 'kobg-admin-seen', LS_PERIOD = 'kobg-admin-period';
  const CPAGE = 50;

  const $ = (s, r) => (r || document).querySelector(s);
  const el = {
    login: $('#login'), loginForm: $('#loginForm'), loginKey: $('#loginKey'), loginRemember: $('#loginRemember'), loginErr: $('#loginErr'), loginBtn: $('#loginBtn'),
    app: $('#app'), sync: $('#sync'), syncTxt: $('#syncTxt'), refresh: $('#refreshBtn'), logout: $('#logoutBtn'), newBadge: $('#newBadge'),
    period: $('#period'), kpis: $('#kpis'), chips: $('#chips'), bon: $('#bonBar'), q: $('#q'), from: $('#from'), to: $('#to'), sort: $('#sort'),
    reset: $('#resetBtn'), csv: $('#csvBtn'), rows: $('#rows'), empty: $('#empty'), pager: $('#pager'), table: $('#otable'),
    drawer: $('#drawer'), scrim: $('#scrim'), toasts: $('#toasts'),
    views: $('#views'), clientsN: $('#clientsN'), kpiBoard: $('#kpiBoard'), ordersBoard: $('#ordersBoard'), clientsBoard: $('#clientsBoard'),
    cq: $('#cq'), csort: $('#csort'), creset: $('#cresetBtn'), ccsv: $('#ccsvBtn'), crows: $('#crows'), cempty: $('#cempty'), cpager: $('#cpager'), ctable: $('#ctable'), cstats: $('#cstats')
  };

  const S = {
    key: '', orders: [], loaded: false, today: '', serverSkew: 0, lastSync: 0, busy: false, failing: false,
    period: localStorage.getItem(LS_PERIOD) || 'today', status: 'all', q: '', from: '', to: '', sort: 'new', page: 0,
    open: null, pending: {}, seen: readSeen(), freshIds: new Set(), clients: {},
    oz: { on: false, cities: null, form: null, busy: '' },    // Ozon Express: on = the script has the delivery account's key
    view: location.hash === '#clients' ? 'clients' : 'orders', back: null,
    // « Clients » view: every customer account (action 'clients'), one account's file (action 'client')
    cl: { list: [], loaded: false, busy: false, stale: false, q: '', sort: 'last', page: 0, open: null, detail: {}, error: '' }
  };

  // ---------- utils ----------
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function dh(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0DH'; }
  function num(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); }
  function dayOf(ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); }
  function hm(ms) { return new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(ms)); }
  function now() { return Date.now() + S.serverSkew; }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function digits(s) { return String(s || '').replace(/\D/g, ''); }
  function wa212(tel) {
    let d = digits(tel);
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('212')) return d;
    if (d.startsWith('0')) return '212' + d.slice(1);
    if (d.length === 9) return '212' + d;
    return d;
  }
  // "A / B / " = 3 lines; also reads rows whose trailing " / " was trimmed. "Noir/Rouge" stays one colour.
  function split(s) { return String(s || '').split(/\s+\/\s*|\s*\/\s+/); }
  function readSeen() { try { const v = JSON.parse(localStorage.getItem(LS_SEEN) || 'null'); return v && typeof v.ts === 'number' ? v : null; } catch (e) { return null; } }
  function saveSeen() { try { localStorage.setItem(LS_SEEN, JSON.stringify(S.seen)); } catch (e) {} }

  // ---------- API ----------
  class ApiError extends Error { constructor(code, data) { super(code); this.code = code; this.data = data || {}; } }
  async function api(action, extra) {
    const url = endpoint();
    if (!url) throw new ApiError('no_endpoint');
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 30000);
    let res, text;
    try {
      res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action: action, key: S.key }, extra || {})),
        redirect: 'follow', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: ctl.signal });
      text = await res.text();
    } catch (e) {
      throw new ApiError(e && e.name === 'AbortError' ? 'timeout' : 'network');
    } finally { clearTimeout(t); }
    let data;
    try { data = JSON.parse(text); } catch (e) {
      throw new ApiError(/<html|<!doctype/i.test(text || '') ? 'html' : (res.ok ? 'bad_reply' : 'http_' + res.status));
    }
    // The new script always answers with a known admin error code or `version`; anything else
    // (e.g. the old script's {ok:false,error:'missing fields'} or {ok:true,service:…}) means old code.
    const KNOWN = ['bad_key', 'expired', 'locked', 'no_admin_key', 'bad_action', 'server', 'not_found', 'bad_status', 'busy'];
    // an older script (before the Clients view) answers 'bad_action' to 'clients' / 'client'
    if (data && data.ok !== true && data.error === 'bad_action' && (action === 'clients' || action === 'client')) throw new ApiError('old_clients', data);
    if (!data || typeof data !== 'object') throw new ApiError('bad_reply');
    if (data.ok !== true) {
      const err = data.error;
      if (KNOWN.indexOf(err) >= 0) throw new ApiError(err, data);
      if (!data.version) throw new ApiError('old_script', data);
      throw new ApiError(err || 'unknown', data);
    }
    if (!data.version && (action === 'auth' || action === 'list' || action === 'stats' || data.service)) throw new ApiError('old_script', data);
    return data;
  }
  function errText(e) {
    const c = e && e.code;
    switch (c) {
      case 'bad_key': return 'Clé incorrecte.' + (e.data.left != null ? ' Encore ' + e.data.left + ' essai' + (e.data.left > 1 ? 's' : '') + ' avant un blocage de 15 minutes.' : '');
      case 'expired': return 'Session expirée : reconnectez-vous avec la clé admin.';
      case 'locked': return 'Trop de tentatives, réessayez dans ' + Math.max(1, Math.ceil((e.data.retryIn || 900) / 60)) + ' min.';
      case 'no_admin_key': return (e.data.reason === 'short' ? 'Clé admin trop courte dans les Propriétés du script (' + (e.data.min || 8) + ' caractères minimum).' : 'Clé admin non configurée dans les Propriétés du script.') + ' Apps Script › Paramètres du projet › Propriétés du script : ADMIN_KEY (' + (e.data.min || 8) + ' caractères minimum).';
      case 'old_script': return 'Script pas à jour : l\'adresse répond encore avec l\'ancien code (sans admin). Collez le nouveau order-apps-script.gs dans Apps Script, enregistrez, puis Déployer › Gérer les déploiements › crayon › Version : Nouvelle version › Déployer.';
      case 'html': return 'Google demande une connexion : le déploiement doit être « Qui a accès : Tout le monde ».';
      case 'network': return 'Réseau indisponible ou script injoignable. Vérifiez la connexion internet.';
      case 'timeout': return 'Google ne répond pas (délai dépassé). Réessayez.';
      case 'not_found': return 'Introuvable dans la feuille.';
      case 'old_clients': return 'Vue indisponible : le script Google n\'est pas à jour. Collez le nouveau order-apps-script.gs dans Apps Script, puis Déployer › Gérer les déploiements › crayon › Version : Nouvelle version › Déployer.';
      case 'busy': return 'Le script est occupé, réessayez dans quelques secondes.';
      case 'bad_status': return 'Statut refusé par le script.';
      case 'no_endpoint': return 'Adresse du script manquante dans js/admin.js (ADMIN_ENDPOINT).';
      case 'oz_setup': return 'Ozon Express n\'est pas configuré : ajoutez OZON_ID et OZON_KEY dans les Propriétés du script.';
      case 'oz_key': return 'Ozon Express refuse la clé API. Vérifiez OZON_ID et OZON_KEY dans les Propriétés du script.';
      case 'oz_network': return 'Ozon Express ne répond pas. Réessayez dans quelques minutes.';
      case 'oz_refused': return 'Ozon Express a refusé : ' + (e.data.detail || 'raison non précisée');
      case 'oz_unsure': return 'Ozon Express n\'a pas confirmé la création du colis.';
      case 'oz_sending': return 'Un envoi est déjà en cours. Attendez une minute, puis réessayez.';
      case 'oz_already': return 'Cette commande a déjà un colis.';
      case 'oz_status': return 'La commande doit être « Confirmée » avant l\'envoi.';
      case 'oz_phone': return 'Le téléphone de la commande n\'est pas un numéro mobile marocain.';
      case 'oz_total': return 'Le total de la commande est vide.';
      case 'oz_city': return 'Choisissez la ville dans la liste Ozon Express.';
      case 'oz_address': return 'Entrez l\'adresse de livraison.';
      case 'oz_none': return 'Aucun nouveau colis à mettre sur un bon.';
      case 'server': return 'Erreur du script Google : ' + (e.data.detail || '');
      default: return 'Erreur : ' + (c || 'inconnue');
    }
  }

  // ---------- toasts ----------
  function toast(msg, err) {
    const t = document.createElement('div');
    t.className = 'toast' + (err ? ' err' : '');
    t.setAttribute('role', err ? 'alert' : 'status');
    t.textContent = msg;
    el.toasts.appendChild(t);
    while (el.toasts.children.length > 4) el.toasts.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, err ? 6000 : 3200);
  }

  // The Google script still writes loyalty lines on some orders: they are not shown here.
  // The one it puts in the private note is kept aside, and sent back when the note is saved.
  const OLD_LINE = /^(Fidélité|Points fidélité) /;
  function tidy(o) {
    const lines = String(o.note || '').split('\n');
    o.noteKept = lines.filter((l) => OLD_LINE.test(l)).join('\n');
    o.note = lines.filter((l) => !OLD_LINE.test(l)).join('\n').trim();
    o.hist = (o.hist || []).filter((h) => !OLD_LINE.test(h.note || ''));
    return o;
  }

  // ---------- session ----------
  // What is stored is the signed, expiring session token the script returns on 'auth' (12 h, or 30 days
  // with "Rester connecté"), never the admin key itself. Changing ADMIN_KEY signs every device out.
  const isToken = (k) => /^v1\.\d{10}\./.test(k);
  function storedKey() { return sessionStorage.getItem(LS_KEY) || localStorage.getItem(LS_KEY) || ''; }
  function keepKey(k, remember) {
    try { sessionStorage.setItem(LS_KEY, k); if (remember) localStorage.setItem(LS_KEY, k); else localStorage.removeItem(LS_KEY); } catch (e) {}
  }
  function dropKey() { try { sessionStorage.removeItem(LS_KEY); localStorage.removeItem(LS_KEY); } catch (e) {} }

  function showLogin(msg) {
    stopTimer(); closeDrawer(true);
    el.app.hidden = true; el.login.hidden = false;
    el.loginErr.hidden = !msg; el.loginErr.textContent = msg || '';
    el.loginKey.value = ''; el.loginBtn.disabled = false; el.loginBtn.textContent = 'Se connecter';
    document.title = 'Admin · Commandes — Knockout Boxing Gear';
    setTimeout(() => el.loginKey.focus(), 30);
  }
  el.loginForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const k = el.loginKey.value.trim();
    if (!k) { el.loginErr.hidden = false; el.loginErr.textContent = 'Entrez la clé admin.'; return; }
    el.loginBtn.disabled = true; el.loginBtn.textContent = 'Vérification…'; el.loginErr.hidden = true;
    S.key = k;
    try {
      const d = await api('auth', { remember: el.loginRemember.checked });
      S.key = isToken(d.token || '') ? d.token : k;      // an older script has no tokens: keep the key for this session
      keepKey(S.key, el.loginRemember.checked && isToken(S.key));
      el.loginKey.value = '';
      startApp();
    } catch (e) {
      S.key = '';
      el.loginErr.hidden = false; el.loginErr.textContent = errText(e);
      el.loginBtn.disabled = false; el.loginBtn.textContent = 'Se connecter';
      el.loginKey.select();
    }
  });
  el.logout.addEventListener('click', () => { dropKey(); S.key = ''; S.orders = []; S.loaded = false; S.cl.list = []; S.cl.loaded = false; S.cl.detail = {}; showLogin(''); });

  // ---------- data ----------
  async function load(manual) {
    if (S.busy) return;
    S.busy = true; setSync('busy'); el.refresh.classList.add('spin');
    try {
      const d = await api('list');
      S.serverSkew = (Number(d.now) || Date.now()) - Date.now();
      S.today = d.today || dayOf(now());
      const prevIds = new Set(S.orders.map((o) => o.id));
      const wasLoaded = S.loaded;
      const list = (d.orders || []).map((o) => {
        const p = S.pending[o.id];
        return tidy(p ? Object.assign(o, { statut: p.to }) : o);
      });
      S.orders = list;
      S.oz.on = d.ozon === true;
      S.clients = d.clients && typeof d.clients === 'object' ? d.clients : {};
      if (!S.seen) { S.seen = { ts: list.reduce((m, o) => Math.max(m, o.ts || 0), 0), ids: [] }; saveSeen(); }
      const fresh = list.filter((o) => isNew(o) && (!wasLoaded || !prevIds.has(o.id)));
      if (wasLoaded && fresh.length) toast(fresh.length === 1 ? 'Nouvelle commande : ' + fresh[0].id + ' — ' + fresh[0].nom : fresh.length + ' nouvelles commandes');
      S.loaded = true; S.failing = false; S.lastSync = Date.now();
      render();
      if (S.view === 'clients') renderClients();
      if (S.open) { const o = byId(S.open); if (o) renderDrawer(o, true); }
      setSync('ok');
      if (manual) toast('Commandes à jour (' + list.length + ')');
    } catch (e) {
      if (e.code === 'bad_key' || e.code === 'expired' || e.code === 'locked' || e.code === 'no_admin_key') { dropKey(); S.key = ''; showLogin(errText(e)); }
      else { S.failing = true; setSync('err', errText(e)); if (manual || !S.loaded) toast(errText(e), true); if (!S.loaded) renderEmptyError(errText(e)); }
    } finally { S.busy = false; el.refresh.classList.remove('spin'); }
  }
  function setSync(kind, msg) {
    el.sync.classList.toggle('is-err', kind === 'err');
    el.sync.classList.toggle('is-busy', kind === 'busy');
    if (kind === 'busy') el.syncTxt.textContent = S.loaded ? 'Actualisation…' : 'Chargement…';
    else if (kind === 'ok') el.syncTxt.textContent = 'À jour · ' + hm(Date.now()) + ' · auto 60 s';
    else el.syncTxt.textContent = (S.lastSync ? 'Hors ligne depuis ' + hm(S.lastSync) + ' · ' : '') + (msg || 'Erreur');
    el.sync.title = el.syncTxt.textContent;
  }
  const byId = (id) => S.orders.find((o) => o.id === id);
  function isNew(o) { return S.seen && o.ts > S.seen.ts && S.seen.ids.indexOf(o.id) < 0; }
  function markSeen(id) {
    if (!S.seen) return;
    if (id) { if (S.seen.ids.indexOf(id) < 0) { S.seen.ids.push(id); S.seen.ids = S.seen.ids.slice(-300); } }
    else { S.seen = { ts: S.orders.reduce((m, o) => Math.max(m, o.ts || 0), S.seen.ts), ids: [] }; }
    saveSeen();
  }

  // ---------- filters ----------
  function inPeriod(o, p) {
    if (p === 'today') return o.day === S.today;
    if (p === '7d') return o.ts && o.ts >= now() - 7 * 864e5;
    if (p === '30d') return o.ts && o.ts >= now() - 30 * 864e5;
    return true;
  }
  function matchBase(o) {
    if (S.from && (!o.day || o.day < S.from)) return false;
    if (S.to && (!o.day || o.day > S.to)) return false;
    if (S.q) {
      const q = norm(S.q), qd = digits(S.q);
      const hay = norm([o.id, o.nom, o.ville, o.articles, o.couleur, o.taille, o.promo, o.note, o.liv && o.liv.code].join(' '));
      const words = q.split(/\s+/).filter(Boolean);
      const textOk = words.every((w) => hay.indexOf(w) >= 0);
      const telOk = qd.length >= 3 && /^[\d\s+().-]+$/.test(S.q) && (digits(o.tel).indexOf(qd) >= 0 || wa212(o.tel).indexOf(qd) >= 0);
      if (!textOk && !telOk) return false;
    }
    return true;
  }
  function filtered() {
    const base = S.orders.filter(matchBase);
    const list = S.status === 'all' ? base : S.status === 'new' ? base.filter(isNew) : base.filter((o) => o.statut === S.status);
    const cmp = {
      new: (a, b) => (b.ts - a.ts) || (b.row - a.row), old: (a, b) => (a.ts - b.ts) || (a.row - b.row),
      tdesc: (a, b) => b.total - a.total, tasc: (a, b) => a.total - b.total,
      name: (a, b) => a.nom.localeCompare(b.nom, 'fr'),
      status: (a, b) => (STATUSES.indexOf(a.statut) - STATUSES.indexOf(b.statut)) || (b.ts - a.ts)
    }[S.sort];
    return { base: base, list: list.slice().sort(cmp) };
  }

  // ---------- stats (same math as stats_ in order-apps-script.gs) ----------
  function stats(p) {
    const list = S.orders.filter((o) => inPeriod(o, p));
    const by = {}; STATUSES.forEach((s) => (by[s] = 0));
    let due = 0, paid = 0;
    list.forEach((o) => {
      by[o.statut] = (by[o.statut] || 0) + 1;
      if (o.statut === 'Livrée') paid += o.total;
      else if (o.statut !== 'Annulée' && o.statut !== 'Retournée') due += o.total;
    });
    return { commandes: list.length, aConfirmer: by['Nouvelle'], enCours: by['Confirmée'] + by['Expédiée'], livrees: by['Livrée'], caAEncaisser: due, caEncaisse: paid, by: by };
  }

  // ---------- render ----------
  const PERIOD_LBL = { today: 'aujourd’hui', '7d': '7 derniers jours', '30d': '30 derniers jours', all: 'depuis le début' };
  function render() {
    // period tabs
    el.period.querySelectorAll('button').forEach((b) => { const on = b.dataset.p === S.period; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    // KPIs
    const st = stats(S.period), todayN = S.orders.filter((o) => o.day === S.today).length;
    const lbl = PERIOD_LBL[S.period];
    const dropped = st.by['Annulée'] + st.by['Retournée'];
    el.kpis.innerHTML = [
      '<div class="kpi kpi-main"><div><span class="kpi-l">À encaisser</span><span class="kpi-v">' + num(st.caAEncaisser) + '<small>DH</small></span><span class="kpi-s">Commandes nouvelles, confirmées et expédiées, ' + esc(lbl) + '</span></div>' +
        '<div class="kpi-in"><span>Déjà encaissé (commandes livrées)</span><strong>' + dh(st.caEncaisse) + '</strong></div></div>',
      '<div class="kpi"><span class="kpi-l">Commandes</span><span class="kpi-v">' + st.commandes + '</span><span class="kpi-s">' + esc(lbl) + (S.period === 'today' ? '' : ', dont ' + todayN + ' aujourd’hui') + '</span></div>',
      '<button type="button" class="kpi" data-go="Nouvelle"><span class="kpi-l">À confirmer</span><span class="kpi-v">' + st.aConfirmer + '</span><span class="kpi-s">statut Nouvelle</span></button>',
      '<button type="button" class="kpi" data-go="Confirmée"><span class="kpi-l">En cours</span><span class="kpi-v">' + st.enCours + '</span><span class="kpi-s">' + st.by['Confirmée'] + ' confirmée' + (st.by['Confirmée'] > 1 ? 's' : '') + ', ' + st.by['Expédiée'] + ' expédiée' + (st.by['Expédiée'] > 1 ? 's' : '') + '</span></button>',
      '<button type="button" class="kpi" data-go="Livrée"><span class="kpi-l">Livrées</span><span class="kpi-v">' + st.livrees + '</span><span class="kpi-s">' + dropped + ' annulée' + (dropped > 1 ? 's' : '') + ' ou retournée' + (dropped > 1 ? 's' : '') + '</span></button>'
    ].join('');
    // chips
    const f = filtered();
    const cnt = {}; STATUSES.forEach((s) => (cnt[s] = 0));
    f.base.forEach((o) => (cnt[o.statut] = (cnt[o.statut] || 0) + 1));
    const newN = S.orders.filter(isNew).length;
    const chip = (v, label, n) => '<button type="button" role="tab" class="chip' + (S.status === v ? ' on' : '') + '" data-st="' + esc(v) + '" aria-selected="' + (S.status === v) + '"' +
      '>' + esc(label) + ' <b>' + n + '</b></button>';
    el.chips.innerHTML = chip('all', 'Toutes', f.base.length) + (newN ? chip('new', 'Non vues', f.base.filter(isNew).length) : '') + STATUSES.map((s) => chip(s, s, cnt[s])).join('');
    renderBon();
    // badge + title
    el.newBadge.hidden = !newN;
    el.newBadge.textContent = newN + ' nouvelle' + (newN > 1 ? 's' : '');
    el.newBadge.title = 'Afficher les commandes non vues';
    if (S.view === 'orders') document.title = (newN ? '(' + newN + ') ' : '') + 'Admin · Commandes — Knockout Boxing Gear';
    // rows
    const pages = Math.max(1, Math.ceil(f.list.length / PAGE));
    if (S.page >= pages) S.page = pages - 1;
    const slice = f.list.slice(S.page * PAGE, S.page * PAGE + PAGE);
    el.rows.innerHTML = slice.map(rowHtml).join('');
    el.empty.hidden = !!slice.length;
    if (!slice.length) el.empty.innerHTML = S.orders.length ? '<strong>Aucun résultat</strong>Aucune commande ne correspond aux filtres.' : '<strong>Aucune commande</strong>Les commandes du site apparaîtront ici.';
    el.pager.innerHTML = '<span>' + (f.list.length ? (S.page * PAGE + 1) + '–' + (S.page * PAGE + slice.length) + ' sur ' + f.list.length : '0') + ' commande' + (f.list.length > 1 ? 's' : '') +
      (f.list.length !== S.orders.length ? ' (filtrées, ' + S.orders.length + ' au total)' : '') + '</span>' +
      (pages > 1 ? '<span class="pg"><button type="button" class="btn btn-ghost-d" data-pg="-1"' + (S.page ? '' : ' disabled') + '>‹ Préc.</button><button type="button" class="btn btn-ghost-d" data-pg="1"' + (S.page < pages - 1 ? '' : ' disabled') + '>Suiv. ›</button></span>' : '');
  }
  function rowHtml(o) {
    const n = split(o.articles).length;
    const next = (NEXT[o.statut] || []).filter((a) => !(a[1] === 'Expédiée' && (S.oz.on || o.liv)));     // Ozon's tracking does that one
    const acts = (canSend(o) ? '<button type="button" class="qbtn" data-ozopen>Livraison</button>' : '') + next.map((a) => '<button type="button" class="qbtn' + (a[2] ? ' x' : '') + '" data-to="' + esc(a[1]) + '"' + (S.pending[o.id] ? ' disabled' : '') + '>' + esc(a[0]) + '</button>').join('');
    return '<tr data-id="' + esc(o.id) + '" class="' + (isNew(o) ? 'is-new' : '') + (S.open === o.id ? ' is-open' : '') + '" tabindex="0">' +
      '<td class="c-id">' + esc(o.id) + (isNew(o) ? '<span class="new-tag">Nouveau</span>' : '') + '<span class="c-date-m">' + esc(o.recu) + '</span></td>' +
      '<td class="c-date">' + esc(o.recu) + '</td>' +
      '<td class="c-name">' + esc(o.nom) + '</td>' +
      '<td class="c-tel">' + esc(o.tel) + '</td>' +
      '<td class="c-city">' + esc(o.ville) + '</td>' +
      '<td class="c-art"><span>' + esc(o.articles) + (n > 1 || o.nb > 1 ? ' <em>· ' + o.nb + ' art.</em>' : '') + '</span></td>' +
      '<td class="num c-tot">' + dh(o.total) + '</td>' +
      '<td class="c-st"><span class="pill' + (S.pending[o.id] ? ' pending' : '') + '" data-s="' + esc(o.statut) + '">' + esc(o.statut) + '</span>' + (o.liv ? '<small class="c-oz' + (ozAlert(o) ? ' warn' : '') + '">' + esc(ozState(o)) + '</small>' : '') + '</td>' +
      '<td class="c-act"><span class="qa">' + acts + '</span></td></tr>';
  }
  function renderEmptyError(msg) {
    el.rows.innerHTML = '';
    el.empty.hidden = false;
    el.empty.innerHTML = '<strong>Chargement impossible</strong>' + esc(msg);
  }
  function skeleton() {
    el.rows.innerHTML = Array.from({ length: 8 }, () => '<tr class="skel">' + '<td></td>'.repeat(9) + '</tr>').join('');
    el.kpis.innerHTML = Array.from({ length: 5 }, (_, i) => '<div class="kpi' + (i ? '' : ' kpi-main') + '"><span class="kpi-l">&nbsp;</span><span class="kpi-v">–</span><span class="kpi-s">&nbsp;</span></div>').join('');
  }

  // ---------- drawer ----------
  let lastFocus = null;
  function openDrawer(id, back) {
    const o = byId(id); if (!o) return;
    if (!S.open && !S.cl.open) lastFocus = document.activeElement;
    S.open = id; S.cl.open = null; S.back = back || null;
    if (isNew(o)) { markSeen(id); }
    S.oz.form = null;
    renderDrawer(o);
    el.drawer.hidden = false; el.scrim.hidden = false; document.body.classList.add('no-scroll');
    el.drawer.scrollTop = 0;
    el.drawer.focus({ preventScroll: true });
    render();
  }
  function closeDrawer(silent) {
    if (!S.open && !S.cl.open && el.drawer.hidden) return;
    S.open = null; S.cl.open = null; S.back = null;
    el.drawer.hidden = true; el.scrim.hidden = true; document.body.classList.remove('no-scroll');
    if (!silent) { render(); renderClients(); if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true }); }
  }
  function waText(o) {
    return 'Bonjour ' + o.nom + ', merci pour votre commande ' + o.id + ' chez Knockout Boxing Gear : ' + itemsText(o) + ' — total ' + dh(o.total).replace(/\u00a0/g, ' ') +
      ' à payer à la livraison. Pouvez-vous confirmer votre commande et votre adresse de livraison à ' + o.ville + ' ? Merci !';
  }
  function items(o) {
    const n = split(o.articles), t = split(o.taille), c = split(o.couleur);
    return n.map((name, i) => {
      const m = name.match(/^(.*?)\s+[x×]\s*(\d+)$/);
      return { name: m ? m[1] : name, qty: m ? +m[2] : 1, size: (t[i] || '').trim(), colour: (c[i] || '').trim() };
    }).filter((x) => x.name);
  }
  function itemsText(o) {
    return items(o).map((it) => it.name + (it.size ? ' ' + it.size : '') + (it.colour ? ' ' + it.colour : '') + (it.qty > 1 ? ' ×' + it.qty : '')).join(', ');
  }
  function histHtml(o) {
    const h = (o.hist && o.hist.length ? o.hist : [{ at: o.recu, to: 'Nouvelle', by: 'site' }]).slice().reverse();
    return h.map((x) => {
      const s = x.to && STATUSES.indexOf(x.to) >= 0 ? x.to : '';
      const txt = x.note ? esc(x.note) : x.by === 'site' ? 'Commande reçue du site' : (x.from ? esc(x.from) + ' → ' : '') + '<b>' + esc(x.to) + '</b>' + (x.by === 'Ozon Express' ? ' (Ozon Express)' : '');
      return '<li' + (s ? ' data-s="' + esc(s) + '" ' : '') + '><span>' + txt + '</span><time>' + esc(x.at || '') + '</time></li>';
    }).join('');
  }
  function renderDrawer(o, fromRefresh) {
    const ta = el.drawer.querySelector('#noteTa');
    const editing = fromRefresh && ta && (document.activeElement === ta || ta.value !== ta.defaultValue);
    const draft = editing ? ta.value : null;
    const its = items(o);
    const disc = Math.round(o.sousTotal * (o.remise || 0) / 100);
    const tel = digits(o.tel);
    const at = fromRefresh ? el.drawer.scrollTop : 0;
    const typing = fromRefresh && el.drawer.contains(document.activeElement) && document.activeElement.dataset.oz;
    el.drawer.innerHTML =
      (S.back ? '<button type="button" class="btn btn-ghost-d d-back" data-client="' + esc(S.back) + '">‹ Retour à la fiche client</button>' : '') +
      '<div class="d-card d-head"><div class="d-row"><div><div class="d-id">' + esc(o.id) + ' · ' + esc(o.recu) + '</div><h2 class="d-name" id="dTitle">' + esc(o.nom) + '</h2></div>' +
        '<button type="button" class="d-close" data-close aria-label="Fermer (Échap)"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button></div>' +
        '<div class="d-row"><span class="d-meta">' + esc(o.tel) + ' · ' + esc(o.ville) + '</span><span class="pill' + (S.pending[o.id] ? ' pending' : '') + '" data-s="' + esc(o.statut) + '">' + esc(o.statut) + '</span></div>' +
        '<div class="d-contact"><a class="btn btn-white" href="tel:' + esc(tel) + '">Appeler</a>' +
        '<a class="btn btn-wa" target="_blank" rel="noopener noreferrer" href="https://wa.me/' + esc(wa212(o.tel)) + '?text=' + encodeURIComponent(waText(o)) + '">WhatsApp</a>' +
        '<button type="button" class="btn btn-ghost" data-copy="' + esc(o.tel) + '">Copier le n°</button></div></div>' +
      '<div class="d-card"><span class="d-h">Statut</span><div class="d-status">' +
        STATUSES.map((s) => '<button type="button" class="sbtn' + (s === o.statut ? ' on' : '') + '" data-s="' + esc(s) + '" data-to="' + esc(s) + '" aria-pressed="' + (s === o.statut) + '"' + (S.pending[o.id] ? ' disabled' : '') + '>' + esc(s) + '</button>').join('') +
      '</div></div>' +
      '<div class="d-card"><span class="d-h">Articles (' + o.nb + ')</span><div class="items">' +
        its.map((it) => '<div class="item"><b>' + esc(it.name) + '</b><b>' + (it.qty > 1 ? '× ' + it.qty : '') + '</b><span>' + [it.size && 'Taille ' + esc(it.size), it.colour && 'Couleur ' + esc(it.colour)].filter(Boolean).join(' · ') + '</span></div>').join('') +
      '</div><div class="tots"><div><span>Sous-total</span><span>' + dh(o.sousTotal) + '</span></div>' +
        (o.remise ? '<div><span>Remise ' + esc(o.promo || '') + ' (' + o.remise + ' %)</span><span>− ' + dh(disc) + '</span></div>' : '') +
        '<div><span>Livraison</span><span>' + (o.livraison ? dh(o.livraison) : 'Offerte') + '</span></div>' +
        (o.points ? '<div><span>Déduction</span><span>− ' + dh(o.points) + '</span></div>' : '') +
        '<div class="grand"><span>Total à encaisser</span><span>' + dh(o.total) + '</span></div></div></div>' +
      ozCard(o) + accountCard(o) +
      '<div class="d-card note"><div class="d-row"><span class="d-h">Note interne</span><small>' + (o.maj ? 'Mis à jour le ' + esc(o.maj) : '') + '</small></div>' +
        '<textarea id="noteTa" maxlength="1000" placeholder="Ex. rappeler après 18 h, adresse précise…">' + esc(o.note) + '</textarea>' +
        '<div class="d-row"><small>Visible uniquement dans l\'admin et l\'onglet Gestion.</small><button type="button" class="btn btn-dark" data-note>Enregistrer la note</button></div></div>' +
      '<div class="d-card"><span class="d-h">Historique</span><ul class="hist">' + histHtml(o) + '</ul></div>' +
      '<div class="d-card"><span class="d-h">Ligne de la feuille « Commandes »</span><dl class="fields">' +
        [['Reçue le', o.recu], ['N° commande', o.id], ['Nom', o.nom], ['Téléphone', o.tel], ['Ville', o.ville], ['Articles', o.articles, 1], ['Taille', o.taille], ['Couleur', o.couleur],
         ['Nb articles', o.nb], ['Sous-total (DH)', o.sousTotal], ['Code promo', o.promo || '—'], ['Remise (%)', o.remise], ['Livraison (DH)', o.livraison], ['Total (DH)', o.total],
         ['Compte client', o.client || '—'], ['Source (pub)', o.source || '—', 1]]
          .map((f) => '<div' + (f[2] ? ' class="wide"' : '') + '><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>').join('') +
      '</dl></div>';
    if (draft != null) { const nt = el.drawer.querySelector('#noteTa'); nt.value = draft; }
    if (at) el.drawer.scrollTop = at;
    if (typing) { const f = el.drawer.querySelector('[data-oz="' + typing + '"]'); if (f) { f.focus({ preventScroll: true }); if (f.setSelectionRange) f.setSelectionRange(f.value.length, f.value.length); } }
  }

  // ---------- livraison (Ozon Express) ----------
  // The browser never talks to Ozon: the Google script holds the key and does it.
  const OZ_BAD = /refus|annul|erreur|injoignable|pas de? ?rep|pas reponse|boite vocal|hors|sans adresse|non.couverte|endommag|retard|saisi|retour par/;
  const OZ_PDF = 'https://client.ozoneexpress.ma/pdf-delivery-note';
  function ozState(o) { const l = o.liv; return l.etat === 'Envoyé' ? l.statut : l.etat === 'Échec' ? 'Colis refusé' : 'Colis à vérifier'; }
  function ozAlert(o) { return o.liv.etat !== 'Envoyé' || OZ_BAD.test(norm(o.liv.statut)); }
  function ozOver(l) { return /^(retourne|annule)/.test(norm(l.statut)); }
  function canSend(o) { return S.oz.on && o.statut === 'Confirmée' && (!o.liv || o.liv.etat !== 'Envoyé' || ozOver(o.liv)); }
  // "KENITRA VILLE", "Assa-VILLE", "Essaouira الصويرة" -> the plain town name
  function town(s) { return norm(s).replace(/[^a-z0-9]+/g, ' ').replace(/\bville\b/g, '').replace(/\s+/g, ' ').trim(); }
  function cityHits(text) {
    const q = town(text); if (!q || !S.oz.cities) return [];
    const words = q.split(' ');
    return S.oz.cities.map((c) => { const t = town(c[1]); return [c, t === q ? 0 : t.indexOf(q) === 0 ? 1 : words.every((w) => t.indexOf(w) >= 0) ? 2 : 9]; })
      .filter((x) => x[1] < 9).sort((a, b) => a[1] - b[1] || a[0][1].localeCompare(b[0][1], 'fr'));
  }
  function ozForm(o) {
    if (S.oz.form && S.oz.form.id === o.id) return S.oz.form;
    const c = S.clients[o.client] || {}, l = o.liv || {};
    const f = S.oz.form = { id: o.id, q: l.ville || o.ville, city: l.villeId || 0, address: l.adresse || c.adresse || '', note: '', open: false, unsure: !!(o.liv && l.etat === 'Envoi en cours'), err: l.etat === 'Échec' ? l.com : '' };
    pickCity(f);
    return f;
  }
  function pickCity(f) {                                  // only an exact and single match is chosen for you
    if (f.city || !S.oz.cities) return;
    const same = cityHits(f.q).filter((x) => x[1] === 0);
    if (same.length === 1) { f.city = same[0][0][0]; f.q = same[0][0][1]; }
  }
  async function loadCities() {
    if (S.oz.cities || S.oz.loading) return;
    S.oz.loading = true;
    try { S.oz.cities = (await api('oz_cities')).cities || []; if (S.oz.form) pickCity(S.oz.form); }
    catch (e) { S.oz.cityErr = errText(e); }
    S.oz.loading = false;
    const o = S.open && byId(S.open); if (o) renderDrawer(o, true);
  }
  function cityList(f) {
    if (S.oz.cityErr && !S.oz.cities) return '<p class="oz-err" role="alert">' + esc(S.oz.cityErr) + '</p><button type="button" class="btn" data-ozcities>Réessayer</button>';
    if (!S.oz.cities) return '<small class="d-muted">Chargement des villes…</small>';
    if (f.city) { const c = S.oz.cities.find((x) => x[0] === f.city); return c ? '<small class="d-muted">Ville choisie : ' + esc(c[1]) + '. Tarif Ozon Express : ' + dh(c[2]) + '.</small>' : ''; }
    const hits = cityHits(f.q);
    if (!hits.length) return '<small class="d-muted">' + (f.q ? 'Aucune ville trouvée. Essayez un autre nom.' : 'Tapez le nom de la ville.') + '</small>';
    return '<small class="d-muted">' + (hits.length > 30 ? 'Choisissez, ou précisez le quartier :' : 'Choisissez la ville ou le quartier :') + '</small><div class="oz-cities">' +
      hits.slice(0, 30).map((x) => '<button type="button" data-ozcity="' + x[0][0] + '"><span>' + esc(x[0][1]) + '</span><span>' + dh(x[0][2]) + '</span></button>').join('') + '</div>';
  }
  function ozCard(o) {
    const l = o.liv;
    if (!S.oz.on && !l) return '';
    let h = '<div class="d-card oz" id="ozCard"><span class="d-h">Livraison Ozon Express</span>';
    if (l && l.etat === 'Envoyé') {
      const busy = S.oz.busy === 'track';
      h += '<div class="oz-now' + (ozAlert(o) ? ' warn' : '') + '"><b>' + esc(l.statut || 'Nouveau Colis') + '</b>' + (l.le ? '<small>' + esc(l.le) + '</small>' : '') + (l.com ? '<p>' + esc(l.com) + '</p>' : '') + '</div>' +
        '<dl class="fields">' + [['N° de suivi', l.code, 1], ['Ville', l.ville], ['À encaisser', dh(l.montant)], ['Adresse', l.adresse, 1], ['Envoyé le', l.cree], ['Dernier suivi', l.vu || 'pas encore']]
          .map((f) => '<div' + (f[2] ? ' class="wide"' : '') + '><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>').join('') + '</dl><div class="oz-act">' +
        (S.oz.on && !l.fini ? '<button type="button" class="btn btn-dark" data-oztrack' + (busy ? ' disabled' : '') + '>' + (busy ? 'Vérification…' : 'Actualiser le suivi') + '</button>' : '') +
        '<button type="button" class="btn" data-copy="' + esc(l.code) + '">Copier le suivi</button>' + (l.bonOk ? pdfLinks(l.bon) : '') + '</div>';
      if (o.statut === 'Annulée' && !l.fini && !ozOver(l)) h += '<p class="oz-err">Commande annulée ici, mais le colis existe toujours chez Ozon Express. Annulez-le aussi dans leur espace.</p>';
      if (!canSend(o)) return h + '</div>';
      h += '<p class="oz-sub">Envoyer un nouveau colis</p>';
    }
    if (!canSend(o)) {
      if (l && l.etat !== 'Envoyé') return h + '<p>' + esc(ozState(o)) + (l.com ? ' : ' + esc(l.com) : '') + '</p></div>';
      return h + '<small class="d-muted">' + (o.statut === 'Nouvelle' ? 'Confirmez d\'abord la commande avec le client. Le formulaire d\'envoi apparaîtra ici.' : 'Aucun colis créé depuis l\'admin.') + '</small></div>';
    }
    const f = ozForm(o), busy = S.oz.busy === 'send';
    if (!S.oz.cities && !S.oz.cityErr) loadCities();
    return h + '<form class="oz-form" id="ozForm" novalidate>' +
      (f.unsure ? '<p class="oz-err" role="alert">L\'envoi précédent n\'a pas eu de réponse. Cherchez le n° ' + esc((l && l.code) || o.id) + ' dans la liste des colis Ozon Express.</p>' +
        '<label class="chk"><input type="checkbox" data-oz="force"' + (f.force ? ' checked' : '') + '><span>J\'ai vérifié, ce colis n\'existe pas chez Ozon Express</span></label>' : '') +
      (f.err ? '<p class="oz-err" role="alert">' + esc(f.err) + '</p>' : '') +
      '<label class="fld"><span>Ville ou quartier</span><input type="text" data-oz="q" value="' + esc(f.q) + '" autocomplete="off" spellcheck="false" maxlength="80"></label><div id="ozCities">' + cityList(f) + '</div>' +
      '<label class="fld"><span>Adresse donnée par le client</span><input type="text" data-oz="address" value="' + esc(f.address) + '" autocomplete="off" maxlength="200" placeholder="Rue, n°, repère…"></label>' +
      '<label class="fld"><span>Consigne pour le livreur (facultatif)</span><input type="text" data-oz="note" value="' + esc(f.note) + '" autocomplete="off" maxlength="200" placeholder="Ex. appeler après 18 h"></label>' +
      '<label class="chk"><input type="checkbox" data-oz="open"' + (f.open ? ' checked' : '') + '><span>Le client peut ouvrir le colis avant de payer</span></label>' +
      '<div class="tots"><div class="grand"><span>Le livreur encaisse</span><span>' + dh(o.total) + '</span></div></div>' +
      (o.total > 5000 ? '<small class="d-muted">Au-dessus de 5 000 DH, Ozon Express demande une valeur déclarée : le total de la commande est envoyé.</small>' : '') +
      '<button type="submit" class="btn btn-red btn-lg"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Envoi…' : 'Créer le colis') + '</button></form></div>';
  }
  function pdfLinks(bon) {
    const q = '?dn-ref=' + encodeURIComponent(bon), a = (p, t) => '<a class="btn" target="_blank" rel="noopener noreferrer" href="' + OZ_PDF + p + q + '">' + t + '</a>';
    return a('-tickets-4-4', 'Étiquettes 10 × 10') + a('-tickets', 'Étiquettes A4') + a('', 'Bon de ramassage');
  }
  async function sendParcel(id) {
    const o = byId(id), f = S.oz.form;
    if (!o || !f || f.id !== id || S.oz.busy) return;
    f.err = !f.city ? errText({ code: 'oz_city' }) : f.address.trim().length < 5 ? errText({ code: 'oz_address' }) : '';
    if (f.err) { renderDrawer(o, true); const x = el.drawer.querySelector('[data-oz="' + (f.city ? 'address' : 'q') + '"]'); if (x) x.focus(); return; }
    S.oz.busy = 'send'; renderDrawer(o, true);
    let cur;
    try {
      const d = await api('oz_send', { id: id, city: f.city, address: f.address.trim(), note: f.note.trim(), open: f.open, force: !!f.force });
      cur = byId(id); if (cur) cur.liv = d.liv;
      if (S.oz.form === f) S.oz.form = null;
      toast(d.recovered ? 'Colis retrouvé chez Ozon Express : ' + d.liv.code : 'Colis créé : ' + d.liv.code);
    } catch (e) {
      f.err = errText(e); f.force = false;
      // no answer (from Ozon or from Google): the parcel may exist, never invite a blind second try
      if (e.code === 'oz_unsure' || e.code === 'timeout' || e.code === 'network' || e.data && e.data.unsure) f.unsure = true;
      if (e.code === 'oz_already' && (cur = byId(id)) && e.data.liv) { cur.liv = e.data.liv; S.oz.form = null; }
      toast(errText(e), true);
      if (e.code === 'bad_key' || e.code === 'expired' || e.code === 'locked') { S.oz.busy = ''; dropKey(); showLogin(errText(e)); return; }
    }
    S.oz.busy = ''; render(); cur = byId(id); if (cur && S.open === id) renderDrawer(cur, true);
  }
  async function trackParcel(id) {
    if (S.oz.busy) return;
    S.oz.busy = 'track'; renderDrawer(byId(id), true);
    try { const d = await api('oz_track', { id: id }); toast(d.checked ? 'Suivi à jour' : 'Pas encore de suivi pour ce colis'); S.oz.busy = ''; await load(false); }
    catch (e) { toast(errText(e), true); }
    S.oz.busy = ''; const o = byId(id); if (o && S.open === id) renderDrawer(o, true);
  }
  // parcels created but not on a pickup slip yet
  const toPick = () => S.orders.filter((o) => o.liv && o.liv.etat === 'Envoyé' && !o.liv.fini && !o.liv.bonOk && (o.liv.bon || norm(o.liv.statut) === 'nouveau colis'));
  function renderBon() {
    const n = S.oz.on ? toPick().length : 0, last = S.oz.lastBon;
    el.bon.hidden = !n && !last;
    if (el.bon.hidden) return;
    const s = n > 1 ? 's' : '';
    el.bon.innerHTML = n ? '<p><b>' + n + ' colis prêt' + s + '</b> Le bon prévient Ozon Express qu\'il y a des colis à ramasser, et donne les étiquettes à imprimer.</p>' +
      (S.oz.ask ? '<div><button type="button" class="btn btn-dark" data-bon="go"' + (S.oz.busy ? ' disabled' : '') + '>' + (S.oz.busy ? 'Création…' : 'Oui, créer le bon') + '</button><button type="button" class="btn btn-white" data-bon="no"' + (S.oz.busy ? ' disabled' : '') + '>Pas maintenant</button></div>'
        : '<div><button type="button" class="btn btn-dark" data-bon="ask">Bon et étiquettes</button></div>')
      : '<p><b>Bon ' + esc(last) + ' créé</b> Imprimez les étiquettes et collez-les sur les colis.</p><div>' + pdfLinks(last) + '</div>';
  }
  async function makeBon() {
    if (S.oz.busy) return;
    S.oz.busy = 'bon'; renderBon();
    try { const d = await api('oz_bon'); S.oz.lastBon = d.bon; toast('Bon ' + d.bon + ' créé (' + d.count + ' colis)'); S.oz.busy = ''; await load(false); }
    catch (e) { toast(errText(e), true); }
    S.oz.busy = ''; S.oz.ask = false; render();
  }

  // orders placed while signed in to a customer account
  function accountCard(o) {
    if (!o.client) return '';
    const c = S.clients[o.client] || {};
    return '<div class="d-card"><div class="d-row"><span class="d-h">Compte client</span><small>' + esc(c.email || o.client) + (c.gone ? ' (compte supprimé)' : '') + '</small></div>' +
      '<button type="button" class="btn btn-ghost-d d-file" data-client="' + esc(o.client) + '">Fiche client complète ›</button></div>';
  }

  // ---------- actions ----------
  async function setStatus(id, to) {
    const o = byId(id);
    if (!o || o.statut === to || S.pending[id]) return;
    const prev = { statut: o.statut, hist: o.hist, maj: o.maj };
    S.pending[id] = { to: to };
    o.statut = to;
    o.hist = (o.hist || []).concat([{ at: '…', from: prev.statut, to: to }]);
    render(); if (S.open === id) renderDrawer(o);
    try {
      const d = await api('update', { id: id, status: to });
      delete S.pending[id];
      const cur = byId(id);
      if (cur) Object.assign(cur, tidy(d.order));
      if (d.clients) Object.assign(S.clients, d.clients);
      if (cur && cur.client) { S.cl.stale = true; delete S.cl.detail[cur.client]; }
      toast(id + ' → ' + to);
    } catch (e) {
      delete S.pending[id];
      const cur = byId(id);
      if (cur) Object.assign(cur, prev);
      toast('Échec, statut rétabli (' + prev.statut + '). ' + errText(e), true);
      if (e.code === 'bad_key' || e.code === 'expired' || e.code === 'locked') { dropKey(); showLogin(errText(e)); return; }
    }
    render(); const cur = byId(id); if (S.open === id && cur) renderDrawer(cur);
  }
  async function saveNote(id) {
    const o = byId(id); const ta = el.drawer.querySelector('#noteTa'); const btn = el.drawer.querySelector('[data-note]');
    if (!o || !ta) return;
    const note = ta.value.trim();
    if (note === (o.note || '')) { toast('Note inchangée'); return; }
    btn.disabled = true; btn.textContent = 'Enregistrement…';
    try {
      const d = await api('update', { id: id, note: [note, o.noteKept].filter(Boolean).join('\n') });
      Object.assign(o, tidy(d.order));
      if (d.clients) Object.assign(S.clients, d.clients);
      toast('Note enregistrée · ' + id);
      if (S.open === id) renderDrawer(o);
    } catch (e) {
      toast('Note non enregistrée. ' + errText(e), true);
      btn.disabled = false; btn.textContent = 'Enregistrer la note';
    }
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (e2) {} t.remove();
    }
    toast('Copié : ' + text);
  }
  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;                    // no formulas when opened in Excel / Sheets
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportCsv() {
    const list = filtered().list;
    if (!list.length) { toast('Rien à exporter', true); return; }
    const cut = list.some((o) => o.points);                     // old orders with a deduction: without it the total would not add up
    const head = ['Reçue le', 'N° commande', 'Nom', 'Téléphone', 'Ville', 'Articles', 'Taille', 'Couleur', 'Nb articles', 'Sous-total (DH)', 'Code promo', 'Remise (%)', 'Livraison (DH)', 'Total (DH)', 'Statut', 'Note interne', 'Mis à jour le', 'Compte client', 'Source (pub)', 'N° de suivi', 'Statut Ozon'].concat(cut ? ['Déduction (DH)'] : []);
    const lines = [head].concat(list.map((o) => [o.recu, o.id, o.nom, o.tel, o.ville, o.articles, o.taille, o.couleur, o.nb, o.sousTotal, o.promo, o.remise, o.livraison, o.total, o.statut, o.note, o.maj, o.client || '', o.source || '', o.liv ? o.liv.code : '', o.liv ? ozState(o) : ''].concat(cut ? [o.points || 0] : [])));
    const csv = '\ufeff' + lines.map((r) => r.map(csvCell).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'commandes-kobg-' + dayOf(now()) + (S.status !== 'all' ? '-' + norm(S.status) : '') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(list.length + ' commande' + (list.length > 1 ? 's' : '') + ' exportée' + (list.length > 1 ? 's' : '') + ' (CSV)');
  }

  // ---------- « Clients » view: customer accounts ----------
  // The script only ever sends whitelisted profile fields (never password hashes, salts, sessions or reset tokens).
  // what a customer has bought and received, from the orders themselves
  function bought(id) { return S.orders.reduce((m, o) => m + (o.client === id && o.statut === 'Livrée' ? o.total : 0), 0); }
  const CSORT = {
    name: (a, b) => (a.nom || a.email || '').localeCompare(b.nom || b.email || '', 'fr', { sensitivity: 'base' }),
    signup: (a, b) => (b.creeTs - a.creeTs) || CSORT.name(a, b),
    spend: (a, b) => (bought(b.id) - bought(a.id)) || CSORT.name(a, b),
    last: (a, b) => (b.lastOrderTs - a.lastOrderTs) || CSORT.name(a, b)
  };
  function setView(v, quiet) {
    S.view = v === 'clients' ? v : 'orders';
    const cl = S.view === 'clients';
    el.views.querySelectorAll('button[data-v]').forEach((b) => { const on = b.dataset.v === S.view; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    el.kpiBoard.hidden = cl; el.ordersBoard.hidden = cl; el.clientsBoard.hidden = !cl;
    try { history.replaceState(null, '', cl ? '#clients' : location.pathname + location.search); } catch (e) {}
    if (cl) { renderClients(); if (!quiet && (!S.cl.loaded || S.cl.stale)) loadClients(false); }
    else render();
  }
  async function loadClients(manual) {
    if (S.cl.busy) return;
    S.cl.busy = true;
    if (!S.cl.loaded) renderClients();
    el.refresh.classList.add('spin');
    try {
      const d = await api('clients');
      S.cl.list = Array.isArray(d.clients) ? d.clients : [];
      S.cl.loaded = true; S.cl.stale = false; S.cl.error = '';
      renderClients();
      if (manual) toast('Clients à jour (' + S.cl.list.length + ')');
    } catch (e) {
      if (e.code === 'bad_key' || e.code === 'expired' || e.code === 'locked' || e.code === 'no_admin_key') { dropKey(); S.key = ''; showLogin(errText(e)); return; }
      S.cl.error = errText(e);
      renderClients();
      if (manual || S.view === 'clients') toast(errText(e), true);
    } finally { S.cl.busy = false; el.refresh.classList.remove('spin'); }
  }
  function cMatch(c) {
    if (!S.cl.q) return true;
    const q = norm(S.cl.q), qd = digits(S.cl.q);
    const hay = norm([c.nom, c.email, c.id, c.ville].join(' '));
    const textOk = q.split(/\s+/).filter(Boolean).every((w) => hay.indexOf(w) >= 0);
    const telOk = qd.length >= 3 && /^[\d\s+().-]+$/.test(S.cl.q) && (digits(c.tel).indexOf(qd) >= 0 || wa212(c.tel).indexOf(qd) >= 0);
    return textOk || telOk;
  }
  function cFiltered() { return S.cl.list.filter(cMatch).sort(CSORT[S.cl.sort] || CSORT.last); }
  function renderClients() {
    const all = S.cl.list;
    el.clientsN.hidden = !S.cl.loaded; el.clientsN.textContent = S.cl.loaded ? String(all.length) : '';
    if (S.view !== 'clients') return;
    document.title = 'Admin · Clients — Knockout Boxing Gear';
    if (!S.cl.loaded) {
      el.cstats.innerHTML = '';
      el.cpager.innerHTML = '';
      if (S.cl.error) { el.crows.innerHTML = ''; el.cempty.hidden = false; el.cempty.innerHTML = '<strong>Chargement impossible</strong>' + esc(S.cl.error); }
      else { el.cempty.hidden = true; el.crows.innerHTML = Array.from({ length: 6 }, () => '<tr class="skel">' + '<td></td>'.repeat(7) + '</tr>').join(''); }
      return;
    }
    const live = all.filter((c) => !c.gone);
    const buyers = all.filter((c) => c.orders > 0).length;
    const spend = all.reduce((m, c) => m + bought(c.id), 0);
    const stat = (l, v, s, cls) => '<div class="cstat' + (cls ? ' ' + cls : '') + '"><span class="kpi-l">' + esc(l) + '</span><b>' + v + '</b><small>' + esc(s) + '</small></div>';
    el.cstats.innerHTML =
      stat('Comptes clients', num(live.length), all.length > live.length ? (all.length - live.length) + ' supprimé(s) avec historique' : 'inscrits sur le site') +
      stat('Clients avec commande', num(buyers), 'au moins une commande avec leur compte') +
      stat('Achats livrés', num(spend) + '<small>DH</small>', 'commandes livrées avec un compte', 'red');
    const list = cFiltered();
    const pages = Math.max(1, Math.ceil(list.length / CPAGE));
    if (S.cl.page >= pages) S.cl.page = pages - 1;
    const slice = list.slice(S.cl.page * CPAGE, S.cl.page * CPAGE + CPAGE);
    el.crows.innerHTML = slice.map(cRowHtml).join('');
    el.cempty.hidden = !!slice.length;
    if (!slice.length) el.cempty.innerHTML = all.length ? '<strong>Aucun résultat</strong>Aucun client ne correspond à la recherche.' : '<strong>Aucun compte client</strong>Les comptes créés sur le site apparaîtront ici.';
    el.cpager.innerHTML = '<span>' + (list.length ? (S.cl.page * CPAGE + 1) + '–' + (S.cl.page * CPAGE + slice.length) + ' sur ' + list.length : '0') + ' client' + (list.length > 1 ? 's' : '') +
      (list.length !== all.length ? ' (filtrés, ' + all.length + ' au total)' : '') + '</span>' +
      (pages > 1 ? '<span class="pg"><button type="button" class="btn btn-ghost-d" data-pg="-1"' + (S.cl.page ? '' : ' disabled') + '>‹ Préc.</button><button type="button" class="btn btn-ghost-d" data-pg="1"' + (S.cl.page < pages - 1 ? '' : ' disabled') + '>Suiv. ›</button></span>' : '');
  }
  function cRowHtml(c) {
    return '<tr data-cid="' + esc(c.id) + '" class="' + (S.cl.open === c.id ? 'is-open' : '') + (c.gone ? ' is-gone' : '') + '" tabindex="0">' +
      '<td class="c-who"><b>' + esc(c.nom || '—') + (c.gone ? ' <span class="gone-tag">Compte supprimé</span>' : '') + '</b><small>' + esc(c.email) + '</small></td>' +
      '<td class="c-tel">' + esc(c.tel || '—') + '</td>' +
      '<td class="c-city">' + esc(c.ville || '—') + '</td>' +
      '<td class="c-date c-since"><span class="m-l">Inscrit le </span>' + esc(c.cree || '—') + '</td>' +
      '<td class="num c-spend"><span class="m-l">Achats livrés </span>' + dh(bought(c.id)) + '</td>' +
      '<td class="num c-ord"><span class="m-l">Commandes </span>' + esc(c.orders) + (c.orders !== c.active ? '<small> (' + esc(c.active) + ' actives)</small>' : '') + '</td>' +
      '<td class="c-last"><span class="m-l">Dernière </span>' + (c.lastOrder ? esc(c.lastOrder) : '—') + '</td></tr>';
  }
  async function openClient(id) {
    if (!id) return;
    if (!S.open && !S.cl.open) lastFocus = document.activeElement;
    S.cl.open = id; S.open = null; S.back = null;
    el.drawer.hidden = false; el.scrim.hidden = false; document.body.classList.add('no-scroll');
    renderClientDrawer(id);
    el.drawer.scrollTop = 0;
    el.drawer.focus({ preventScroll: true });
    renderClients(); if (S.view === 'orders') render();
    if (!S.cl.detail[id]) await fetchClient(id);
  }
  async function fetchClient(id) {
    try {
      const d = await api('client', { client: id });
      S.cl.detail[id] = d;
    } catch (e) {
      if (e.code === 'bad_key' || e.code === 'expired' || e.code === 'locked') { dropKey(); showLogin(errText(e)); return; }
      S.cl.detail[id] = { error: errText(e) };
    }
    if (S.cl.open === id) renderClientDrawer(id, true);
  }
  function renderClientDrawer(id, keepScroll) {
    const top = el.drawer.scrollTop;
    const row = S.cl.list.find((x) => x.id === id) || {};
    const d = S.cl.detail[id];
    const p = (d && d.profile) || row;
    const tel = digits(p.tel);
    const close = '<button type="button" class="d-close" data-close aria-label="Fermer (Échap)"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>';
    let h = '<div class="d-card d-head"><div class="d-row"><div><div class="d-id">Client ' + esc(id) + (p.cree ? ' · inscrit le ' + esc(p.cree) : '') + '</div>' +
      '<h2 class="d-name" id="dTitle">' + esc(p.nom || p.email || id) + '</h2></div>' + close + '</div>' +
      '<div class="d-row"><span class="d-meta">' + [p.email, p.tel, p.ville].filter(Boolean).map(esc).join(' · ') + '</span>' + (p.gone ? '<span class="gone-tag">Compte supprimé</span>' : '') + '</div>' +
      (tel ? '<div class="d-contact"><a class="btn btn-white" href="tel:' + esc(tel) + '">Appeler</a>' +
        '<a class="btn btn-wa" target="_blank" rel="noopener noreferrer" href="https://wa.me/' + esc(wa212(p.tel)) + '">WhatsApp</a>' +
        (p.email ? '<a class="btn btn-ghost" href="mailto:' + esc(p.email) + '">E-mail</a>' : '') +
        '<button type="button" class="btn btn-ghost" data-copy="' + esc(p.tel) + '">Copier le n°</button></div>' : '') + '</div>';
    if (!d) h += '<div class="d-card"><span class="d-h">Commandes</span><small class="d-muted">Chargement…</small></div>';
    else if (d.error) h += '<div class="d-card"><span class="d-h">Commandes</span><small class="d-muted">' + esc(d.error) + '</small><button type="button" class="btn btn-dark" data-reload-client>Réessayer</button></div>';
    if (d && d.orders) {
      h += '<div class="d-card"><span class="d-h">Commandes (' + d.orders.length + ')</span>' +
        (d.orders.length ? '<div class="corders">' + d.orders.map((o) => {
          const known = !!byId(o.id);
          return '<button type="button" class="corder" data-oid="' + esc(o.id) + '"' + (known ? '' : ' data-unknown') + '>' +
            '<span class="co-l"><b>' + esc(o.id) + '</b><small>' + esc(o.recu) + ' · ' + esc(o.nb) + ' art.' + '</small></span>' +
            '<span class="co-r"><b>' + dh(o.total) + '</b><span class="pill" data-s="' + esc(o.statut) + '">' + esc(o.statut) + '</span></span></button>';
        }).join('') + '</div>' : '<small class="d-muted">Aucune commande passée avec ce compte.</small>') + '</div>';
      h += '<div class="d-card"><span class="d-h">Compte</span><dl class="fields">' +
        [['ID client', id], ['E-mail', p.email || '—'], ['Nom', p.nom || '—'], ['Téléphone', p.tel || '—'], ['Ville', p.ville || '—'], ['Inscrit le', p.cree || '—'],
         ['Adresse', p.adresse || '—', 1], ['Dernière connexion', p.vu || '—']]
          .map((f) => '<div' + (f[2] ? ' class="wide"' : '') + '><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>').join('') + '</dl></div>';
    }
    el.drawer.innerHTML = h;
    if (keepScroll) el.drawer.scrollTop = top;
  }
  function exportClientsCsv() {
    const list = cFiltered();
    if (!list.length) { toast('Rien à exporter', true); return; }
    const head = ['ID client', 'Nom', 'E-mail', 'Téléphone', 'Ville', 'Inscrit le', 'Achats livrés (DH)', 'Commandes', 'Commandes actives', 'Dernière commande', 'Compte supprimé'];
    const lines = [head].concat(list.map((c) => [c.id, c.nom, c.email, c.tel, c.ville, c.cree, bought(c.id), c.orders, c.active, c.lastOrder, c.gone ? 'oui' : '']));
    const csv = '\ufeff' + lines.map((r) => r.map(csvCell).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'clients-kobg-' + dayOf(now()) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(list.length + ' client' + (list.length > 1 ? 's' : '') + ' exporté' + (list.length > 1 ? 's' : '') + ' (CSV)');
  }
  function refreshView(manual) {
    if (S.view === 'clients') { loadClients(manual); load(false); } else load(manual);
    if (S.cl.open) { delete S.cl.detail[S.cl.open]; fetchClient(S.cl.open); }
  }

  // ---------- events ----------
  el.period.addEventListener('click', (e) => { const b = e.target.closest('button[data-p]'); if (!b) return; S.period = b.dataset.p; try { localStorage.setItem(LS_PERIOD, S.period); } catch (x) {} render(); });
  el.kpis.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (!b) return;
    S.status = b.dataset.go === 'Confirmée' ? 'Confirmée' : b.dataset.go; S.page = 0; render();
    el.chips.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  el.chips.addEventListener('click', (e) => { const b = e.target.closest('[data-st]'); if (!b) return; S.status = b.dataset.st; S.page = 0; render(); });
  el.newBadge.addEventListener('click', () => { if (S.view !== 'orders') setView('orders'); S.status = 'new'; S.sort = 'new'; el.sort.value = 'new'; S.page = 0; render(); });
  let qT;
  el.q.addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { S.q = el.q.value.trim(); S.page = 0; render(); }, 120); });
  el.from.addEventListener('change', () => { S.from = el.from.value; S.page = 0; render(); });
  el.to.addEventListener('change', () => { S.to = el.to.value; S.page = 0; render(); });
  el.sort.addEventListener('change', () => { S.sort = el.sort.value; S.page = 0; render(); });
  el.reset.addEventListener('click', () => { S.q = S.from = S.to = ''; S.status = 'all'; S.sort = 'new'; S.page = 0; el.q.value = el.from.value = el.to.value = ''; el.sort.value = 'new'; markSeen(); render(); });
  el.csv.addEventListener('click', exportCsv);
  el.refresh.addEventListener('click', () => refreshView(true));
  el.pager.addEventListener('click', (e) => { const b = e.target.closest('[data-pg]'); if (!b) return; S.page += +b.dataset.pg; render(); el.table.scrollIntoView({ block: 'nearest' }); });
  el.rows.addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    if (e.target.closest('[data-ozopen]')) { openDrawer(tr.dataset.id); const c = $('#ozCard'); if (c) c.scrollIntoView({ block: 'start' }); return; }
    const q = e.target.closest('[data-to]');
    if (q) { e.stopPropagation(); setStatus(tr.dataset.id, q.dataset.to); return; }
    openDrawer(tr.dataset.id);
  });
  el.rows.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-id]')) { e.preventDefault(); openDrawer(e.target.dataset.id); } });
  el.bon.addEventListener('click', (e) => { const b = e.target.closest('[data-bon]'); if (!b) return; if (b.dataset.bon === 'go') return makeBon(); S.oz.ask = b.dataset.bon === 'ask'; renderBon(); });
  el.scrim.addEventListener('click', () => closeDrawer());
  el.drawer.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.id === 'ozForm' && S.open) sendParcel(S.open); });
  el.drawer.addEventListener('input', (e) => {
    const k = e.target.dataset.oz, f = S.oz.form; if (!k || !f) return;
    f[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (k === 'q') { f.city = 0; $('#ozCities').innerHTML = cityList(f); }
  });
  el.views.addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b && b.dataset.v !== S.view) setView(b.dataset.v); });
  let cqT;
  el.cq.addEventListener('input', () => { clearTimeout(cqT); cqT = setTimeout(() => { S.cl.q = el.cq.value.trim(); S.cl.page = 0; renderClients(); }, 120); });
  el.csort.addEventListener('change', () => { S.cl.sort = el.csort.value; S.cl.page = 0; renderClients(); });
  el.creset.addEventListener('click', () => { S.cl.q = ''; S.cl.sort = 'last'; S.cl.page = 0; el.cq.value = ''; el.csort.value = 'last'; renderClients(); });
  el.ccsv.addEventListener('click', exportClientsCsv);
  el.cpager.addEventListener('click', (e) => { const b = e.target.closest('[data-pg]'); if (!b) return; S.cl.page += +b.dataset.pg; renderClients(); el.ctable.scrollIntoView({ block: 'nearest' }); });
  el.crows.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-cid]'); if (tr) openClient(tr.dataset.cid); });
  el.crows.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-cid]')) { e.preventDefault(); openClient(e.target.dataset.cid); } });
  el.drawer.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return closeDrawer();
    const cl = e.target.closest('[data-client]'); if (cl) return openClient(cl.dataset.client);
    if (e.target.closest('[data-reload-client]') && S.cl.open) { delete S.cl.detail[S.cl.open]; renderClientDrawer(S.cl.open); return fetchClient(S.cl.open); }
    const co = e.target.closest('[data-oid]');
    if (co && S.cl.open) {
      if (byId(co.dataset.oid)) return openDrawer(co.dataset.oid, S.cl.open);
      return toast('Commande ' + co.dataset.oid + ' pas encore dans la liste : actualisez (R).', true);
    }
    if (e.target.closest('[data-oztrack]') && S.open) return trackParcel(S.open);
    if (e.target.closest('[data-ozcities]')) { S.oz.cityErr = ''; $('#ozCities').innerHTML = cityList(S.oz.form); return loadCities(); }
    const oc = e.target.closest('[data-ozcity]');
    if (oc && S.oz.form) { const c = S.oz.cities.find((x) => x[0] === +oc.dataset.ozcity); S.oz.form.city = c[0]; S.oz.form.q = c[1]; const i = el.drawer.querySelector('[data-oz="q"]'); i.value = c[1]; $('#ozCities').innerHTML = cityList(S.oz.form); i.focus({ preventScroll: true }); return; }
    const s = e.target.closest('[data-to]'); if (s && S.open) return setStatus(S.open, s.dataset.to);
    if (e.target.closest('[data-note]') && S.open) return saveNote(S.open);
    const c = e.target.closest('[data-copy]'); if (c) return copy(c.dataset.copy);
  });
  document.addEventListener('keydown', (e) => {
    if (el.app.hidden) return;
    if (e.key === 'Escape') { if (S.open && S.back) { e.preventDefault(); openClient(S.back); } else if (S.open || S.cl.open) { e.preventDefault(); closeDrawer(); } return; }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    const box = S.view === 'clients' ? el.cq : el.q;
    if (e.key === '/') { e.preventDefault(); box.focus(); box.select(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); refreshView(true); }
  });

  // ---------- auto refresh ----------
  let timer = null;
  function startTimer() { stopTimer(); timer = setInterval(() => { if (!document.hidden && !el.app.hidden) { load(false); if (S.view === 'clients' && !S.cl.open) loadClients(false); } }, REFRESH_MS); }
  function stopTimer() { if (timer) clearInterval(timer); timer = null; }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !el.app.hidden && S.key && Date.now() - S.lastSync > REFRESH_MS) load(false); });

  function startApp() {
    el.login.hidden = true; el.app.hidden = false;
    if (!S.loaded) skeleton();
    render(); setView(S.view, true); load(false); if (S.view === 'clients') loadClients(false); startTimer();
  }

  // ---------- boot ----------
  // a raw key saved by an earlier version of this page is swapped for a token, then forgotten
  async function upgradeStoredKey() {
    if (isToken(S.key)) return;
    const remember = !!localStorage.getItem(LS_KEY);
    try {
      const d = await api('auth', { remember: remember });
      if (isToken(d.token || '')) { S.key = d.token; keepKey(S.key, remember); }
    } catch (e) { /* load() reports it */ }
  }
  S.key = storedKey();
  if (S.key) upgradeStoredKey().then(startApp); else showLogin('');

  window.__kobgAdmin = { get orders() { return S.orders; }, get view() { return { view: S.view, status: S.status, q: S.q, period: S.period, page: S.page, open: S.open, client: S.cl.open }; }, get clientList() { return S.cl.list; }, cFiltered: cFiltered, reload: load, stats: stats, filtered: filtered, wa212: wa212 };    // for tests / console
})();
