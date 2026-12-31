// Preview copies only (this computer and slahmaid.github.io/KO2): orders, waiting lists and reviews are never sent.
// _preview/build.py leaves this file out of A-PUBLIER, so the real shop does not have it.
window.KOBG_ORDER_ENDPOINT = '';
// the checkout then simulates the order (?test=1) and opens the thank-you page, with a "Mode test" note
if (document.querySelector('.co-page') && /\/commande(\.html)?$/.test(location.pathname) && !location.search.includes('test=1')) {
  history.replaceState(history.state, '', `${location.pathname}?test=1${location.hash}`);
}
