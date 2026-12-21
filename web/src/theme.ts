const toggle = document.querySelector<HTMLButtonElement>('#theme');
const root = document.documentElement;
const key = 'ls-theme';
function apply(dark: boolean) {
  root.dataset.theme = dark ? 'dark' : 'light';
  toggle?.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
}
apply(root.dataset.theme === 'dark');
if (toggle)
  toggle.onclick = () => {
    apply(root.dataset.theme !== 'dark');
    try {
      localStorage.setItem(key, root.dataset.theme ?? 'light');
    } catch {}
  };

// The smallest short viewports use a navigation menu instead of a second header row.
const menu = document.querySelector<HTMLButtonElement>('#site-menu');
const menuNav = document.querySelector<HTMLElement>('#primary-navigation');
if (menu && menuNav) {
  const open = () => menu.getAttribute('aria-expanded') === 'true';
  const setOpen = (expanded: boolean) => menu.setAttribute('aria-expanded', String(expanded));
  const contains = (target: EventTarget | null) => target instanceof Node && (menu.contains(target) || menuNav.contains(target));
  menu.addEventListener('click', () => setOpen(!open()));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && open()) {
      setOpen(false);
      menu.focus();
    }
  });
  document.addEventListener('click', (event) => {
    if (open() && !contains(event.target)) setOpen(false);
  });
  document.addEventListener('focusin', (event) => {
    if (open() && !contains(event.target)) setOpen(false);
  });
  addEventListener('pageshow', () => setOpen(false));
  matchMedia('(max-width: 379px) and (max-height: 665px)').addEventListener('change', () => setOpen(false));
}

// Keyboard navigation takes effect immediately, with no shared-tab animation.
let keyboardNavigation = false;
document.addEventListener('click', (event) => {
  keyboardNavigation = event.detail === 0 && event.target instanceof Element && Boolean(event.target.closest('a[href]'));
});
addEventListener('pageswap', (event) => {
  if (keyboardNavigation) event.viewTransition?.skipTransition();
});
