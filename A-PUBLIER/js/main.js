// Mobile menu
const toggle = document.querySelector('.nav__toggle');
const menu = document.querySelector('.nav__links');

const setMenu = (open) => {
  menu.classList.toggle('is-open', open);
  toggle.setAttribute('aria-expanded', String(open));
};

toggle.addEventListener('click', () => setMenu(!menu.classList.contains('is-open')));
menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

// The menu, search and cart stay at the top once the hero has scrolled away
const nav = document.querySelector('.nav');
new IntersectionObserver(([entry]) => {
  nav.classList.toggle('is-stuck', !entry.isIntersecting);
  setMenu(false);
}).observe(document.querySelector('.hero'));

document.getElementById('year').textContent = new Date().getFullYear();

// Play entrance animations once, when a section comes into view
const seen = new IntersectionObserver((entries) => {
  entries.forEach(({ isIntersecting, target }) => {
    if (!isIntersecting) return;
    target.classList.add('is-in');
    seen.unobserve(target);
    setTimeout(() => target.classList.add('is-ready'), 1700);
  });
}, { threshold: 0.2 });
document.querySelectorAll('[data-reveal]').forEach((el) => seen.observe(el));

// Hero: three slides. It moves on by itself every 7 s unless paused, hovered, focused or out of view.
{
  const hero = document.querySelector('.hero');
  const slides = [...hero.querySelectorAll('.hero__slide')];
  const products = [...hero.querySelectorAll('.hero__product')];
  const dots = [...hero.querySelectorAll('.hero__nav button:not(.hero__pause)')];
  const pause = hero.querySelector('.hero__pause');
  const themeColor = document.querySelector('meta[name="theme-color"]');
  let current = 0;
  let timer = 0;
  let visible = true;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const plan = () => {
    clearTimeout(timer);
    if (!paused && visible && !hero.matches(':focus-visible, :has(:focus-visible)')) {
      timer = setTimeout(() => (matchMedia('(hover: hover)').matches && hero.querySelector('.hero__content:hover') ? plan() : show(current + 1)), 7000);
    }
  };
  const show = (next) => {
    next = (next + slides.length) % slides.length;
    if (next !== current) {
      products.forEach((el, i) => { el.classList.toggle('is-off', i === current); el.classList.toggle('is-on', i === next); });
      slides.forEach((el, i) => { el.classList.toggle('is-on', i === next); el.inert = i !== next; });
      dots.forEach((el, i) => (i === next ? el.setAttribute('aria-current', 'true') : el.removeAttribute('aria-current')));
      current = next;
      hero.dataset.slide = next + 1;
      themeColor.content = ['#b67f1c', '#ffffff', '#ffa500'][next];
    }
    plan();
  };
  const setPaused = (value) => {
    paused = value;
    pause.classList.toggle('is-paused', paused);
    pause.setAttribute('aria-label', paused ? 'Reprendre le défilement' : 'Mettre le défilement en pause');
    plan();
  };

  dots.forEach((dot, i) => dot.addEventListener('click', () => show(i)));
  pause.addEventListener('click', () => setPaused(!paused));
  hero.addEventListener('focusin', plan);
  hero.addEventListener('focusout', () => setTimeout(plan));
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; plan(); }, { threshold: 0.3 }).observe(hero);

  // swipe, or drag with the mouse
  let start = null;
  hero.addEventListener('pointerdown', (e) => { start = e.target.closest('a, button') ? null : e.clientX; });
  addEventListener('pointerup', (e) => {
    if (start !== null && Math.abs(e.clientX - start) > 50) show(current + (e.clientX < start ? 1 : -1));
    start = null;
  });
  addEventListener('pointercancel', () => { start = null; });

  // current prices, from the site's product index
  hero.querySelectorAll('[data-price]').forEach((el) => {
    const product = (window.KOBG_SEARCH || []).find((p) => p.url === el.dataset.price);
    if (product?.price) el.textContent = `${product.price.toLocaleString('fr-FR').replace(/\s/g, '\u00a0')}\u00a0DH`;
  });
  setPaused(paused);
}

// Best-sellers carousel.
// The same slides are drawn twice: dimmed across the page, and bright inside the card.
const stage = document.querySelector('.stage');
const models = window.KOBG_MODELS;
const card = stage.querySelector('.card');
const nameLink = stage.querySelector('.card__name');
const meta = stage.querySelector('.card__meta');
const imageLink = stage.querySelector('.card__link');
const swatches = stage.querySelector('.swatches');
const addButton = stage.querySelector('.card__add');
const count = models.length;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const chosen = models.map(() => 0); // selected colour of each model
let position = 0; // float, in slides
let target = 0;
let frame = 0;

const tracks = [...stage.querySelectorAll('.track')].map((track) => models.map((model) => {
  const slide = document.createElement('div');
  slide.className = 'slide';
  model.colors.forEach((color, i) => {
    const img = new Image(840, 840);
    img.alt = '';
    img.draggable = false;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = `assets/gants/${color.slug}.webp`;
    img.classList.toggle('is-on', i === 0);
    slide.append(img);
  });
  track.append(slide);
  return slide;
}));

const mod = (n) => ((n % count) + count) % count;

const draw = (blur = 0) => {
  const step = card.offsetWidth * 1.02;
  tracks.forEach((slides) => slides.forEach((slide, i) => {
    // shortest way round, so the row loops endlessly
    const offset = mod(i - position + count / 2) - count / 2;
    slide.style.transform = `translateX(${offset * step}px)`;
    slide.style.filter = blur > 0.3 ? `blur(${blur.toFixed(1)}px)` : '';
  }));
};

const describe = () => {
  const index = mod(target);
  const model = models[index];
  const color = model.colors[chosen[index]];
  const url = color.slug;
  const price = model.price.toLocaleString('fr-FR').replace(/\s/g, '\u00a0');
  const type = (window.KOBG_SEARCH || []).find((p) => p.url === url)?.coll; // "Gants de sac" or "Gants de sparring"
  nameLink.innerHTML = `${model.name} <span>${price}&nbsp;DH</span>`;
  meta.textContent = [type, color.label].filter(Boolean).join(', ');
  nameLink.href = imageLink.href = url;
  addButton.dataset.add = color.slug;
  addButton.setAttribute('aria-label', `Ajouter ${model.name} ${color.label} au panier`);
  swatches.replaceChildren(...model.colors.map((item, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.style.setProperty('--c', item.c);
    button.toggleAttribute('data-light', Boolean(item.light));
    button.setAttribute('aria-label', item.label);
    button.title = item.label;
    button.setAttribute('aria-pressed', String(i === chosen[index]));
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
    button.addEventListener('click', () => pick(index, i));
    return button;
  }));
};

const pick = (index, colorIndex) => {
  chosen[index] = colorIndex;
  tracks.forEach((slides) => [...slides[index].children].forEach((img, i) => img.classList.toggle('is-on', i === colorIndex)));
  describe();
  swatches.children[colorIndex].focus({ preventScroll: true });
};

const animate = (duration = 650) => {
  cancelAnimationFrame(frame);
  const from = position;
  const distance = target - from;
  if (calm.matches || !distance) { position = target; draw(); return; }
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(Math.max((now - start) / duration, 0), 1);
    const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    position = from + distance * eased;
    draw(t < 1 ? Math.sin(Math.PI * t) ** 2 * 5 : 0);
    if (t < 1) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
};

const go = (direction) => { target += direction; describe(); animate(); };

stage.querySelector('.arrow--prev').addEventListener('click', () => go(-1));
stage.querySelector('.arrow--next').addEventListener('click', () => go(1));
stage.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') go(-1);
  if (e.key === 'ArrowRight') go(1);
});

// Drag or swipe
let drag = null;
stage.addEventListener('pointerdown', (e) => {
  if (e.button || e.target.closest('button, .card__name')) return;
  cancelAnimationFrame(frame);
  drag = { x: e.clientX, from: position, moved: false };
});
addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  if (Math.abs(dx) > 6) drag.moved = true;
  if (!drag.moved) return;
  position = drag.from - dx / (card.offsetWidth * 1.02);
  draw();
});
const release = (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  const wasMoved = drag.moved;
  drag = null;
  if (wasMoved && Math.abs(dx) > 50) target += dx < 0 ? 1 : -1;
  describe();
  animate(400);
  if (wasMoved) imageLink.dataset.dragged = '1';
  setTimeout(() => delete imageLink.dataset.dragged, 0);
};
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
imageLink.addEventListener('click', (e) => { if (imageLink.dataset.dragged) e.preventDefault(); });
stage.addEventListener('dragstart', (e) => e.preventDefault());

addEventListener('resize', () => draw());
describe();
draw();

// Lean the sections slightly with scroll speed, then settle back
if (!calm.matches) {
  let lastY = scrollY;
  let lean = 0;
  let leaning = false;
  const settle = () => {
    const speed = scrollY - lastY;
    lastY = scrollY;
    lean += (Math.max(-3, Math.min(3, speed * -0.04)) - lean) * 0.15;
    leaning = Math.abs(lean) > 0.01 || speed !== 0;
    document.documentElement.style.setProperty('--lean', leaning ? `${lean.toFixed(3)}deg` : '0deg');
    if (leaning) requestAnimationFrame(settle);
  };
  addEventListener('scroll', () => {
    if (leaning) return;
    leaning = true;
    requestAnimationFrame(settle);
  }, { passive: true });
}

// Accessory cards tilt towards the pointer
if (!calm.matches) {
  document.querySelectorAll('.gear__card').forEach((el) => {
    const cell = el.parentElement;
    cell.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = cell.getBoundingClientRect();
      el.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 14}deg`);
      el.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 14}deg`);
    });
  });
}

// FAQ: one answer open at a time; links such as #faq-retours open their question
const questions = [...document.querySelectorAll('.faq__item')];
const openQuestion = (item) => questions.forEach((q) => {
  q.classList.toggle('is-open', q === item);
  q.querySelector('button').setAttribute('aria-expanded', q === item);
});
questions.forEach((q) => q.querySelector('button').addEventListener('click', () => {
  openQuestion(q.classList.contains('is-open') ? null : q);
}));
// Sections of the previous home page that other pages and old ads still link to
const MOVED = {
  '#guide': 'faq-sac-ou-sparring',
  '#pourquoi-knockout': 'technologies',
  '#faq-commande': 'faq-paiement',
  '#gants-banner': 'best-sellers',
  '#gants-de-sac': 'best-sellers',
  '#gants-de-sparring': 'best-sellers',
  '#plastrons-banner': 'accessoires',
  '#plastrons': 'accessoires',
};
const openFromHash = () => {
  if (location.hash === '#tirage') { location.replace('reglement-tirage-rb10'); return; }
  const moved = MOVED[location.hash];
  if (moved) {
    history.replaceState(null, '', `#${moved}`);
    document.getElementById(moved).scrollIntoView();
  }
  const item = questions.find((q) => `#${q.id}` === location.hash);
  if (item) openQuestion(item);
};
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#faq-"]');
  const item = link && questions.find((q) => `#${q.id}` === link.hash);
  if (!item) return;
  openQuestion(item);
  // an answer closing above moves the page: line the question up again once it has closed
  setTimeout(() => item.scrollIntoView(), 500);
});
addEventListener('hashchange', openFromHash);
openFromHash();
