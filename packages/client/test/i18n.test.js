import test from 'node:test';
import assert from 'node:assert/strict';
import { setLanguage, language, t, translateData, pickLanguage, LANGUAGES } from '../src/i18n.js';

test('the language of the interface: Russian as written, another language from a dictionary, values filled in', () => {
  setLanguage('ru');
  assert.equal(language(), 'ru');
  assert.equal(t('Пираты отстали.'), 'Пираты отстали.');
  assert.equal(t('Пират сбит. +{0} монет.', 60), 'Пират сбит. +60 монет.');
  setLanguage('en', {
    'Пираты отстали.': 'The pirates fell behind.',
    'Пират сбит. +{0} монет.': 'Pirate down. +{0} coins.',
    '{0} из {1}': '{0} of {1}',
  });
  assert.equal(t('Пираты отстали.'), 'The pirates fell behind.');
  assert.equal(t('Пират сбит. +{0} монет.', 60), 'Pirate down. +60 coins.');
  assert.equal(t('{0} из {1}', 2, 5), '2 of 5');
  // a text without a translation is shown in Russian, with its values
  assert.equal(t('Нет перевода: {0}', 'x'), 'Нет перевода: x');
  // a marker without a value stays, so that the mistake is seen
  assert.equal(t('{0} из {1}', 2), '2 of {1}');
  // data: every translated string is replaced in place, ids stay
  const data = { goods: [{ id: 'fish', name: 'Рыба' }], list: ['Рыба', 'fish'], deep: { title: 'Пираты отстали.' } };
  setLanguage('en', { Рыба: 'Fish', 'Пираты отстали.': 'The pirates fell behind.' });
  assert.equal(translateData(data), data);
  assert.deepEqual(data, { goods: [{ id: 'fish', name: 'Fish' }], list: ['Fish', 'fish'], deep: { title: 'The pirates fell behind.' } });
  // back to Russian: nothing is touched
  setLanguage('ru');
  const same = { name: 'Рыба' };
  assert.deepEqual(translateData(same), { name: 'Рыба' });
  assert.equal(t('Рыба'), 'Рыба');
});

test('which language the game starts in: the address, then the remembered choice, then Russian', () => {
  assert.ok(LANGUAGES.some((l) => l.code === 'ru') && LANGUAGES.some((l) => l.code === 'en'));
  assert.equal(pickLanguage('', null), 'ru');
  assert.equal(pickLanguage('?lang=en', null), 'en');
  assert.equal(pickLanguage('?autostart&lang=en', 'ru'), 'en');
  assert.equal(pickLanguage('', 'en'), 'en');
  assert.equal(pickLanguage('?lang=xx', 'en'), 'ru', 'an unknown code is not a language');
});
