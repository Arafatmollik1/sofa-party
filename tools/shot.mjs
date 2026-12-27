// Screenshots of one game played by computer players, plus the numbers worth watching.
//   npm run shot -- <id> [seconds...] [--bots n] [--seed n] [--round n] [--out dir]
// A second is a second of play. 0 is the still moment before the start, which a game must also draw well.
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { needGame, openDevPage, parseArgs, ROOT, showPath, waitForSecond, fail } from './dev-page.mjs';

const USAGE = 'npm run shot -- <id> [seconds...] [--bots n] [--seed n] [--round n] [--out dir]';
const DRAW_CALLS = 150;
const { words, bots, seed, round, out } = parseArgs(
  process.argv.slice(2),
  { bots: 6, seed: 1, round: 1, out: 'shots' },
  USAGE,
);
const id = needGame(words[0], USAGE),
  seconds = (words.length > 1 ? words.slice(1) : ['3']).map(Number).sort((a, b) => a - b);
if (seconds.some(s => !(s >= 0))) fail(`Seconds must be numbers, 0 or more.\n\nUsage: ${USAGE}`);
const dir = resolve(ROOT, out);
mkdirSync(dir, { recursive: true });

const { page, errors, close } = await openDevPage(id, { bots, seed, round });
let bad = false;
try {
  const perf = () => page.evaluate(() => ({ ...window.sofa.perf, now: performance.now() }));
  const a = await perf();
  console.log(`${id}: ${bots} computer players, seed ${seed}, round ${round}`);
  for (const s of seconds) {
    const at = await waitForSecond(page, s),
      file = join(dir, `${id}-${s}s.png`);
    await page.screenshot({ path: file });
    console.log(`  ${showPath(file)}${at.early ? `  (the round was already over after ${at.time.toFixed(1)} s)` : ''}`);
  }
  // Frames are counted over at least a second, also when only second 0 was asked for.
  let b = await perf();
  if (b.now - a.now < 1000) {
    await page.waitForTimeout(1000 - (b.now - a.now));
    b = await perf();
  }
  const info = await page.evaluate(() => {
    const i = window.sofa.renderer.info;
    return { calls: i.render.calls, triangles: i.render.triangles, errors: window.sofa.round?.errors ?? 0 };
  });
  console.log(
    `  ${(((b.frames - a.frames) / (b.now - a.now)) * 1000).toFixed(0)} frames a second, ${b.slow - a.slow} slow frames`,
  );
  console.log(
    `  ${info.calls} draw calls${info.calls > DRAW_CALLS ? ` (more than the ${DRAW_CALLS} a game should stay under)` : ''}, ${Math.round(info.triangles / 1000)} thousand triangles`,
  );
  bad = errors.length > 0 || info.errors > 0;
  console.log(
    bad
      ? `  ERRORS on the page:\n${[...new Set(errors)]
          .slice(0, 12)
          .map(e => `    ${e.trim()}`)
          .join('\n')}`
      : '  no page errors',
  );
} finally {
  await close();
}
process.exit(bad ? 1 : 0);
