// Loaded before the page is drawn, so it never flashes in the wrong theme.
{
  const light = matchMedia('(prefers-color-scheme: light)');
  window.applyTheme = () => {
    let theme = 'auto';
    try { theme = JSON.parse(localStorage.getItem('settings'))?.theme ?? 'auto'; } catch {}
    if (theme === 'auto') theme = light.matches ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
  };
  light.addEventListener('change', window.applyTheme);
  window.applyTheme();
}
