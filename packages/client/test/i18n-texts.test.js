import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeStrings, codeFiles, DEVELOPER_FILES } from '../../../tools/i18n/extract.mjs';
import { scanSource, scanFile } from '../../../tools/i18n/scan.mjs';
import { setLanguage, t } from '../src/i18n.js';
import { t as ruleText } from '../../game-core/src/text.js';
import { saveProblem } from '../../game-core/src/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('every text of the data and of the code has an English translation (tools/i18n/extract.mjs --check)', () => {
  const run = spawnSync(process.execPath, ['tools/i18n/extract.mjs', '--check'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('no player-facing file of the game shows a Russian text that does not go through t()', () => {
  const { calls, bare, problems } = codeStrings();
  assert.deepEqual(
    bare.map((b) => `${b.file}:${b.line}: ${b.text}`),
    [],
    'a Russian string literal outside t(): wrap it, or it will stay Russian in every language',
  );
  assert.deepEqual(
    problems.map((p) => `${p.file}:${p.line}: ${p.what}`),
    [],
  );
  assert.ok(calls > 500, `the scan sees the t() calls of the game (${calls})`);
  // the developer panel is left out on purpose: it stays Russian
  assert.ok(codeFiles().every((file) => !file.endsWith('dev-panel.js')));
  assert.ok(scanFile(resolve(root, DEVELOPER_FILES[0])).bare.length > 100, 'the developer panel is still written in Russian');
});

test('the scanner of texts: what goes through t() is collected, a bare Russian text and a broken call are reported', () => {
  const head = "import { t } from './i18n.js';\n";
  const tick = String.fromCharCode(96);
  const good = scanSource(head + "// комментарий не текст\nconst a = t('Привет');\nconst b = t('Монет: {0}', 5);\nconst c = /[а-я]/.test(a + b);\n");
  assert.deepEqual(
    good.calls.map((c) => c.text),
    ['Привет', 'Монет: {0}'],
  );
  assert.deepEqual(good.bare, []);
  assert.deepEqual(good.problems, []);
  // a bare literal, and a template literal with a value in it
  const bare = scanSource(head + "const a = 'Привет';\nconst b = " + tick + 'Монет: ${a}' + tick + ';\nexport { a, b, t };\n');
  assert.deepEqual(
    bare.bare.map((b) => [b.line, b.text]),
    [
      [2, 'Привет'],
      [3, 'Монет: '],
    ],
  );
  // values glued into the text instead of markers, and a marker nobody fills in
  const glued = scanSource(head + 'const n = 5;\nconst a = t(' + tick + 'Монет: ${n}' + tick + ");\nconst b = t('Монет: {0}');\nexport { a, b };\n");
  assert.deepEqual(
    glued.problems.map((p) => p.line),
    [3, 4],
  );
  // a local variable named t hides the function: the text would never be translated
  const hidden = scanSource(head + "export const list = (items) => items.map((t) => t('Привет'));\nexport { t };\n");
  assert.equal(hidden.problems.length, 1);
  assert.equal(hidden.calls.length, 0);
});

test('the rules of the game speak the chosen language through the client, and Russian without it', () => {
  assert.equal(saveProblem(null), 'сохранение повреждено');
  assert.equal(ruleText('не хватает {0} монет', 380), 'не хватает 380 монет');
  setLanguage('en', { 'не хватает {0} монет': 'you are {0} coins short', 'сохранение повреждено': 'the save is damaged' });
  try {
    assert.equal(saveProblem(null), 'the save is damaged');
    assert.equal(ruleText('не хватает {0} монет', 380), 'you are 380 coins short');
    assert.equal(ruleText('не хватает {0} монет', 7), t('не хватает {0} монет', 7));
    assert.equal(ruleText('нет перевода'), 'нет перевода', 'a text without a translation stays Russian');
  } finally {
    setLanguage('ru');
  }
  assert.equal(saveProblem(null), 'сохранение повреждено');
});
