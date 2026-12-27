// Makes the picture the lobby shows for a game: public/covers/<id>.jpg, 900x1000, cut from the middle of the TV picture.
//   npm run cover -- <id> [second] [--bots n] [--seed n] [--round n]
// Try a few seconds and seeds until the middle of the screen shows what the game is about.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { needGame, openDevPage, parseArgs, ROOT, showPath, waitForSecond, fail } from './dev-page.mjs';

const USAGE = 'npm run cover -- <id> [second] [--bots n] [--seed n] [--round n]';
const W = 900,
  H = 1000;
const { words, bots, seed, round } = parseArgs(process.argv.slice(2), { bots: 6, seed: 1, round: 1 }, USAGE);
const id = needGame(words[0], USAGE),
  second = Number(words[1] ?? 6);
if (!(second >= 0)) fail(`The second must be a number, 0 or more.\n\nUsage: ${USAGE}`);
const file = join(ROOT, 'public/covers', `${id}.jpg`);
mkdirSync(join(ROOT, 'public/covers'), { recursive: true });

const { page, errors, close } = await openDevPage(id, { bots, seed, round });
try {
  // The cover shows the game itself: no player chips, timer or banner.
  await page.addStyleTag({ content: '#ui { visibility: hidden !important; }' });
  const at = await waitForSecond(page, second);
  await page.screenshot({
    path: file,
    type: 'jpeg',
    quality: 88,
    clip: { x: (1920 - W) / 2, y: (1080 - H) / 2, width: W, height: H },
  });
  console.log(
    `${showPath(file)}  (${W}x${H}, ${at.early ? `the round was over after ${at.time.toFixed(1)} s` : `second ${second}`}, ${bots} computer players, seed ${seed})`,
  );
  if (errors.length) console.log(`ERRORS on the page:\n${[...new Set(errors)].slice(0, 12).join('\n')}`);
} finally {
  await close();
}
process.exit(errors.length ? 1 : 0);
