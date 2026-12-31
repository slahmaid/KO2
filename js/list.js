// Gants page: filter by use and by size in stock, sort by price
(() => {
  const types = [...document.querySelectorAll('[data-type]')];
  const size = document.getElementById('listSize');
  const sort = document.getElementById('listSort');
  const groups = [...document.querySelectorAll('.list__group')];
  if (!size || !sort) return;
  const cards = groups.map((g) => [...g.querySelectorAll('[data-price]')]);
  let type = '';

  const show = () => {
    const order = { asc: 1, desc: -1 }[sort.value];
    let total = 0;
    groups.forEach((group, i) => {
      const sorted = order ? [...cards[i]].sort((a, b) => order * (a.dataset.price - b.dataset.price)) : cards[i];
      let n = 0;
      sorted.forEach((card) => {
        card.hidden = Boolean(type && type !== group.id)
          || Boolean(size.value && !card.dataset.sizes.split('|').includes(size.value));
        if (!card.hidden) n += 1;
        card.parentNode.append(card);
      });
      group.hidden = !n;
      total += n;
    });
    document.getElementById('listCount').textContent = `${total} gant${total > 1 ? 's' : ''} affiché${total > 1 ? 's' : ''}`;
    types.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === type)));
  };

  types.forEach((b) => b.addEventListener('click', () => {
    type = b.dataset.type;
    // bag gloves come in S to XL, sparring gloves in ounces: offer only the sizes that exist for this use
    size.querySelectorAll('optgroup').forEach((g) => { g.hidden = g.disabled = Boolean(type) && g.dataset.for !== type; });
    if (size.selectedOptions[0]?.parentNode.disabled) size.value = '';
    show();
  }));
  size.addEventListener('change', show);
  sort.addEventListener('change', show);
  if (size.value || sort.value) show(); // the browser restored a choice
})();
