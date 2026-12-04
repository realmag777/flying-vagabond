// The choice of the language in the browser: where it is remembered, and the small switch shown
// on the start screen and in the game menu. A switch stores the choice and reloads the page - the
// language never changes while the page lives (see i18n.js).
import { LANGUAGES, language } from '../i18n.js';

export const LANGUAGE_KEY = 'fv.lang';

export function storedLanguage() {
  try {
    return localStorage.getItem(LANGUAGE_KEY);
  } catch {
    return null; // a browser without storage: the address or the default decides
  }
}

// Remembers the language and loads the page again in it.
export function chooseLanguage(code) {
  const address = new URL(location.href);
  try {
    localStorage.setItem(LANGUAGE_KEY, code);
    address.searchParams.delete('lang'); // `?lang=` would win over the remembered choice
  } catch {
    address.searchParams.set('lang', code); // nothing can be remembered: the address carries it
  }
  if (address.href === location.href) location.reload();
  else location.assign(address.href);
}

// One button per language; the current one is marked. confirm(): asked before the page is reloaded,
// returns false to stay (the game menu uses it: a flight that is not saved would be lost).
export function createLanguageSwitch(className, confirm = null) {
  const box = document.createElement('div');
  box.className = className;
  for (const l of LANGUAGES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fv-lang' + (l.code === language() ? ' fv-lang-on' : '');
    b.textContent = l.label || l.code.toUpperCase();
    b.title = l.name;
    b.dataset.lang = l.code;
    b.addEventListener('click', () => {
      if (l.code === language()) return;
      if (confirm && !confirm()) return;
      chooseLanguage(l.code);
    });
    box.append(b);
  }
  return box;
}
