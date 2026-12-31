// Best-sellers shown in the carousel, sparring gloves first, starting with the RS100. Names, prices (DH) and URLs come from the current KOBG catalogue.
// Prices and stock follow assets/search-index.js: a colour that is sold out there disappears here.
// c = swatch colour, light = use a dark check mark on it.
window.KOBG_MODELS = [
  { name: 'RS100 Professional', price: 2229, colors: [
    { slug: 'rs100-professional-noir', label: 'Noir', c: '#1d1d1d' },
    { slug: 'rs100-professional-blanc', label: 'Blanc', c: 'linear-gradient(135deg, #fff 50%, #c9a45c 50%)', light: true },
    { slug: 'rs100-professional-rouge', label: 'Rouge', c: '#b3202e' },
    { slug: 'rs100-professional-bleu', label: 'Bleu', c: '#3468b4' },
    { slug: 'rs100-professional-vert', label: 'Vert', c: '#4caf5a' },
  ] },
  { name: 'RS11V Evolution', price: 1990, colors: [
    { slug: 'rs11v-evolution-noir', label: 'Noir', c: '#1d1d1d' },
    { slug: 'rs11v-evolution-vert-noir', label: 'Vert/Noir', c: '#c3d912', light: true },
  ] },
  { name: 'RS1 Pro 20e anniversaire', price: 2390, colors: [
    { slug: 'rs1-pro-20e-anniversaire-rouge', label: 'Rouge', c: '#d92320' },
    { slug: 'rs1-pro-20e-anniversaire-noir', label: 'Noir', c: '#1d1d1d' },
  ] },
  { name: 'RB11 Evolution', price: 1690, colors: [
    { slug: 'rb11-evolution-or', label: 'Or', c: '#c08a4e' },
    { slug: 'rb11-evolution-argent', label: 'Argent', c: '#b9b9bc', light: true },
  ] },
  { name: 'RB10 Intelli-Shock', price: 2390, colors: [
    { slug: 'rb10-intelli-shock-noir-or', label: 'Noir/Or', c: '#ad9263' },
    { slug: 'rb10-intelli-shock-noir-bleu', label: 'Noir/Bleu', c: '#2b3a94' },
    { slug: 'rb10-intelli-shock-vert-noir', label: 'Vert/Noir', c: '#c3d912', light: true },
  ] },
];

// Current prices and stock, when the site's product index is loaded
if (Array.isArray(window.KOBG_SEARCH)) {
  const index = new Map(window.KOBG_SEARCH.map((p) => [p.url, p]));
  const live = window.KOBG_MODELS.map((model) => {
    const colors = model.colors.filter((c) => { const p = index.get(c.slug); return p && p.price && p.inStock !== false; });
    return { ...model, colors, price: index.get(colors[0]?.slug)?.price || model.price };
  }).filter((model) => model.colors.length);
  if (live.length > 2) window.KOBG_MODELS = live;
}
