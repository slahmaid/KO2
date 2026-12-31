// Thank-you page: script.js writes the order (number, items, total); this adds the photos and the WhatsApp message.
(() => {
  const main = document.getElementById('main');
  const items = document.getElementById('merciItems');
  const id = document.getElementById('merciId');
  const chat = document.getElementById('merciChat');
  if (!main || !items || !id || !chat) return;

  const products = window.KOBG_SEARCH || [];
  const photo = (itemId) => products
    .filter((p) => itemId === p.id || itemId.startsWith(`${p.id}--`))
    .sort((a, b) => b.id.length - a.id.length)[0]?.img;

  function complete() {
    let order = null;
    try { order = JSON.parse(sessionStorage.getItem('kobg-last-order')); } catch { /* private mode */ }
    [...items.children].forEach((li, i) => {
      if (li.querySelector('.merci-item-img')) return;
      const src = photo(String(order?.items?.[i]?.id || ''));
      if (!src) return;
      const img = new Image(80, 80);
      img.className = 'merci-item-img';
      img.alt = '';
      img.src = src;
      li.prepend(img);
    });
    if (id.textContent) {
      const message = `Bonjour, j’ai une question sur ma commande ${id.textContent}.`;
      chat.href = `${chat.href.split('?')[0]}?text=${encodeURIComponent(message)}`;
    }
    // customers with an account: script.js's note is about loyalty points, which the new site does not offer
    const note = document.querySelector('.acct-note--merci:not(.is-short)');
    if (note) {
      note.classList.add('is-short');
      note.innerHTML = 'Commande enregistrée dans <a href="compte">votre compte</a>, où vous pouvez suivre son statut.';
    }
  }
  new MutationObserver(complete).observe(main, { childList: true, subtree: true });
  complete();
})();
