// Collects the texts of the game that a player reads and that are written in Russian, so that they
// can be translated:
// - every string value of the data files (data/**/*.json) with Cyrillic letters in it, except notes
//   for developers and sources;
// - every text passed to t('...') in the code of the client and of the rules (packages/client/src,
//   packages/game-core/src). The developer panel (ui/dev-panel.js) stays Russian and is left out.
//
//   node tools/i18n/extract.mjs            writes data/i18n/strings.ru.json and says what is not translated yet
//   node tools/i18n/extract.mjs --check    exits with 1 if the dictionary of any language of the game misses a
//                                          text, a translation has other markers than its text, a t() call
//                                          cannot be collected, or strings.ru.json is out of date
//
// A translation lives in data/i18n/<code>.json: { "<the Russian text>": "<the text in that language>" },
// one file for every language of LANGUAGES (packages/client/src/i18n.js).
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';
import { scanFile } from './scan.mjs';
import { LANGUAGES } from '../../packages/client/src/i18n.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SKIP_KEYS = new Set(['notes', 'note', 'source', 'sources', 'comment']);
const RU = /[А-Яа-яЁё]/;
// the code a player reads texts from, and the files in it that stay Russian
export const CODE_FOLDERS = ['packages/client/src', 'packages/game-core/src'];
export const DEVELOPER_FILES = ['packages/client/src/ui/dev-panel.js'];
// Russian texts that are right as they are: the name of a language is written in that language
export const AS_WRITTEN = { 'packages/client/src/i18n.js': ['Українська'] };

const short = (file) =>
  file
    .slice(root.length + 1)
    .split('\\')
    .join('/');

function filesOf(dir, ending, skip = () => false) {
  const files = [];
  const walk = (folder) => {
    for (const name of readdirSync(folder).sort()) {
      const path = join(folder, name);
      if (statSync(path).isDirectory()) {
        if (!skip(name)) walk(path);
      } else if (name.endsWith(ending)) files.push(path);
    }
  };
  walk(dir);
  return files;
}

// text -> [where it is used]: at most three places of the data and three files of the code
const inData = (where) => where.startsWith('data/');
function note(found, text, where) {
  if (!found.has(text)) found.set(text, []);
  const list = found.get(text);
  if (list.filter((w) => inData(w) === inData(where)).length < 3 && !list.includes(where)) list.push(where);
}

export function dataStrings(found = new Map()) {
  for (const file of filesOf(join(root, 'data'), '.json', (name) => name === 'i18n')) {
    const visit = (value, key, path) => {
      if (typeof value === 'string') {
        if (RU.test(value) && !SKIP_KEYS.has(key)) note(found, value, `${short(file)}: ${path}`);
      } else if (Array.isArray(value)) value.forEach((item, i) => visit(item, key, `${path}[${item?.id || i}]`));
      else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) visit(v, k, path ? `${path}.${k}` : k);
    };
    visit(JSON.parse(readFileSync(file, 'utf8')), '', '');
  }
  return found;
}

// The player-facing code files: everything in CODE_FOLDERS but the developer's own tools.
export function codeFiles() {
  return CODE_FOLDERS.flatMap((folder) => filesOf(join(root, folder), '.js')).filter((file) => !DEVELOPER_FILES.includes(short(file)));
}

// The texts passed to t() in the code. Returns { found, calls, bare, problems }:
//   found     text -> [files]
//   calls     how many t() calls there are
//   bare      [{ file, line, text }]  Russian string literals outside t()
//   problems  [{ file, line, what }]  t() calls that cannot be collected or would not work
export function codeStrings(found = new Map()) {
  let calls = 0;
  const bare = [];
  const problems = [];
  for (const file of codeFiles()) {
    const scan = scanFile(file);
    calls += scan.calls.length;
    for (const call of scan.calls) note(found, call.text, short(file));
    for (const b of scan.bare) if (!AS_WRITTEN[short(file)]?.includes(b.text)) bare.push({ file: short(file), line: b.line, text: b.text });
    for (const p of scan.problems) problems.push({ file: short(file), line: p.line, what: p.what });
  }
  return { found, calls, bare, problems };
}

const markers = (text) => [...new Set([...text.matchAll(/\{\d+\}/g)].map((m) => m[0]))].sort().join(' ');

// Everything in one go. Returns { found, data, code, calls, bare, problems, missing, stale, broken }:
// data and code count the texts of the data files and the texts the code passes to t() (a text may be both).
export function collect(english = {}) {
  const found = new Map();
  dataStrings(found);
  const data = found.size;
  const { calls, bare, problems } = codeStrings(found);
  const code = [...found.values()].filter((where) => where.some((w) => !inData(w))).length;
  const missing = [...found.keys()].filter((text) => !english[text]);
  const stale = Object.keys(english).filter((text) => !found.has(text));
  // a translation must keep the markers of its text: {0}, {1} ...
  const broken = [...found.keys()].filter((text) => english[text] && markers(text) !== markers(english[text]));
  return { found, data, code, calls, bare, problems, missing, stale, broken };
}

// One dictionary against the collected texts: what it misses, what it has too much, where the markers differ.
export function against(found, words = {}) {
  return {
    missing: [...found.keys()].filter((text) => !words[text]),
    stale: Object.keys(words).filter((text) => !found.has(text)),
    broken: [...found.keys()].filter((text) => words[text] && markers(text) !== markers(words[text])),
  };
}

// The file with everything collected, formatted the way the project formats its files.
export async function stringsFile(found) {
  const target = join(root, 'data', 'i18n', 'strings.ru.json');
  const json = JSON.stringify([...found].map(([text, where]) => ({ text, where })));
  const options = (await prettier.resolveConfig(target)) || {};
  return { target, text: await prettier.format(json, { ...options, parser: 'json' }) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = join(root, 'data', 'i18n');
  mkdirSync(folder, { recursive: true });
  const read = (code) => (existsSync(join(folder, code + '.json')) ? JSON.parse(readFileSync(join(folder, code + '.json'), 'utf8')) : {});
  const all = collect(read('en'));
  const { target, text } = await stringsFile(all.found);
  const list = (title, items) => items.length && console.log(`${title} (${items.length}):\n  ` + items.slice(0, 20).join('\n  '));
  list(
    't() calls that cannot be collected',
    all.problems.map((p) => `${p.file}:${p.line}: ${p.what}`),
  );
  // every language of the game has to say every text
  let bad = all.problems.length;
  const summary = [];
  for (const { code } of LANGUAGES) {
    const one = against(all.found, read(code));
    list(`${code}: not translated`, one.missing);
    list(`${code}: translations with other markers than their texts`, one.broken);
    if (!process.argv.includes('--check')) list(`${code}: translations of texts that are gone`, one.stale);
    bad += one.missing.length + one.broken.length;
    summary.push(`${code} ${all.found.size - one.missing.length}/${all.found.size}`);
  }
  if (process.argv.includes('--check')) {
    const fresh = existsSync(target) && readFileSync(target, 'utf8').replace(/\r\n/g, '\n') === text;
    if (!fresh) console.log('data/i18n/strings.ru.json is out of date: run `node tools/i18n/extract.mjs`');
    process.exit(bad || !fresh ? 1 : 0);
  }
  writeFileSync(target, text);
  console.log(
    `${all.found.size} texts: ${all.data} in the data, ${all.found.size - all.data} more in the code ` +
      `(${all.calls} t() calls with ${all.code} different texts); translated: ${summary.join(', ')}`,
  );
}
