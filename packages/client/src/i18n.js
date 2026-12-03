// The language of the interface. The game is written in Russian; another language is a dictionary
// from the Russian text to the text of that language (data/i18n/<code>.json). A text that is not in
// the dictionary is shown as it is, in Russian - so a missing translation is seen, not hidden.
//
//   t('Пираты отстали.')                    a fixed text
//   t('Пират сбит. +{0} монет.', bounty)    a text with values: {0}, {1} ... are filled in after the translation
//
// The texts of the data files (names of goods, missions, hidden things ...) are translated once,
// when the data is loaded: translateData(data).

export const LANGUAGES = [
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'English' },
];
const SOURCE = 'ru';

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

const fill = (text, values) => (values.length ? text.replace(/\{(\d+)\}/g, (whole, i) => (i < values.length ? String(values[i]) : whole)) : text);

export function t(text, ...values) {
  const found = current === SOURCE ? undefined : dictionary[text];
  return fill(found === undefined || found === '' ? text : found, values);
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

// Which language to start in: `?lang=en` in the address, else what was chosen last time, else Russian.
// search: location.search; stored: the remembered code or null.
export function pickLanguage(search = '', stored = null) {
  const asked = new URLSearchParams(search).get('lang');
  const code = asked || stored || SOURCE;
  return LANGUAGES.some((l) => l.code === code) ? code : SOURCE;
}
