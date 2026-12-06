// Tiny router: the dashboard lives at the clean address /admin (no # in the URL).
export const isAdminPath = () => window.location.pathname.replace(/\/+$/, '') === '/admin';

export function navigate(path) {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}
