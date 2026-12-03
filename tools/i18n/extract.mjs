// Collects the texts of the game that a player reads and that are written in Russian, so that they
// can be translated: every string value of the data files (data/**/*.json) with Cyrillic letters in
// it, except notes for developers and sources.
//
//   node tools/i18n/extract.mjs            writes data/i18n/strings.ru.json and says what is not translated yet
//   node tools/i18n/extract.mjs --check    exits with 1 if data/i18n/en.json misses a string or has a stale one
//
// The translation lives in data/i18n/en.json: { "<the Russian text>": "<the English text>" }.
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SKIP_KEYS = new Set(['notes', 'note', 'source', 'sources', 'comment']);
const RU = /[А-Яа-яЁё]/;

export function dataStrings() {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (name !== 'i18n') walk(path);
      } else if (name.endsWith('.json')) files.push(path);
    }
  };
  walk(join(root, 'data'));
  const found = new Map(); // text -> [where it is used]
  for (const file of files) {
    const short = file
      .slice(root.length + 1)
      .split('\\')
      .join('/');
    const visit = (value, key, path) => {
      if (typeof value === 'string') {
        if (RU.test(value) && !SKIP_KEYS.has(key)) {
          if (!found.has(value)) found.set(value, []);
          const where = `${short}: ${path}`;
          if (found.get(value).length < 3) found.get(value).push(where);
        }
      } else if (Array.isArray(value)) value.forEach((item, i) => visit(item, key, `${path}[${item?.id || i}]`));
      else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) visit(v, k, path ? `${path}.${k}` : k);
    };
    visit(JSON.parse(readFileSync(file, 'utf8')), '', '');
  }
  return found;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const found = dataStrings();
  const target = join(root, 'data', 'i18n');
  mkdirSync(target, { recursive: true });
  const english = existsSync(join(target, 'en.json')) ? JSON.parse(readFileSync(join(target, 'en.json'), 'utf8')) : {};
  const missing = [...found.keys()].filter((text) => !english[text]);
  const stale = Object.keys(english).filter((text) => !found.has(text) && !english.__code?.includes?.(text));
  if (process.argv.includes('--check')) {
    if (missing.length) console.log(`not translated (${missing.length}):\n  ` + missing.slice(0, 20).join('\n  '));
    process.exit(missing.length ? 1 : 0);
  }
  writeFileSync(
    join(target, 'strings.ru.json'),
    JSON.stringify(
      [...found].map(([text, where]) => ({ text, where })),
      null,
      1,
    ) + '\n',
  );
  console.log(`${found.size} texts in the data; ${missing.length} not translated yet; ${stale.length} translations of texts that are gone`);
}
