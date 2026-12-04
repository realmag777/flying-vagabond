// Entry point of the browser client. It only chooses the language and then loads the game (app.js):
// the game is loaded after the language is known, so every text is made in that language from the
// first line on.
import { pickLanguage, setLanguage, language, SOURCE } from './i18n.js';
import { storedLanguage } from './ui/language.js';

const code = pickLanguage(location.search, storedLanguage());
if (code !== SOURCE) {
  // the dictionary of another language is a file next to the page (tools/build-client.mjs copies it)
  try {
    const answer = await fetch(`./i18n/${code}.json`);
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
    setLanguage(code, await answer.json());
  } catch (error) {
    console.warn(`language "${code}" was not loaded (${error.message}): the game is shown as it is written, in Russian`);
  }
}
document.documentElement.lang = language();
await import('./app.js');
