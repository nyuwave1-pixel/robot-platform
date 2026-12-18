// Every GENRE LAB game that reports stars to the portal must grade them in its verifier (from the replay), with the
// same rule the page uses. The portal's score function then ignores the number the page sends.
//   node --test tools/game-lab/stars-tests/stars.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const LAB = new URL('../../../apps/game-lab/', import.meta.url);
const games = fs.readdirSync(LAB).filter((g) => fs.existsSync(new URL(`${g}/src/verify.js`, LAB)));
const GRADE = /stars:\s*\{ S: 3, A: 2, B: 1 \}\[/, PLACE = /stars:\s*Math\.max\(0, 4 - pos/;

test('there are games to check', () => assert.ok(games.length >= 13, `${games.length} games with a verifier`));

for (const g of games) test(`${g}: the verifier grades the stars the page reports`, () => {
  const main = fs.readFileSync(new URL(`${g}/src/main.js`, LAB), 'utf8');
  const verify = fs.readFileSync(new URL(`${g}/src/verify.js`, LAB), 'utf8');
  const body = /export function verify\(levelIndex0, proof\) \{([\s\S]*?)\n\}/.exec(verify)?.[1] || '';
  if (!/portal\.result\(\{[^\n]*\bstars:/.test(main) && !/^\s*stars: [^\n]*proof:/m.test(main)) return;   // the page sends no stars with its result
  assert.match(body, /\bstars:/, 'verify() returns stars');
  if (GRADE.test(main)) assert.match(verify, /const STARS = \{ S: 3, A: 2, B: 1 \};|stars: \{ S: 3, A: 2, B: 1 \}\[r\.grade\]|stars: r\.stars/, 'grade -> stars uses the same table as the page (or the rules own it)');
  if (PLACE.test(main)) assert.match(body, /stars: Math\.max\(0, 4 - position\)/, 'place -> stars uses the same rule as the page');
});
