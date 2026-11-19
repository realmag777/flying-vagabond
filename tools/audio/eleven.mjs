// Orders music and sounds from ElevenLabs by its API and keeps them in the library of the project.
// Developer tool; the game itself never talks to ElevenLabs.
//
//   node tools/audio/eleven.mjs credits
//   node tools/audio/eleven.mjs music <name> <seconds> "<prompt>" ["mood"] ["where it is used"]
//   node tools/audio/eleven.mjs sfx   <name> <seconds> "<prompt>" ["mood"] ["where it is used"] [influence 0..1]
//
// The key: environment variable ELEVENLABS_API_KEY, or a file with the line ELEVENLABS_API_KEY=...
// whose path is in FV_ELEVEN_ENV. The key is never written into the project.
//
// Rule of the house: one generation per piece. A piece that exists is NOT ordered again - delete the
// file by hand if a new take is really wanted. Every piece stays in assets/audio/library with a line
// in CATALOG.md (file, length, mood, prompt, where used, what it cost).

import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const library = join(root, 'assets', 'audio', 'library');
const catalog = join(library, 'CATALOG.md');

function key() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY;
  const file = process.env.FV_ELEVEN_ENV;
  if (file && existsSync(file)) {
    const line = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .find((l) => l.startsWith('ELEVENLABS_API_KEY='));
    if (line)
      return line
        .slice('ELEVENLABS_API_KEY='.length)
        .trim()
        .replace(/^["']|["']$/g, '');
  }
  throw new Error('no key: set ELEVENLABS_API_KEY or FV_ELEVEN_ENV (path to a .env file)');
}

const headers = () => ({ 'xi-api-key': key() });

async function credits() {
  const r = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: headers() });
  if (!r.ok) throw new Error(`subscription: HTTP ${r.status}`);
  const j = await r.json();
  return { used: j.character_count, limit: j.character_limit, left: j.character_limit - j.character_count };
}

async function order(kind, name, seconds, prompt, mood, usedFor, influence) {
  const file = join(library, `${name}.mp3`);
  if (existsSync(file)) {
    console.log(`${name}.mp3 is already in the library: not ordered again`);
    return;
  }
  mkdirSync(library, { recursive: true });
  const before = await credits();
  const url =
    kind === 'music'
      ? 'https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128'
      : 'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128';
  const body =
    kind === 'music'
      ? { prompt, music_length_ms: Math.round(seconds * 1000), model_id: 'music_v1', force_instrumental: true }
      : { text: prompt, duration_seconds: seconds, prompt_influence: influence ?? 0.5 };
  const r = await fetch(url, { method: 'POST', headers: { ...headers(), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${kind}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
  const bytes = Buffer.from(await r.arrayBuffer());
  writeFileSync(file, bytes);
  // the counter of the account moves with a delay of a minute or two: wait for it, so that the catalogue tells the truth
  let after = await credits();
  for (let i = 0; i < 24 && after.used === before.used; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    after = await credits();
  }
  const cost = after.used === before.used ? 'не измерено' : after.used - before.used;
  if (!existsSync(catalog))
    writeFileSync(
      catalog,
      '# Музыка и звуки проекта\n\nВсё, что заказано у ElevenLabs. Один заказ на вещь; повторные дубли — только по слову Росса.\n\n| Файл | Вид | Длина, с | Настроение | Где звучит | Стоило кредитов | Запрос |\n|---|---|---|---|---|---|---|\n',
    );
  appendFileSync(
    catalog,
    `| ${name}.mp3 | ${kind === 'music' ? 'музыка' : 'звук'} | ${seconds} | ${mood || ''} | ${usedFor || ''} | ${cost} | ${prompt.replace(/\|/g, '/')} |\n`,
  );
  console.log(`${name}.mp3: ${(bytes.length / 1024).toFixed(0)} KB, cost ${cost} credits, left ${after.left}`);
}

const [command, name, seconds, prompt, mood, usedFor, influence] = process.argv.slice(2);
if (command === 'credits') {
  const c = await credits();
  console.log(`credits: used ${c.used} of ${c.limit}, left ${c.left}`);
} else if (command === 'music' || command === 'sfx') {
  if (!name || !(Number(seconds) > 0) || !prompt)
    throw new Error('usage: eleven.mjs music|sfx <name> <seconds> "<prompt>" ["mood"] ["used for"] [influence]');
  await order(command, name, Number(seconds), prompt, mood, usedFor, influence === undefined ? undefined : Number(influence));
} else {
  console.log('usage: eleven.mjs credits | music <name> <seconds> "<prompt>" | sfx <name> <seconds> "<prompt>"');
}
