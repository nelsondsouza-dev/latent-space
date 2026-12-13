{
  const root = document.documentElement;
  root.classList.add('js');
  let theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  try {
    const saved = localStorage.getItem('ls-theme');
    if (saved === 'dark' || saved === 'light') theme = saved;
  } catch {}
  root.dataset.theme = theme;
}
// Retries and changes within a tool keep their controls immediately usable.
addEventListener('pageswap', (event) => {
  if (event.viewTransition && event.activation?.entry?.url && new URL(event.activation.entry.url).pathname === location.pathname) {
    event.viewTransition.skipTransition();
  }
});
