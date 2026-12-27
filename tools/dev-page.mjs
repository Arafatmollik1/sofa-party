// Shared by sim, shot and cover. Starts a private Vite dev server on a free port and one headless browser,
// so no tool needs a server started by hand. Call close() when done: it stops both.
import { createServer } from 'vite';
import { createServer as tcp } from 'node:net';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, watch } from './browser.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Every folder in src/games that holds a game. */
export const gameIds = () =>
  readdirSync(join(ROOT, 'src/games'), { withFileTypes: true })
    .filter(d => d.isDirectory() && existsSync(join(ROOT, 'src/games', d.name, 'index.ts')))
    .map(d => d.name)
    .sort();

/** Stops with a message and the list of games when `id` is not a game folder. */
export function needGame(id, usage) {
  const ids = gameIds();
  if (id && ids.includes(id)) return id;
  fail(`${id ? `There is no game "${id}" in src/games.` : 'Which game?'}\n\nUsage: ${usage}\nGames: ${ids.join(', ')}`);
}
/** A path the way a person would type it: relative when it is inside the folder they are in. */
export function showPath(file) {
  const r = relative(process.cwd(), file);
  return r.startsWith('..') ? file : r;
}
export function fail(message) {
  console.error(message);
  process.exit(2);
}

/** Splits the command line into plain words and `--name value` flags. Every flag must be listed in `flags` with its default. */
export function parseArgs(argv, flags, usage) {
  const words = [],
    out = { ...flags };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      words.push(a);
      continue;
    }
    const [name, inline] = a.slice(2).split('=');
    if (!(name in flags)) fail(`Unknown option --${name}.\n\nUsage: ${usage}`);
    const v = inline ?? argv[++i];
    if (v === undefined) fail(`--${name} needs a value.\n\nUsage: ${usage}`);
    out[name] = typeof flags[name] === 'number' ? Number(v) : v;
    if (typeof flags[name] === 'number' && !Number.isFinite(out[name]))
      fail(`--${name} needs a number.\n\nUsage: ${usage}`);
  }
  return { words, ...out };
}

const freePort = () =>
  new Promise((ok, no) => {
    const s = tcp();
    s.on('error', no);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

/**
 * Opens the developer view of the TV page: one game, computer players, no game server.
 * Returns the page, the list of page errors (it keeps filling), and close().
 */
export async function openDevPage(id, { bots = 6, seed = 1, round = 1, intro = 1, width = 1920, height = 1080 } = {}) {
  const port = await freePort();
  // Its own cache folder, and no file watching: a dev server you have open, or a file saved mid-run, cannot disturb a check.
  const vite = await createServer({
    root: ROOT,
    logLevel: 'error',
    clearScreen: false,
    cacheDir: 'node_modules/.vite-tools',
    server: { host: '127.0.0.1', port, strictPort: true, watch: null },
  });
  await vite.listen();
  let browser;
  try {
    browser = await launch();
  } catch (e) {
    await vite.close();
    fail(
      `Could not start a browser: ${String(e.message).split('\n')[0]}\n` +
        'Install Google Chrome, or run "npx playwright-core install chromium", or set CHROME_PATH to a Chrome or Chromium program.',
    );
  }
  const close = async () => {
    await browser.close().catch(() => {});
    await vite.close().catch(() => {});
  };
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = watch(page);
    await page.goto(
      `http://127.0.0.1:${port}/tv.html?dev=${id}&bots=${bots}&seed=${seed}&round=${round}&intro=${intro}`,
    );
    await page.waitForFunction(() => window.sofa?.round, null, { timeout: 30000 });
    return { page, errors, close };
  } catch (e) {
    await close();
    throw e;
  }
}

/**
 * Waits until the round has been played for `second` seconds. Second 0 is the still moment before the start.
 * Returns what the round looked like then; `early` is true when the round ended before that second.
 */
export async function waitForSecond(page, second) {
  const limit = 20000 + second * 4000;
  const h = await page.waitForFunction(
    s => {
      const r = window.sofa.round;
      if (!r) return false;
      if (r.phase === 'over') return { time: r.time, early: r.time < s - 0.05 };
      return (s <= 0 || (r.phase === 'play' && r.time >= s)) && { time: r.time, early: false };
    },
    second,
    { timeout: limit, polling: 30 },
  );
  return h.jsonValue();
}
