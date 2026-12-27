// The desktop app: starts the game server inside itself and shows the TV screen in a full screen window.
import { app, BrowserWindow, dialog, Menu, powerSaveBlocker, screen, type Display } from 'electron';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, type RunningServer } from '../server/server.ts';

/**
 * Self-test used by `npm test` and by the release build: the window stays hidden, one bot round is played,
 * the result is written to SOFA_SMOKE_OUT, and the app quits with code 0 (fine) or 1.
 */
const SMOKE = process.env.SOFA_SMOKE === '1';
const MUTE = SMOKE || process.env.SOFA_MUTE === '1';

// The lobby greets people with music before anyone has clicked anything.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// The game must keep its 60 frames a second while somebody uses another window on the laptop.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
if (SMOKE) {
  // Test machines often have no graphics chip, and Chromium only draws WebGL in software when told it may.
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
}

let win: BrowserWindow | null = null,
  server: RunningServer | null = null,
  logFile = '';
const lines: string[] = [];
function log(line: string) {
  const stamped = `${new Date().toTimeString().slice(0, 8)}  ${line}`;
  lines.push(stamped);
  console.log(stamped);
  if (logFile)
    try {
      appendFileSync(logFile, stamped + '\n');
    } catch {
      /* a full disk must not stop the game */
    }
}

/** The TV if one is connected (the biggest screen that is not built in), otherwise the main screen. */
function tvDisplay(): Display {
  const outside = screen.getAllDisplays().filter(d => !d.internal);
  if (!outside.length || outside.length === screen.getAllDisplays().length) return pickBiggest(screen.getAllDisplays());
  return pickBiggest(outside);
}
function pickBiggest(list: Display[]): Display {
  const primary = screen.getPrimaryDisplay();
  const area = (d: Display) => d.size.width * d.size.height * d.scaleFactor ** 2;
  // A desktop computer has no built-in screen, so with equal sizes stay on the main one.
  return [...list].sort((a, b) => area(b) - area(a) || Number(b.id === primary.id) - Number(a.id === primary.id))[0]!;
}
function moveTo(d: Display) {
  if (!win) return;
  const w = win,
    go = () => {
      if (w.isDestroyed()) return;
      w.setBounds(d.bounds);
      w.setFullScreen(true);
    };
  if (w.isFullScreen()) {
    w.once('leave-full-screen', () => setTimeout(go, 150));
    w.setFullScreen(false);
  } else go();
}
function nextScreen() {
  if (!win) return;
  const all = screen.getAllDisplays(),
    now = screen.getDisplayMatching(win.getBounds()),
    next = all[(all.findIndex(d => d.id === now.id) + 1) % all.length];
  if (next && next.id !== now.id) moveTo(next);
}

function menu() {
  const mac = process.platform === 'darwin';
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac ? [{ role: 'appMenu' as const }] : []),
      {
        label: 'Screen',
        submenu: [
          { label: 'Move to the other screen', accelerator: 'F6', click: nextScreen },
          {
            label: 'Full screen on or off',
            accelerator: mac ? 'Ctrl+Command+F' : 'F11',
            click: () => win?.setFullScreen(!win.isFullScreen()),
          },
          { type: 'separator' },
          { label: 'Start again', accelerator: 'CmdOrCtrl+R', click: () => win?.webContents.reload() },
          ...(mac ? [] : [{ type: 'separator' as const }, { role: 'quit' as const }]),
        ],
      },
    ]),
  );
}

function openWindow(url: string) {
  const d = tvDisplay();
  win = new BrowserWindow({
    ...d.bounds,
    show: !SMOKE,
    fullscreen: !SMOKE,
    backgroundColor: '#E9A320',
    autoHideMenuBar: true,
    title: 'Sofa Party',
    webPreferences: { backgroundThrottling: false, contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const page = win.webContents;
  if (MUTE) page.setAudioMuted(true);
  // The window only ever shows the game's own pages.
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
  page.on('will-navigate', (e, to) => {
    if (new URL(to).origin !== new URL(url).origin) e.preventDefault();
  });
  page.session.setPermissionRequestHandler((_page, _permission, answer) => answer(false));
  page.on('render-process-gone', (_e, why) => {
    log(`The game page stopped (${why.reason}), starting it again`);
    if (!SMOKE && win && !win.isDestroyed()) win.reload();
  });
  win.on('closed', () => {
    win = null;
    quit(0);
  });
  void win.loadURL(url);
  log(`Window on screen "${d.label || d.id}" ${d.size.width}x${d.size.height}`);
}

let quitting = false;
function quit(code: number) {
  if (quitting) return;
  quitting = true;
  try {
    server?.stop();
  } catch {
    /* already stopped */
  }
  app.exit(code);
}

async function smoke(s: RunningServer) {
  const out = process.env.SOFA_SMOKE_OUT,
    result: Record<string, unknown> = { ok: false };
  try {
    const page = win!.webContents;
    await new Promise<void>((ok, no) => {
      page.once('did-finish-load', () => ok());
      page.once('did-fail-load', (_e, _code, text) => no(new Error(`page did not load: ${text}`)));
    });
    // Wait for the lobby, then fast-forward one round of computer players, which needs the games and WebGL to work.
    result.round = await page.executeJavaScript(`(async () => {
      for (let i = 0; i < 300 && !(window.sofa && window.sofa.seats); i++) await new Promise(r => setTimeout(r, 100));
      const r = window.sofa.simulate('bumper-ice', { bots: 4, seed: 1 });
      return { finished: !!r.order, errors: r.errors, seconds: r.seconds };
    })()`);
    const get = async (path: string) =>
      (await fetch(`http://127.0.0.1:${s.port}${path}`, { redirect: 'manual' })).status;
    result.phonePage = await get('/play');
    result.sounds = (await get('/audio/music_lobby.mp3')) === 200;
    result.tvConnected = lines.some(l => l.includes('TV screen connected'));
    result.phones = s.joinUrl();
    const round = result.round as { finished: boolean; errors: number };
    result.ok = round.finished && !round.errors && result.phonePage === 200 && result.tvConnected === true;
  } catch (e) {
    result.error = String(e);
  }
  result.log = lines;
  console.log('SMOKE ' + JSON.stringify(result));
  if (out) writeFileSync(out, JSON.stringify(result, null, 2));
  quit(result.ok ? 0 : 1);
}

if (!SMOKE && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on('window-all-closed', () => quit(0));
  // Carry on: stopping here would end a game in the middle of a round.
  process.on('uncaughtException', e => log(`Carrying on after an error: ${e.stack ?? e}`));
  void app.whenReady().then(async () => {
    const data = process.env.SOFA_DATA ?? join(app.getPath('userData'), 'data');
    try {
      mkdirSync(data, { recursive: true });
      logFile = join(data, 'log.txt');
      writeFileSync(logFile, '');
    } catch {
      logFile = '';
    }
    log(`Sofa Party ${app.getVersion()} on ${process.platform} ${process.arch}`);
    try {
      server = await startServer({ dist: join(app.getAppPath(), 'dist'), data, port: 4040, portTries: 10, log });
    } catch (e) {
      log(`Could not start: ${e}`);
      if (!SMOKE) dialog.showErrorBox('Sofa Party could not start', String(e instanceof Error ? e.message : e));
      return quit(1);
    }
    menu();
    openWindow(server.tvUrl);
    if (SMOKE) {
      setTimeout(() => {
        log('Self-test took longer than 90 seconds');
        quit(1);
      }, 90_000);
      return void smoke(server);
    }
    powerSaveBlocker.start('prevent-display-sleep');
    // Plugging the TV in after the game has started moves the game onto it.
    screen.on('display-added', () => setTimeout(() => moveTo(tvDisplay()), 1500));
  });
}
