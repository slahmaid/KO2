// Shared by every page: menu, entrance animations, scroll lean, FAQ. Loaded before main.js (home) and product pages.
const calm = matchMedia('(prefers-reduced-motion: reduce)');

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
const heroSection = document.querySelector('.hero'); // home page only: elsewhere the bar is always there
if (heroSection) {
  new IntersectionObserver(([entry]) => {
    nav.classList.toggle('is-stuck', !entry.isIntersecting);
    setMenu(false);
  }).observe(heroSection);
}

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
  if (moved && document.getElementById(moved)) {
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
