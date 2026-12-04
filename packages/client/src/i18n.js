// The language of the interface. The game is written in Russian; another language is a dictionary
// from the Russian text to the text of that language (data/i18n/<code>.json). A text that is not in
// the dictionary is shown as it is, in Russian - so a missing translation is seen, not hidden.
//
//   t('Пираты отстали.')                    a fixed text
//   t('Пират сбит. +{0} монет.', bounty)    a text with values: {0}, {1} ... are filled in after the translation
//
// One whole sentence per call: pieces of a sentence are never glued together, and where Russian
// chooses a word by a condition, each variant is a text of its own: cond ? t('...') : t('...').
// Whole sentences may follow one another (sentences()), and a status line may be a row of short
// items with a dot between them.
//
// Where the translation is applied:
// - The texts of the data files (names of goods, missions, hidden things ...) are translated once,
//   when the data is loaded and before anything is built from it: translateData(data) in app.js.
// - The texts written in the client code go through t() at the place where they are made.
// - The texts that come out of the rules (packages/game-core: why a purchase failed, the hints of
//   the first flight ...) go through the t() of game-core/src/text.js. The rules must not import
//   from the client, so that t() only fills the values in until a translator is plugged into it.
//   This module plugs itself in (the last line of the file): whoever imports it gets the rules in
//   the chosen language too. In Node - tests, agents - the rules stay Russian.
// - The language is chosen once, before the game is loaded (main.js), and does not change while the
//   page lives: a switch of the language stores the choice and reloads the page. That is why a
//   table of texts at the top of a module may call t() directly.
// - The developer panel (ui/dev-panel.js) is a tool of the developer and stays Russian.
// - The player is offered English (the default), Ukrainian, Spanish and French. Russian, the
//   language the texts are written in, is reached only with `?lang=ru` in the address.
//
// tools/i18n/extract.mjs collects every text passed to t() and checks that data/i18n/en.json has it.
import { fill, setTranslator } from '../../game-core/src/text.js';

// The languages a player can choose, in the order of the switch. `label` is what the button says.
export const LANGUAGES = [
  { code: 'en', label: 'EN', name: 'English' },
  { code: 'uk', label: 'UA', name: 'Українська' },
  { code: 'es', label: 'ES', name: 'Español' },
  { code: 'fr', label: 'FR', name: 'Français' },
];
// The game starts in English unless the address or the remembered choice says otherwise.
export const DEFAULT_LANGUAGE = 'en';
// The language the texts are written in. It is not offered in the switch, but `?lang=ru` in the
// address shows the game as it is written (the screenshot tools and the developer use it).
export const SOURCE = 'ru';

let current = SOURCE;
let dictionary = {};

// code: 'ru' or the code of a loaded dictionary; words: { '<Russian text>': '<text in that language>' }.
export function setLanguage(code, words = {}) {
  current = code || SOURCE;
  dictionary = current === SOURCE ? {} : words;
}

export function language() {
  return current;
}

export function t(text, ...values) {
  const found = current === SOURCE ? undefined : dictionary[text];
  return fill(found === undefined || found === '' ? text : found, values);
}

// Whole sentences one after another, the empty ones left out: sentences(t('Груз потерян.'), note).
export function sentences(...parts) {
  return parts.filter(Boolean).join(' ');
}

// A number with a fraction, written as the language writes it: 1,5 in Russian, 1.5 in English
// (the dictionary translates the decimal comma).
export function decimal(number, digits = 1) {
  return number.toFixed(digits).replace('.', t(','));
}

// Replaces, in place, every string of a data object that has a translation. Returns the object.
// Ids and other strings that are not in the dictionary stay as they are.
export function translateData(value) {
  if (current === SOURCE) return value;
  const walk = (node) => {
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        if (typeof node[i] === 'string') node[i] = dictionary[node[i]] || node[i];
        else walk(node[i]);
      }
    } else if (node && typeof node === 'object') {
      for (const key of Object.keys(node)) {
        if (typeof node[key] === 'string') node[key] = dictionary[node[key]] || node[key];
        else walk(node[key]);
      }
    }
  };
  walk(value);
  return value;
}

// Which language to start in: `?lang=uk` in the address, else what was chosen last time, else
// English. search: location.search; stored: the remembered code or null.
export function pickLanguage(search = '', stored = null) {
  const offered = (code) => LANGUAGES.some((l) => l.code === code);
  const asked = new URLSearchParams(search).get('lang');
  if (asked && (offered(asked) || asked === SOURCE)) return asked;
  return offered(stored) ? stored : DEFAULT_LANGUAGE;
}

// the rules of the game speak through the same dictionary
setTranslator(t);
