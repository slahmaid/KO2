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
