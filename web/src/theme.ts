const toggle = document.querySelector<HTMLButtonElement>('#theme');
const root = document.documentElement;
const key = 'ls-theme';
function apply(dark: boolean) {
  root.dataset.theme = dark ? 'dark' : 'light';
  toggle?.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
}
let initial = matchMedia('(prefers-color-scheme: dark)').matches;
try {
  const choice = localStorage.getItem(key);
  if (choice) initial = choice === 'dark';
} catch {}
apply(initial);
if (toggle)
  toggle.onclick = () => {
    apply(root.dataset.theme !== 'dark');
    try {
      localStorage.setItem(key, root.dataset.theme ?? 'light');
    } catch {}
  };
