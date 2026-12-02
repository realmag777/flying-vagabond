// Runs every *.test.js of the project with the test runner of Node.
//   node tools/run-tests.mjs [options of `node --test`, e.g. --test-name-pattern=traders]
// The files are listed here and not left to `node --test <folder>`: what a folder on the command
// line means differs between Node 22 and later versions, a list of files works in all of them.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const FOLDERS = ['packages/flight-core/test', 'packages/game-core/test', 'packages/client/test', 'tools/testpilot/test'];
const files = FOLDERS.flatMap((folder) =>
  readdirSync(folder)
    .filter((name) => name.endsWith('.test.js'))
    .sort()
    .map((name) => `${folder}/${name}`),
);
const run = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), ...files], { stdio: 'inherit' });
process.exit(run.status ?? 1);
