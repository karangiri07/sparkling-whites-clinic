// Tiny router with clean addresses (no #): /  /dentists  /admin
const clean = () => window.location.pathname.replace(/\/+$/, '') || '/';
export const isAdminPath = () => clean() === '/admin';
export const isDentistsPath = () => clean() === '/dentists';

export function navigate(path) {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  const hash = path.split('#')[1];
  if (hash) {
    setTimeout(() => focusCard(hash), 80);
  } else {
    window.scrollTo(0, 0);
  }
}

/** Slide the dentists carousel to one card (never scrolls the page sideways). */
export function focusCard(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (el.classList.contains('dcard')) {
    const rail = el.parentElement;
    rail.scrollTo({ left: Math.max(0, el.offsetLeft - 4), behavior: 'smooth' });
    window.scrollTo(0, 0);
  } else {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
