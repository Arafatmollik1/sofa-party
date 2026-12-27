// Plays many rounds with computer players only, far faster than real time, and reports what happened.
//   npm run sim -- <id|all> [rounds]
// Fails (exit code 1) when a round does not finish, a round throws, or the same seed gives a different result.
import { fail, gameIds, openDevPage, parseArgs } from './dev-page.mjs';

const USAGE = 'npm run sim -- <id|all> [rounds per player count]';
const SEATS = ['Red', 'Blue', 'Green', 'Yellow', 'Pink', 'Purple', 'Orange', 'Cyan'];
const {
  words: [which, n],
} = parseArgs(process.argv.slice(2), {}, USAGE);
const ids = gameIds();
if (!which || (which !== 'all' && !ids.includes(which)))
  fail(
    `${which ? `There is no game "${which}" in src/games.` : 'Which game?'}\n\nUsage: ${USAGE}\nGames: ${ids.join(', ')}`,
  );
// Enough rounds to trust the numbers, few enough that `all` stays well under a minute.
const rounds = n === undefined ? (which === 'all' ? 8 : 20) : Math.floor(Number(n));
if (!(rounds >= 2)) fail(`The number of rounds must be 2 or more.\n\nUsage: ${USAGE}`);
const todo = which === 'all' ? ids : [which];

const started = Date.now();
// The page behind the simulator shows the first game waiting at its start, which costs nothing.
const { page, errors, close } = await openDevPage(todo[0], { bots: 2, intro: 1e9, width: 640, height: 360 });
const failed = [];
try {
  const defs = await page.evaluate(async () =>
    (await import('/src/games/index.ts')).GAMES.map(g => ({
      id: g.id,
      title: g.title,
      min: g.min,
      max: g.max,
      rounds: g.rounds,
    })),
  );
  for (const id of todo) {
    const problems = [],
      def = defs.find(d => d.id === id);
    console.log(`\n${id}${def ? `  (${def.title}, ${rounds} rounds for each number of players)` : ''}`);
    if (!def) {
      problems.push('it is not in the GAMES list in src/games/index.ts');
    } else {
      // The same seats the lobby can produce: the smallest and the largest game, and a few sizes between.
      const counts = [...new Set([def.min, 2, 3, 4, 6, 8, def.max])]
        .filter(c => c >= def.min && c <= def.max)
        .sort((a, b) => a - b);
      console.log(`  players  shortest   median  longest   wins for ${SEATS.slice(0, def.max).join(', ')}`);
      let ms = 0,
        steps = 0,
        worst = 0;
      for (const count of counts) {
        const { runs, again } = await page.evaluate(
          ([id, bots, rounds, of]) => {
            const one = seed => {
              const round = 1 + (seed % of);
              try {
                return { seed, round, ...window.sofa.simulate(id, { bots, seed, round }) };
              } catch (e) {
                return {
                  seed,
                  round,
                  thrown: String(e?.stack ?? e)
                    .split('\n')
                    .slice(0, 2)
                    .join(' '),
                };
              }
            };
            const runs = [];
            for (let s = 1; s <= rounds; s++) runs.push(one(s));
            // Played again after all the others: the result must not depend on what ran before.
            return { runs, again: [1, rounds].map(one) };
          },
          [id, count, rounds, def.rounds],
        );
        const done = runs.filter(r => r.order),
          t = done.map(r => r.seconds).sort((a, b) => a - b),
          wins = Array(count).fill(0),
          sec = v => (v === undefined ? '-' : `${v.toFixed(1)}s`).padStart(8);
        for (const r of done) for (const pid of r.order[0]) wins[Number(pid.slice(1))]++;
        console.log(
          `  ${String(count).padStart(7)}  ${sec(t[0])} ${sec(t[t.length >> 1])} ${sec(t.at(-1))}   ${wins.join(' ')}`,
        );
        for (const r of done) {
          ms += r.msPerStep * r.seconds * 60;
          steps += r.seconds * 60;
          worst = Math.max(worst, r.worstStep);
        }
        const where = r => `${count} players, seed ${r.seed}, round ${r.round}`;
        for (const r of runs) {
          if (r.thrown) problems.push(`a round threw (${where(r)}): ${r.thrown}`);
          else if (!r.order) problems.push(`a round did not finish in 300 seconds of play (${where(r)})`);
          else if (r.errors) problems.push(`${r.errors} error(s) in bot() or finish() (${where(r)})`);
        }
        const key = r => JSON.stringify([r.order ?? null, r.seconds ?? null, r.thrown ?? null]);
        for (const r of again) {
          const first = runs[r.seed - 1];
          if (key(r) !== key(first))
            problems.push(
              `the same seed gave a different result (${where(r)}): first ${first.seconds} s ${JSON.stringify(first.order)}, then ${r.seconds} s ${JSON.stringify(r.order)}`,
            );
        }
      }
      if (steps) console.log(`  speed: ${(ms / steps).toFixed(3)} ms a step, slowest step ${worst.toFixed(1)} ms`);
    }
    if (problems.length) {
      failed.push(id);
      console.log(`  FAILED: ${problems.length} problem(s)`);
      for (const p of problems.slice(0, 8)) console.log(`    - ${p}`);
      if (problems.length > 8) console.log(`    - and ${problems.length - 8} more`);
      console.log(`  To watch one: npm run dev, then open /tv.html?dev=${id}&bots=<players>&seed=<seed>&round=<round>`);
    } else console.log('  ok: every round finished, nothing threw, same seed gave the same result');
  }
  if (errors.length) {
    failed.push('page');
    console.log(`\nErrors on the page:\n${[...new Set(errors)].slice(0, 12).join('\n')}`);
  }
} finally {
  await close();
}
const took = ((Date.now() - started) / 1000).toFixed(0);
console.log(
  failed.length ? `\nFAILED: ${failed.join(', ')}  (${took} s)` : `\nAll good: ${todo.join(', ')}  (${took} s)`,
);
process.exit(failed.length ? 1 : 0);
