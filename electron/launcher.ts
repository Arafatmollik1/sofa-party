// The first thing the desktop app runs. It picks the newest version of the game on this computer, the one inside the
// app or an update downloaded later, and starts it. If an update does not start, it goes back to the version before.
//
// This file and Electron itself only change when people install the whole app again. Everything else arrives as an
// update. So keep it small, and raise `sofa.shell` in package.json when `Launch` changes. See docs/RELEASING.md.
import { app, dialog } from 'electron';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkFolder, compareVersions, isVersion, readState, saveState, type Manifest } from './packs.ts';

// Filled in by tools/build-app.mjs.
declare const SOFA_SHELL: number, SOFA_KEY: string, SOFA_HOME: string;

/** What the launcher hands to the game (`start` in main.ts). */
export interface Launch {
  version: string;
  /** Folder with dist/ and out/ of the version that runs. */
  root: string;
  shell: number;
  /** The public half of the key that updates are signed with. */
  key: string;
  /** The project on GitHub. */
  home: string;
  /** Where to look for update.json, or '' to not look at all. */
  feed: string;
  updates: string;
  data: string;
  port: number;
  /** Set the first time an update runs: what is new in it. */
  fresh: { version: string; note: string } | null;
  /** Set when an update did not start and this is the version before it. */
  failed: string;
  notes: string[];
  /** The game is on the screen and works. */
  good(): void;
  /** This version does not start: go back to the one before. Returns false when there is none. */
  bad(why: string): boolean;
  restart(port: number): void;
}

const TEST = !!process.env.SOFA_SMOKE,
  // Only a run from the code or a self-test may use another key.
  own = !app.isPackaged || TEST,
  feed =
    process.env.SOFA_UPDATE_URL ?? (app.isPackaged && !TEST ? `${SOFA_HOME}/releases/latest/download/update.json` : ''),
  key = (own && process.env.SOFA_UPDATE_KEY) || SOFA_KEY,
  data = process.env.SOFA_DATA ?? join(app.getPath('userData'), 'data'),
  updates = process.env.SOFA_DATA ? join(data, 'updates') : join(app.getPath('userData'), 'updates');
/** Closing the window quickly is not a broken update, so one bad start is not enough. */
const MAX_TRIES = 3,
  PATIENCE = TEST ? 20_000 : 45_000;

const notes: string[] = [],
  remove = (dir: string) => {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      notes.push(`Could not remove ${dir}: ${e}`);
    }
  };

function choose() {
  let failed = '';
  const none = { version: app.getVersion(), root: app.getAppPath(), update: null as Manifest | null, fresh: false };
  // Without a feed this is a run from the code, which must show the code and not an update.
  if (!feed) return { ...none, failed };
  mkdirSync(updates, { recursive: true });
  const state = readState(updates),
    found = readdirSync(updates)
      .filter(isVersion)
      .sort((a, b) => compareVersions(b, a));
  for (const version of found) {
    const root = join(updates, version);
    if (compareVersions(version, app.getVersion()) <= 0 || state.bad?.includes(version)) {
      remove(root);
      continue;
    }
    try {
      const update = checkFolder(root, key);
      if (update.version !== version || update.shell !== SOFA_SHELL)
        throw new Error('it belongs to another app version');
      if (state.good === version) return { version, root, update, fresh: false, failed };
      const tries = state.trying === version ? (state.tries ?? 0) : 0;
      if (tries >= MAX_TRIES) throw new Error(`it did not start ${tries} times`);
      saveState(updates, { ...state, trying: version, tries: tries + 1 });
      return { version, root, update, fresh: tries === 0, failed };
    } catch (e) {
      notes.push(`Update ${version} is not used: ${e instanceof Error ? e.message : e}`);
      if (state.trying === version) {
        state.bad = [...(state.bad ?? []), version].slice(-20);
        saveState(updates, state);
        failed = version;
      }
      remove(root);
    }
  }
  return { ...none, failed };
}

async function launch() {
  let pick: ReturnType<typeof choose>;
  try {
    pick = choose();
  } catch (e) {
    notes.push(`Could not look for updates on this computer: ${e}`);
    pick = { version: app.getVersion(), root: app.getAppPath(), update: null, fresh: false, failed: '' };
  }
  const { version, root, update } = pick,
    state = readState(updates);
  // An update that was given up a moment ago leaves its name behind for the message on the TV.
  const failed = pick.failed || (state.trying && state.bad?.includes(state.trying) ? state.trying : '');
  let settled = !update || state.good === version,
    patience: NodeJS.Timeout | undefined;
  const again = (port?: number) => {
    try {
      saveState(updates, { ...readState(updates), port });
    } catch {
      /* it comes back on the usual port */
    }
    app.relaunch();
    app.exit(0);
  };
  const l: Launch = {
    version,
    root,
    shell: SOFA_SHELL,
    key,
    home: SOFA_HOME,
    feed,
    updates,
    data,
    port: state.port ?? 4040,
    fresh: update && pick.fresh ? { version, note: update.note } : null,
    failed,
    notes,
    good() {
      clearTimeout(patience);
      if (!feed) return;
      settled = true;
      const { bad } = readState(updates);
      try {
        saveState(updates, { good: update ? version : undefined, bad });
        for (const old of readdirSync(updates).filter(isVersion))
          if (compareVersions(old, version) < 0) remove(join(updates, old));
      } catch (e) {
        notes.push(`Could not tidy up old updates: ${e}`);
      }
    },
    bad(why) {
      if (settled) return false;
      settled = true;
      clearTimeout(patience);
      console.error(`Update ${version} does not start (${why}), going back`);
      const s = readState(updates);
      saveState(updates, { ...s, bad: [...(s.bad ?? []), version].slice(-20) });
      again(s.port);
      return true;
    },
    restart: again,
  };
  if (!settled)
    void app.whenReady().then(() => (patience = setTimeout(() => l.bad('nothing on the screen'), PATIENCE)));
  try {
    const game = (await import(pathToFileURL(join(root, 'out', 'main.mjs')).href)) as { start(l: Launch): void };
    game.start(l);
  } catch (e) {
    if (l.bad(String(e))) return;
    await app.whenReady();
    dialog.showErrorBox('Sofa Party could not start', String(e instanceof Error ? e.message : e));
    app.exit(1);
  }
}

// A second start only brings the running game to the front, and must not touch the updates.
if (!TEST && !app.requestSingleInstanceLock()) app.quit();
else await launch();
