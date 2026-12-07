// Themes. This file is loaded in <head>, so the saved theme is applied
// before the page is drawn (no flash of the wrong colors).
// The colors of every theme are defined in style.css as [data-theme="..."].

const THEMES = ['system', 'light', 'dark', 'ocean', 'sunset', 'midnight', 'contrast'];

function getSavedTheme() {
  try {
    const saved = localStorage.getItem('theme');
    return THEMES.includes(saved) ? saved : 'system';
  } catch (error) {
    return 'system'; // storage can be blocked by the browser
  }
}

function applyTheme(theme, save) {
  if (theme === 'system') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', theme);
  }
  if (save) {
    try {
      localStorage.setItem('theme', theme);
    } catch (error) {
      // ignore: the theme just will not be remembered
    }
  }
}

applyTheme(getSavedTheme(), false);