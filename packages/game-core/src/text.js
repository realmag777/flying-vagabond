// The texts the rules give to the screen (why a purchase failed, the hints of the first flight ...).
// The rules are written in Russian and know nothing about languages: every text goes through t(),
// which by default only fills the values in. The browser client plugs its translator in
// (packages/client/src/i18n.js), and then the same call gives the text in the chosen language.
// In Node - the tests, the agents - nothing is plugged in and the texts stay Russian.
//
//   t('трюм полон')                          a fixed text
//   t('не хватает {0} монет', price - coins) a text with values: one whole sentence with markers

let translator = null;

// fn(text, ...values) -> the text in the language of the player; null puts Russian back.
export function setTranslator(fn) {
  translator = fn || null;
}

// Puts the values into the markers {0}, {1} ... A marker without a value stays, so the mistake is seen.
export function fill(text, values) {
  return values.length ? text.replace(/\{(\d+)\}/g, (whole, i) => (i < values.length ? String(values[i]) : whole)) : text;
}

export function t(text, ...values) {
  return translator ? translator(text, ...values) : fill(text, values);
}
