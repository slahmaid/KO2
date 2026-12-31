// Preview copies only (this computer and slahmaid.github.io/KO2): orders, accounts, waiting lists and reviews are never
// sent. _preview/build.py leaves this file out of A-PUBLIER, so the real shop does not have it.
window.KOBG_ORDER_ENDPOINT = '';

// the checkout then simulates the order (?test=1) and opens the thank-you page, with a "Mode test" note
if (document.querySelector('.co-page') && /\/commande(\.html)?$/.test(location.pathname) && !location.search.includes('test=1')) {
  history.replaceState(history.state, '', `${location.pathname}?test=1${location.hash}`);
}

// the account page works with an invented customer: any e-mail and password sign in, nothing typed is sent
if (document.querySelector('[data-account]')) {
  const note = document.createElement('p');
  note.className = 'acct-off';
  note.innerHTML = '<strong>Mode test.</strong> Compte et commandes d’exemple : n’importe quel e-mail et mot de passe conviennent. N’utilisez pas votre vrai mot de passe. Rien n’est envoyé.';
  document.querySelector('.acct-top').after(note);

  let profile = { nom: 'Samir Exemple', email: 'samir@example.com', telephone: '0600000000', ville: 'Rabat', adresse: '12 rue de l’Exemple', depuis: '03/10/2026' };
  const glove = { name: 'Gants de sparring Rival RS100 Professional', colour: 'Noir', size: '14 oz', qty: 1 };
  const vest = { name: 'Protecteur corporel Rival', colour: 'Bleu', size: '', qty: 1 };
  const orders = [
    { id: 'KOBG-261230-TEST', statut: 'Nouvelle', recu: '30/12/2026', nb: 1, items: [glove], total: 2229, suivi: [{ to: 'Nouvelle', at: '30/12' }] },
    { id: 'KOBG-261221-TEST', statut: 'Expédiée', recu: '21/12/2026', nb: 2, items: [glove, vest], total: 6419, suivi: [{ to: 'Nouvelle', at: '21/12' }, { to: 'Confirmée', at: '22/12' }, { to: 'Expédiée', at: '23/12' }] },
    { id: 'KOBG-261104-TEST', statut: 'Livrée', recu: '04/11/2026', nb: 1, items: [vest], total: 4190, suivi: [{ to: 'Nouvelle', at: '04/11' }, { to: 'Confirmée', at: '05/11' }, { to: 'Expédiée', at: '06/11' }, { to: 'Livrée', at: '08/11' }] },
    { id: 'KOBG-261012-TEST', statut: 'Annulée', recu: '12/10/2026', nb: 1, items: [glove], total: 2229, suivi: [] },
  ];
  const session = () => ({ ok: true, session: `k1.${'x'.repeat(43)}`, exp: Date.now() + 864e5, profile });
  const answers = {
    login: session,
    register: (d) => { profile = { ...profile, nom: d.nom, email: d.email, telephone: d.telephone, ville: d.ville, adresse: d.adresse }; return session(); },
    reset_confirm: session,
    me: () => ({ ok: true }),
    my_orders: () => ({ ok: true, orders }),
    my_points: () => ({ ok: true, history: [] }),
    update_profile: (d) => { profile = { ...profile, nom: d.nom, telephone: d.telephone, ville: d.ville, adresse: d.adresse }; return { ok: true, profile }; },
  };
  let account;
  Object.defineProperty(window, 'KOBGAccount', {
    get: () => account,
    set(real) {
      account = {
        ...real,
        available: () => true,
        api: async (action, data = {}) => {
          await new Promise((done) => setTimeout(done, 400));
          return answers[action] ? answers[action](data) : { ok: true };
        },
      };
    },
  });
}

// the orders admin works with invented orders: any key signs in, and no request leaves the page
if (document.getElementById('loginForm')) {
  window.KOBG_ADMIN_ENDPOINT = 'demo';
  const note = document.createElement('p');
  note.className = 'demo';
  note.innerHTML = '<strong>Mode test.</strong> Commandes et clients d’exemple. Tapez n’importe quel mot, jamais votre vraie clé admin.';
  document.getElementById('loginForm').prepend(note);

  const day = 864e5;
  const two = (n) => String(n).padStart(2, '0');
  const stamp = (ms) => { const d = new Date(ms); return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`; };
  const iso = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
  const start = Date.now();
  const order = (n, ago, nom, ville, articles, taille, couleur, nb, total, statut, client = '') => {
    const ts = start - ago * day;
    return { id: `KOBG-TEST-${two(n)}`, row: 100 - n, ts, day: iso(ts), recu: stamp(ts), nom, tel: '0600000000', ville, articles, taille, couleur, nb,
      sousTotal: total, promo: '', remise: 0, livraison: 0, total, statut, note: '', hist: [{ at: stamp(ts), to: 'Nouvelle', by: 'site' }], maj: '', client, source: 'Exemple' };
  };
  // invented Ozon Express parcels: nothing is sent to the delivery company
  const parcel = (o, statut, com, ville, adresse, ago) => { o.liv = { code: o.id, etat: 'Envoyé', statut, le: ago ? stamp(start - ago * day) : '', com, ville, villeId: 1, adresse, montant: o.total, frais: 35, bon: ago ? 'BL-TEST' : '', bonOk: !!ago, cree: stamp(start - ago * day), vu: ago ? stamp(start) : '', fini: false }; };
  const cities = ['Agadir:35', 'Casablanca – Ain Diab:20', 'Casablanca – Anfa:20', 'Casablanca – Hay Hassani:20', 'Casablanca – Maarif:20', 'Casablanca – Sidi Maarouf:20', 'Fes:35', 'KENITRA VILLE:35', 'Marrakech:35', 'Meknes:35', 'Rabat:35', 'SALE:35', 'Tanger:35']
    .map((c, i) => [i + 1, c.split(':')[0], Number(c.split(':')[1])]);
  const orders = [
    order(1, 0, 'Samir Exemple', 'Rabat', 'RS100 Professional', '14 oz', 'Noir', 1, 2229, 'Nouvelle', 'C-TEST-1'),
    order(2, 0, 'Lina Exemple', 'Casablanca', 'RB11 Evolution', 'L', 'Or', 1, 1690, 'Nouvelle'),
    order(3, 1, 'Omar Exemple', 'Fès', 'RS11V Evolution / Body Shield Rival', '16 oz / ', 'Noir / Bleu', 2, 6180, 'Confirmée'),
    order(4, 3, 'Nadia Exemple', 'Tanger', 'RB10 Intelli-Shock', 'XL', 'Noir/Or', 1, 2390, 'Expédiée'),
    order(5, 9, 'Samir Exemple', 'Rabat', 'Body Shield Rival', '', 'Noir', 1, 4190, 'Livrée', 'C-TEST-1'),
    order(6, 14, 'Karim Exemple', 'Agadir', 'RB11 Evolution', 'XL', 'Argent', 1, 1690, 'Annulée'),
  ];
  parcel(orders[3], 'Pas de réponse + SMS', 'Client injoignable au premier appel', 'Tanger', '8 rue de l’Exemple', 1);
  Object.assign(parcel(orders[4], 'Livré', '', 'Rabat', '12 rue de l’Exemple', 7) || orders[4].liv, { fini: true });
  const customer = { id: 'C-TEST-1', nom: 'Samir Exemple', email: 'samir@example.com', tel: '0600000000', ville: 'Rabat', adresse: '12 rue de l’Exemple', cree: stamp(start - 60 * day), creeTs: start - 60 * day, vu: stamp(start),
    orders: 2, active: 2, lastOrder: stamp(start), lastOrderTs: start };
  const replies = {
    auth: () => ({}),
    list: () => ({ now: Date.now(), today: iso(Date.now()), orders: orders.map((o) => ({ ...o })), clients: { [customer.id]: customer }, ozon: true }),
    oz_cities: () => ({ cities }),
    oz_send: ({ id, city, address }) => {
      const o = orders.find((x) => x.id === id);
      parcel(o, 'Nouveau Colis', '', cities.find((c) => c[0] === city)[1], address, 0);
      return { liv: { ...o.liv } };
    },
    oz_track: ({ id }) => {
      const o = orders.find((x) => x.id === id), at = stamp(Date.now());
      Object.assign(o.liv, { statut: 'Mise en distribution', com: '', le: at, vu: at });
      if (o.statut === 'Confirmée') { o.hist = [...o.hist, { at, from: o.statut, to: 'Expédiée', by: 'Ozon Express' }]; o.statut = 'Expédiée'; }
      return { checked: 1, moved: 1 };
    },
    oz_bon: () => { const list = orders.filter((o) => o.liv && !o.liv.bonOk); list.forEach((o) => Object.assign(o.liv, { bon: 'BL-TEST', bonOk: true })); return { bon: 'BL-TEST', count: list.length }; },
    clients: () => ({ clients: [{ ...customer }] }),
    client: () => ({ profile: customer, client: customer, orders: orders.filter((o) => o.client) }),
    update: ({ id, status, note: text }) => {
      const o = orders.find((x) => x.id === id);
      const at = stamp(Date.now());
      if (status) { o.hist = [...o.hist, { at, from: o.statut, to: status }]; o.statut = status; }
      if (text !== undefined) o.note = text;
      o.maj = at;
      return { order: { ...o } };
    },
  };
  window.fetch = async (url, options) => {
    const data = JSON.parse(options.body);
    return new Response(JSON.stringify({ ok: true, version: 'test', ...replies[data.action](data) }));
  };
}
